#!/usr/bin/env python3
"""Send and Sign site guard. Run before every commit (the git pre-commit hook does this).

Fails (exit 1) if any rule in AGENTS.md has been broken, for example by a tool that
regenerated docs/ from an old template. Usage:  python scripts/check-site.py
"""
import glob, os, re, sys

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
    ('/js/gtm.js', 'Google Tag Manager loader is missing'),
    ('/js/analytics.js', 'Google Analytics config is missing'),
    ('<link rel="canonical" href="https://sendandsign.com.au/docs"', 'canonical tag is missing or wrong'),
    ('href="/docs"', 'brand link must be the clean /docs URL'),
    ('/docs/styles.css?v=', 'styles.css needs a ?v= cache-busting version'),
    ('/docs/docs-data.js?v=', 'docs-data.js needs a ?v= cache-busting version'),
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

# One universal footer: every page's <footer> must match scripts/footer.html
# (edit that file, then run: python scripts/build-footer.py).
_want = read(os.path.join('scripts', 'footer.html')).strip().replace('\r\n', '\n')
for _p in sorted(glob.glob(os.path.join(ROOT, '*.html')) + glob.glob(os.path.join(ROOT, 'blog', '*.html'))):
    _m = re.search(r'<footer\b.*?</footer>', open(_p, encoding='utf-8', newline='').read(), re.S)
    if _m and _m.group(0).replace('\r\n', '\n') != _want:
        fail(_p, 'footer differs from scripts/footer.html (run: python scripts/build-footer.py)')

if problems:
    print('SITE CHECK FAILED:\n')
    for line in problems:
        print('  - ' + line)
    print(f'\n{len(problems)} problem(s). See AGENTS.md for the rules.')
    sys.exit(1)
print('Site check passed.')
