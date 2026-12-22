import {describe, expect, it} from 'vitest';
import {
  escapeHtml,
  isValidSlug,
  parseFrontmatter,
  renderArticlePage,
  renderFeed,
  renderIndexPage,
  renderMarkdown,
  renderSitemap,
  sortArticles,
} from '../shared/journal.js';

const FRONTMATTER = `---
title: Reading a cat
description: What a tail actually tells you.
date: 2026-09-01
kind: essay
---
`;

function article(overrides: Record<string, unknown> = {}) {
  const {frontmatter, ...rest} = overrides;
  return {
    slug: 'reading-a-cat',
    body: '<p>Body.</p>',
    ...rest,
    frontmatter: {
      title: 'Reading a cat',
      description: 'What a tail actually tells you.',
      date: '2026-09-01',
      kind: 'essay',
      updated: null,
      image: '/og-card.png',
      ...(frontmatter as object | undefined),
    },
  };
}

describe('parseFrontmatter', () => {
  it('reads the fields and returns the body that follows', () => {
    const {frontmatter, body} = parseFrontmatter(`${FRONTMATTER}\nHello.\n`);
    expect(frontmatter).toEqual({
      title: 'Reading a cat',
      description: 'What a tail actually tells you.',
      date: '2026-09-01',
      kind: 'essay',
      updated: null,
      image: '/og-card.png',
    });
    expect(body).toBe('\nHello.\n');
  });

  it('keeps colons inside a value', () => {
    const source = FRONTMATTER.replace(
      'title: Reading a cat',
      'title: Reading a cat: the tail',
    );
    expect(parseFrontmatter(source).frontmatter.title).toBe(
      'Reading a cat: the tail',
    );
  });

  it('accepts an optional updated date and image', () => {
    const source = FRONTMATTER.replace(
      'kind: essay',
      'kind: data\nupdated: 2026-10-02\nimage: /journal/census.png',
    );
    expect(parseFrontmatter(source).frontmatter).toMatchObject({
      kind: 'data',
      updated: '2026-10-02',
      image: '/journal/census.png',
    });
  });

  it.each([
    ['no opening fence', 'title: x\n', /must open with a --- frontmatter fence/u],
    ['an unclosed fence', '---\ntitle: x\n', /never closed/u],
    [
      'a missing field',
      '---\ntitle: x\ndescription: y\ndate: 2026-09-01\n---\n',
      /missing "kind"/u,
    ],
    [
      'a malformed date',
      '---\ntitle: x\ndescription: y\ndate: Sept 1\nkind: essay\n---\n',
      /date must be YYYY-MM-DD/u,
    ],
    [
      'an unknown kind',
      '---\ntitle: x\ndescription: y\ndate: 2026-09-01\nkind: poem\n---\n',
      /kind must be one of/u,
    ],
    [
      'a line that is not key: value',
      '---\ntitle: x\nnonsense\n---\n',
      /is not "key: value"/u,
    ],
    [
      'a repeated key',
      '---\ntitle: x\ntitle: y\n---\n',
      /repeats the key "title"/u,
    ],
  ])('rejects %s', (_label, source, message) => {
    expect(() => parseFrontmatter(source, 'post.md')).toThrow(message);
  });

  it('names the file it could not read', () => {
    expect(() => parseFrontmatter('nope', 'october.md')).toThrow(/^october\.md:/u);
  });
});

describe('renderMarkdown', () => {
  it('joins wrapped lines into one paragraph', () => {
    expect(renderMarkdown('One line\nand its wrap.\n')).toBe(
      '<p>One line and its wrap.</p>',
    );
  });

  it('renders headings, rules, and both kinds of list', () => {
    const html = renderMarkdown(
      '## Two\n\n### Three\n\n---\n\n- first\n- second\n\n1. one\n2. two\n',
    );
    expect(html).toContain('<h2>Two</h2>');
    expect(html).toContain('<h3>Three</h3>');
    expect(html).toContain('<hr />');
    expect(html).toContain('<ul><li>first</li><li>second</li></ul>');
    expect(html).toContain('<ol><li>one</li><li>two</li></ol>');
  });

  it('renders inline emphasis, links, and images', () => {
    const html = renderMarkdown(
      'A **bold** and *soft* [link](/about/) and ![a cat](/cat.webp).\n',
    );
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<em>soft</em>');
    expect(html).toContain('<a href="/about/">link</a>');
    expect(html).toContain('<img src="/cat.webp" alt="a cat"');
  });

  it('renders blockquotes and fenced code', () => {
    const html = renderMarkdown('> quoted\n> across lines\n\n```\ncode();\n```\n');
    expect(html).toContain('<blockquote><p>quoted across lines</p></blockquote>');
    expect(html).toContain('<pre><code>code();</code></pre>');
  });

  it('escapes markup in prose', () => {
    expect(renderMarkdown('A <b>tag</b> & an "aside".\n')).toBe(
      '<p>A &lt;b&gt;tag&lt;/b&gt; &amp; an &quot;aside&quot;.</p>',
    );
  });

  it('escapes markup inside a code fence', () => {
    expect(renderMarkdown('```\n<b>hi</b>\n```\n')).toContain(
      '<pre><code>&lt;b&gt;hi&lt;/b&gt;</code></pre>',
    );
  });

  // The code-span placeholder used to be delimited by spaces, which turned any
  // bare number in ordinary prose into an undefined code span.
  it('leaves numbers in prose alone while extracting code spans', () => {
    const html = renderMarkdown('In 2026 the `pets` table held 3 rows.\n');
    expect(html).toBe('<p>In 2026 the <code>pets</code> table held 3 rows.</p>');
  });

  it('does not read emphasis or links inside a code span', () => {
    expect(renderMarkdown('Use `**not bold**` here.\n')).toBe(
      '<p>Use <code>**not bold**</code> here.</p>',
    );
  });

  it('passes a raw HTML block through untouched', () => {
    const html = renderMarkdown('<figure>\n<svg viewBox="0 0 1 1"></svg>\n</figure>\n');
    expect(html).toBe('<figure>\n<svg viewBox="0 0 1 1"></svg>\n</figure>');
  });

  it('rejects a raw block carrying a script', () => {
    expect(() =>
      renderMarkdown('<div>\n<script>alert(1)</script>\n</div>\n', 'post.md'),
    ).toThrow(/may not contain <script>/u);
  });

  it('rejects a raw block carrying an inline event handler', () => {
    expect(() =>
      renderMarkdown('<div onclick="steal()">\n</div>\n', 'post.md'),
    ).toThrow(/inline event handlers/u);
  });

  it('rejects an unclosed code fence', () => {
    expect(() => renderMarkdown('```\ncode();\n', 'post.md')).toThrow(
      /never closed/u,
    );
  });
});

describe('isValidSlug', () => {
  it.each(['reading-a-cat', 'census-2026-09', 'a'])('accepts %s', (slug) => {
    expect(isValidSlug(slug)).toBe(true);
  });

  it.each(['Reading', 'two--hyphens', '-leading', 'trailing-', 'with space', ''])(
    'rejects %s',
    (slug) => {
      expect(isValidSlug(slug)).toBe(false);
    },
  );
});

describe('renderArticlePage', () => {
  it('puts the body text in the served HTML', () => {
    const html = renderArticlePage(
      article({body: renderMarkdown('The tail is the tell.\n')}),
    );
    expect(html).toContain('<p>The tail is the tell.</p>');
  });

  it('carries the canonical, robots, and structured data an article needs', () => {
    const html = renderArticlePage(article());
    expect(html).toContain(
      'rel="canonical" href="https://petclicker.app/journal/reading-a-cat/"',
    );
    expect(html).toContain('name="robots" content="index,follow,max-image-preview:large"');
    expect(html).toContain('"@type": "BlogPosting"');
    expect(html).toContain('"datePublished": "2026-09-01"');
    expect(html).toContain('"dateModified": "2026-09-01"');
    expect(html).toContain('href="/journal/feed.xml"');
  });

  // A title carrying `</script>` would otherwise close the JSON-LD block and
  // spill the rest of it into the document as markup.
  it('keeps markup inert inside the structured data', () => {
    const html = renderArticlePage(
      article({frontmatter: {title: 'Cats </script> dogs'}}),
    );
    expect(html).not.toContain('Cats </script> dogs');
    expect(html).toContain('\\u003c/script\\u003e');
    const scriptEnds = html.match(/<\/script>/gu) ?? [];
    expect(scriptEnds).toHaveLength(3);
  });

  it('reports an update separately from publication', () => {
    const html = renderArticlePage(
      article({frontmatter: {updated: '2026-10-02'}}),
    );
    expect(html).toContain('"dateModified": "2026-10-02"');
    expect(html).toContain('Updated October 2, 2026');
  });

  it('loads only the pre-paint theme boot script and shared module entry', () => {
    const html = renderArticlePage(article());
    const scripts = html.match(/<script/gu) ?? [];
    // Pre-paint theme bootstrap, JSON-LD metadata block, and the module entry.
    expect(scripts).toHaveLength(3);
    expect(html).toContain('<script src="/theme-init.js"></script>');
    expect(html).toContain('<script type="module" src="/src/journal/journal.ts">');
  });

  it('escapes a title that contains markup', () => {
    const html = renderArticlePage(
      article({frontmatter: {title: 'Cats & <dogs>'}}),
    );
    expect(html).toContain('<title>Cats &amp; &lt;dogs&gt; — Pet Clicker</title>');
    expect(html).not.toContain('<dogs>');
  });

  it('labels a data report differently from an essay', () => {
    expect(renderArticlePage(article({frontmatter: {kind: 'data'}}))).toContain(
      'From our data',
    );
  });
});

describe('renderIndexPage', () => {
  it('stays out of the search index while it has nothing to list', () => {
    const html = renderIndexPage([]);
    expect(html).toContain('name="robots" content="noindex,follow"');
    expect(html).toContain('still being written');
  });

  it('becomes indexable once an article exists', () => {
    const html = renderIndexPage([article()]);
    expect(html).toContain('name="robots" content="index,follow"');
    expect(html).toContain('href="/journal/reading-a-cat/"');
    expect(html).toContain('Reading a cat');
  });
});

describe('sortArticles', () => {
  it('orders newest first and breaks ties by slug', () => {
    const older = article({slug: 'older', frontmatter: {date: '2026-08-01'}});
    const sameDayB = article({slug: 'b', frontmatter: {date: '2026-09-01'}});
    const sameDayA = article({slug: 'a', frontmatter: {date: '2026-09-01'}});
    expect(
      sortArticles([older, sameDayB, sameDayA]).map((entry) => entry.slug),
    ).toEqual(['a', 'b', 'older']);
  });
});

describe('renderSitemap', () => {
  it('lists only the standing pages while nothing is published', () => {
    const xml = renderSitemap([]);
    expect(xml).toContain('<loc>https://petclicker.app/</loc>');
    expect(xml).toContain('<loc>https://petclicker.app/about/</loc>');
    expect(xml).not.toContain('/journal/');
  });

  it('adds the journal and its articles once one exists', () => {
    const xml = renderSitemap([article({frontmatter: {updated: '2026-10-02'}})]);
    expect(xml).toContain('<loc>https://petclicker.app/journal/</loc>');
    expect(xml).toContain(
      '<loc>https://petclicker.app/journal/reading-a-cat/</loc>',
    );
    expect(xml).toContain('<lastmod>2026-10-02</lastmod>');
  });
});

describe('renderFeed', () => {
  it('is valid and empty before anything is published', () => {
    const xml = renderFeed([]);
    expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
    expect(xml).not.toContain('<entry>');
  });

  it('carries one entry per article and escapes their titles', () => {
    const xml = renderFeed([article({frontmatter: {title: 'Cats & dogs'}})]);
    expect(xml).toContain('<title>Cats &amp; dogs</title>');
    expect(xml).toContain(
      '<id>https://petclicker.app/journal/reading-a-cat/</id>',
    );
    expect(xml).toContain('<published>2026-09-01T00:00:00Z</published>');
  });
});

describe('escapeHtml', () => {
  it('covers every character that could break out of an attribute', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });
});
