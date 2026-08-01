/**
 * Turns `content/journal/*.md` into the pages, sitemap, and feed that ship.
 *
 * The output is committed rather than produced during `vite build`, matching
 * how `worker/location-data.generated.ts` is handled. Two reasons: content
 * diffs stay reviewable, and Tailwind's automatic content detection sees the
 * generated markup because it is already on disk when the build starts.
 *
 *   node scripts/generate-journal.mjs           write the files
 *   node scripts/generate-journal.mjs --check   fail if they are out of date
 *
 * The `--check` mode runs inside `npm run verify` and guards the one hazard
 * that committed generated files invite: editing the Markdown and forgetting to
 * regenerate.
 */
import {mkdir, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  isValidSlug,
  parseFrontmatter,
  renderArticlePage,
  renderFeed,
  renderIndexPage,
  renderMarkdown,
  renderSitemap,
  sortArticles,
} from '../shared/journal.js';

const rootDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const contentDirectory = path.join(rootDirectory, 'content', 'journal');
const journalDirectory = path.join(rootDirectory, 'journal');
const publicDirectory = path.join(rootDirectory, 'public');

const checkOnly = process.argv.includes('--check');

async function readArticles() {
  let filenames = [];
  try {
    filenames = await readdir(contentDirectory);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    // No content directory yet is a valid state: the index page still renders
    // its empty form, which is what keeps the build path exercised.
    return [];
  }

  const articles = [];
  for (const filename of filenames.sort()) {
    if (!filename.endsWith('.md')) continue;
    // A leading underscore keeps a file out of the build, which is how a draft
    // sits in the repository next to the published pieces without shipping.
    if (filename.startsWith('_')) continue;
    const slug = filename.slice(0, -3);
    if (!isValidSlug(slug)) {
      throw new Error(
        `${filename}: filenames become URLs, so they must be lowercase words joined by single hyphens`,
      );
    }
    const source = await readFile(path.join(contentDirectory, filename), 'utf8');
    const {frontmatter, body} = parseFrontmatter(source, filename);
    articles.push({
      slug,
      frontmatter,
      body: renderMarkdown(body, filename),
    });
  }
  return sortArticles(articles);
}

const articles = await readArticles();

const outputs = [
  {
    path: path.join(journalDirectory, 'index.html'),
    contents: renderIndexPage(articles),
  },
  {
    path: path.join(publicDirectory, 'sitemap.xml'),
    contents: renderSitemap(articles),
  },
  // `public/journal/` and the repository's own `journal/` both land in
  // `dist/client/journal/` -- Vite copies one and builds the other. Intended:
  // the feed is a static file, the pages are build inputs.
  {
    path: path.join(publicDirectory, 'journal', 'feed.xml'),
    contents: renderFeed(articles),
  },
  ...articles.map((article) => ({
    path: path.join(journalDirectory, article.slug, 'index.html'),
    contents: renderArticlePage(article),
  })),
];

/**
 * Article directories whose Markdown is gone.
 *
 * Without this, unpublishing means deleting the source and being left with a
 * page that still builds, still answers, and is still in nobody's sitemap --
 * the worst of both states. `vite.config.ts` globs whatever is on disk, so a
 * leftover directory would keep shipping.
 */
async function orphanedDirectories() {
  const published = new Set(articles.map((entry) => entry.slug));
  let entries = [];
  try {
    entries = await readdir(journalDirectory, {withFileTypes: true});
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return [];
  }
  return entries
    .filter((entry) => entry.isDirectory() && !published.has(entry.name))
    .map((entry) => path.join(journalDirectory, entry.name));
}

const orphans = await orphanedDirectories();

if (checkOnly) {
  const stale = orphans.map((directory) =>
    path.relative(rootDirectory, directory),
  );
  for (const output of outputs) {
    let existing = null;
    try {
      existing = await readFile(output.path, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (existing !== output.contents) {
      stale.push(path.relative(rootDirectory, output.path));
    }
  }
  if (stale.length > 0) {
    console.error(
      `Journal output is out of date. Run \`npm run journal:build\` and commit:\n${stale
        .map((file) => `  ${file}`)
        .join('\n')}`,
    );
    process.exit(1);
  }
  console.log(
    `Journal output matches ${articles.length} source ${
      articles.length === 1 ? 'article' : 'articles'
    }.`,
  );
} else {
  for (const directory of orphans) {
    await rm(directory, {recursive: true, force: true});
  }
  for (const output of outputs) {
    await mkdir(path.dirname(output.path), {recursive: true});
    await writeFile(output.path, output.contents);
  }
  console.log(
    `Wrote ${outputs.length} files from ${articles.length} ${
      articles.length === 1 ? 'article' : 'articles'
    }${orphans.length > 0 ? `, removed ${orphans.length} unpublished` : ''}.`,
  );
}
