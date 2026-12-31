#!/usr/bin/env python3
"""Keep the course bar on standalone lesson pages in sync with the course guides.

Apply only the marked head tags. Never regenerate the hand-authored lesson body.
"""
import argparse
from collections import defaultdict
from html import escape, unescape
import json
from pathlib import Path
import os
import re
from urllib.parse import unquote, urlsplit

from bs4 import BeautifulSoup
from catalogue import COURSES

ROOT = Path(__file__).resolve().parents[1]
MARKER = re.compile(r' *<!-- portal:lesson -->.*?<!-- /portal:lesson -->\r?\n?', re.S)
READER = re.compile(r' data-reader="[a-z-]+"')


def reader(path):
    folder = path.parts[0]
    if folder == "Research Methodology":
        if path.name.endswith("_Notes.html") or path.name == "index.html":
            return "notes"
        if path.parts[1] == "Unit I":
            return "automation"
        return "research-deck"
    return {
        "Machine Learning Foundations": "ml", "Modeling and Simulation": "notes",
        "DevOps Automation": "automation", "DevOps": "devops", "Devops Overview": "overview",
        "Object Oriented Programming": "oop", "Data Structures and Algorithms": "dsa",
    }.get(folder, "standard")


def lesson_sets():
    records = json.loads((ROOT / "assets/search-index.json").read_text(encoding="utf-8"))["records"]
    for course in COURSES:
        folder = course["dir"]
        if course["status"] == "empty" or folder == "Discrete Mathematics":
            continue  # Already uses the full portal navigation and lecture pager.
        guide = Path(folder, "index.html")
        soup = BeautifulSoup((ROOT / guide).read_text(encoding="utf-8"), "html.parser")
        order = {}
        for a in soup.select("a[href]"):
            path = Path(folder, unquote(urlsplit(a["href"]).path))
            order.setdefault(path, len(order))
        groups = defaultdict(list)
        for rec in records:
            path = Path(rec["url"])
            if path.parts[0] != folder or path.suffix != ".html" or path == guide:
                continue
            kind = rec["k"]
            if folder == "Data Structures and Algorithms":
                kind = "Topic"
            elif kind == "Page":
                kind = path.stem
            if folder == "Research Methodology" and kind == "Notes" and "n" not in rec:
                kind = "Unit notes"
            groups[kind].append((path, rec.get("n", 0)))
        for group in groups.values():
            # Match the curated order, including unit numbering that restarts.
            # Some guides render their links in JS and use global lecture numbers.
            group.sort(key=lambda pair: (order.get(pair[0], len(order)), pair[1]))
            yield course, [path for path, _ in group]
        if folder in ("Machine Learning Foundations", "Research Methodology"):
            for child in sorted((ROOT / folder).glob("*/index.html")):
                yield course, [child.relative_to(ROOT)]
        if folder == "Database Systems":
            # A legacy copy of Lab 6 remains reachable via old bookmarks.
            # Keep it out of the sequence until the real Lab 7 is available.
            legacy = Path(folder, "lab-7.html")
            if (ROOT / legacy).is_file() and not any(legacy == path for group in groups.values() for path, _ in group):
                yield course, [legacy]


def with_navigation(source, course, group, index):
    path = group[index]
    newline = "\r\n" if "\r\n" in source else "\n"
    root = "../" * (len(path.parts) - 1)
    relative = lambda p: escape(os.path.relpath(p, path.parent))
    attrs = [f'data-title="{escape(unescape(course["title"]))}"',
             f'data-course="{relative(Path(course["dir"], "index.html"))}"']
    if index:
        attrs.append(f'data-prev="{relative(group[index - 1])}"')
    if index + 1 < len(group):
        attrs.append(f'data-next="{relative(group[index + 1])}"')
    block = newline.join([
        "<!-- portal:lesson -->",
        f'<link rel="stylesheet" href="{root}assets/reading.css">',
        f'<link rel="stylesheet" href="{root}assets/lesson-nav.css">',
        f'<script defer src="{root}assets/lesson-nav.js" {" ".join(attrs)}></script>',
        f'<script defer src="{root}assets/learning-index.js"></script>',
        f'<script defer src="{root}assets/learning.js"></script>',
        "<!-- /portal:lesson -->", "",
    ])
    source = MARKER.sub("", source)
    source = re.sub(r'<html\b[^>]*>', lambda m: READER.sub('', m[0][:-1]) + f' data-reader="{reader(path)}">',
                    source, count=1, flags=re.I)
    if not re.search(r'</head\s*>', source, re.I):
        raise ValueError(f"Cannot find head in {path}")
    return re.sub(r'</head\s*>', lambda m: block + m[0], source, count=1, flags=re.I)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    count, stale = 0, []
    for course, group in lesson_sets():
        for i, rel in enumerate(group):
            path = ROOT / rel
            data = path.read_bytes()
            updated = with_navigation(data.decode(), course, group, i).encode()
            count += 1
            if data != updated:
                stale.append(str(rel))
                if not args.check:
                    path.write_bytes(updated)
    if args.check and stale:
        raise SystemExit(f"Rebuild lesson navigation with python3 tools/lesson_navigation.py ({len(stale)} stale, including {stale[0]})")
    print(f"Checked navigation on {count} standalone course pages. Updated {len(stale)}.")


if __name__ == "__main__":
    main()
