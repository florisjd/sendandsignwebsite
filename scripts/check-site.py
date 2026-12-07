#!/usr/bin/env python3
"""Send and Sign site guard. Run before every commit (the git pre-commit hook does this).

Fails (exit 1) if any rule in AGENTS.md has been broken, for example by a tool that
regenerated docs/ from an old template. Usage:  python scripts/check-site.py
"""
import os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SKIP_DIRS = {'.git', '.claude', 'node_modules'}
# Files that legitimately mention the forbidden strings (the rules themselves).
SKIP_FILES = {'AGENTS.md', 'CLAUDE.md', os.path.join('scripts', 'check-site.py')}
TEXT_EXT = ('.html', '.htm', '.css', '.js', '.json', '.txt', '.md', '.xml', '.svg',
            '.vtt', '.php', '.webmanifest', '.py', '.htaccess')

problems = []

def fail(path, msg):
    problems.append(f'{os.path.relpath(path, ROOT)}: {msg}')

def read(rel):
    p = os.path.join(ROOT, rel)
    try:
        return open(p, encoding='utf-8', newline='').read()
    except FileNotFoundError:
        fail(p, 'file is missing')
        return ''

files = []
for dp, dns, fns in os.walk(ROOT):
    dns[:] = [d for d in dns if d not in SKIP_DIRS]
    for fn in fns:
        p = os.path.join(dp, fn)
        rel = os.path.relpath(p, ROOT)
        if rel in SKIP_FILES or not (fn.lower().endswith(TEXT_EXT) or fn == '.htaccess'):
            continue
        files.append((p, rel))

BRAND = re.compile(r'Send\s*(?:&amp;|&|&#38;|\u0026)\s*Sign|send &amp; sign', re.I)
OLD_DOMAIN = re.compile(r'(?<![@\w.-])((?:[a-z0-9-]+\.)*)sendandsign\.online', re.I)
OLD_EMAIL_OK = re.compile(r'@sendandsign\.online', re.I)

for p, rel in files:
    try:
        s = open(p, encoding='utf-8', newline='').read()
    except Exception:
        continue
    if BRAND.search(s):
        fail(p, 'uses "Send & Sign"; the brand is written "Send and Sign"')
    if re.search(r'zoho', s, re.I):
        fail(p, 'mentions Zoho (removed on purpose)')
    # old domain: allowed only in email addresses and in the .htaccess redirect rule
    if rel != '.htaccess':
        for m in OLD_DOMAIN.finditer(s):
            fail(p, f'mentions old domain "{m.group(0)}"; use sendandsign.com.au')
            break
    if rel == os.path.join('docs', 'index.html') and '#/docs' in s:
        fail(p, 'uses old hash-style #/docs links; docs use clean /docs/... URLs')

# Every public page must declare the new-domain canonical.
for p, rel in files:
    if rel.endswith('.html') and not rel.startswith(('docs' + os.sep + 'verticals', 'docs' + os.sep + 'tools')):
        s = open(p, encoding='utf-8', newline='').read()
        if '<html' in s and '<link rel="canonical"' in s:
            m = re.search(r'<link rel="canonical" href="([^"]+)"', s)
            if not m or not m.group(1).startswith('https://sendandsign.com.au'):
                fail(p, 'canonical tag is not on https://sendandsign.com.au')

# Docs shell must keep analytics, canonical, clean URLs and cache-busted assets.
d = read(os.path.join('docs', 'index.html'))
for needle, why in [
    ('/js/gtm.min.js', 'Google Tag Manager loader is missing'),
    ('/js/analytics.min.js', 'Google Analytics config is missing'),
    ('<link rel="canonical" href="https://sendandsign.com.au/docs"', 'canonical tag is missing or wrong'),
    ('href="/docs"', 'brand link must be the clean /docs URL'),
    ('/docs/styles.css?v=', 'styles.css needs a ?v= cache-busting version'),
    ('/docs/docs-index.js?v=', 'docs-index.js needs a ?v= cache-busting version'),
    ('/docs/docs-app.js?v=', 'docs-app.js needs a ?v= cache-busting version'),
]:
    if needle not in d:
        fail(os.path.join(ROOT, 'docs', 'index.html'), why)
if re.search(r'href="\./|src="\./', d):
    fail(os.path.join(ROOT, 'docs', 'index.html'), 'uses relative ./ paths; docs use absolute /docs/... paths')

app = read(os.path.join('docs', 'docs-app.js'))
if 'pushState' not in app:
    fail(os.path.join(ROOT, 'docs', 'docs-app.js'), 'clean-URL routing (history.pushState) is missing')

css = read(os.path.join('docs', 'styles.css'))
if '@media (max-width: 560px)' not in css:
    fail(os.path.join(ROOT, 'docs', 'styles.css'), 'mobile layout fix (max-width: 560px block) is missing')

# Facts that must stay in the docs.
for rel in (os.path.join('docs', 'docs-data.js'), os.path.join('docs', 'llms-full.txt')):
    if 'Reminders, link expiry' not in read(rel):
        fail(os.path.join(ROOT, rel), 'plan matrix row "Reminders, link expiry & DD/MM/YYYY" is missing')

# Legal pages must not carry placeholders.
for rel in ('privacy.html', 'terms.html'):
    s = read(rel)
    if 'class="todo"' in s or re.search(r'\[(LEGAL ENTITY NAME|ABN|BUSINESS ADDRESS|DATE|PERIOD)\]', s):
        fail(os.path.join(ROOT, rel), 'still has a placeholder')

# Redirect rules the domain move depends on.
ht = read('.htaccess')
if not re.search(r'sendandsign\\.online.*\n\s*RewriteRule \^\(\.\*\)\$ https://sendandsign\.com\.au/\$1 \[R=301', ht):
    fail(os.path.join(ROOT, '.htaccess'), 'the 301 redirect from sendandsign.online to sendandsign.com.au is missing')
if 'RewriteRule ^docs$ docs/index.html' not in ht:
    fail(os.path.join(ROOT, '.htaccess'), 'the /docs (no trailing slash) rule is missing')

# ---------------------------------------------------------------------------------------------
# Content checks: links, images, titles, headings, registry. These keep edits by any tool honest.
# ---------------------------------------------------------------------------------------------
import datetime, glob, html as _html, json

PAGES = [p.replace(os.sep, '/') for pat in ('*.html', 'blog/*.html') for p in sorted(glob.glob(os.path.join(ROOT, pat)))]
PAGES = [os.path.relpath(p, ROOT).replace(os.sep, '/') for p in PAGES] + ['docs/index.html']
PAGE_SRC = {p: open(os.path.join(ROOT, p), encoding='utf-8', newline='').read() for p in PAGES}
_ids = {}


def ids_of(rel):
    if rel not in _ids:
        s = PAGE_SRC.get(rel)
        if s is None:
            s = open(os.path.join(ROOT, rel), encoding='utf-8', errors='ignore').read()
        _ids[rel] = set(re.findall(r'\sid="([^"]+)"', s))
    return _ids[rel]


def page_for_url(path):
    """Map a clean URL path (as .htaccess serves it) to a file on disk, or None."""
    path = path.split('?')[0].split('#')[0]
    if path in ('', '/'):
        return 'index.html'
    p = path.lstrip('/')
    if p == 'docs' or p.startswith('docs/'):
        # the docs app (SPA) answers every /docs/... route; real files there are checked as files
        return p if os.path.isfile(os.path.join(ROOT, p)) else 'docs/index.html'
    if p.endswith('/') and os.path.isfile(os.path.join(ROOT, p, 'index.html')):
        return p + 'index.html'
    if os.path.isfile(os.path.join(ROOT, p)):
        return p
    if os.path.isfile(os.path.join(ROOT, p + '.html')):
        return p + '.html'
    return None


ATTR_RE = re.compile(r'\b(href|src|srcset|poster|imagesrcset)="([^"]*)"')
LDJSON_RE = re.compile(r'<script\b[^>]*type="application/ld\+json"[^>]*>.*?</script>', re.S)
for rel, s in PAGE_SRC.items():
    path = os.path.join(ROOT, rel)
    for m in ATTR_RE.finditer(LDJSON_RE.sub('', s)):
        attr, val = m.group(1), _html.unescape(m.group(2))
        vals = [x.strip().split(' ')[0] for x in val.split(',')] if 'srcset' in attr else [val]
        for v in vals:
            if not v or re.match(r'(https?:)?//|mailto:|tel:|javascript:|data:|\{', v):
                continue
            if v.startswith('#'):
                if v != '#' and not rel.startswith('docs/') and v[1:] not in ids_of(rel):
                    fail(path, f'link {v} points at an id that is not on the page')
                continue
            base, _, frag = v.partition('#')
            base = base.split('?')[0]
            if base.startswith('/'):
                target = page_for_url(base)
            else:
                t = os.path.normpath(os.path.join(os.path.dirname(rel), base)).replace(os.sep, '/')
                target = t if os.path.exists(os.path.join(ROOT, t)) else None
            if target is None or not os.path.exists(os.path.join(ROOT, target)):
                fail(path, f'{attr}="{v}" does not exist (broken link or missing file)')
            elif frag and target.endswith('.html') and not target.startswith('docs/') and frag not in ids_of(target):
                fail(path, f'link {v} points at an id that is not on {target}')

# Every <img> needs an alt attribute (use alt="" for purely decorative images); one <h1> per page.
for rel, s in PAGE_SRC.items():
    for m in re.finditer(r'<img\b[^>]*>', s):
        if not re.search(r'\salt=', m.group(0)):
            fail(os.path.join(ROOT, rel), f'<img> without alt attribute: {m.group(0)[:80]}')
    n_h1 = len(re.findall(r'<h1\b', s))
    if rel != 'docs/index.html' and n_h1 != 1:
        fail(os.path.join(ROOT, rel), f'needs exactly one <h1> (found {n_h1})')

# Page registry sanity: title/description lengths, duplicates, lastmod, nav state.
_reg = json.load(open(os.path.join(ROOT, 'scripts', 'pages.json'), encoding='utf-8'))
_seen_t, _seen_d = {}, {}
_today = datetime.date.today().isoformat()
for e in _reg['pages']:
    where = os.path.join(ROOT, 'scripts', 'pages.json')
    if e.get('lastmod') and not re.match(r'\d{4}-\d{2}-\d{2}$', e['lastmod']):
        fail(where, f"{e['path']}: lastmod \"{e['lastmod']}\" must be YYYY-MM-DD")
    elif e.get('lastmod') and e['lastmod'] > _today:
        fail(where, f"{e['path']}: lastmod {e['lastmod']} is in the future")
    if e.get('sitemapOnly'):
        continue
    t, d = e['title'], e['description']
    if not 20 <= len(t) <= 65:
        fail(where, f"{e['path']}: title is {len(t)} characters (keep it 20-65 so it is not cut off in search results)")
    if not 70 <= len(d) <= 165:
        fail(where, f"{e['path']}: description is {len(d)} characters (keep it 70-165)")
    if t in _seen_t:
        fail(where, f"{e['path']}: same title as {_seen_t[t]}")
    if d in _seen_d:
        fail(where, f"{e['path']}: same description as {_seen_d[d]}")
    _seen_t[t], _seen_d[d] = e['path'], e['path']
_build = open(os.path.join(ROOT, 'scripts', 'build-site.py'), encoding='utf-8').read()
_nav = re.search(r'NAV_STATE\s*=\s*\{(.*?)\n\}', _build, re.S)
for k in re.findall(r"'([\w./-]+\.html)'\s*:", _nav.group(1)) if _nav else []:
    if k not in PAGES:
        fail(os.path.join(ROOT, 'scripts', 'build-site.py'), f'NAV_STATE lists {k}, which is not a page')

# One universal footer: every page (docs app included) must match scripts/footer.html and
# docs/footer.css must be current. Fix with: python scripts/build-site.py
import subprocess
_r = subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'build-site.py'), '--check'],
                    capture_output=True, text=True)
if _r.returncode != 0:
    fail(os.path.join(ROOT, 'scripts', 'footer.html'),
         'footer out of sync (' + _r.stdout.strip() + ') - run: python scripts/build-site.py')

if problems:
    print('SITE CHECK FAILED:\n')
    for line in problems:
        print('  - ' + line)
    print(f'\n{len(problems)} problem(s). See AGENTS.md for the rules.')
    sys.exit(1)
print('Site check passed.')
