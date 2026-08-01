# Writing for the journal

One Markdown file here becomes one page. The filename becomes the URL, so
`reading-a-cat.md` publishes at `/journal/reading-a-cat/`; it must be lowercase
words joined by single hyphens.

A file whose name starts with `_` is skipped, which is where drafts live. This
file is one.

After adding or editing anything here, run:

```
npm run journal:build
```

and commit what it writes. `npm run verify` fails if the generated pages are out
of date, so the two can never drift apart. Deleting a file here and rebuilding
also deletes its published page.

## Frontmatter

Every article opens with a `---` fenced header. Flat `key: value` lines, no
nesting. A missing or malformed field fails the build rather than publishing a
page with a hole in it.

```markdown
---
title: How to tell a cat is done being petted
description: One sentence. It becomes the search result and the social preview.
date: 2026-09-01
kind: essay
---
```

| Field         | Required | Notes                                              |
| ------------- | -------- | -------------------------------------------------- |
| `title`       | yes      | The `<h1>`, the tab, and the social card.           |
| `description` | yes      | ~150 characters. Search engines show roughly that.  |
| `date`        | yes      | `YYYY-MM-DD`. Sorts the index, newest first.        |
| `kind`        | yes      | `essay` or `data`. Sets the label above the title.  |
| `updated`     | no       | `YYYY-MM-DD`, for a real revision after publishing. |
| `image`       | no       | Social card path. Defaults to `/og-card.png`.       |

## What the body supports

`##` and `###` headings, paragraphs, `-` and `1.` lists, `**bold**`, `*italic*`,
`` `code` ``, fenced code blocks, `> quotes`, `[links](/about/)`,
`![images](/path.webp)`, and `---` rules.

A line starting with an HTML tag hands the rest of the block through untouched,
up to the next blank line. That is for the things Markdown cannot express --
tables, and the inline SVG charts the data reports carry. It may not contain
`<script>` or inline event handlers; the production CSP would block them
silently, so the build rejects them loudly instead.

`##` is the top heading inside an article. The title is already the `<h1>`, and
a second one would break the document outline for screen readers.

## Images

Put them in `public/journal/` and reference them as `/journal/name.webp`. The
CSP admits images from this origin only, so anything hotlinked from elsewhere
will not render.
