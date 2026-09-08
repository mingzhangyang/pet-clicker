import {
  buildConnectionQuery,
  buildPetQuery,
  buildProductReport,
  buildTotalsQuery,
} from '../shared/product-report.js';

const REPORT_DAYS = 7;

interface AnalyticsRow {
  [key: string]: unknown;
}

interface AnalyticsQueryResponse {
  data: AnalyticsRow[];
}

type AnalyticsFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

type AnalyticsQueryEnv = Pick<
  Env,
  'ANALYTICS_ACCOUNT_ID' | 'ANALYTICS_READ_TOKEN'
>;

type ProductReportEnv = AnalyticsQueryEnv &
  Pick<Env, 'REPORT_DESTINATION' | 'REPORT_SENDER' | 'REPORT_EMAIL'>;

function isAnalyticsQueryResponse(
  value: unknown,
): value is AnalyticsQueryResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as {data?: unknown}).data)
  );
}

export async function queryProductAnalytics(
  env: AnalyticsQueryEnv,
  query: string,
  fetcher: AnalyticsFetch = fetch,
): Promise<AnalyticsRow[]> {
  if (!env.ANALYTICS_ACCOUNT_ID || !env.ANALYTICS_READ_TOKEN) {
    throw new Error('Product analytics reporting is not configured.');
  }
  const response = await fetcher(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
      env.ANALYTICS_ACCOUNT_ID,
    )}/analytics_engine/sql`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.ANALYTICS_READ_TOKEN}`,
        'Content-Type': 'text/plain; charset=utf-8',
      },
      body: query,
    },
  );
  if (!response.ok) {
    const detail = (await response.text()).replace(/\s+/g, ' ').slice(0, 300);
    throw new Error(
      `Analytics query failed with status ${response.status}.${
        detail ? ` ${detail}` : ''
      }`,
    );
  }
  const value: unknown = await response.json();
  if (!isAnalyticsQueryResponse(value)) {
    throw new Error('Analytics query returned an invalid response.');
  }
  return value.data;
}

export async function sendWeeklyProductReport(
  env: ProductReportEnv,
  scheduledTime: number,
  fetcher: AnalyticsFetch = fetch,
): Promise<void> {
  const end = new Date(scheduledTime);
  const start = new Date(end.getTime() - REPORT_DAYS * 24 * 60 * 60 * 1_000);
  const previousStart = new Date(
    start.getTime() - REPORT_DAYS * 24 * 60 * 60 * 1_000,
  );

  const [
    currentTotalsRows,
    previousTotalsRows,
    currentPetRows,
    currentConnectionRows,
    previousConnectionRows,
  ] = await Promise.all([
    queryProductAnalytics(env, buildTotalsQuery(start, end), fetcher),
    queryProductAnalytics(env, buildTotalsQuery(previousStart, start), fetcher),
    queryProductAnalytics(env, buildPetQuery(start, end), fetcher),
    queryProductAnalytics(env, buildConnectionQuery(start, end), fetcher),
    queryProductAnalytics(
      env,
      buildConnectionQuery(previousStart, start),
      fetcher,
    ),
  ]);

  const report = buildProductReport({
    start,
    end,
    currentTotalsRows,
    previousTotalsRows,
    currentPetRows,
    currentConnectionRows,
    previousConnectionRows,
  });
  await env.REPORT_EMAIL.send({
    to: env.REPORT_DESTINATION,
    from: {
      email: env.REPORT_SENDER,
      name: 'Pet Clicker Reports',
    },
    subject: report.subject,
    text: report.text,
    html: report.html,
  });
}
