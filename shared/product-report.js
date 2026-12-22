export const PRODUCT_ANALYTICS_DATASET = 'pet_clicker_product_events';

export const EVENT_LABELS = {
  app_loaded: 'App loads',
  campaign_landing: 'Campaign landings',
  map_viewed: 'Map views',
  meet_another_clicked: 'Meet another clicks',
  publish_dialog_opened: 'Publish dialog opens',
  owned_pet_viewed: 'Owned pet views',
  first_pet_interaction: 'First pet interactions',
  level_completed: 'Levels completed',
  fact_card_unlocked: 'Fact cards unlocked',
  fact_collection_opened: 'Fact collections opened',
  fact_source_opened: 'Fact sources opened',
  streak_milestone_reached: 'Visit-streak milestones reached',
  global_milestone_viewed: 'Global milestones viewed',
  global_milestone_share_started: 'Global milestone share starts',
  global_milestone_share_completed: 'Global milestone share completions',
  empty_state_viewed: 'Empty-state views',
  empty_state_publish_clicked: 'Empty-state publish clicks',
  publish_form_started: 'Publish forms started',
  publish_form_submit_attempted: 'Publish submit attempts',
  publish_form_failed: 'Publish form failures',
  pet_impression: 'Pet impressions',
  pet_page_viewed: 'Pet page views',
  pet_share_landing: 'Share-tagged pet landings',
  pet_share_started: 'Pet share starts',
  pet_share_completed: 'Pet share completions',
  pet_click_accepted: 'Accepted pet clicks',
  upload_accepted: 'Accepted uploads',
  pet_published: 'Published pets',
  pet_rejected: 'Rejected pets',
  pet_sent_to_review: 'Pets sent to human review',
  report_accepted: 'Accepted reports',
};

// Keep in sync with CAMPAIGN_SOURCES in shared/product-analytics.ts; a unit
// test covers the duplicated ordering because this module must stay plain JS.
export const CAMPAIGN_SOURCE_LABELS = {
  reddit_playmygame: 'Reddit / r/playmygame',
  reddit_webgames: 'Reddit / r/WebGames',
  reddit_sideproject: 'Reddit / r/SideProject',
  reddit_indiedev: 'Reddit / r/IndieDev',
  v2ex: 'V2EX',
  product_hunt: 'Product Hunt',
  hacker_news: 'Hacker News',
  indie_hackers: 'Indie Hackers',
};

// Keep in sync with PUBLISH_FORM_FAILURE_OUTCOMES in shared/product-analytics.ts;
// this file is plain JS so scripts/query-product-metrics.mjs can load it under
// node, so a unit test asserts the two lists match.
export const PUBLISH_FAILURE_LABELS = {
  validation: 'Validation',
  image_processing: 'Image processing',
  turnstile: 'Turnstile',
  rate_limited: 'Rate limited',
  network: 'Network',
  server: 'Server',
};

function sqlTimestamp(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error('Report range contains an invalid timestamp.');
  }
  // Analytics Engine types timestamp as DateTime; a string literal 422s.
  // toDateTime() wants 'YYYY-MM-DD HH:MM:SS' (UTC, no millis).
  const utc = date.toISOString().slice(0, 19).replace('T', ' ');
  return `toDateTime('${utc}')`;
}

export function buildTotalsQuery(start, end) {
  return `SELECT
  blob1 AS event,
  blob2 AS source,
  blob3 AS outcome,
  SUM(_sample_interval * double1) AS total
FROM ${PRODUCT_ANALYTICS_DATASET}
WHERE timestamp >= ${sqlTimestamp(start)}
  AND timestamp < ${sqlTimestamp(end)}
  AND blob4 = 'v1'
GROUP BY event, source, outcome
ORDER BY event, source, outcome`;
}

/**
 * Peak and typical concurrent stream connections.
 *
 * `stream_connections` carries a level in double2 rather than a tally in
 * double1, so it is the one metric that must not be summed. The peak is what
 * the capacity threshold is written against; see docs/click-object-capacity.md.
 */
export function buildConnectionQuery(start, end) {
  return `SELECT
  MAX(double2) AS peak,
  AVG(double2) AS mean,
  SUM(_sample_interval * double1) AS readings
FROM ${PRODUCT_ANALYTICS_DATASET}
WHERE timestamp >= ${sqlTimestamp(start)}
  AND timestamp < ${sqlTimestamp(end)}
  AND blob4 = 'v1'
  AND blob1 = 'stream_connections'`;
}

export function buildPetQuery(start, end) {
  return `SELECT
  index1 AS pet_id,
  blob1 AS event,
  SUM(_sample_interval * double1) AS total
FROM ${PRODUCT_ANALYTICS_DATASET}
WHERE timestamp >= ${sqlTimestamp(start)}
  AND timestamp < ${sqlTimestamp(end)}
  AND blob4 = 'v1'
  AND index1 != 'global'
  AND blob1 IN ('pet_impression', 'pet_click_accepted')
GROUP BY pet_id, event
ORDER BY total DESC`;
}

// The point at which the single global click object should be split rather than
// tuned. Kept beside the report so the weekly mail can say so itself; the
// reasoning and the sharding plan are in docs/click-object-capacity.md.
export const CONNECTION_SHARDING_THRESHOLD = 2_000;

function finiteCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function connectionLevels(rows) {
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) {
    return {peak: 0, mean: 0, readings: 0};
  }
  return {
    peak: finiteCount(row.peak),
    mean: finiteCount(row.mean),
    readings: finiteCount(row.readings),
  };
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

function totalsByOutcome(rows, event) {
  const totals = {};
  for (const row of rows) {
    if (!row || row.event !== event || typeof row.outcome !== 'string') continue;
    const outcome = row.outcome || 'unspecified';
    totals[outcome] = (totals[outcome] ?? 0) + finiteCount(row.total);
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
  currentConnectionRows,
  previousConnectionRows,
}) {
  const current = mergeLegacyPublishEvents(totalsByEvent(currentTotalsRows));
  const previous = mergeLegacyPublishEvents(totalsByEvent(previousTotalsRows));
  const sources = totalsBySource(currentTotalsRows, 'pet_impression');
  const campaigns = totalsBySource(currentTotalsRows, 'campaign_landing');
  const publishFailures = totalsByOutcome(
    currentTotalsRows,
    'publish_form_failed',
  );
  const pets = topPets(currentPetRows);
  const connections = connectionLevels(currentConnectionRows);
  const previousConnections = connectionLevels(previousConnectionRows);
  const connectionsOverThreshold =
    connections.peak >= CONNECTION_SHARDING_THRESHOLD;
  const impressions = current.pet_impression ?? 0;
  const topTenImpressions = pets.reduce(
    (total, pet) => total + pet.impressions,
    0,
  );
  const rates = {
    mapReach: rate(current.map_viewed ?? 0, current.app_loaded ?? 0),
    firstInteraction: rate(
      current.first_pet_interaction ?? 0,
      current.app_loaded ?? 0,
    ),
    levelsPerFirstInteraction: rate(
      current.level_completed ?? 0,
      current.first_pet_interaction ?? 0,
    ),
    factUnlockPerLevel: rate(
      current.fact_card_unlocked ?? 0,
      current.level_completed ?? 0,
    ),
    factCollectionPerLoad: rate(
      current.fact_collection_opened ?? 0,
      current.app_loaded ?? 0,
    ),
    factSourcePerCollection: rate(
      current.fact_source_opened ?? 0,
      current.fact_collection_opened ?? 0,
    ),
    emptyStatePublish: rate(
      current.empty_state_publish_clicked ?? 0,
      current.empty_state_viewed ?? 0,
    ),
    impressionsPerLoad: rate(impressions, current.app_loaded ?? 0),
    clickThrough: rate(current.pet_click_accepted ?? 0, impressions),
    publishIntent: rate(
      current.publish_dialog_opened ?? 0,
      current.app_loaded ?? 0,
    ),
    uploadCompletion: rate(
      current.upload_accepted ?? 0,
      current.publish_form_submit_attempted ?? 0,
    ),
    formStart: rate(
      current.publish_form_started ?? 0,
      current.publish_dialog_opened ?? 0,
    ),
    formSubmit: rate(
      current.publish_form_submit_attempted ?? 0,
      current.publish_form_started ?? 0,
    ),
    shareCompletion: rate(
      current.pet_share_completed ?? 0,
      current.pet_share_started ?? 0,
    ),
    shareLandingPerCompletion: rate(
      current.pet_share_landing ?? 0,
      current.pet_share_completed ?? 0,
    ),
    globalMilestoneShareCompletion: rate(
      current.global_milestone_share_completed ?? 0,
      current.global_milestone_share_started ?? 0,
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
    `First interactions / app loads: ${percent(rates.firstInteraction)}`,
    `Levels completed / first interactions: ${percent(
      rates.levelsPerFirstInteraction,
    )}`,
    `Fact cards unlocked / levels completed: ${percent(
      rates.factUnlockPerLevel,
    )}`,
    `Fact collections opened / app loads: ${percent(
      rates.factCollectionPerLoad,
    )}`,
    `Fact sources opened / collections opened: ${percent(
      rates.factSourcePerCollection,
    )}`,
    `Empty-state publish clicks / empty-state views: ${percent(
      rates.emptyStatePublish,
    )}`,
    `Map reach: ${percent(rates.mapReach)}`,
    `Pet impressions per app load: ${
      rates.impressionsPerLoad === null
        ? 'n/a'
        : rates.impressionsPerLoad.toFixed(2)
    }`,
    `Accepted clicks / pet impressions: ${percent(rates.clickThrough)}`,
    `Publish intent / app loads: ${percent(rates.publishIntent)}`,
    `Publish form starts / publish opens: ${percent(rates.formStart)}`,
    `Publish submit attempts / form starts: ${percent(rates.formSubmit)}`,
    `Accepted uploads / submit attempts: ${percent(rates.uploadCompletion)}`,
    `Completed pet shares / share starts: ${percent(rates.shareCompletion)}`,
    `Share-tagged landings / completed shares (non-unique): ${percent(
      rates.shareLandingPerCompletion,
    )}`,
    `Completed global milestone shares / share starts: ${percent(rates.globalMilestoneShareCompletion)}`,
    `Published pets / accepted uploads: ${percent(rates.publication)}`,
    `Top 10 pet share of impressions: ${percent(rates.topTenShare)}`,
    '',
    'Stream capacity',
    `Peak concurrent connections: ${integer(connections.peak)} · ${delta(
      connections.peak,
      previousConnections.peak,
    )}`,
    `Mean concurrent connections: ${integer(connections.mean)}`,
    `Readings: ${integer(connections.readings)}`,
    connectionsOverThreshold
      ? `ATTENTION: the peak reached the ${integer(
          CONNECTION_SHARDING_THRESHOLD,
        )} threshold at which the single global click object should be sharded. See docs/click-object-capacity.md.`
      : `Headroom to the ${integer(
          CONNECTION_SHARDING_THRESHOLD,
        )} sharding threshold: ${integer(
          Math.max(0, CONNECTION_SHARDING_THRESHOLD - connections.peak),
        )}.`,
    '',
    'Publish form failure outcomes',
    ...Object.entries(PUBLISH_FAILURE_LABELS).map(
      ([outcome, label]) =>
        `${label}: ${integer(publishFailures[outcome] ?? 0)}`,
    ),
    '',
    'Pet impression sources',
    `Initial: ${integer(sources.initial ?? 0)}`,
    `Meet another: ${integer(sources.meet_another ?? 0)}`,
    `Map location: ${integer(sources.map_location ?? 0)}`,
    `Pet page: ${integer(sources.pet_page ?? 0)}`,
    `Shared link: ${integer(sources.shared_link ?? 0)}`,
    '',
    'Campaign landing sources',
    ...Object.entries(CAMPAIGN_SOURCE_LABELS).map(
      ([source, label]) => `${label}: ${integer(campaigns[source] ?? 0)}`,
    ),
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
    '- Share-tagged landings are aggregate, non-unique arrivals from the fixed ref=share link; they do not identify a recipient or an individual share.',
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
    `<li>First interactions / app loads: ${escapeHtml(
      percent(rates.firstInteraction),
    )}</li>` +
    `<li>Levels completed / first interactions: ${escapeHtml(
      percent(rates.levelsPerFirstInteraction),
    )}</li>` +
    `<li>Fact cards unlocked / levels completed: ${escapeHtml(
      percent(rates.factUnlockPerLevel),
    )}</li>` +
    `<li>Fact collections opened / app loads: ${escapeHtml(
      percent(rates.factCollectionPerLoad),
    )}</li>` +
    `<li>Fact sources opened / collections opened: ${escapeHtml(
      percent(rates.factSourcePerCollection),
    )}</li>` +
    `<li>Empty-state publish clicks / empty-state views: ${escapeHtml(
      percent(rates.emptyStatePublish),
    )}</li>` +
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
    `<li>Publish form starts / publish opens: ${escapeHtml(
      percent(rates.formStart),
    )}</li>` +
    `<li>Publish submit attempts / form starts: ${escapeHtml(
      percent(rates.formSubmit),
    )}</li>` +
    `<li>Accepted uploads / submit attempts: ${escapeHtml(
      percent(rates.uploadCompletion),
    )}</li>` +
    `<li>Completed pet shares / share starts: ${escapeHtml(
      percent(rates.shareCompletion),
    )}</li>` +
    `<li>Share-tagged landings / completed shares (non-unique): ${escapeHtml(
      percent(rates.shareLandingPerCompletion),
    )}</li>` +
    `<li>Completed global milestone shares / share starts: ${escapeHtml(
      percent(rates.globalMilestoneShareCompletion),
    )}</li>` +
    `<li>Published pets / accepted uploads: ${escapeHtml(
      percent(rates.publication),
    )}</li>` +
    `<li>Top 10 pet share of impressions: ${escapeHtml(
      percent(rates.topTenShare),
    )}</li></ul>` +
    '<h2>Stream capacity</h2><ul>' +
    `<li>Peak concurrent connections: ${escapeHtml(
      integer(connections.peak),
    )} (${escapeHtml(delta(connections.peak, previousConnections.peak))})</li>` +
    `<li>Mean concurrent connections: ${escapeHtml(
      integer(connections.mean),
    )}</li>` +
    `<li>Readings: ${escapeHtml(integer(connections.readings))}</li></ul>` +
    (connectionsOverThreshold
      ? `<p><strong>The peak reached the ${escapeHtml(
          integer(CONNECTION_SHARDING_THRESHOLD),
        )} threshold at which the single global click object should be sharded.</strong> See <code>docs/click-object-capacity.md</code>.</p>`
      : `<p><small>Headroom to the ${escapeHtml(
          integer(CONNECTION_SHARDING_THRESHOLD),
        )} sharding threshold: ${escapeHtml(
          integer(
            Math.max(0, CONNECTION_SHARDING_THRESHOLD - connections.peak),
          ),
        )}.</small></p>`) +
    '<h2>Publish form failure outcomes</h2><ul>' +
    Object.entries(PUBLISH_FAILURE_LABELS)
      .map(
        ([outcome, label]) =>
          `<li>${label}: ${escapeHtml(
            integer(publishFailures[outcome] ?? 0),
          )}</li>`,
      )
      .join('') +
    '</ul>' +
    '<h2>Pet impression sources</h2><ul>' +
    `<li>Initial: ${escapeHtml(integer(sources.initial ?? 0))}</li>` +
    `<li>Meet another: ${escapeHtml(
      integer(sources.meet_another ?? 0),
    )}</li>` +
    `<li>Map location: ${escapeHtml(
      integer(sources.map_location ?? 0),
    )}</li>` +
    `<li>Pet page: ${escapeHtml(
      integer(sources.pet_page ?? 0),
    )}</li>` +
    `<li>Shared link: ${escapeHtml(
      integer(sources.shared_link ?? 0),
    )}</li></ul>` +
    '<h2>Campaign landing sources</h2><ul>' +
    Object.entries(CAMPAIGN_SOURCE_LABELS)
      .map(
        ([source, label]) =>
          `<li>${escapeHtml(label)}: ${escapeHtml(
            integer(campaigns[source] ?? 0),
          )}</li>`,
      )
      .join('') +
    '</ul>' +
    '<h2>Top pets by impressions</h2><table><thead><tr><th>Pet ID</th><th>Impressions</th><th>Clicks</th></tr></thead>' +
    `<tbody>${petRows}</tbody></table>` +
    '<p><small>Counts use Analytics Engine sampling weights. Events are not deduplicated users or owners. Share-tagged landings are aggregate arrivals, not one-to-one recipient attribution.</small></p>';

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
      campaigns,
      publishFailures,
      rates,
      topPets: pets,
      connections: {
        ...connections,
        previousPeak: previousConnections.peak,
        threshold: CONNECTION_SHARDING_THRESHOLD,
        overThreshold: connectionsOverThreshold,
      },
    },
  };
}
