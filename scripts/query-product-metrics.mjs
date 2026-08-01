import {
  buildConnectionQuery,
  buildPetQuery,
  buildProductReport,
  buildTotalsQuery,
} from '../shared/product-report.js';

function parseArguments(argv) {
  let days = 7;
  let format = 'text';
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--days') {
      days = Number(argv[++index]);
    } else if (argument === '--format') {
      format = argv[++index];
    } else {
      throw new Error(`Unknown argument: ${argument}`);
    }
  }
  if (!Number.isInteger(days) || days < 1 || days > 90) {
    throw new Error('--days must be an integer from 1 through 90.');
  }
  if (format !== 'text' && format !== 'json') {
    throw new Error('--format must be either text or json.');
  }
  return {days, format};
}

function requiredEnvironment(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

async function queryAnalytics(accountId, token, query) {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
      accountId,
    )}/analytics_engine/sql`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'text/plain; charset=utf-8',
      },
      body: query,
    },
  );
  if (!response.ok) {
    throw new Error(
      `Analytics query failed with status ${response.status}.`,
    );
  }
  const value = await response.json();
  if (
    typeof value !== 'object' ||
    value === null ||
    !Array.isArray(value.data)
  ) {
    throw new Error('Analytics query returned an invalid response.');
  }
  return value.data;
}

try {
  const {days, format} = parseArguments(process.argv.slice(2));
  const accountId = requiredEnvironment('ANALYTICS_ACCOUNT_ID');
  const token = requiredEnvironment('ANALYTICS_READ_TOKEN');
  const end = new Date();
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1_000);
  const previousStart = new Date(
    start.getTime() - days * 24 * 60 * 60 * 1_000,
  );

  const [
    currentTotalsRows,
    previousTotalsRows,
    currentPetRows,
    currentConnectionRows,
    previousConnectionRows,
  ] = await Promise.all([
    queryAnalytics(accountId, token, buildTotalsQuery(start, end)),
    queryAnalytics(accountId, token, buildTotalsQuery(previousStart, start)),
    queryAnalytics(accountId, token, buildPetQuery(start, end)),
    queryAnalytics(accountId, token, buildConnectionQuery(start, end)),
    queryAnalytics(accountId, token, buildConnectionQuery(previousStart, start)),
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
  process.stdout.write(
    format === 'json'
      ? `${JSON.stringify(report.data, null, 2)}\n`
      : `${report.text}\n`,
  );
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Product metrics report failed: ${message}\n`);
  process.exitCode = 1;
}
