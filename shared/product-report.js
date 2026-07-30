export const PRODUCT_ANALYTICS_DATASET = 'pet_clicker_product_events';

const EVENT_LABELS = {
  app_loaded: 'App loads',
  map_viewed: 'Map views',
  meet_another_clicked: 'Meet another clicks',
  publish_dialog_opened: 'Publish dialog opens',
  owned_pet_viewed: 'Owned pet views',
  pet_impression: 'Pet impressions',
  pet_page_viewed: 'Shared pet page views',
  pet_share_started: 'Pet share starts',
  pet_share_completed: 'Pet share completions',
  pet_click_accepted: 'Accepted pet clicks',
  upload_accepted: 'Accepted uploads',
  pet_published: 'Published pets',
  pet_rejected: 'Rejected pets',
  pet_sent_to_review: 'Pets sent to human review',
  report_accepted: 'Accepted reports',
};

function sqlTimestamp(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error('Report range contains an invalid timestamp.');
  }
  return date.toISOString().replace('T', ' ').replace('Z', '');
}

export function buildTotalsQuery(start, end) {
  return `SELECT
  blob1 AS event,
  blob2 AS source,
  blob3 AS outcome,
  SUM(_sample_interval * double1) AS total
FROM ${PRODUCT_ANALYTICS_DATASET}
WHERE timestamp >= '${sqlTimestamp(start)}'
  AND timestamp < '${sqlTimestamp(end)}'
  AND blob4 = 'v1'
GROUP BY event, source, outcome
ORDER BY event, source, outcome`;
}

export function buildPetQuery(start, end) {
  return `SELECT
  index1 AS pet_id,
  blob1 AS event,
  SUM(_sample_interval * double1) AS total
FROM ${PRODUCT_ANALYTICS_DATASET}
WHERE timestamp >= '${sqlTimestamp(start)}'
  AND timestamp < '${sqlTimestamp(end)}'
  AND blob4 = 'v1'
  AND index1 != 'global'
  AND blob1 IN ('pet_impression', 'pet_click_accepted')
GROUP BY pet_id, event
ORDER BY total DESC`;
}

function finiteCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function totalsByEvent(rows) {
  const totals = {};
  for (const row of rows) {
    if (!row || typeof row.event !== 'string') continue;
    totals[row.event] = (totals[row.event] ?? 0) + finiteCount(row.total);
  }
  return totals;
}

function mergeLegacyPublishEvents(totals) {
  const merged = {...totals};
  merged.publish_dialog_opened =
    (merged.publish_dialog_opened ?? 0) +
    (merged.share_dialog_opened ?? 0);
  delete merged.share_dialog_opened;
  return merged;
}

function totalsBySource(rows, event) {
  const totals = {};
  for (const row of rows) {
    if (!row || row.event !== event || typeof row.source !== 'string') continue;
    const source = row.source || 'unspecified';
    totals[source] = (totals[source] ?? 0) + finiteCount(row.total);
  }
  return totals;
}

function topPets(rows) {
  const pets = new Map();
  for (const row of rows) {
    if (
      !row ||
      typeof row.pet_id !== 'string' ||
      (row.event !== 'pet_impression' &&
        row.event !== 'pet_click_accepted')
    ) {
      continue;
    }
    const pet = pets.get(row.pet_id) ?? {
      petId: row.pet_id,
      impressions: 0,
      clicks: 0,
    };
    if (row.event === 'pet_impression') {
      pet.impressions += finiteCount(row.total);
    } else {
      pet.clicks += finiteCount(row.total);
    }
    pets.set(row.pet_id, pet);
  }
  return [...pets.values()]
    .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks)
    .slice(0, 10);
}

function rate(numerator, denominator) {
  return denominator > 0 ? numerator / denominator : null;
}

function percent(value) {
  return value === null ? 'n/a' : `${(value * 100).toFixed(1)}%`;
}

function delta(current, previous) {
  if (previous === 0) return current === 0 ? '0.0%' : 'new';
  const change = ((current - previous) / previous) * 100;
  return `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`;
}

function integer(value) {
  return Math.round(value).toLocaleString('en-US');
}

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/gu,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character],
  );
}

function isoDate(value) {
  return new Date(value).toISOString().slice(0, 10);
}

export function buildProductReport({
  start,
  end,
  currentTotalsRows,
  previousTotalsRows,
  currentPetRows,
}) {
  const current = mergeLegacyPublishEvents(totalsByEvent(currentTotalsRows));
  const previous = mergeLegacyPublishEvents(totalsByEvent(previousTotalsRows));
  const sources = totalsBySource(currentTotalsRows, 'pet_impression');
  const pets = topPets(currentPetRows);
  const impressions = current.pet_impression ?? 0;
  const topTenImpressions = pets.reduce(
    (total, pet) => total + pet.impressions,
    0,
  );
  const rates = {
    mapReach: rate(current.map_viewed ?? 0, current.app_loaded ?? 0),
    impressionsPerLoad: rate(impressions, current.app_loaded ?? 0),
    clickThrough: rate(current.pet_click_accepted ?? 0, impressions),
    publishIntent: rate(
      current.publish_dialog_opened ?? 0,
      current.app_loaded ?? 0,
    ),
    uploadCompletion: rate(
      current.upload_accepted ?? 0,
      current.publish_dialog_opened ?? 0,
    ),
    shareCompletion: rate(
      current.pet_share_completed ?? 0,
      current.pet_share_started ?? 0,
    ),
    publication: rate(
      current.pet_published ?? 0,
      current.upload_accepted ?? 0,
    ),
    topTenShare: rate(topTenImpressions, impressions),
  };
  const eventNames = Object.keys(EVENT_LABELS);
  const subject = `[Pet Clicker] Weekly product report · ${isoDate(end)}`;

  const textLines = [
    'Pet Clicker weekly product report',
    `${isoDate(start)} through ${isoDate(end)} (UTC, end exclusive)`,
    '',
    'Activity (current · week-over-week)',
    ...eventNames.map(
      (event) =>
        `${EVENT_LABELS[event]}: ${integer(current[event] ?? 0)} · ${delta(
          current[event] ?? 0,
          previous[event] ?? 0,
        )}`,
    ),
    '',
    'Funnel and quality signals',
    `Map reach: ${percent(rates.mapReach)}`,
    `Pet impressions per app load: ${
      rates.impressionsPerLoad === null
        ? 'n/a'
        : rates.impressionsPerLoad.toFixed(2)
    }`,
    `Accepted clicks / pet impressions: ${percent(rates.clickThrough)}`,
    `Publish intent / app loads: ${percent(rates.publishIntent)}`,
    `Accepted uploads / publish opens: ${percent(rates.uploadCompletion)}`,
    `Completed pet shares / share starts: ${percent(rates.shareCompletion)}`,
    `Published pets / accepted uploads: ${percent(rates.publication)}`,
    `Top 10 pet share of impressions: ${percent(rates.topTenShare)}`,
    '',
    'Pet impression sources',
    `Initial: ${integer(sources.initial ?? 0)}`,
    `Meet another: ${integer(sources.meet_another ?? 0)}`,
    `Map location: ${integer(sources.map_location ?? 0)}`,
    `Shared link: ${integer(sources.shared_link ?? 0)}`,
    '',
    'Top pets by impressions',
    ...(pets.length
      ? pets.map(
          (pet, index) =>
            `${index + 1}. ${pet.petId} · ${integer(
              pet.impressions,
            )} impressions · ${integer(pet.clicks)} clicks`,
        )
      : ['No pet-level activity in this period.']),
    '',
    'Notes',
    '- Counts are weighted by Analytics Engine _sample_interval.',
    '- Events are not deduplicated users or owners.',
    '- A pet impression is recorded after a public pet image loads.',
  ];

  const activityRows = eventNames
    .map(
      (event) =>
        `<tr><td>${escapeHtml(EVENT_LABELS[event])}</td><td>${escapeHtml(
          integer(current[event] ?? 0),
        )}</td><td>${escapeHtml(delta(current[event] ?? 0, previous[event] ?? 0))}</td></tr>`,
    )
    .join('');
  const petRows = pets.length
    ? pets
        .map(
          (pet) =>
            `<tr><td><code>${escapeHtml(pet.petId)}</code></td><td>${escapeHtml(
              integer(pet.impressions),
            )}</td><td>${escapeHtml(integer(pet.clicks))}</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="3">No pet-level activity in this period.</td></tr>';
  const html =
    `<h1>Pet Clicker weekly product report</h1>` +
    `<p>${escapeHtml(isoDate(start))} through ${escapeHtml(
      isoDate(end),
    )} (UTC, end exclusive)</p>` +
    '<h2>Activity</h2><table><thead><tr><th>Metric</th><th>Current</th><th>WoW</th></tr></thead>' +
    `<tbody>${activityRows}</tbody></table>` +
    '<h2>Funnel and quality signals</h2><ul>' +
    `<li>Map reach: ${escapeHtml(percent(rates.mapReach))}</li>` +
    `<li>Pet impressions per app load: ${escapeHtml(
      rates.impressionsPerLoad === null
        ? 'n/a'
        : rates.impressionsPerLoad.toFixed(2),
    )}</li>` +
    `<li>Accepted clicks / pet impressions: ${escapeHtml(
      percent(rates.clickThrough),
    )}</li>` +
    `<li>Publish intent / app loads: ${escapeHtml(
      percent(rates.publishIntent),
    )}</li>` +
    `<li>Accepted uploads / publish opens: ${escapeHtml(
      percent(rates.uploadCompletion),
    )}</li>` +
    `<li>Completed pet shares / share starts: ${escapeHtml(
      percent(rates.shareCompletion),
    )}</li>` +
    `<li>Published pets / accepted uploads: ${escapeHtml(
      percent(rates.publication),
    )}</li>` +
    `<li>Top 10 pet share of impressions: ${escapeHtml(
      percent(rates.topTenShare),
    )}</li></ul>` +
    '<h2>Pet impression sources</h2><ul>' +
    `<li>Initial: ${escapeHtml(integer(sources.initial ?? 0))}</li>` +
    `<li>Meet another: ${escapeHtml(
      integer(sources.meet_another ?? 0),
    )}</li>` +
    `<li>Map location: ${escapeHtml(
      integer(sources.map_location ?? 0),
    )}</li>` +
    `<li>Shared link: ${escapeHtml(
      integer(sources.shared_link ?? 0),
    )}</li></ul>` +
    '<h2>Top pets by impressions</h2><table><thead><tr><th>Pet ID</th><th>Impressions</th><th>Clicks</th></tr></thead>' +
    `<tbody>${petRows}</tbody></table>` +
    '<p><small>Counts use Analytics Engine sampling weights. Events are not deduplicated users or owners.</small></p>';

  return {
    subject,
    text: textLines.join('\n'),
    html,
    data: {
      range: {
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
      },
      current,
      previous,
      sources,
      rates,
      topPets: pets,
    },
  };
}
