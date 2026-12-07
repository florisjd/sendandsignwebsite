#!/usr/bin/env python3
"""Build the site's shared parts. One command keeps every page consistent.

Edit a source, then run:  python scripts/build-site.py
  scripts/header.html   the universal header (state-free; "current page" is applied here)
  scripts/footer.html   the universal footer
  css/base.css (shared) + css/<page>.css bundles (see BUNDLE_PAGES) + css/blog.css
                        (edit these, never the .min.css files)
What it does, for every root page, blog page and docs/index.html:
  1. Stamps the header and footer, keeping each file's own line endings (CRLF or LF).
     The header's aria-current / is-current state comes from NAV_STATE below.
  2. Regenerates docs/footer.css from the footer rules in css/base.css (the docs app has
     its own stylesheet), and inserts the footer into docs/index.html.
  3. Regenerates every css/*.min.css, and writes each page's stylesheet <link>s: base.min.css,
     plus that page's own bundle if it has one, plus blog.min.css on blog pages.
  4. Sets every local <link ...css> / <script src=...js> to ?v=<content hash of that file>,
     so a file's version changes only when its content does. Never edit a ?v= by hand.
Add --check to only report what is out of date (scripts/check-site.py runs this).
"""
import glob, hashlib, importlib.util, os, re, shutil, subprocess, sys
sys.dont_write_bytecode = True  # keep scripts/__pycache__ out of the repo

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
PARTIAL = os.path.join(ROOT, 'scripts', 'footer.html')
HEADER_PARTIAL = os.path.join(ROOT, 'scripts', 'header.html')
MAIN_CSS = os.path.join(ROOT, 'css', 'base.css')
DOCS_CSS = os.path.join(ROOT, 'docs', 'footer.css')
DOCS_INDEX = os.path.join(ROOT, 'docs', 'index.html')
FOOTER_RE = re.compile(r'<footer\b.*?</footer>', re.S)
HEADER_RE = re.compile(r'<header\b.*?</header>', re.S)

# Exact selectors (as written in css/base.css) that make up the footer.
FOOTER_SELECTORS = {
    '.footer', '.footer-grid', '.footer h2, .footer h4', '.footer ul', '.footer a',
    '.footer a:hover', '.footer .fine', '.footer-legal', '.footer-mountains',
    '.footer-trust', '.footer-trust + .footer-legal', '.trust-badges', '.trust-badge',
    '.trust-badge:hover', '.trust-badge-icon', '.trust-badge-aplus', '.trust-badge-text',
    '.trust-badge-text strong', '.trust-badge-text span', '.trust-badge-cta',
    '.trust-badge-cta:hover', '.footer-grid > :first-child',
    '.trust-badge, .trust-badge-cta',
}
# Generic helpers the footer markup uses; emitted scoped under .footer so they cannot
# leak into the docs layout.
GENERIC_SELECTORS = {'.container', '.brand', '.brand svg', '.mt-md', '.mw-320', '.mw-340'}
# Wide rule that lists many selectors; only the footer part is needed.
EXTRA_RULES = '.footer-grid > * { min-width: 0; }'


# ---- "current page" state for the header (everything else in the header is identical) ----
# page file -> hrefs that get aria-current="page"; a page not listed here has no current link.
_VERTICALS = ['electronic-signatures-for-' + v for v in ('hr', 'sales', 'accountants', 'real-estate', 'construction', 'ndis-providers')]
NAV_STATE = {
    'features.html': ['/features'], 'branding-and-settings.html': ['/features'], 'onthego.html': ['/features'],
    'compare.html': ['/compare'], 'compliance.html': ['/compliance'], 'install.html': ['/install'],
    'pricing.html': ['/pricing'], 'security.html': ['/security'], 'signer-verification.html': ['/security'],
}
NAV_STATE.update({v + '.html': ['/' + v] for v in _VERTICALS})
# pages where the Solutions dropdown itself is marked current
SOLUTIONS_CURRENT = {v + '.html' for v in _VERTICALS} | {'solutions.html'}


def header_for(page_rel, want):
    h = want
    for href in NAV_STATE.get(page_rel, []):
        m = re.search(r'<a (data-page="[^"]*" )?href="' + re.escape(href) + r'"', h)
        if not m:
            raise SystemExit(f'scripts/header.html has no link to {href} (needed by {page_rel})')
        if m.group(1):  # data-page links carry aria-current before href
            h = h[:m.start()] + f'<a {m.group(1)}aria-current="page" href="{href}"' + h[m.end():]
        else:           # dropdown links carry it after href
            h = h[:m.start()] + f'<a href="{href}" aria-current="page"' + h[m.end():]
    if page_rel in SOLUTIONS_CURRENT:
        h = h.replace('class="nav-dd"', 'class="nav-dd is-current"', 1)
    return h


# Page-only styles live in their own file and are loaded only by that page (css/<name>.css).
BUNDLE_PAGES = {
    'index.html': 'home', 'install.html': 'install', 'security.html': 'security',
    'branding-and-settings.html': 'branding',
}
CSS_LINK_RE = re.compile(r'([ \t]*)<link rel="stylesheet" href="/?css/[\w-]+\.min\.css[^"]*">[ \t]*(?:\r?\n)?')


def stylesheet_names(page_rel):
    return ['base'] + ([BUNDLE_PAGES[page_rel]] if page_rel in BUNDLE_PAGES else []) + (['blog'] if page_rel.startswith('blog/') else [])


def apply_stylesheets(html, page_rel, nl):
    """Replace the page's css/*.min.css <link> lines with the correct set, in order."""
    found = list(CSS_LINK_RE.finditer(html))
    if not found:
        raise SystemExit(f'{page_rel}: no css/*.min.css <link> to replace')
    indent = found[0].group(1)
    block = ''.join(f'{indent}<link rel="stylesheet" href="/css/{n}.min.css">{nl}' for n in stylesheet_names(page_rel))
    first = found[0].start()
    out = CSS_LINK_RE.sub('', html)
    return out[:first] + block + out[first:]


def head_tweaks(html, nl):
    """Make the analytics loaders non-blocking and point scripts at their minified builds (idempotent).
    (The preconnect hints and all meta tags come from the page registry, scripts/pages.py.)"""
    # defer: the loaders only queue events / inject an async script, so running after parse is safe
    html = re.sub(r'<script src="(/js/(?:gtm|analytics)\.(?:min\.)?js[^"]*)"></script>', r'<script src="\1" defer></script>', html)
    # pages load the minified build of each local script (js/X.js is the source)
    html = re.sub(r'(<script\b[^>]*?\bsrc="/?js/[\w-]+)\.js(["?])', r'\1.min.js\2', html)
    return html


def load_minify():
    sys.dont_write_bytecode = True  # do not leave __pycache__ in docs/tools
    spec = importlib.util.spec_from_file_location('minify_css', os.path.join(ROOT, 'docs', 'tools', 'minify-css.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


ESBUILD = 'esbuild@0.28.2'  # pinned so the minified output is reproducible


def minify_js(source):
    """Minify one script with esbuild (via npx). Returns None if Node/esbuild is unavailable."""
    npx = shutil.which('npx')
    if not npx:
        return None
    try:
        r = subprocess.run([npx, '--yes', ESBUILD, '--minify', '--charset=utf8', '--legal-comments=none'],
                           input=source.encode('utf-8'), capture_output=True, timeout=180)
    except (OSError, subprocess.SubprocessError):
        return None
    if r.returncode != 0:
        sys.stderr.write(r.stderr.decode('utf-8', 'replace'))
        return None
    return r.stdout.decode('utf-8').replace('\r\n', '\n')


def file_hash(path):
    data = open(path, 'rb').read().replace(b'\r\n', b'\n')
    return hashlib.md5(data).hexdigest()[:8]


ASSET_RE = re.compile(r'(<link\b[^>]*?\bhref="|<script\b[^>]*?\bsrc=")([^"?#]+\.(?:css|js))(\?v=[^"]*)?(")')


def version_assets(html, page_path, pending):
    """Set ?v=<hash> on local css/js references. pending maps path -> new content for files
    generated in this run (so hashes reflect what will be written)."""
    def sub(m):
        ref = m.group(2)
        if re.match(r'(https?:)?//', ref):
            return m.group(0)
        path = os.path.normpath(os.path.join(ROOT, ref.lstrip('/')) if ref.startswith('/') else os.path.join(os.path.dirname(page_path), ref))
        if path in pending:
            v = hashlib.md5(pending[path].replace('\r\n', '\n').encode('utf-8')).hexdigest()[:8]
        elif os.path.exists(path):
            v = file_hash(path)
        else:
            return m.group(0)
        return f'{m.group(1)}{ref}?v={v}{m.group(4)}'
    return ASSET_RE.sub(sub, html)


def norm(sel):
    return re.sub(r'\s+', ' ', sel.strip())


def split_blocks(s):
    out, i = [], 0
    while i < len(s):
        j = s.find('{', i)
        if j < 0:
            break
        depth, k = 1, j + 1
        while depth and k < len(s):
            depth += (s[k] == '{') - (s[k] == '}')
            k += 1
        out.append((norm(s[i:j]), s[j + 1:k - 1].strip()))
        i = k
    return out


def scoped(sel):
    return '.footer ' + sel


def rule(sel, body):
    body = re.sub(r'\s*\n\s*', ' ', body).strip()
    return f'{sel} {{ {body} }}'


def keep(sel):
    parts = [norm(p) for p in sel.split(',')]
    if norm(sel) in FOOTER_SELECTORS:
        return norm(sel)
    if len(parts) == 1 and parts[0] in GENERIC_SELECTORS:
        return scoped(parts[0])
    return None


def build_docs_css():
    css = open(MAIN_CSS, encoding='utf-8', newline='').read().replace('\r\n', '\n')
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    rules, media, variables = [], {}, {}
    for sel, body in split_blocks(css):
        if sel == ':root':
            for m in re.finditer(r'(--[\w-]+)\s*:\s*([^;]+);', body):
                variables[m.group(1)] = m.group(2).strip()
        elif sel.startswith('@media'):
            for isel, ibody in split_blocks(body):
                k = keep(isel)
                if k is None and isel.endswith('.footer-grid > *'):
                    continue
                if k:
                    media.setdefault(sel, []).append(rule(k, ibody))
        elif not sel.startswith('@'):
            k = keep(sel)
            if k:
                rules.append(rule(k, body))
    body = '\n'.join(rules) + '\n' + EXTRA_RULES + '\n'
    for m, rs in media.items():
        body += m + ' {\n  ' + '\n  '.join(rs) + '\n}\n'
    # Custom properties the footer needs, scoped so they never touch the docs theme.
    needed, todo = [], re.findall(r'var\((--[\w-]+)', body)
    seen = set()
    while todo:
        v = todo.pop()
        if v in seen or v not in variables:
            continue
        seen.add(v)
        needed.append(v)
        todo += re.findall(r'var\((--[\w-]+)', variables[v])
    props = ' '.join(f'{v}: {variables[v]};' for v in sorted(needed))
    head = ('/* GENERATED by scripts/build-site.py from css/base.css. Do not edit by hand.\n'
            '   Footer styles for the docs app (it does not load the main site stylesheet). */\n'
            f'.footer {{ {props} box-sizing: border-box; }}\n'
            '.footer *, .footer *::before, .footer *::after { box-sizing: border-box; }\n')
    tail = '@media print { .footer { display: none !important; } }\n'
    return head + body + tail


def pages():
    out = []
    for pat in ('*.html', 'blog/*.html'):
        out += glob.glob(os.path.join(ROOT, pat))
    return sorted(out) + [DOCS_INDEX]


def write_if_changed(path, new, check, stale, label):
    old = open(path, encoding='utf-8', newline='').read() if os.path.exists(path) else None
    if old == new:
        return
    stale.append(label)
    if not check:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, 'w', encoding='utf-8', newline='').write(new)


def read_raw(rel):
    return open(os.path.join(ROOT, rel), encoding='utf-8', newline='').read()


def main():
    check = '--check' in sys.argv
    read = lambda p: open(p, encoding='utf-8', newline='').read().strip().replace('\r\n', '\n')
    want_footer, want_header = read(PARTIAL), read(HEADER_PARTIAL)
    stale, pending = [], {}

    # page registry (scripts/pages.json): every page must be registered; it drives each page's <head>
    # meta block, sitemap.xml and the page lists in llms.txt
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import pages as registry
    reg = registry.load(ROOT)
    bad = registry.problems(ROOT, reg)
    if bad:
        print('\n'.join(bad))
        return 1
    entry_for = {e['file']: e for e in registry.generated_pages(reg)}
    for out_name, build in (('sitemap.xml', lambda nl: registry.sitemap(ROOT, reg, nl)),
                            ('llms.txt', lambda nl: registry.llms(read_raw('scripts/llms.template.txt'), reg, nl))):
        target = os.path.join(ROOT, out_name)
        cur = open(target, encoding='utf-8', newline='').read() if os.path.exists(target) else ''
        pending[target] = build('\r\n' if '\r\n' in cur else '\n')

    # generated files (always LF): docs/footer.css and the minified site CSS
    pending[DOCS_CSS] = build_docs_css()
    minify = load_minify().minify
    for src in sorted(glob.glob(os.path.join(ROOT, 'css', '*.css'))):
        if src.endswith('.min.css'):
            continue
        pending[src[:-4] + '.min.css'] = minify(open(src, encoding='utf-8', newline='').read().replace('\r\n', '\n'))
    # minified scripts: js/X.js -> js/X.min.js
    js_ok = True
    for src in sorted(glob.glob(os.path.join(ROOT, 'js', '*.js'))):
        if src.endswith('.min.js'):
            continue
        dest = src[:-3] + '.min.js'
        out = minify_js(open(src, encoding='utf-8', newline='').read().replace('\r\n', '\n'))
        if out is None:
            if os.path.exists(dest):
                # no Node/esbuild here: keep the committed .min.js and use it for hashing
                pending[dest] = open(dest, encoding='utf-8', newline='').read()
                js_ok = False
                continue
            print('cannot minify', os.path.relpath(src, ROOT), '(needs Node.js with npx)'); return 1
        pending[dest] = out
    if not js_ok:
        print('warning: Node/esbuild not available; JS minification not verified' + ('' if check else ' (kept existing js/*.min.js)'))
    # docs app data: split docs/docs-data.js into an index + one JSON file per page (loaded on demand)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import docs_split
    split = docs_split.split(ROOT)
    for rel, text in split.items():
        pending[os.path.normpath(os.path.join(ROOT, *rel.split('/')))] = text
    for rel in docs_split.orphans(ROOT, split):
        stale.append(rel + ' (orphan)')
        if not check:
            os.remove(os.path.join(ROOT, *rel.split('/')))
    for path, content in pending.items():
        write_if_changed(path, content, check, stale, os.path.relpath(path, ROOT))

    for p in pages():
        rel = os.path.relpath(p, ROOT).replace(os.sep, '/')
        s = open(p, encoding='utf-8', newline='').read()
        nl = '\r\n' if '\r\n' in s else '\n'
        new = s
        # header (docs/index.html has its own top bar and is not part of the universal header)
        if p != DOCS_INDEX:
            m = HEADER_RE.search(new)
            if not m:
                print('no <header> in', rel); continue
            new = new[:m.start()] + header_for(rel, want_header).replace('\n', nl) + new[m.end():]
        # footer
        new_footer = want_footer.replace('\n', nl)
        m = FOOTER_RE.search(new)
        if m:
            new = new[:m.start()] + new_footer + new[m.end():]
        elif p == DOCS_INDEX:
            i = new.index('<div class="search-backdrop"')
            line_start = new.rfind('\n', 0, i) + 1
            new = new[:line_start] + '  ' + new_footer + nl + nl + new[line_start:]
        else:
            print('no <footer> in', rel); continue
        # docs/index.html must load docs/footer.css (the version is set below)
        if p == DOCS_INDEX and 'docs/footer.css' not in new:
            css_link = re.search(r'[ 	]*<link rel="stylesheet" href="/docs/styles\.css[^"]*" />', new)
            new = new[:css_link.end()] + nl + '  <link rel="stylesheet" href="/docs/footer.css" />' + new[css_link.end():]
        if p != DOCS_INDEX:
            new = registry.apply_head(new, entry_for[rel], reg, nl)
            new = apply_stylesheets(new, rel, nl)
        new = head_tweaks(new, nl)
        new = version_assets(new, p, pending)
        write_if_changed(p, new, check, stale, rel)

    print(('out of date: ' if check else 'updated: ') + (', '.join(stale) if stale else 'none'))
    return 1 if (check and stale) else 0


if __name__ == '__main__':
    sys.exit(main())
