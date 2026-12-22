/**
 * The journal's Markdown-to-HTML layer.
 *
 * Every other page on this site is client-rendered React, so its body text does
 * not exist in the HTML that leaves the server. That is fine for a game and
 * fatal for writing: search engines other than Google, social scrapers, and AI
 * crawlers read HTML rather than a rendered DOM. Journal pages are therefore
 * generated ahead of the build, with the prose already in the markup, and ship
 * with about a kilobyte of JavaScript that only boots the theme.
 *
 * Plain JavaScript rather than TypeScript, matching `shared/product-report.js`,
 * so `scripts/generate-journal.mjs` can load it under node and the Vitest suite
 * can import the same functions without a build step in between.
 */

export const SITE_URL = 'https://petclicker.app';
export const JOURNAL_PATH = '/journal/';
const AUTHOR_NAME = 'Lingming';
const AUTHOR_URL = 'https://orangely.xyz/';
const DEFAULT_IMAGE = '/og-card.png';
const IMAGE_ALT = 'A happy cat being petted over a glowing world map';

/** Pages that exist regardless of whether anything has been published yet. */
const STANDING_URLS = ['/', '/about/'];

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;
const KINDS = new Set(['essay', 'data']);

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function isValidSlug(slug) {
  return SLUG_PATTERN.test(slug);
}

/**
 * Reads the `---` fenced header at the top of an article.
 *
 * Flat `key: value` lines only -- no YAML dependency, because nothing the
 * journal needs is nested. Anything missing or malformed throws rather than
 * defaulting, so a broken header fails `npm run verify` instead of publishing a
 * page with an empty title.
 */
export function parseFrontmatter(source, name = 'article') {
  const normalized = source.replaceAll('\r\n', '\n');
  if (!normalized.startsWith('---\n')) {
    throw new Error(`${name}: must open with a --- frontmatter fence`);
  }
  const end = normalized.indexOf('\n---\n', 3);
  if (end === -1) {
    throw new Error(`${name}: frontmatter fence is never closed`);
  }

  const fields = {};
  for (const line of normalized.slice(4, end).split('\n')) {
    if (line.trim() === '') continue;
    const separator = line.indexOf(':');
    if (separator === -1) {
      throw new Error(`${name}: frontmatter line is not "key: value": ${line}`);
    }
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (key === '') {
      throw new Error(`${name}: frontmatter line has an empty key: ${line}`);
    }
    if (key in fields) {
      throw new Error(`${name}: frontmatter repeats the key "${key}"`);
    }
    fields[key] = value;
  }

  for (const required of ['title', 'description', 'date', 'kind']) {
    if (!fields[required]) {
      throw new Error(`${name}: frontmatter is missing "${required}"`);
    }
  }
  if (!DATE_PATTERN.test(fields.date)) {
    throw new Error(`${name}: date must be YYYY-MM-DD, got "${fields.date}"`);
  }
  if (fields.updated && !DATE_PATTERN.test(fields.updated)) {
    throw new Error(
      `${name}: updated must be YYYY-MM-DD, got "${fields.updated}"`,
    );
  }
  if (!KINDS.has(fields.kind)) {
    throw new Error(
      `${name}: kind must be one of ${[...KINDS].join(', ')}, got "${
        fields.kind
      }"`,
    );
  }

  return {
    frontmatter: {
      title: fields.title,
      description: fields.description,
      date: fields.date,
      kind: fields.kind,
      updated: fields.updated ?? null,
      image: fields.image ?? DEFAULT_IMAGE,
    },
    body: normalized.slice(end + 5),
  };
}

/**
 * Rejects the two things a raw HTML block could smuggle in.
 *
 * Articles are written by whoever runs the site, so this is not a trust
 * boundary -- but the production CSP admits no inline script, which means a
 * pasted `<script>` would fail silently in the browser and nowhere else. This
 * turns that into a build error.
 */
function assertInertHtml(html, name) {
  if (/<script/iu.test(html)) {
    throw new Error(`${name}: raw HTML may not contain <script>`);
  }
  const handler = /\son[a-z]+\s*=/iu.exec(html);
  if (handler) {
    throw new Error(
      `${name}: raw HTML may not carry inline event handlers (${handler[0].trim()})`,
    );
  }
}

// A character no author will type, used to park code spans while the emphasis
// and link passes run. A printable placeholder would be found again by the very
// patterns it is hiding from, and a digit-delimited one would rewrite every year
// and count in ordinary prose. Written as an escape rather than a literal so it
// survives an editor that strips control characters.
const CODE_SENTINEL = '\u0000';

/** Inline spans, applied to already-escaped text. */
function renderInline(text) {
  let html = escapeHtml(text);
  // Code first: its contents must not be read as emphasis or a link.
  const codeSpans = [];
  html = html.replace(/`([^`]+)`/gu, (_match, code) => {
    codeSpans.push(code);
    return `${CODE_SENTINEL}${codeSpans.length - 1}${CODE_SENTINEL}`;
  });
  html = html
    .replace(
      /!\[([^\]]*)\]\(([^)\s]+)\)/gu,
      (_match, alt, source) =>
        `<img src="${source}" alt="${alt}" loading="lazy" decoding="async" />`,
    )
    .replace(
      /\[([^\]]+)\]\(([^)\s]+)\)/gu,
      (_match, label, href) => `<a href="${href}">${label}</a>`,
    )
    .replace(/\*\*([^*]+)\*\*/gu, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*/gu, '$1<em>$2</em>');
  return html.replace(
    new RegExp(`${CODE_SENTINEL}(\\d+)${CODE_SENTINEL}`, 'gu'),
    (_match, index) => `<code>${codeSpans[Number(index)]}</code>`,
  );
}

/**
 * The Markdown subset a monthly essay and a data report actually need.
 *
 * Deliberately small. Tables and footnotes are absent because nothing has
 * wanted them yet; raw HTML blocks cover the cases that do come up early, in
 * particular the inline SVG charts the data reports will carry.
 */
export function renderMarkdown(source, name = 'article') {
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  const blocks = [];
  let paragraph = [];

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push(`<p>${renderInline(paragraph.join(' '))}</p>`);
      paragraph = [];
    }
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();

    if (trimmed === '') {
      flushParagraph();
      continue;
    }

    if (trimmed.startsWith('```')) {
      flushParagraph();
      const code = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith('```')) {
        code.push(lines[index]);
        index += 1;
      }
      if (index >= lines.length) {
        throw new Error(`${name}: fenced code block is never closed`);
      }
      blocks.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    // A block-level HTML tag at column zero hands the rest of the block over
    // verbatim, up to the next blank line.
    if (/^<[a-z]/iu.test(line)) {
      flushParagraph();
      const raw = [];
      while (index < lines.length && lines[index].trim() !== '') {
        raw.push(lines[index]);
        index += 1;
      }
      const html = raw.join('\n');
      assertInertHtml(html, name);
      blocks.push(html);
      continue;
    }

    if (trimmed === '---') {
      flushParagraph();
      blocks.push('<hr />');
      continue;
    }

    const heading = /^(#{2,3})\s+(.*)$/u.exec(trimmed);
    if (heading) {
      flushParagraph();
      const level = heading[1].length;
      blocks.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      continue;
    }

    if (trimmed.startsWith('> ')) {
      flushParagraph();
      const quoted = [];
      while (index < lines.length && lines[index].trim().startsWith('> ')) {
        quoted.push(lines[index].trim().slice(2));
        index += 1;
      }
      index -= 1;
      blocks.push(`<blockquote><p>${renderInline(quoted.join(' '))}</p></blockquote>`);
      continue;
    }

    const bullet = /^[-*]\s+(.*)$/u.exec(trimmed);
    const numbered = /^\d+\.\s+(.*)$/u.exec(trimmed);
    if (bullet || numbered) {
      flushParagraph();
      const ordered = Boolean(numbered);
      const items = [];
      while (index < lines.length) {
        const candidate = lines[index].trim();
        const match = ordered
          ? /^\d+\.\s+(.*)$/u.exec(candidate)
          : /^[-*]\s+(.*)$/u.exec(candidate);
        if (!match) break;
        items.push(`<li>${renderInline(match[1])}</li>`);
        index += 1;
      }
      index -= 1;
      const tag = ordered ? 'ol' : 'ul';
      blocks.push(`<${tag}>${items.join('')}</${tag}>`);
      continue;
    }

    paragraph.push(trimmed);
  }

  flushParagraph();
  return blocks.join('\n');
}

export function articleUrl(slug) {
  return `${JOURNAL_PATH}${slug}/`;
}

function absolute(path) {
  return new URL(path, SITE_URL).toString();
}

/** The day an article was last meaningfully touched. */
function lastModified(article) {
  return article.frontmatter.updated ?? article.frontmatter.date;
}

function readableDate(date) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * The shared shell.
 *
 * A static transcription of `src/legal/LegalLayout.tsx` down to the class
 * names, so the journal reads as one set with the standing pages and inherits
 * the `.legal-document` prose styles. It is not that component because these
 * pages carry no React: the header's settings menu would drag the whole runtime
 * onto a page whose entire job is to serve text.
 */
function page({title, head, eyebrow, heading, description, meta, body}) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
${head}
    <meta
      name="theme-color"
      content="#fff8ee"
      media="(prefers-color-scheme: light)"
    />
    <meta
      name="theme-color"
      content="#211e32"
      media="(prefers-color-scheme: dark)"
    />
    <script src="/theme-init.js"></script>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/site.webmanifest" />
    <link
      rel="alternate"
      type="application/atom+xml"
      title="Pet Clicker Journal"
      href="/journal/feed.xml"
    />
  </head>
  <body>
    <div class="flex min-h-screen flex-col bg-canvas text-ink-strong">
      <header class="border-b border-hairline px-6 py-5">
        <div class="mx-auto flex w-full max-w-4xl items-center justify-between gap-4">
          <a
            href="/"
            class="group inline-flex items-center gap-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-canvas"
            aria-label="Pet Clicker home"
          >
            <img
              src="/brand/pet-clicker-mark.svg"
              alt=""
              width="40"
              height="40"
              class="drop-shadow-lg transition-transform group-hover:scale-105"
            />
            <span class="flex flex-col">
              <span class="text-lg font-black tracking-tight text-ink">Pet Clicker</span>
            </span>
          </a>
          <div class="flex items-center gap-3">
            <a class="footer-link" href="${JOURNAL_PATH}">Journal</a>
            <a class="footer-link" href="/">Back to the game</a>
          </div>
        </div>
      </header>
      <main class="flex-1 px-6 py-14 sm:py-20">
        <div class="mx-auto w-full max-w-3xl">
          <header class="mb-12 border-b border-hairline pb-10">
            <p class="mb-3 text-sm font-bold uppercase tracking-[0.18em] text-accent-ink">
              ${escapeHtml(eyebrow)}
            </p>
            <h1 class="text-4xl font-black tracking-tight text-ink sm:text-5xl">
              ${escapeHtml(heading)}
            </h1>
            <p class="mt-5 max-w-2xl text-lg leading-8 text-ink-muted">
              ${escapeHtml(description)}
            </p>
${meta}
          </header>
${body}
        </div>
      </main>
      <footer class="border-t border-hairline bg-canvas-veil px-6 py-8 text-sm text-ink-subtle">
        <div class="mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-5 sm:flex-row">
          <p>
            Made by
            <a
              href="${AUTHOR_URL}"
              class="font-semibold text-ink-body underline decoration-ink-subtle underline-offset-4 transition-colors hover:text-accent-ink"
            >Orangely</a>.
          </p>
          <nav aria-label="Footer">
            <ul class="flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
              <li><a class="footer-link" href="/privacy/">Privacy</a></li>
              <li><a class="footer-link" href="/terms/">Terms</a></li>
              <li><a class="footer-link" href="mailto:privacy@petclicker.app">Contact</a></li>
            </ul>
          </nav>
        </div>
      </footer>
    </div>
    <script type="module" src="/src/journal/journal.ts"></script>
  </body>
</html>
`;
}

function socialTags({title, description, url, image}) {
  const absoluteImage = absolute(image);
  return `    <meta property="og:site_name" content="Pet Clicker" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${absoluteImage}" />
    <meta property="og:image:alt" content="${IMAGE_ALT}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${absoluteImage}" />
    <meta name="twitter:image:alt" content="${IMAGE_ALT}" />`;
}

/**
 * Serialises JSON-LD for embedding in a `<script>` element.
 *
 * `JSON.stringify` leaves `<` alone, so a title containing `</script>` would
 * close the block and drop the rest of the page's head into the document as
 * markup. These three escapes are ordinary JSON and parse back to the same
 * string, which keeps the structured data correct while making it inert.
 */
function jsonLd(data) {
  return JSON.stringify(data, null, 2)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026');
}

const EYEBROWS = {essay: 'Journal', data: 'From our data'};

export function renderArticlePage(article) {
  const {slug, frontmatter, body} = article;
  const url = absolute(articleUrl(slug));
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: frontmatter.title,
    description: frontmatter.description,
    datePublished: frontmatter.date,
    dateModified: lastModified(article),
    inLanguage: 'en',
    image: absolute(frontmatter.image),
    mainEntityOfPage: {'@type': 'WebPage', '@id': url},
    author: {'@type': 'Person', name: AUTHOR_NAME, url: AUTHOR_URL},
    publisher: {'@type': 'Person', name: AUTHOR_NAME, url: AUTHOR_URL},
  };

  const head = `    <meta name="description" content="${escapeHtml(
    frontmatter.description,
  )}" />
    <meta name="robots" content="index,follow,max-image-preview:large" />
    <link rel="canonical" href="${url}" />
    <meta property="og:type" content="article" />
${socialTags({
  title: frontmatter.title,
  description: frontmatter.description,
  url,
  image: frontmatter.image,
})}
    <script type="application/ld+json">
${jsonLd(structuredData)
  .split('\n')
  .map((line) => `      ${line}`)
  .join('\n')}
    </script>`;

  const updated = frontmatter.updated
    ? ` &middot; Updated ${escapeHtml(readableDate(frontmatter.updated))}`
    : '';
  const meta = `            <p class="mt-5 text-sm text-ink-muted">
              <time datetime="${frontmatter.date}">${escapeHtml(
                readableDate(frontmatter.date),
              )}</time>${updated}
            </p>`;

  return page({
    title: `${frontmatter.title} — Pet Clicker`,
    head,
    eyebrow: EYEBROWS[frontmatter.kind],
    heading: frontmatter.title,
    description: frontmatter.description,
    meta,
    body: `          <article class="legal-document">
${body}
          </article>`,
  });
}

const INDEX_TITLE = 'Journal — Pet Clicker';
const INDEX_HEADING = 'Journal';
const INDEX_DESCRIPTION =
  'Notes on living with animals, and what the pets shared on Pet Clicker say about the people who share them.';

export function renderIndexPage(articles) {
  const url = absolute(JOURNAL_PATH);
  // An index with nothing on it is a thin page, so it is kept out of the search
  // engines' hands until it has something to list. It is still generated, which
  // is what keeps the build path exercised before the first article exists.
  const robots = articles.length > 0 ? 'index,follow' : 'noindex,follow';

  const head = `    <meta name="description" content="${escapeHtml(
    INDEX_DESCRIPTION,
  )}" />
    <meta name="robots" content="${robots}" />
    <link rel="canonical" href="${url}" />
    <meta property="og:type" content="website" />
${socialTags({
  title: INDEX_HEADING,
  description: INDEX_DESCRIPTION,
  url,
  image: DEFAULT_IMAGE,
})}`;

  const body =
    articles.length === 0
      ? `          <div class="legal-document">
<p>The first entry is still being written. Come back soon.</p>
          </div>`
      : `          <ul class="flex flex-col gap-10">
${articles
  .map(
    (article) => `            <li>
              <p class="mb-2 text-sm font-bold uppercase tracking-[0.18em] text-accent-ink">
                ${escapeHtml(EYEBROWS[article.frontmatter.kind])}
              </p>
              <h2 class="text-2xl font-black tracking-tight text-ink">
                <a class="hover:text-accent-ink" href="${articleUrl(
                  article.slug,
                )}">${escapeHtml(article.frontmatter.title)}</a>
              </h2>
              <p class="mt-3 text-base leading-7 text-ink-muted">
                ${escapeHtml(article.frontmatter.description)}
              </p>
              <p class="mt-3 text-sm text-ink-subtle">
                <time datetime="${article.frontmatter.date}">${escapeHtml(
                  readableDate(article.frontmatter.date),
                )}</time>
              </p>
            </li>`,
  )
  .join('\n')}
          </ul>`;

  return page({
    title: INDEX_TITLE,
    head,
    eyebrow: 'Pet Clicker',
    heading: INDEX_HEADING,
    description: INDEX_DESCRIPTION,
    meta: '',
    body,
  });
}

export function renderSitemap(articles) {
  const entries = STANDING_URLS.map((path) => ({loc: absolute(path)}));
  if (articles.length > 0) {
    entries.push({
      loc: absolute(JOURNAL_PATH),
      lastmod: lastModified(articles[0]),
    });
    for (const article of articles) {
      entries.push({
        loc: absolute(articleUrl(article.slug)),
        lastmod: lastModified(article),
      });
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map(
    (entry) => `  <url>
    <loc>${entry.loc}</loc>${
      entry.lastmod ? `\n    <lastmod>${entry.lastmod}</lastmod>` : ''
    }
  </url>`,
  )
  .join('\n')}
</urlset>
`;
}

export function renderFeed(articles) {
  const updated =
    articles.length > 0
      ? `${lastModified(articles[0])}T00:00:00Z`
      : '1970-01-01T00:00:00Z';

  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Pet Clicker Journal</title>
  <subtitle>${escapeHtml(INDEX_DESCRIPTION)}</subtitle>
  <link href="${absolute('/journal/feed.xml')}" rel="self" />
  <link href="${absolute(JOURNAL_PATH)}" />
  <id>${absolute(JOURNAL_PATH)}</id>
  <updated>${updated}</updated>
  <author>
    <name>${AUTHOR_NAME}</name>
    <uri>${AUTHOR_URL}</uri>
  </author>
${articles
  .map(
    (article) => `  <entry>
    <title>${escapeHtml(article.frontmatter.title)}</title>
    <link href="${absolute(articleUrl(article.slug))}" />
    <id>${absolute(articleUrl(article.slug))}</id>
    <published>${article.frontmatter.date}T00:00:00Z</published>
    <updated>${lastModified(article)}T00:00:00Z</updated>
    <summary>${escapeHtml(article.frontmatter.description)}</summary>
  </entry>`,
  )
  .join('\n')}
</feed>
`;
}

/**
 * Newest first, and a tie between two articles dated the same day is broken by
 * slug so the generated files never depend on the order the directory happened
 * to be read in.
 */
export function sortArticles(articles) {
  return [...articles].sort((left, right) => {
    if (left.frontmatter.date !== right.frontmatter.date) {
      return left.frontmatter.date < right.frontmatter.date ? 1 : -1;
    }
    return left.slug < right.slug ? -1 : 1;
  });
}
