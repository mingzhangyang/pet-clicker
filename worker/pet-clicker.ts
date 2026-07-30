import {DurableObject} from 'cloudflare:workers';
import type {
  ClickEvent,
  ClickSubmission,
  InitialStateEvent,
} from '../shared/types';

export const INITIAL_GLOBAL_CLICKS = 0;
const LEGACY_DEMO_CLICK_BASELINE = 142_083;

export class PetClicker extends DurableObject<Env> {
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
  }

  getCount(): number {
    return this.ctx.storage.sql
      .exec<{value: number}>('SELECT value FROM counters WHERE id = 1')
      .one().value;
  }

  recordClick(click: ClickSubmission): ClickEvent {
    const globalClicks = this.ctx.storage.sql
      .exec<{value: number}>(
        'UPDATE counters SET value = value + ? WHERE id = 1 RETURNING value',
        click.count,
      )
      .one().value;

    const event: ClickEvent = {
      type: 'click',
      ...click,
      globalClicks,
    };

    this.broadcast(event);
    return event;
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
    };
    server.send(JSON.stringify(initialState));

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  webSocketMessage(ws: WebSocket): void {
    ws.close(1003, 'Client messages are not supported');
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

  private broadcast(event: ClickEvent): void {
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
