"""Apply the Solutions dropdown, mobile link, footer column and asset version bump
to every HTML page. Safe to re-run: each change checks whether it is already applied.

Usage: python docs/tools/apply-solutions-nav.py
"""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]
CSS_V = "20261203f"
JS_V = "20261201a"

# (slug, nav label, short description, footer label)
TEAMS = [
    ("electronic-signatures-for-hr", "HR &amp; people", "Contracts, offers and policies", "HR &amp; people"),
    ("electronic-signatures-for-sales", "Sales &amp; proposals", "Quotes and interactive proposals", "Sales &amp; proposals"),
]
INDUSTRIES = [
    ("electronic-signatures-for-accountants", "Accounting firms", "Engagement letters and tax declarations", "Accounting firms"),
    ("electronic-signatures-for-real-estate", "Real estate", "Agency and tenancy paperwork", "Real estate"),
    ("electronic-signatures-for-construction", "Construction &amp; architecture", "Client agreements, variations and SWMS", "Construction &amp; architecture"),
    ("electronic-signatures-for-ndis-providers", "NDIS providers", "Service agreements and consents", "NDIS providers"),
]
SOLUTION_SLUGS = {s for s, *_ in TEAMS + INDUSTRIES} | {"solutions"}


def dd_items(items, current):
    out = []
    for slug, label, desc, _ in items:
        cur = ' aria-current="page"' if slug == current else ""
        out.append(f'<li><a href="/{slug}"{cur}>{label}<small>{desc}</small></a></li>')
    return "".join(out)


def dropdown(current):
    is_cur = " is-current" if current in SOLUTION_SLUGS else ""
    return (
        f'<li class="nav-dd{is_cur}" data-nav-dd>'
        '<button class="nav-dd-toggle" type="button" aria-expanded="false" aria-controls="solutions-menu">Solutions</button>'
        '<div class="nav-dd-panel" id="solutions-menu">'
        f'<div><p class="nav-dd-head">By team</p><ul>{dd_items(TEAMS, current)}</ul></div>'
        f'<div><p class="nav-dd-head">By industry</p><ul>{dd_items(INDUSTRIES, current)}</ul></div>'
        '<a class="nav-dd-all" href="/solutions">All solutions</a>'
        "</div></li>"
    )


def footer_col(indent):
    i2 = indent + "  "
    i3 = i2 + "  "
    lines = [f"{indent}<div>", f"{i2}<h2>Solutions</h2>", f"{i2}<ul>"]
    for slug, _, _, label in TEAMS + INDUSTRIES:
        lines.append(f'{i3}<li><a href="/{slug}">{label}</a></li>')
    lines.append(f'{i3}<li><a href="/solutions">All solutions</a></li>')
    lines += [f"{i2}</ul>", f"{indent}</div>"]
    return "\n".join(lines)


def process(path: pathlib.Path):
    html = path.read_text(encoding="utf-8")
    orig = html
    current = path.stem

    # 1. Desktop nav: swap "On the go" for the Solutions dropdown (or refresh an existing one)
    html = re.sub(r'<li><a data-page="onthego"[^>]*>On the go</a></li>', lambda m: dropdown(current), html)
    html = re.sub(r'<li class="nav-dd[^"]*" data-nav-dd>.*?</div></li>', lambda m: dropdown(current), html, flags=re.S)
    if current == "onthego":
        html = html.replace('<a data-page="features" href="/features">', '<a data-page="features" aria-current="page" href="/features">')

    # 2. Mobile menu
    html = html.replace('<li><a href="/onthego">On the go</a></li>', '<li><a href="/solutions">Solutions</a></li>')

    # 3. Footer: drop the stopgap link, add (or refresh) the Solutions column before Company
    html = re.sub(r'\n\s*<li><a href="/electronic-signatures-for-hr">For HR teams</a></li>', "", html)
    html = re.sub(r'\n(\s*)<div>\s*<h2>Solutions</h2>.*?</div>', "", html, flags=re.S)
    html = re.sub(r'\n(\s*)<div>(\s*)<h2>Company</h2>',
                  lambda m: "\n" + footer_col(m.group(1)) + "\n" + m.group(1) + "<div>" + m.group(2) + "<h2>Company</h2>",
                  html, count=1)

    # 4. Cache-busting versions
    # pages link the minified stylesheet (run docs/tools/minify-css.py after editing css/styles.css)
    html = re.sub(r"styles(?:\.min)?\.css\?v=[0-9a-z]+", f"styles.min.css?v={CSS_V}", html)
    html = re.sub(r"main\.js\?v=[0-9a-z]+", f"main.js?v={JS_V}", html)

    if html != orig:
        path.write_text(html, encoding="utf-8", newline="\n")
        return True
    return False


if __name__ == "__main__":
    pages = sorted(p for p in ROOT.rglob("*.html") if ".git" not in p.parts and "docs" not in p.parts)
    for p in pages:
        print(("updated " if process(p) else "same    ") + str(p.relative_to(ROOT)))
