"""Page registry: scripts/pages.json is the single source for every page's metadata.

Used by scripts/build-site.py to generate, never by hand:
  - the meta block of each page's <head> (charset ... up to the first stylesheet link)
  - sitemap.xml
  - the page lists in llms.txt (template: scripts/llms.template.txt)

Per-page JSON-LD, scripts and the body stay hand-written in the page.
Registry fields (per page): file, path, title, description, image (absolute og:image URL), lastmod,
priority; optional: ogTitle, ogType, robots, twitterTitle/Description/Image(+Alt), imageWidth/Height/Alt,
author, published, modified, section, tags, headExtra (raw extra <head> lines), sitemapImage (true = use
`image`), sitemapOnly (listed in the sitemap but its head is not generated), lastmodFrom ("docs"),
llms {section, label, summary, n}.
"""
import json, os, re

DOCS_DATA = os.path.join('docs', 'docs-data.js')


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


def load(root):
    return json.load(open(os.path.join(root, 'scripts', 'pages.json'), encoding='utf-8'))


def generated_pages(reg):
    return [p for p in reg['pages'] if not p.get('sitemapOnly')]


def problems(root, reg):
    """Registry/page mismatches: every page file must be registered and vice versa."""
    import glob
    out = []
    reg_files = {p['file'] for p in generated_pages(reg)}
    disk = {os.path.relpath(f, root).replace(os.sep, '/') for pat in ('*.html', 'blog/*.html') for f in glob.glob(os.path.join(root, pat))}
    for f in sorted(disk - reg_files):
        out.append(f'{f}: page is not in scripts/pages.json')
    for f in sorted(reg_files - disk):
        out.append(f'{f}: listed in scripts/pages.json but the file does not exist')
    seen = set()
    for p in reg['pages']:
        if p['path'] in seen:
            out.append(f"{p['path']}: duplicate path in scripts/pages.json")
        seen.add(p['path'])
    return out


def head_block(p, reg, nl):
    """The generated part of <head>: from <meta charset> up to (not including) the first stylesheet."""
    d, site = reg['defaults'], reg['site']
    url = site + p['path']
    og_title = p.get('ogTitle', p['title'])
    tw_title = p.get('twitterTitle', og_title)
    tw_desc = p.get('twitterDescription', p['description'])
    tw_img = p.get('twitterImage', p['image'])
    tw_alt = p.get('twitterImageAlt', p.get('imageAlt'))
    m = lambda k, v, attr='name': f'<meta {attr}="{k}" content="{esc(v)}">'
    L = ['<meta charset="utf-8">',
         '<meta name="viewport" content="width=device-width, initial-scale=1">',
         f"<title>{esc(p['title'])}</title>",
         m('description', p['description'])]
    if p.get('author'):
        L.append(m('author', p['author']))
    L.append(m('robots', p.get('robots', d['robots'])))
    L.append(f'<link rel="canonical" href="{url}">')
    if p['file'].startswith('blog/'):
        L.append(f'<link rel="alternate" type="application/rss+xml" title="{esc(d["siteName"])} Blog" href="{site}/blog/feed.xml">')
    L += [m('og:type', p.get('ogType', 'website'), 'property'),
          m('og:locale', d['locale'], 'property'),
          m('og:site_name', d['siteName'], 'property'),
          m('og:title', og_title, 'property'),
          m('og:description', p['description'], 'property'),
          m('og:url', url, 'property'),
          m('og:image', p['image'], 'property')]
    for k, f in (('og:image:width', 'imageWidth'), ('og:image:height', 'imageHeight'), ('og:image:alt', 'imageAlt')):
        if p.get(f):
            L.append(m(k, p[f], 'property'))
    for k, f in (('article:published_time', 'published'), ('article:modified_time', 'modified'), ('article:section', 'section')):
        if p.get(f):
            L.append(m(k, p[f], 'property'))
    for t in p.get('tags', []):
        L.append(m('article:tag', t, 'property'))
    L += [m('twitter:card', 'summary_large_image'), m('twitter:title', tw_title),
          m('twitter:description', tw_desc), m('twitter:image', tw_img)]
    if tw_alt:
        L.append(m('twitter:image:alt', tw_alt))
    L += [m('theme-color', d['themeColor']),
          '<link rel="icon" href="/assets/favicon-16.png" type="image/png" sizes="16x16">',
          '<link rel="icon" href="/assets/favicon-32.png" type="image/png" sizes="32x32">',
          '<link rel="icon" href="/assets/favicon-48.png" type="image/png" sizes="48x48">',
          '<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png" sizes="180x180">',
          '<link rel="manifest" href="/site.webmanifest">']
    L += p.get('headExtra', [])
    L += ['<link rel="preconnect" href="https://www.googletagmanager.com">',
          '<link rel="preconnect" href="https://www.google-analytics.com">']
    return ''.join('  ' + x + nl for x in L)


HEAD_RE = re.compile(r'[ \t]*<meta charset="utf-8">.*?(?=^[ \t]*<link rel="stylesheet")', re.S | re.M)


def apply_head(html, p, reg, nl):
    m = HEAD_RE.search(html)
    if not m:
        return html
    return html[:m.start()] + head_block(p, reg, nl) + html[m.end():]


def docs_lastmod(root):
    s = open(os.path.join(root, DOCS_DATA), encoding='utf-8', newline='').read()
    return re.search(r'"generatedUtc":"(\d{4}-\d{2}-\d{2})', s).group(1)


def sitemap(root, reg, nl):
    site = reg['site']
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">']
    for p in reg['pages']:
        lastmod = docs_lastmod(root) if p.get('lastmodFrom') == 'docs' else p['lastmod']
        img = ''
        si = p.get('sitemapImage')
        if si:
            img = f"<image:image><image:loc>{p['image'] if si is True else si}</image:loc></image:image>"
        out.append(f"  <url><loc>{site}{p['path']}</loc><lastmod>{lastmod}</lastmod><priority>{p['priority']}</priority>{img}</url>")
    out.append('</urlset>')
    return nl.join(out) + nl


def llms(template, reg, nl):
    sections = {}
    for p in reg['pages']:
        e = p.get('llms')
        if e:
            sections.setdefault(e['section'], []).append((e['n'], p, e))

    def fill(m):
        items = sorted(sections.get(m.group(1), []), key=lambda x: x[0])
        lines = []
        for _, p, e in items:
            line = f"- [{e['label']}]({reg['site']}{p['path']})"
            if e.get('summary'):
                line += f": {e['summary']}"
            lines.append(line)
        return nl.join(lines)
    return re.sub(r'\{\{section:([^}]+)\}\}', fill, template.replace('\r\n', '\n').replace('\n', nl))
