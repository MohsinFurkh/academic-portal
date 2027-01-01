#!/usr/bin/env python3
"""Build assets/search-index.json by crawling the site.

Index the course library, writing, and public assessment entry points.
Ignored files, administrative pages, and local quiz data are excluded.

Run after adding material:   python3 tools/build-search-index.py
"""

import argparse
import json
import os
import re
import subprocess
import sys
import unicodedata
from urllib.parse import unquote

from bs4 import BeautifulSoup

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from catalogue import COURSES
from dsa.course import LEGACY
from gen_home import ASSESSMENTS
from lesson_navigation import MARKER, READER

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "search-index.json")

COURSE_BY_DIR = {c["dir"]: c for c in COURSES}

SKIP_FILES = {
    "admin.html", "selftest.html", "test-api.html", "test-endpoints.html",
    "interactive_test.html",
    # The five superseded Unit III HTML decks, removed in favour of the four
    # PowerPoint parts. Listed here so a restore from history does not
    # silently put them back into search.
    "CSEG3060_Unit3_L01_Literature_Study_Purpose_and_Sources.html",
    "CSEG3060_Unit3_L02_Approaches_to_Literature_Studies.html",
    "CSEG3060_Unit3_L03_Conducting_and_Writing_the_Review.html",
    "CSEG3060_Unit3_L04_Attribution_Plagiarism_and_Integrity.html",
    "CSEG3060_Unit3_L05_Research_Ethics_in_Computing.html",
}

DOC_KINDS = {
    ".pdf": "PDF", ".pptx": "Slides", ".ppt": "Slides", ".docx": "Document",
    ".ipynb": "Notebook", ".xlsx": "Spreadsheet", ".sql": "SQL",
}

STOP = set("""
the and for with from that this into than then they them their there here what
which when where who whom whose why how all any are was were been being have has
had not but its it's you your our out off over under more most some such only own
same too very can will just don should now about above after again against because
before below between both during each few further once other others during per via
a an as at be by do if in is of on or so to up we vs use used using does did doing
""".split())

NOISE = re.compile(
    r"^(view|read|open|download|next|previous|back|home|menu|close|start|slide|"
    r"contents|table of contents|print|pdf|dark|light|summary|key terms|"
    r"practice questions|references|unit summary)$", re.I)


def clean(s):
    return re.sub(r"\s+", " ", (s or "")).strip()


PHASE = re.compile(r"ML-Foundations-Phase([AB])")


def unit_of(rel):
    """The course unit or phase a file sits in, if any."""
    m = PHASE.search(rel)
    if m:
        return f"Phase {m.group(1)}"
    for part in rel.split(os.sep)[1:-1]:
        if re.match(r"^(Unit|Uni)[\s\-]", part, re.I):
            return clean(part.replace("Uni-", "Unit ").replace("Unit-", "Unit "))
        if part.lower() in ("presentation slides", "python programming lab"):
            return clean(part)
    return ""


def kind_of(rel, name):
    if PHASE.search(rel) and re.match(r"^\d\d-", name):
        return "Lecture"
    low = (rel + " " + name).lower()
    ext = os.path.splitext(name)[1].lower()
    if ext in DOC_KINDS:
        if "syllabus" in low or "course_plan" in low or "delivery_plan" in low:
            return "Syllabus"
        return DOC_KINDS[ext]
    if "question_paper" in low or "question paper" in low:
        return "Question paper"
    if "quiz" in low:
        return "Quiz"
    if re.search(r"\b(lab|exp)[-_ ]?\d|viva|guidelines", low):
        return "Lab"
    if "presentation slides" in low or re.match(r"^lec-\d", name.lower()):
        return "Presentation"
    if "_notes" in low or "notes" in low:
        return "Notes"
    if re.search(r"(?:^|[/_])l\d+_|lecture", low):
        return "Lecture"
    return "Page"


# Titles carry a lot of boilerplate: the site name, the course code, a trailing
# "Interactive Presentation". Strip it so results read as topics.
TITLE_PREFIX = re.compile(
    r"^(CS[A-Z]{2}\d{4}|CSEG\d{4}|DevOps Automation|Modelling and Simulation|"
    r"Modeling and Simulation|Research Methodology)\s*[\u00b7\u2013\u2014|:-]\s*", re.I)
TITLE_UNIT = re.compile(r"^(Unit[\s\-]?[IVXLC\d]+|L\d{2})\s*[\u00b7\u2013\u2014|:-]\s*", re.I)
TITLE_SUFFIX = re.compile(
    r"\s*[\u00b7\u2013\u2014|-]\s*(Mohsin Furkh Dar|UPES|Academic Portal|"
    r"Interactive Presentation|Interactive Guide|CS[A-Z]{2}\d{4}.*|CSEG\d{4}.*|"
    r"Unit[\s\-][IVXLC\d]+( Notes)?|ML Foundations|ML Phase [AB]|"
    r"Classical ML)\s*$", re.I)
EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2190-\u21FF\u2600-\u27BF\uFE0F]+")


def tidy_title(t):
    t = EMOJI.sub("", clean(t))
    t = re.sub(r"^\d{1,2}\.\s+", "", t)      # "11. Eigenvalues..." -> "Eigenvalues..."
    for _ in range(2):
        t = TITLE_SUFFIX.sub("", t)
    t = TITLE_PREFIX.sub("", t)
    t = TITLE_UNIT.sub("", t)
    return clean(t).strip(" \u00b7-\u2013\u2014:")


def title_and_terms(path):
    """Page title plus its headings, used as search keywords.

    The <title> element is more reliable than the first heading: on a slide
    deck the first heading is whatever the opening slide happens to say.
    """
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            soup = BeautifulSoup(fh.read(), "html.parser")
    except OSError:
        return "", ""
    for t in soup(["script", "style", "nav", "footer"]):
        t.decompose()

    title = tidy_title(soup.title.string if soup.title and soup.title.string else "")
    if len(title) < 4:
        h = soup.find(["h1", "h2"])
        if h:
            title = tidy_title(h.get_text(" ", strip=True))

    # Keywords are a deduplicated word bag drawn from every heading on the
    # page, not the headings verbatim: it covers the whole document for
    # roughly the same number of bytes, and search matches term by term.
    heads = []
    for h in soup.find_all(["h1", "h2", "h3", "h4", "h5"])[:120]:
        t = EMOJI.sub("", clean(h.get_text(" ", strip=True)))
        t = re.sub(r"^\d+(\.\d+)*[.)]?\s+", "", t)
        if t and len(t) <= 110 and not NOISE.match(t):
            heads.append(t)

    drop = set(title.lower().split())
    words, seen = [], set()
    normalized = unicodedata.normalize("NFD", " ".join(heads).lower())
    normalized = "".join(c for c in normalized if not unicodedata.combining(c))
    for tok in re.findall(r"[a-z0-9][a-z0-9+#/'\u2019._-]*", normalized):
        tok = tok.strip("._-'\u2019")
        if len(tok) < 3 or tok in STOP or tok in seen or tok in drop:
            continue
        seen.add(tok)
        words.append(tok)
        if len(words) >= 90:
            break
    return title, " ".join(words)


def prettify(name):
    """A readable title from a filename, for files we cannot open."""
    stem = os.path.splitext(name)[0]
    stem = re.sub(r"^(CS[A-Z]{2}\d{4}|CSEG\d{4}|DA|MS|DevOps)[_\s]*", "", stem)
    stem = re.sub(r"^Unit\d+[_\s]*", "", stem)
    stem = re.sub(r"^L\d{2}[_\s]*", "", stem)
    # "Part1_Literature_Search_Strategies" -> "Part 1 - Literature Search..."
    stem = re.sub(r"^Part(\d+)[_\s]+", "Part \\1 — ", stem)
    stem = stem.replace("_", " ").replace("-", " ")
    return clean(stem) or name


def course_units(course):
    """Read unit membership from standard course pages with flat file layouts."""
    path = os.path.join(ROOT, course["dir"], "index.html")
    with open(path, encoding="utf-8") as fh:
        soup = BeautifulSoup(fh, "html.parser")
    units = {}
    for block in soup.select("#content .unit"):
        label = block.select_one(".unit__no")
        if not label:
            continue
        for link in block.select("a.entry__title[href]"):
            units[course["dir"] + "/" + unquote(link["href"])] = "Unit " + label.get_text(strip=True)
    return units


def lecture_number(rel, name):
    if PHASE.search(rel):
        m = re.match(r"^(\d+)-", name)
    else:
        m = re.search(r"(?:^|[_ -])(?:lecture|lec|l)[- _]?(\d+)(?=[_. -]|$)", name, re.I)
    return int(m.group(1)) if m else None


# Preserve the 15 teaching PDFs already in the public index. Do not advertise
# additional unlinked instructor notes just because they are in the checkout.
LEGACY_NOTES = {
    f"Research Methodology/Unit {unit}/Notes/CSEG3060_3 - Lecture {n} Teaching Notes.pdf"
    for unit, count in (("I", 7), ("III", 8)) for n in range(1, count + 1)
}


def library_files():
    # Fail closed if Git is unavailable. NUL delimiters preserve Unicode paths.
    paths = subprocess.check_output(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        cwd=ROOT, text=True,
    ).split("\0")
    for rel in sorted(set(paths)):
        top = rel.split("/", 1)[0]
        if top != "blog" and top not in COURSE_BY_DIR:
            continue
        if any(p.startswith(".") for p in rel.split("/")):
            continue
        name = os.path.basename(rel)
        if top == "Data Structures and Algorithms" and name in LEGACY:
            continue  # Redirects for old bookmarks only.
        if name in SKIP_FILES or (top != "blog" and name == "index.html"):
            continue
        if os.path.splitext(name)[1].lower() not in {".html", *DOC_KINDS}:
            continue
        path = os.path.join(ROOT, rel)
        if not os.path.isfile(path):
            continue
        if rel == "Database Systems/lab-7.html":
            # The existing page is a verbatim copy of Lab 6. Automatically
            # index Lab 7 when a distinct sheet replaces the duplicate.
            previous = os.path.join(ROOT, "Database Systems/lab-6.html")
            def lesson_source(filename):
                # Generated course links may differ even on identical lab sheets.
                with open(filename, encoding="utf-8") as f:
                    return READER.sub("", MARKER.sub("", f.read()), count=1)
            if os.path.isfile(previous) and lesson_source(path) == lesson_source(previous):
                continue
        if "/Notes/" in rel and name.endswith("Teaching Notes.pdf") and rel not in LEGACY_NOTES:
            continue
        yield rel


def build(check=False):
    records = []
    units = {}
    # 1. The courses themselves, ranked above their contents.
    for c in COURSES:
        if c["status"] == "empty":
            continue
        units.update(course_units(c))
        records.append({
            "t": c["title"].replace("&amp;", "&"),
            "c": c["title"].replace("&amp;", "&"),
            "u": "", "k": "Course",
            "url": c["dir"] + "/index.html",
            "x": " ".join([c["code"], c["field"].replace("&amp;", "&"), c["desc"],
                           c.get("audience", ""), c.get("aliases", "")]).strip(),
            "p": 30,
        })

    # Search only the public entry points, never admin pages or self-tests.
    aliases = {"quiz/index.html": "quiz quizzes mcq live quiz",
               "exam/index.html": "exam tests", "assignment/index.html": "assignment coursework"}
    for url, title, _, mode in ASSESSMENTS:
        records.append({"t": title, "c": "Assessments", "k": "Assessment", "u": "",
                        "url": url, "x": aliases[url] + " " + mode, "p": 20})

    for title, url, terms in [
        ("Research mentorship", "research.html#mentorship", "projects proposals templates datasets supervision literature review"),
        ("Study companion", "learning.html?view=companion", "ask lectures AI hints explanation practice prerequisites"),
        ("Offline library", "learning.html#offline", "install portal download units offline reading"),
    ]:
        records.append({"t": title, "c": "Academic Portal", "u": "", "k": "Page",
                        "url": url, "x": terms, "p": 20})

    for rel in library_files():
        name = os.path.basename(rel)
        course = COURSE_BY_DIR.get(rel.split("/")[0])
        unit = unit_of(rel) or units.get(rel, "")
        kind = kind_of(rel, name) if course else "Post"
        title, terms = "", ""
        if name.lower().endswith(".html"):
            title, terms = title_and_terms(os.path.join(ROOT, rel))
            if kind == "Page" and re.match(r"^Lecture[ -]+\d+", title, re.I):
                kind = "Lecture"
        elif rel == "Discrete Mathematics/Discrete Math.pdf":
            kind, title = "Syllabus", "Discrete Mathematical Structures syllabus"
            terms = "course outcomes 45 lectures"
        rec = {
            "t": title or prettify(name),
            "c": course["title"].replace("&amp;", "&") if course else "Writing",
            "u": unit, "k": kind, "url": rel,
            "x": terms, "p": 8 if kind in ("Notes", "Syllabus") else 0,
        }
        number = lecture_number(rel, name)
        if number is None and kind == "Lecture":
            number = lecture_number(rel, title.replace(":", " "))
        if number is not None:
            rec["n"] = number
        records.append(rec)

    for rec in records:
        course = COURSE_BY_DIR.get(rec["url"].split("/")[0])
        if not course:
            continue
        code = course.get("search_code", course["code"])
        if "syllabus_code" in course:
            rec["syllabusCode"] = course["syllabus_code"]
            rec["x"] = ("DSA " + rec["x"]).strip()
        if code:
            rec["code"] = code

    # Drop empty keyword fields to keep the file small.
    for r in records:
        if not r["x"]:
            del r["x"]
        if not r["p"]:
            del r["p"]
        if not r["u"]:
            del r["u"]

    payload = {"built": True, "count": len(records), "records": records}
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    if check:
        with open(OUT, encoding="utf-8") as fh:
            if data != fh.read():
                sys.exit("Search index is stale. Run ./tools/build.sh and include the rebuilt index.")
        print(f"Search index is current ({len(records)} records).")
        return
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(data)

    size = os.path.getsize(OUT)
    print(f"indexed {len(records)} records -> assets/search-index.json ({size/1024:.1f} KB)")

    from collections import Counter
    for k, n in Counter(r["k"] for r in records).most_common():
        print(f"    {n:4d}  {k}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify the index without writing")
    build(check=parser.parse_args().check)
