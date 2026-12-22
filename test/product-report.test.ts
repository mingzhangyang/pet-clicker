import {describe, expect, it} from 'vitest';
import {
  CAMPAIGN_SOURCE_LABELS,
  CONNECTION_SHARDING_THRESHOLD,
  EVENT_LABELS,
  PUBLISH_FAILURE_LABELS,
  buildConnectionQuery,
  buildPetQuery,
  buildProductReport,
  buildTotalsQuery,
} from '../shared/product-report.js';
import {
  CAMPAIGN_SOURCES,
  CLIENT_PRODUCT_EVENTS,
  PUBLISH_FORM_FAILURE_OUTCOMES,
} from '../shared/product-analytics';
import {sendWeeklyProductReport} from '../worker/product-report';

const REPORT_TIME = Date.UTC(2026, 6, 27, 13);

describe('product analytics reports', () => {
  it('builds bounded sampling-aware queries', () => {
    const start = new Date('2026-07-20T13:00:00.000Z');
    const end = new Date('2026-07-27T13:00:00.000Z');
    const totals = buildTotalsQuery(start, end);
    const pets = buildPetQuery(start, end);

    expect(totals).toContain('SUM(_sample_interval * double1)');
    // DateTime, not a string: Analytics Engine 422s `timestamp >= '...'`.
    expect(totals).toContain("timestamp >= toDateTime('2026-07-20 13:00:00')");
    expect(totals).toContain("timestamp < toDateTime('2026-07-27 13:00:00')");
    expect(totals).not.toContain("timestamp >= '2026-07-20");
    expect(pets).toContain("index1 != 'global'");
    expect(pets).toContain("'pet_impression', 'pet_click_accepted'");
  });

  it('reads the connection gauge with MAX rather than summing it', () => {
    const connections = buildConnectionQuery(
      new Date('2026-07-20T13:00:00.000Z'),
      new Date('2026-07-27T13:00:00.000Z'),
    );

    // Summing a level would report the sum of every reading taken, which grows
    // with how often it was sampled and says nothing about capacity.
    expect(connections).toContain('MAX(double2) AS peak');
    expect(connections).not.toContain('SUM(_sample_interval * double2)');
    expect(connections).toContain("blob1 = 'stream_connections'");
    expect(connections).toContain(
      "timestamp >= toDateTime('2026-07-20 13:00:00')",
    );
    expect(connections).toContain(
      "timestamp < toDateTime('2026-07-27 13:00:00')",
    );
  });

  it('reports the connection peak against the sharding threshold', () => {
    const range = {
      start: new Date('2026-07-20T13:00:00.000Z'),
      end: new Date('2026-07-27T13:00:00.000Z'),
      currentTotalsRows: [],
      previousTotalsRows: [],
      currentPetRows: [],
    };

    const quiet = buildProductReport({
      ...range,
      currentConnectionRows: [{peak: 412, mean: 180, readings: 9_000}],
      previousConnectionRows: [{peak: 206, mean: 90, readings: 4_000}],
    });
    expect(quiet.data.connections.peak).toBe(412);
    expect(quiet.data.connections.overThreshold).toBe(false);
    expect(quiet.text).toContain('Peak concurrent connections: 412 · +100.0%');
    expect(quiet.text).toContain(
      `Headroom to the ${CONNECTION_SHARDING_THRESHOLD.toLocaleString('en-US')} sharding threshold: 1,588.`,
    );
    expect(quiet.text).not.toContain('ATTENTION');

    const busy = buildProductReport({
      ...range,
      currentConnectionRows: [
        {peak: CONNECTION_SHARDING_THRESHOLD, mean: 900, readings: 40_000},
      ],
      previousConnectionRows: [{peak: 1_400, mean: 700, readings: 30_000}],
    });
    expect(busy.data.connections.overThreshold).toBe(true);
    expect(busy.text).toContain('ATTENTION');
    expect(busy.text).toContain('docs/click-object-capacity.md');
    expect(busy.html).toContain('<h2>Stream capacity</h2>');
  });

  it('treats a period with no connection rows as zero, not as a crash', () => {
    // Analytics Engine returns no rows for a window it has nothing for, and a
    // brand new deployment is exactly that.
    const report = buildProductReport({
      start: new Date('2026-07-20T13:00:00.000Z'),
      end: new Date('2026-07-27T13:00:00.000Z'),
      currentTotalsRows: [],
      previousTotalsRows: [],
      currentPetRows: [],
    });
    expect(report.data.connections.peak).toBe(0);
    expect(report.data.connections.overThreshold).toBe(false);
    expect(report.text).toContain('Peak concurrent connections: 0');
  });

  it('calculates funnel rates, comparison deltas, and pet concentration', () => {
    const report = buildProductReport({
      start: new Date('2026-07-20T13:00:00.000Z'),
      end: new Date('2026-07-27T13:00:00.000Z'),
      currentTotalsRows: [
        {event: 'app_loaded', source: '', outcome: '', total: 100},
        {
          event: 'campaign_landing',
          source: 'reddit_playmygame',
          outcome: '',
          total: 14,
        },
        {event: 'map_viewed', source: '', outcome: '', total: 40},
        {
          event: 'pet_impression',
          source: 'initial',
          outcome: '',
          total: 80,
        },
        {
          event: 'pet_impression',
          source: 'meet_another',
          outcome: '',
          total: 20,
        },
        {event: 'pet_click_accepted', source: '', outcome: '', total: 25},
        {event: 'share_dialog_opened', source: '', outcome: '', total: 10},
        {event: 'publish_dialog_opened', source: '', outcome: '', total: 2},
        {event: 'first_pet_interaction', source: '', outcome: '', total: 60},
        {event: 'level_completed', source: '', outcome: '', total: 12},
        {event: 'fact_card_unlocked', source: '', outcome: '', total: 10},
        {event: 'fact_collection_opened', source: '', outcome: '', total: 4},
        {event: 'fact_source_opened', source: '', outcome: '', total: 1},
        {event: 'streak_milestone_reached', source: '', outcome: '', total: 7},
        {event: 'empty_state_viewed', source: '', outcome: '', total: 20},
        {
          event: 'empty_state_publish_clicked',
          source: '',
          outcome: '',
          total: 5,
        },
        {event: 'publish_form_started', source: '', outcome: '', total: 9},
        {
          event: 'publish_form_submit_attempted',
          source: '',
          outcome: '',
          total: 6,
        },
        {
          event: 'publish_form_failed',
          source: '',
          outcome: 'validation',
          total: 3,
        },
        {
          event: 'publish_form_failed',
          source: '',
          outcome: 'image_processing',
          total: 2,
        },
        {event: 'pet_share_started', source: 'home', outcome: '', total: 8},
        {event: 'global_milestone_viewed', source: '', outcome: '', total: 20},
        {
          event: 'global_milestone_share_started',
          source: '',
          outcome: '',
          total: 4,
        },
        {
          event: 'global_milestone_share_completed',
          source: '',
          outcome: '',
          total: 1,
        },
        {
          event: 'pet_share_completed',
          source: 'home',
          outcome: 'native',
          total: 4,
        },
        {
          event: 'pet_share_landing',
          source: 'share',
          outcome: '',
          total: 3,
        },
        {event: 'upload_accepted', source: '', outcome: '', total: 5},
      ],
      previousTotalsRows: [
        {event: 'app_loaded', source: '', outcome: '', total: 80},
      ],
      currentPetRows: [
        {pet_id: 'pet-a', event: 'pet_impression', total: 60},
        {pet_id: 'pet-a', event: 'pet_click_accepted', total: 15},
        {pet_id: 'pet-b', event: 'pet_impression', total: 40},
      ],
    });

    expect(report.data.rates.mapReach).toBe(0.4);
    expect(report.data.campaigns.reddit_playmygame).toBe(14);
    expect(report.data.rates.clickThrough).toBe(0.25);
    expect(report.data.rates.firstInteraction).toBe(0.6);
    expect(report.data.rates.levelsPerFirstInteraction).toBe(0.2);
    expect(report.data.rates.factUnlockPerLevel).toBe(10 / 12);
    expect(report.data.rates.factCollectionPerLoad).toBe(0.04);
    expect(report.data.rates.factSourcePerCollection).toBe(0.25);
    expect(report.data.rates.emptyStatePublish).toBe(0.25);
    expect(report.data.rates.formStart).toBe(9 / 12);
    expect(report.data.rates.formSubmit).toBe(6 / 9);
    expect(report.data.rates.uploadCompletion).toBe(5 / 6);
    expect(report.data.rates.publishIntent).toBe(0.12);
    expect(report.data.rates.shareCompletion).toBe(0.5);
    expect(report.data.rates.shareLandingPerCompletion).toBe(0.75);
    expect(report.data.rates.globalMilestoneShareCompletion).toBe(0.25);
    expect(report.data.rates.topTenShare).toBe(1);
    expect(report.data.topPets[0]).toEqual({
      petId: 'pet-a',
      impressions: 60,
      clicks: 15,
    });
    expect(report.text).toContain('App loads: 100 · +25.0%');
    expect(report.text).toContain('Publish dialog opens: 12');
    expect(report.text).toContain('Completed pet shares / share starts: 50.0%');
    expect(report.text).toContain(
      'Share-tagged landings / completed shares (non-unique): 75.0%',
    );
    expect(report.text).toContain('Share-tagged pet landings: 3');
    expect(report.text).toContain('Global milestones viewed: 20');
    expect(report.text).toContain(
      'Completed global milestone shares / share starts: 25.0%',
    );
    expect(report.html).toContain(
      '<li>Completed global milestone shares / share starts: 25.0%</li>',
    );
    expect(report.text).toContain(
      'Fact cards unlocked / levels completed: 83.3%',
    );
    expect(report.html).toContain(
      '<li>Fact sources opened / collections opened: 25.0%</li>',
    );
    expect(report.text).toContain('Validation: 3');
    expect(report.text).toContain('Visit-streak milestones reached: 7 · new');
    expect(report.html).toContain(
      '<tr><td>Visit-streak milestones reached</td><td>7</td><td>new</td></tr>',
    );
    expect(report.text).toContain('Image processing: 2');
    expect(report.html).toContain('<li>Image processing: 2</li>');
    expect(report.text).toContain('Reddit / r/playmygame: 14');
  });

  it('renders every documented publish failure outcome', () => {
    expect(Object.keys(PUBLISH_FAILURE_LABELS)).toEqual([
      ...PUBLISH_FORM_FAILURE_OUTCOMES,
    ]);
  });

  it('renders every allowlisted campaign source', () => {
    expect(Object.keys(CAMPAIGN_SOURCE_LABELS)).toEqual([...CAMPAIGN_SOURCES]);
  });

  it('includes every client product event in the weekly activity table', () => {
    for (const event of CLIENT_PRODUCT_EVENTS) {
      expect(EVENT_LABELS, `missing report label for ${event}`).toHaveProperty(
        event,
      );
    }
  });

  it('queries both periods and sends a report even when all rows are empty', async () => {
    const requests: RequestInit[] = [];
    const sent: EmailMessageBuilder[] = [];
    const fetcher = async (
      _input: RequestInfo | URL,
      init?: RequestInit,
    ): Promise<Response> => {
      requests.push(init ?? {});
      return Response.json({data: []});
    };
    const reportEmail: SendEmail = {
      send: async (message: EmailMessage | EmailMessageBuilder) => {
        if ('subject' in message) sent.push(message);
        return {messageId: 'test-message'};
      },
    };

    await sendWeeklyProductReport(
      {
        ANALYTICS_ACCOUNT_ID: '00000000000000000000000000000000',
        ANALYTICS_READ_TOKEN: 'read-only-test-token',
        REPORT_DESTINATION: 'reports@example.com',
        REPORT_SENDER: 'reports@example.com',
        REPORT_EMAIL: reportEmail,
      },
      REPORT_TIME,
      fetcher,
    );

    // Totals for both periods, the pet breakdown, and the connection gauge for
    // both periods -- the gauge needs its own query because it is read with
    // MAX rather than summed alongside the counters.
    expect(requests).toHaveLength(5);
    expect(requests.every((request) => request.method === 'POST')).toBe(true);
    expect(
      requests.filter((request) =>
        String(request.body).includes("blob1 = 'stream_connections'"),
      ),
    ).toHaveLength(2);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('reports@example.com');
    expect(sent[0].subject).toBe(
      '[Pet Clicker] Weekly product report · 2026-07-27',
    );
    expect(sent[0].text).toContain('No pet-level activity');
  });

  it('does not send a partial report when an analytics query fails', async () => {
    let sends = 0;
    const reportEmail: SendEmail = {
      send: async () => {
        sends += 1;
        return {messageId: 'unexpected'};
      },
    };

    await expect(
      sendWeeklyProductReport(
        {
          ANALYTICS_ACCOUNT_ID: '00000000000000000000000000000000',
          ANALYTICS_READ_TOKEN: 'read-only-test-token',
          REPORT_DESTINATION: 'reports@example.com',
          REPORT_SENDER: 'reports@example.com',
          REPORT_EMAIL: reportEmail,
        },
        REPORT_TIME,
        async () => new Response('unavailable', {status: 503}),
      ),
    ).rejects.toThrow('Analytics query failed with status 503');
    expect(sends).toBe(0);
  });
});
