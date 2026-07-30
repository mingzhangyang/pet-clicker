import {describe, expect, it} from 'vitest';
import {
  buildPetQuery,
  buildProductReport,
  buildTotalsQuery,
} from '../shared/product-report.js';
import {sendWeeklyProductReport} from '../worker/product-report';

const REPORT_TIME = Date.UTC(2026, 6, 27, 13);

describe('product analytics reports', () => {
  it('builds bounded sampling-aware queries', () => {
    const start = new Date('2026-07-20T13:00:00.000Z');
    const end = new Date('2026-07-27T13:00:00.000Z');
    const totals = buildTotalsQuery(start, end);
    const pets = buildPetQuery(start, end);

    expect(totals).toContain('SUM(_sample_interval * double1)');
    expect(totals).toContain("timestamp >= '2026-07-20 13:00:00.000'");
    expect(totals).toContain("timestamp < '2026-07-27 13:00:00.000'");
    expect(pets).toContain("index1 != 'global'");
    expect(pets).toContain("'pet_impression', 'pet_click_accepted'");
  });

  it('calculates funnel rates, comparison deltas, and pet concentration', () => {
    const report = buildProductReport({
      start: new Date('2026-07-20T13:00:00.000Z'),
      end: new Date('2026-07-27T13:00:00.000Z'),
      currentTotalsRows: [
        {event: 'app_loaded', source: '', outcome: '', total: 100},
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
        {event: 'pet_share_started', source: 'home', outcome: '', total: 8},
        {
          event: 'pet_share_completed',
          source: 'home',
          outcome: 'native',
          total: 4,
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
    expect(report.data.rates.clickThrough).toBe(0.25);
    expect(report.data.rates.uploadCompletion).toBe(5 / 12);
    expect(report.data.rates.publishIntent).toBe(0.12);
    expect(report.data.rates.shareCompletion).toBe(0.5);
    expect(report.data.rates.topTenShare).toBe(1);
    expect(report.data.topPets[0]).toEqual({
      petId: 'pet-a',
      impressions: 60,
      clicks: 15,
    });
    expect(report.text).toContain('App loads: 100 · +25.0%');
    expect(report.text).toContain('Publish dialog opens: 12');
    expect(report.text).toContain('Completed pet shares / share starts: 50.0%');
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

    expect(requests).toHaveLength(3);
    expect(requests.every((request) => request.method === 'POST')).toBe(true);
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
