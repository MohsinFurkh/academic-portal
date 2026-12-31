#!/usr/bin/env python3
"""Build the study catalogue from public HTML resources and validated unit sheets."""
import argparse
import json
import re
from html import unescape
from pathlib import Path
from urllib.parse import unquote, urlsplit

from bs4 import BeautifulSoup
from catalogue import ASSESSMENT_FORMS, COURSES, SESSIONS
import shell

ROOT = Path(__file__).resolve().parents[1]
IDS = {
    "Discrete Mathematics": "math", "Machine Learning Foundations": "ml",
    "Devops Overview": "overview", "DevOps": "devops", "DevOps Automation": "automation",
    "Modeling and Simulation": "simulation", "Research Methodology": "research",
    "Python Programming": "python", "Object Oriented Programming": "java",
    "C Programming": "c", "Database Systems": "database", "Data Structures and Algorithms": "dsa",
}
NUMBERS = "I II III IV V VI VII VIII IX X".split()
SHEETS = ROOT / "tools/study"
BLOCK = re.compile(r'<!-- portal:study -->.*?<!-- /portal:study -->\r?\n?', re.S)


def catalogue():
    records = json.loads((ROOT / "assets/search-index.json").read_text(encoding="utf-8"))["records"]
    result = []
    for course in COURSES:
        if course["status"] == "empty":
            continue
        folder = course["dir"]
        cid = IDS[folder]
        guide = folder + "/index.html"
        soup = BeautifulSoup((ROOT / guide).read_bytes(), "html.parser", from_encoding="utf-8")
        order = {}
        for a in soup.select("a[href]"):
            url = folder + "/" + unquote(urlsplit(a["href"]).path)
            order.setdefault(url, len(order))
        groups = {}
        lookup = {}
        # The guide splits each published ML phase into its own numbered units.
        if cid == "ml":
            for unit in soup.select("li.unit"):
                for a in unit.select('.unit__files a[href$=".html"]'):
                    href = unquote(a["href"])
                    phase = "Phase A" if "PhaseA/" in href else "Phase B"
                    key = phase + " · " + unit.select_one(".unit__no").get_text(strip=True)
                    groups.setdefault(key, [])
                    lookup[folder + "/" + href] = key
        if cid == "java":
            # The five outlined units have revision material but no HTML lectures.
            for unit in soup.select("li.unit .unit__no"):
                roman = unit.get_text(strip=True)
                if roman in NUMBERS:
                    groups["Unit " + roman] = []
        for rec in records:
            path = rec["url"]
            if not path.startswith(folder + "/") or path == guide or not path.endswith(".html"):
                continue
            key = lookup[path] if cid == "ml" else rec.get("u") or "Lab"
            title = re.sub(r"^Lecture\s+\d+\s*[–—·:-]\s*", "", rec["t"], flags=re.I)
            if cid == "dsa" and path.endswith("StacksQueues.html"):
                title = "Stacks, queues and priority queues"
            item = dict(path=path, title=title, kind=rec["k"])
            if path in ASSESSMENT_FORMS:
                item["assessment"] = True
            if rec.get("n"):
                item["n"] = rec["n"]
            groups.setdefault(key, []).append(item)
        def rank(label):
            number = label.removeprefix("Unit ")
            return NUMBERS.index(number) if number in NUMBERS else len(NUMBERS)
        units = []
        for label in sorted(groups, key=rank):
            items = groups[label]
            items.sort(key=lambda i: (order.get(i["path"], len(order)), i.get("n", 0)))
            if cid == "research":
                items.sort(key=lambda i: (i.get("n", 0), i["kind"]))
            units.append(dict(label=label, items=items))
        period = next(s["period"] for s in SESSIONS if s["key"] == course["session"])
        result.append(dict(id=cid, title=unescape(course["title"]), code=course["code"], period=period,
                           guide=guide, units=units))
    return result


def validate(sheet, name):
    def require(value):
        if not value:
            raise ValueError(f"Invalid revision data for {name}")
    def strings(values, size):
        require(isinstance(values, list) and len(values) == size and
                all(isinstance(s, str) and s.strip() for s in values))
    strings([sheet.get(k) for k in ("title", "prerequisite", "outcome", "mistake")], 4)
    strings(sheet["essentials"], 3)
    strings(sheet["worked"], 2)
    strings([sheet["explain"]], 1)
    strings(sheet["hints"], 3)
    require(len(sheet["practice"]) == len(sheet["quiz"]) == 3)
    for pair in sheet["practice"]:
        strings(pair, 2)
    for question, choices, correct, explanation in sheet["quiz"]:
        strings([question, explanation], 2)
        strings(choices, 3)
        require(len(set(choices)) == 3 and type(correct) is int and 0 <= correct < 3)
    require(len({q[0] for q in sheet["quiz"]}) == 3)


def read_units(directory):
    raw = {}
    for source in sorted(directory.glob("*.json")):
        data = json.loads(source.read_text(encoding="utf-8"))
        if raw.keys() & data.keys():
            raise ValueError(f"Duplicate course in {source}")
        raw.update(data)
    return raw


def revision(courses):
    raw = read_units(SHEETS)
    coaching = read_units(ROOT / "tools/coaching")
    if raw.keys() != coaching.keys():
        raise ValueError(f"Check coaching courses: {raw.keys() ^ coaching.keys()}")
    result = {}
    for c in courses:
        folder = c["guide"].split("/")[0]
        units = raw.pop(folder, {})
        expected = {u["label"] for u in c["units"]}
        if units.keys() != expected:
            raise ValueError(f"Check revision sheets for {folder}: {units.keys() ^ expected}")
        tips = coaching[folder]
        if tips.keys() != expected:
            raise ValueError(f"Check coaching units for {folder}: {tips.keys() ^ expected}")
        earlier = set()
        for unit in c["units"]:
            label = unit["label"]
            sheet = units[label]
            if set(tips[label]) != {"explain", "hints"}:
                raise ValueError(f"Check coaching fields for {folder} {label}")
            sheet.update(tips[label])
            validate(sheet, f"{folder} {label}")
            if not isinstance(sheet["review"], list) or not set(sheet["review"]) <= earlier:
                raise ValueError(f"Unknown or circular prerequisite in {folder} {label}")
            earlier.add(label)
        result[c["id"]] = units
    if raw:
        raise ValueError(f"Unknown courses in revision sheets: {list(raw)}")
    return result


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")


def page(sheets):
    extra = shell.app_head() + "\n" + shell.learning_head(0) + """
<link rel="stylesheet" href="assets/companion.css">
<script defer src="assets/learning-page.js"></script>"""
    return shell.head("My learning", "Course roadmaps, saved lessons, notes and printable revision sheets.",
                      canonical="learning.html", extra_head=extra) + shell.masthead() + f"""
<div class="wrap learn" id="learning">
<noscript>Enable JavaScript to use local study tools. <a class="link" href="index.html#courses">Browse course guides</a></noscript>
<details id="offline" class="offline"><summary>Offline library</summary>
<p>Downloads require JavaScript and a secure connection. Your saved notes and progress stay in this browser.</p></details>
</div>
<script type="application/json" id="unit-sheets">{encode(sheets)}</script>
""" + shell.footer()


def study_files(courses):
    files = {"assets/learning-index.js": "// Generated by tools/build-learning.py\nwindow.portalCourses = [\n" +
             ",\n".join(encode(c) for c in courses) + "\n];\n"}
    items = [i for c in courses for u in c["units"] for i in u["items"]]
    paths = {i["path"] for i in items}
    if len(paths) != len(items):
        raise ValueError("Duplicate lesson URL")
    for rel in sorted(paths | {c["guide"] for c in courses}):
        path = ROOT / rel
        original = path.read_bytes().decode()
        if "<!-- portal:lesson -->" in original:
            if "assets/learning.js" not in original:
                raise ValueError(f"Rebuild lesson navigation on {rel}")
            continue
        newline = "\r\n" if "\r\n" in original else "\n"
        block = shell.learning_head(rel.count("/")).strip().replace("\n", newline)
        clean = BLOCK.sub("", original)
        if "</head>" not in clean:
            raise ValueError(f"Missing head on {rel}")
        files[rel] = clean.replace("</head>", block + newline + "</head>", 1)
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    opts = parser.parse_args()
    courses = catalogue()
    files = study_files(courses)
    files["learning.html"] = page(revision(courses))
    stale = []
    for rel, data in files.items():
        path = ROOT / rel
        if not path.exists() or path.read_bytes() != data.encode():
            stale.append(rel)
            if not opts.check:
                path.write_bytes(data.encode())
    if stale and opts.check:
        raise SystemExit(f"Run ./tools/build.sh to update study resources ({len(stale)} stale, including {stale[0]}).")
    units = [u for c in courses for u in c["units"]]
    print(f"Study tools: {len(courses)} courses, {len(units)} units, {sum(len(u['items']) for u in units)} resources. Updated {len(stale)} files.")


if __name__ == "__main__":
    main()
