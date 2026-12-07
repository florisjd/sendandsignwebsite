"""Split docs/docs-data.js (the authoritative, externally generated docs bundle) into
files the docs app loads on demand. Used by scripts/build-site.py; never edit the outputs.

  docs/docs-index.js        window.SENDANDSIGN_DOCS = sidebar sections + per-page metadata (no bodies)
  docs/content/<file>.json  one file per page: {html, markdown, headings}
  docs/content/search.json  the search index (loaded on the first search)

Each page's metadata carries `file` and `v` (content hash) so the app requests
/docs/content/<file>?v=<v>, which can be cached for a year.
"""
import hashlib, json, os, re

CONTENT_DIR = 'docs/content'
BODY_KEYS = ('html', 'markdown', 'headings')


def dumps(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))


def file_for(slug):
    """/docs -> home.json, /docs/admin/x -> admin__x.json"""
    rest = slug[len('/docs'):].strip('/')
    return (rest.replace('/', '__') if rest else 'home') + '.json'


def split(root):
    """Returns {relative path: text} for every generated docs file."""
    src = open(os.path.join(root, 'docs', 'docs-data.js'), encoding='utf-8', newline='').read()
    data = json.loads(src[src.index('{'):src.rindex('}') + 1])
    out = {}
    pages = []
    for p in data['pages']:
        body = {k: p[k] for k in BODY_KEYS}
        text = dumps(body) + '\n'
        name = file_for(p['slug'])
        out[f'{CONTENT_DIR}/{name}'] = text
        meta = {k: v for k, v in p.items() if k not in BODY_KEYS}
        meta['file'] = name
        meta['v'] = hashlib.md5(text.encode('utf-8')).hexdigest()[:8]
        pages.append(meta)
    search = dumps(data['searchIndex']) + '\n'
    out[f'{CONTENT_DIR}/search.json'] = search
    index = {k: v for k, v in data.items() if k not in ('pages', 'searchIndex')}
    index['pages'] = pages
    index['searchFile'] = 'search.json'
    index['searchV'] = hashlib.md5(search.encode('utf-8')).hexdigest()[:8]
    out['docs/docs-index.js'] = 'window.SENDANDSIGN_DOCS = ' + dumps(index) + ';\n'
    return out


def orphans(root, wanted):
    d = os.path.join(root, *CONTENT_DIR.split('/'))
    have = [f'{CONTENT_DIR}/{f}' for f in os.listdir(d)] if os.path.isdir(d) else []
    return [h for h in have if h not in wanted]
