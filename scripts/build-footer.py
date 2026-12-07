#!/usr/bin/env python3
"""Stamp the one universal footer (scripts/footer.html) into every page.

Edit scripts/footer.html, then run:  python scripts/build-footer.py
Each page keeps its own line endings (CRLF or LF). scripts/check-site.py fails if any
page's <footer> differs from scripts/footer.html, so a stale footer cannot be committed.
Add --check to only report which pages are out of date.
"""
import glob, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
PARTIAL = os.path.join(ROOT, 'scripts', 'footer.html')
FOOTER_RE = re.compile(r'<footer\b.*?</footer>', re.S)

def pages():
    out = []
    for pat in ('*.html', 'blog/*.html'):
        out += glob.glob(os.path.join(ROOT, pat))
    return sorted(out)

def main():
    check = '--check' in sys.argv
    want = open(PARTIAL, encoding='utf-8', newline='').read().strip().replace('\r\n', '\n')
    stale = []
    for p in pages():
        s = open(p, encoding='utf-8', newline='').read()
        m = FOOTER_RE.search(s)
        if not m:
            print('no <footer> in', os.path.relpath(p, ROOT)); continue
        crlf = '\r\n' in m.group(0)
        new = want.replace('\n', '\r\n') if crlf else want
        if m.group(0) == new:
            continue
        stale.append(os.path.relpath(p, ROOT))
        if not check:
            open(p, 'w', encoding='utf-8', newline='').write(s[:m.start()] + new + s[m.end():])
    print(('out of date: ' if check else 'updated: ') + (', '.join(stale) if stale else 'none'))
    return 1 if (check and stale) else 0

if __name__ == '__main__':
    sys.exit(main())
