# Rules for working on the Send and Sign website

This repo is the static marketing site and documentation for Send and Sign (https://sendandsign.com.au), hosted on Hostinger (LiteSpeed). More than one AI tool edits it, so these rules exist to stop one tool undoing another's work.

## Before you start
1. Run `git status` and `git pull`. If there are uncommitted changes you did not make, ask the owner before touching those files.
2. Only one tool edits the site at a time.
3. Commit and push your own work when you finish a task, in small commits with clear messages, so the history shows what each tool changed.

## Before every commit
Run `python scripts/check-site.py`. The git hook in `.githooks/` runs it automatically. If it fails, fix the problem. Do not commit with `--no-verify`.

First time in a fresh clone, enable the hook: `git config core.hooksPath .githooks`

## Non-negotiable facts
- **Domain:** `sendandsign.com.au` (signing app `sign.sendandsign.com.au`, API `bridge.sendandsign.com.au`). The old `sendandsign.online` is retired and only appears in `.htaccess` (the 301 redirect) and in email addresses (`@sendandsign.online`).
- **Brand name:** "Send and Sign". Never "Send & Sign" or "Send &amp; Sign".
- **Australia only:** no US messaging. Say Australian hosting only for the Custom Implementation plan.
- **Lead with two messages:** "inside Microsoft 365" and "one flat price for your whole organisation". See `docs/messaging.md`.
- **No Zoho** anywhere.
- **Docs are authoritative** for product facts (plans, limits, versions, retention). The main site must match them.
- **Plain language** on customer pages. Keep precise technical and legal wording on security, signing bridge, DPA and compliance pages.

## The docs folder (`docs/`)
`docs/` is a single-page app: `docs/index.html` + `docs-app.js` + `docs-data.js` (page content as JSON with HTML) + `search-index.json` + `llms-full.txt`.
- **Never regenerate or overwrite `docs/index.html`, `docs/docs-app.js` or `docs/styles.css` from an old template.** They must keep: the Google Tag Manager and Analytics scripts, the canonical tag `https://sendandsign.com.au/docs`, clean `/docs/...` URLs (history.pushState), absolute `/docs/...` asset paths, and the mobile layout block `@media (max-width: 560px)`.
- If you regenerate `docs-data.js`, `search-index.json`, `llms.txt` or `llms-full.txt`, run the checker afterwards and compare with `git diff` before committing. Content generators must output the new domain and "Send and Sign".
- Plan matrix must keep the row "Reminders, link expiry & DD/MM/YYYY Australian time zones: Included" on every plan.

## Universal footer
Every page uses the same footer, including the docs app. The single source for the markup is `scripts/footer.html`; the look comes from the footer rules in `css/styles.css`. To change either, edit it, then run `python scripts/build-footer.py`. It stamps the footer into all root pages, blog pages and `docs/index.html` (keeping each file's line endings), and regenerates `docs/footer.css` (the docs app has its own stylesheet; never edit `docs/footer.css` by hand, and its `?v=` in `docs/index.html` is set by the script). Never edit a `<footer>` directly in a page: `scripts/check-site.py` fails if anything is out of sync. If a footer change touches `css/styles.css`, also run `python docs/tools/minify-css.py` and bump `?v=` as usual. To add a new footer selector to the docs build, add it to `FOOTER_SELECTORS` in `scripts/build-footer.py`.

## Caching
CSS and JS are cached for a year. When you change a CSS or JS file, change the `?v=` number where pages reference it.
- Pages use `css/styles.min.css` and `css/blog.min.css`: edit the source CSS, then run `python docs/tools/minify-css.py`.
- Docs assets are `/docs/styles.css`, `/docs/docs-data.js`, `/docs/docs-app.js` (versions are in `docs/index.html`).

## Editing tips
- Files use a mix of CRLF and LF line endings. Preserve them (in Python open files with `newline=''`).
- Privacy and terms pages must have no placeholders left (the checker enforces this).
- Server rules live in `.htaccess`: clean URLs (no `.html`), `/docs` served without a trailing slash, old domain 301 to the new one. Test redirects with `curl -I` after deploy.

## After pushing
The site deploys from `main` in roughly a minute. Check the live page and its `?v=` asset versions with `curl` before saying it is done.
