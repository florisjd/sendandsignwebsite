"""Minify the site stylesheets: css/styles.css -> css/styles.min.css, css/blog.css -> css/blog.min.css.

Edit the unminified files, then run from the repository root:

    python docs/tools/minify-css.py

and bump the ?v= on the .min.css links (see CSS_V in apply-solutions-nav.py).

Strings and url(...) contents are copied unchanged. Comments are dropped,
whitespace runs collapse to one space, and spaces next to { } ; , > and after :
are removed. Whitespace *before* a colon is kept, because in a selector
".a :hover" and ".a:hover" mean different things.
"""
import os
import sys

FILES = [("css/styles.css", "css/styles.min.css"), ("css/blog.css", "css/blog.min.css")]
TIGHT = set("{};,>")


def minify(src: str) -> str:
    out = []
    i, n = 0, len(src)
    pending_space = False

    def emit(chunk):
        nonlocal pending_space
        if pending_space and out:
            prev = out[-1][-1]
            if prev not in TIGHT and prev != ":" and chunk[0] not in TIGHT:
                out.append(" ")
        pending_space = False
        out.append(chunk)

    while i < n:
        c = src[i]
        if c == "/" and src.startswith("/*", i):
            end = src.find("*/", i + 2)
            i = n if end == -1 else end + 2
            pending_space = True
            continue
        if c in "\"'":
            j = i + 1
            while j < n and src[j] != c:
                j += 2 if src[j] == "\\" else 1
            emit(src[i:j + 1])
            i = j + 1
            continue
        if src.startswith("url(", i) and i + 4 < n and src[i + 4] not in "\"'":
            j = src.index(")", i)
            emit(src[i:j + 1])
            i = j + 1
            continue
        if c.isspace():
            pending_space = True
            i += 1
            continue
        if c == "}" and out and out[-1] == ";":
            out.pop()
        emit(c)
        i += 1
    return "".join(out).strip() + "\n"


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else "."
    for src, dst in FILES:
        with open(os.path.join(root, src), encoding="utf-8") as f:
            text = f.read()
        mini = minify(text)
        with open(os.path.join(root, dst), "w", encoding="utf-8", newline="\n") as f:
            f.write(mini)
        print(f"{src}: {len(text.encode()):,} -> {len(mini.encode()):,} bytes")


if __name__ == "__main__":
    main()
