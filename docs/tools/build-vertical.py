"""Build a Solutions page from a fragment, reusing the HR page's head, header and footer.

Fragment format (docs/verticals/<slug>.frag.html), sections separated by marker lines:
  @@TITLE        page <title> text (HTML-escaped)
  @@DESC         meta description
  @@OGIMAGE      absolute og:image URL
  @@JSONLD       JSON-LD body (no <script> tags)
  @@MAIN         everything inside <main id="main">...</main>

Usage: python docs/tools/build-vertical.py <slug> [<slug> ...]
Then run python scripts/build-site.py to set the nav, footer and asset versions.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
SHELL = ROOT / "electronic-signatures-for-hr.html"


def parse(frag: str):
    parts, key = {}, None
    for line in frag.splitlines(keepends=True):
        m = re.match(r"^@@([A-Z]+)\s*$", line)
        if m:
            key = m.group(1)
            parts[key] = ""
        elif key:
            parts[key] += line
    return {k: v.strip("\n") for k, v in parts.items()}


def build(slug: str):
    p = parse((ROOT / "docs" / "verticals" / f"{slug}.frag.html").read_text(encoding="utf-8"))
    html = SHELL.read_text(encoding="utf-8")
    url = f"https://sendandsign.com.au/{slug}"
    rep = lambda pat, val, s: re.sub(pat, lambda m: val, s, count=1, flags=re.S)
    html = rep(r"<title>.*?</title>", f"<title>{p['TITLE']}</title>", html)
    html = rep(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{p["DESC"]}">', html)
    html = rep(r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{p["TITLE"]}">', html)
    html = rep(r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{p["DESC"]}">', html)
    html = rep(r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{url}">', html)
    html = rep(r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{url}">', html)
    html = rep(r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{p["OGIMAGE"]}">', html)
    html = re.sub(r'(<script type="application/ld\+json">\n).*?(\n  </script>)',
               lambda m: m.group(1) + p["JSONLD"] + m.group(2), html, count=1, flags=re.S)
    html = re.sub(r'<main id="main">.*?</main>', lambda m: '<main id="main">\n\n' + p["MAIN"] + "\n</main>",
                  html, count=1, flags=re.S)
    (ROOT / f"{slug}.html").write_text(html, encoding="utf-8", newline="\n")
    print("built", slug)


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
