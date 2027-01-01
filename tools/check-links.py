#!/usr/bin/env python3
"""Check local HTML links, fragments, assets and search results without network access.

Run with python3 tools/check-links.py from a Git checkout. Include new files while
developing, but exclude ignored files that won't be available on GitHub Pages.
"""
from html.parser import HTMLParser
import json
import posixpath
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import parse_qs, unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
INDEX = "assets/search-index.json"


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.targets = set()
        self.revision_targets = set()
        self.links = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            self.targets.add(attrs["id"])
        if tag == "a" and attrs.get("name"):
            self.targets.add(attrs["name"])
        keys = ("href", "src", "poster", "action")
        if tag == "script" and (attrs.get("src") or "").endswith("/lesson-nav.js"):
            keys += ("data-course", "data-prev", "data-next")
        if tag == "option" and "data-practice" in attrs:
            keys += ("value", "data-practice")
        for key in keys:
            if attrs.get(key):
                self.links.append((self.getpos()[0], attrs[key].strip()))


def read_page(path):
    html = (ROOT / path).read_text(encoding="utf-8")
    page = Page()
    page.feed(html)
    page.close()
    # This interactive page builds one section per ALGO_DATA entry at runtime.
    if path == "Data Structures and Algorithms/AlgorithmDesign.html" and 'id="${data.id}"' in html:
        page.targets.update(re.findall(r"""(?m)^\s*id:\s*['"]([\w-]+)['"]""", html))
    # The learning page creates these sections only in the unit revision view.
    if path == "learning.html" and 'src="assets/learning-page.js"' in html:
        script = (ROOT / "assets/learning-page.js").read_text(encoding="utf-8")
        page.revision_targets.update(re.findall(r'\.id = "(practice|diagnostic)"', script))
    return page


def check(source, url, files, pages):
    parts = urlsplit(url)
    if parts.scheme or parts.netloc:
        return None
    path = unquote(parts.path)
    if path.startswith("/academic-portal/"):
        path = path[len("/academic-portal/"):] or "index.html"
        source = "index.html"
    if path:
        target = posixpath.normpath(posixpath.join(posixpath.dirname(source), path))
        if path.endswith("/") or (target not in files and target + "/index.html" in files):
            target = posixpath.normpath(target + "/index.html")
    else:
        target = source
    if target not in files:
        return f"missing file {target}"
    fragment = unquote(parts.fragment.split(":~:")[0])
    if fragment and target in pages and fragment not in pages[target].targets:
        if fragment in pages[target].revision_targets and parse_qs(parts.query).get("view") == ["revision"]:
            return None
        return f"missing anchor #{fragment} in {target}"
    return None


def main():
    paths = subprocess.check_output(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        cwd=ROOT, text=True,
    ).split("\0")
    files = {p for p in paths if p and (ROOT / p).is_file()}
    pages = {p: read_page(p) for p in sorted(files) if p.endswith(".html")}
    errors = 0
    for path, page in pages.items():
        for line, url in page.links:
            issue = check(path, url, files, pages)
            if issue:
                print(f"{path}:{line}: {url!r} — {issue}", file=sys.stderr)
                errors += 1

    # Search results use the portal root as their base, regardless of which
    # course page opened the search box.
    records = json.loads((ROOT / INDEX).read_text(encoding="utf-8"))["records"]
    for i, record in enumerate(records):
        url = record.get("url", "")
        issue = check("index.html", url, files, pages) if url else "missing URL"
        if issue:
            print(f"{INDEX} records[{i}]: {url!r} — {issue}", file=sys.stderr)
            errors += 1

    print(f"Checked {len(pages)} HTML pages and {len(records)} search results. "
          f"Found {errors} broken local references.")
    return int(errors != 0)


if __name__ == "__main__":
    sys.exit(main())
