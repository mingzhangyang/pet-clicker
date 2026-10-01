import {DurableObject} from 'cloudflare:workers';
import type {
  BroadcastClick,
  ClickEvent,
  ClickSubmission,
  InitialStateEvent,
  PublicPetLocation,
  StreamData,
} from '../shared/types';
import type {StreamConnectionSource} from '../shared/product-analytics';
import {
  applyPetCountDeltas,
  clickablePet,
} from './community/discovery';
import {recordProductEvent} from './product-analytics';

export const INITIAL_GLOBAL_CLICKS = 0;
const LEGACY_DEMO_CLICK_BASELINE = 142_083;
// How long a pet's approval state and location stay trusted without re-reading D1.
const CLICK_CACHE_TTL_MS = 30_000;
// How long buffered click counts wait before being written back to D1.
const FLUSH_INTERVAL_MS = 10_000;
// Bounded so one alarm stays well inside the per-invocation D1 query limit.
const FLUSH_BATCH = 200;
// How long clicks accumulate before going out as one frame. Short enough that the
// shared counter still feels live, long enough to decouple broadcast cost from
// click rate.
const BROADCAST_INTERVAL_MS = 200;
// The map only ever renders the most recent handful of pings, so a frame carrying
// more than this is only paying to serialise pings nobody will draw.
const BROADCAST_MAX_CLICKS = 50;
// How often the connection gauge is re-read while the object is already awake.
// Connects and disconnects each record a reading, which is the complete signal,
// but a window whose population never changed would otherwise report nothing at
// all -- and "no rows" and "nobody connected" must not look the same.
const CONNECTION_SAMPLE_INTERVAL_MS = 60_000;

interface PetClickRow extends Record<string, SqlStorageValue> {
  pet_id: string;
  base_count: number;
  pending: number;
  location_json: string | null;
  refreshed_at: number;
}

interface CountedPetClick {
  petClicks: number;
  location: PublicPetLocation | null;
  mapSequence?: number;
}

interface FlushPetClickRow extends PetClickRow {
  max_map_sequence: number | null;
}

/**
 * The close code to echo back at a peer that sent `code`.
 *
 * Most of the range is reserved: 1005 (no status was sent) and 1006 (the
 * connection dropped without a close frame) are synthesised locally and never
 * travel on the wire, and 1004/1015 plus 1016-2999 are unassigned. Passing any
 * of them to `close()` throws, which would abort this handler and leak the
 * disconnect. A phone leaving a tunnel produces 1006 routinely, so this is the
 * common path, not the exotic one.
 */
function echoableCloseCode(code: number): number {
  const sendable =
    (code >= 1000 && code <= 1003) ||
    (code >= 1007 && code <= 1014) ||
    (code >= 3000 && code <= 4999);
  return sendable ? code : 1000;
}

export class PetClicker extends DurableObject<Env> {
  /**
   * Clicks waiting to go out as one frame, and the timer that will send them.
   *
   * Both are in memory on purpose. Losing them to an eviction costs at most one
   * frame of decorative map pings: every frame carries the current global total
   * read from durable storage, so the counter cannot drift, and the buffered
   * click counts themselves live in `pet_clicks`, not here.
   */
  private pendingClicks: BroadcastClick[] = [];
  private broadcastTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * When the connection gauge was last written. In memory like the buffer
   * above: losing it to an eviction costs one redundant reading, and an
   * eviction is itself preceded by every socket reconnecting and sampling.
   */
  private lastConnectionSampleAt = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);

    void ctx.blockConcurrencyWhile(async () => {
      this.migrate();
    });
  }

  private migrate(): void {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS _sql_schema_migrations (
        id INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    const currentVersion = this.ctx.storage.sql
      .exec<{version: number}>(
        'SELECT COALESCE(MAX(id), 0) AS version FROM _sql_schema_migrations',
      )
      .one().version;

    if (currentVersion < 1) {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS counters (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          value INTEGER NOT NULL CHECK (value >= 0)
        );
        INSERT OR IGNORE INTO counters (id, value) VALUES (1, ${INITIAL_GLOBAL_CLICKS});
        INSERT INTO _sql_schema_migrations (id) VALUES (1);
      `);
    }

    if (currentVersion < 2) {
      this.ctx.storage.sql.exec(`
        UPDATE counters
        SET value = MAX(value - ${LEGACY_DEMO_CLICK_BASELINE}, 0)
        WHERE id = 1;
        INSERT INTO _sql_schema_migrations (id) VALUES (2);
      `);
    }

    if (currentVersion < 3) {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS pet_clicks (
          pet_id TEXT PRIMARY KEY,
          base_count INTEGER NOT NULL,
          pending INTEGER NOT NULL DEFAULT 0 CHECK (pending >= 0),
          location_json TEXT,
          refreshed_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS pet_clicks_pending
        ON pet_clicks(pending) WHERE pending > 0;
        INSERT INTO _sql_schema_migrations (id) VALUES (3);
      `);
    }

    if (currentVersion < 4) {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS map_sequence (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          value INTEGER NOT NULL CHECK (value >= 0),
          persisted INTEGER NOT NULL CHECK (persisted >= 0)
        );
        INSERT OR IGNORE INTO map_sequence (id, value, persisted)
        VALUES (1, 0, 0);
        CREATE TABLE IF NOT EXISTS map_events (
          sequence INTEGER PRIMARY KEY,
          pet_id TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS map_events_pet
        ON map_events(pet_id, sequence);
        INSERT INTO _sql_schema_migrations (id) VALUES (4);
      `);
    }
  }

  getCount(): number {
    return this.ctx.storage.sql
      .exec<{value: number}>('SELECT value FROM counters WHERE id = 1')
      .one().value;
  }

  getMapWatermark(): number {
    return this.ctx.storage.sql
      .exec<{persisted: number}>(
        'SELECT persisted FROM map_sequence WHERE id = 1',
      )
      .one().persisted;
  }

  private nextMapSequence(): number {
    return this.ctx.storage.sql
      .exec<{value: number}>(
        'UPDATE map_sequence SET value = value + 1 WHERE id = 1 RETURNING value',
      )
      .one().value;
  }

  private advanceMapWatermark(): void {
    const nextUnpersisted = this.ctx.storage.sql
      .exec<{sequence: number | null}>(
        'SELECT MIN(sequence) AS sequence FROM map_events',
      )
      .one().sequence;
    const current = this.ctx.storage.sql
      .exec<{value: number}>('SELECT value FROM map_sequence WHERE id = 1')
      .one().value;
    const persisted =
      nextUnpersisted === null ? current : Math.max(0, nextUnpersisted - 1);
    this.ctx.storage.sql.exec(
      'UPDATE map_sequence SET persisted = MAX(persisted, ?) WHERE id = 1',
      persisted,
    );
  }

  async recordClick(click: ClickSubmission): Promise<ClickEvent> {
    const pet = click.petId ? await this.countPetClick(click.petId) : null;
    const effective: ClickSubmission = pet?.location
      ? {
          ...click,
          lat: pet.location.lat,
          lng: pet.location.lng,
          locationId: pet.location.id,
        }
      : click;

    const globalClicks = this.ctx.storage.sql
      .exec<{value: number}>(
        'UPDATE counters SET value = value + ? WHERE id = 1 RETURNING value',
        click.count,
      )
      .one().value;

    this.queueClickBroadcast({
      eventId: effective.eventId,
      lat: effective.lat,
      lng: effective.lng,
      ...(effective.locationId ? {locationId: effective.locationId} : {}),
      ...(pet?.mapSequence ? {mapSequence: pet.mapSequence} : {}),
    });

    // Returned, not broadcast: the visitor who clicked gets their own totals on
    // the HTTP response and never waits for the coalescing window.
    return {
      type: 'click',
      ...effective,
      globalClicks,
      ...(pet ? {petClicks: pet.petClicks} : {}),
      ...(pet?.mapSequence ? {mapSequence: pet.mapSequence} : {}),
    } satisfies ClickEvent;
  }

  private queueClickBroadcast(click: BroadcastClick): void {
    if (this.pendingClicks.length < BROADCAST_MAX_CLICKS) {
      this.pendingClicks.push(click);
    }
    if (this.broadcastTimer !== null) {
      return;
    }
    // `setTimeout` rather than `setAlarm`: an object gets exactly one alarm and
    // this one is already committed to flushing counts back to D1. Anchoring the
    // timer with `waitUntil` keeps the invocation alive long enough for it to
    // fire; without that the runtime is free to cancel it once `recordClick`
    // returns.
    this.ctx.waitUntil(
      new Promise<void>((resolve) => {
        this.broadcastTimer = setTimeout(() => {
          this.broadcastTimer = null;
          // Settled in `finally`: a throw from the flush would otherwise leave
          // this promise pending forever, and `waitUntil` holding an
          // invocation open behind it.
          try {
            this.flushClickBroadcast();
          } finally {
            resolve();
          }
        }, BROADCAST_INTERVAL_MS);
      }),
    );
  }

  private flushClickBroadcast(): void {
    if (this.pendingClicks.length === 0) {
      return;
    }
    const clicks = this.pendingClicks;
    this.pendingClicks = [];
    this.broadcast({
      type: 'clicks',
      globalClicks: this.getCount(),
      clicks,
      presence: this.liveConnections(),
    });
    // Rides along with work the object was doing anyway rather than holding a
    // timer of its own, so an idle object stays idle.
    if (Date.now() - this.lastConnectionSampleAt >= CONNECTION_SAMPLE_INTERVAL_MS) {
      this.sampleConnections('sample');
    }
  }

  /**
   * Tells every connected client that a pet just became public. Only owners
   * recognise the id, and they re-read `/api/my-pet` rather than trusting it.
   */
  notifyPetPublished(petId: string): void {
    this.broadcast({type: 'pet-published', petId});
  }

  /** Drops a pet from the click cache, e.g. once moderation unpublishes it. */
  invalidatePet(petId: string): void {
    this.ctx.storage.sql.exec(
      'DELETE FROM map_events WHERE pet_id = ?',
      petId,
    );
    this.advanceMapWatermark();
    this.ctx.storage.sql.exec(
      'DELETE FROM pet_clicks WHERE pet_id = ?',
      petId,
    );
  }

  private cachedPet(petId: string): PetClickRow | null {
    return (
      this.ctx.storage.sql
        .exec<PetClickRow>('SELECT * FROM pet_clicks WHERE pet_id = ?', petId)
        .toArray()[0] ?? null
    );
  }

  private async countPetClick(
    petId: string,
  ): Promise<CountedPetClick | null> {
    const now = Date.now();
    const cached = this.cachedPet(petId);

    if (!cached || cached.refreshed_at <= now - CLICK_CACHE_TTL_MS) {
      if (!(await this.refreshPet(petId))) {
        return null;
      }
    }

    const row = this.ctx.storage.sql
      .exec<PetClickRow>(
        `UPDATE pet_clicks SET pending = pending + ?
         WHERE pet_id = ? RETURNING *`,
        1,
        petId,
      )
      .toArray()[0];
    if (!row) {
      return null;
    }

    const location = row.location_json
      ? (JSON.parse(row.location_json) as PublicPetLocation)
      : null;
    let mapSequence: number | undefined;
    if (location) {
      mapSequence = this.nextMapSequence();
      this.ctx.storage.sql.exec(
        'INSERT INTO map_events (sequence, pet_id) VALUES (?, ?)',
        mapSequence,
        petId,
      );
    }

    await this.scheduleFlush();

    return {
      petClicks: row.base_count + row.pending,
      location,
      ...(mapSequence ? {mapSequence} : {}),
    };
  }

  /** Returns false when the pet is not publicly clickable or D1 is unreachable. */
  private async refreshPet(petId: string): Promise<boolean> {
    let fresh: Awaited<ReturnType<typeof clickablePet>>;
    try {
      fresh = await clickablePet(petId, this.env);
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          message: 'pet_click_lookup_failed',
          petId,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return false;
    }

    if (!fresh) {
      this.invalidatePet(petId);
      return false;
    }

    // `base_count` is only ever assigned a value read straight from D1, here or
    // in the flush below. A refresh racing a flush can therefore leave the live
    // count transiently stale by the in-flight amount, but never drifts: D1
    // itself stays exact and the next refresh reconciles.
    const location = JSON.stringify(fresh.location);
    this.ctx.storage.sql.exec(
      `INSERT INTO pet_clicks (
         pet_id, base_count, pending, location_json, refreshed_at
       ) VALUES (?, ?, 0, ?, ?)
       ON CONFLICT (pet_id) DO UPDATE SET
         base_count = excluded.base_count,
         location_json = excluded.location_json,
         refreshed_at = excluded.refreshed_at`,
      petId,
      fresh.petCount,
      location,
      Date.now(),
    );
    return true;
  }

  private async scheduleFlush(): Promise<void> {
    if ((await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(Date.now() + FLUSH_INTERVAL_MS);
    }
  }

  async alarm(): Promise<void> {
    await this.ctx.blockConcurrencyWhile(async () => {
      const rows = this.ctx.storage.sql
        .exec<FlushPetClickRow>(
          `SELECT pc.*,
             (SELECT MAX(me.sequence)
              FROM map_events me
              WHERE me.pet_id = pc.pet_id) AS max_map_sequence
           FROM pet_clicks pc
           WHERE pc.pending > 0
           ORDER BY pc.pet_id
           LIMIT ?`,
          FLUSH_BATCH,
        )
        .toArray();

    if (rows.length > 0) {
      let counts: Map<string, number>;
      try {
        counts = await applyPetCountDeltas(
          this.env,
          rows.map((row) => ({petId: row.pet_id, delta: row.pending})),
        );
      } catch (error) {
        console.error(
          JSON.stringify({
            level: 'error',
            message: 'pet_click_flush_failed',
            pets: rows.length,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
        // The buffered counts stay in durable storage and retry on the next alarm.
        await this.ctx.storage.setAlarm(Date.now() + FLUSH_INTERVAL_MS);
        return;
      }

      for (const row of rows) {
        const authoritative = counts.get(row.pet_id);
        if (authoritative === undefined) {
          // No longer approved, so the buffered clicks are dropped with it.
          this.invalidatePet(row.pet_id);
          continue;
        }
        // Subtract only what was flushed; clicks may have arrived meanwhile.
        this.ctx.storage.sql.exec(
          `UPDATE pet_clicks SET base_count = ?, pending = pending - ?
           WHERE pet_id = ?`,
          authoritative,
          row.pending,
          row.pet_id,
        );
        if (row.max_map_sequence !== null) {
          this.ctx.storage.sql.exec(
            `DELETE FROM map_events
             WHERE pet_id = ? AND sequence <= ?`,
            row.pet_id,
            row.max_map_sequence,
          );
        }
      }
      this.advanceMapWatermark();
    }

    this.ctx.storage.sql.exec(
      'DELETE FROM pet_clicks WHERE pending = 0 AND refreshed_at <= ?',
      Date.now() - CLICK_CACHE_TTL_MS,
    );

    const remaining = this.ctx.storage.sql
      .exec<{count: number}>(
        'SELECT COUNT(*) AS count FROM pet_clicks WHERE pending > 0',
      )
      .one().count;
    if (remaining > 0) {
      await this.ctx.storage.setAlarm(Date.now() + FLUSH_INTERVAL_MS);
    }
    });
  }

  fetch(request: Request): Response {
    if (
      request.method !== 'GET' ||
      request.headers.get('Upgrade')?.toLowerCase() !== 'websocket'
    ) {
      return Response.json(
        {error: 'Expected a WebSocket upgrade'},
        {
          status: 426,
          headers: {
            Upgrade: 'websocket',
          },
        },
      );
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);

    const initialState: InitialStateEvent = {
      type: 'init',
      globalClicks: this.getCount(),
      presence: this.liveConnections(),
    };
    server.send(JSON.stringify(initialState));
    this.sampleConnections('connect');

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  webSocketMessage(ws: WebSocket): void {
    ws.close(1003, 'Client messages are not supported');
  }

  /**
   * Closes this side once the client has gone. Without it a departed socket can
   * linger in `ctx.getWebSockets()`, and every broadcast pays to walk past it.
   */
  webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string,
    _wasClean: boolean,
  ): void {
    try {
      ws.close(echoableCloseCode(code), reason);
    } finally {
      // After the close, so the socket that just left is no longer OPEN and the
      // reading is the population that remains. In a `finally` because a socket
      // we could not close still left, and the gauge must not miss it.
      this.sampleConnections('disconnect');
    }
  }

  webSocketError(_ws: WebSocket, error: unknown): void {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'websocket_error',
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  /** Sockets a broadcast would actually be sent to, counted as `broadcast` counts. */
  private liveConnections(): number {
    return this.ctx
      .getWebSockets()
      .filter((socket) => socket.readyState === WebSocket.OPEN).length;
  }

  /**
   * Records how many sockets this object is fanning every frame out to.
   *
   * This is the number that decides when the single global object has to be
   * split, because the per-frame cost is connections times frame rate and the
   * object is one thread in one location. Thresholds and the sharding plan are
   * in `docs/click-object-capacity.md`.
   *
   * Never allowed to break a connection: a dropped reading is a gap in a
   * dashboard, while a throw here would fail the upgrade itself.
   */
  private sampleConnections(source: StreamConnectionSource): void {
    this.lastConnectionSampleAt = Date.now();
    try {
      recordProductEvent(this.env, 'stream_connections', {
        source,
        gauge: this.liveConnections(),
      });
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          message: 'stream_connection_sample_failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  private broadcast(event: StreamData): void {
    const message = JSON.stringify(event);

    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== WebSocket.OPEN) {
        continue;
      }

      try {
        socket.send(message);
      } catch (error) {
        console.error(
          JSON.stringify({
            level: 'error',
            message: 'websocket_broadcast_failed',
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    }
  }
}
