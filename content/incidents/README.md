# Incidents

One markdown file per incident. The home page's "Incidents" section is baked from these files.

## Add the next incident

1. Copy `01-argo-cd-deleted-production.md` to `02-<short-slug>.md` (files show in filename order).
2. Edit the front matter: `title`, `employer`, `period`, `tags` (comma separated) and `summary` (one or two sentences).
3. Write the body below the second `---`. Supported: `## Heading`, paragraphs, `- ` and `1. ` lists, fenced code blocks, `**bold**` and `\`code\``. No images.
4. Run `make incidents`, then add one line to `tour/manifest.json` under `/` inventory: `"details details#incident-<slug>": "disclosure.spec.mjs"` (the tour gate fails until you do).
5. Run `make check` and `make tour-gate`.

The incident's link is `/#incident-<slug>` (the filename without the number prefix and `.md`); opening that link expands it.
