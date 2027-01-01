#!/usr/bin/env python3
"""Extract short, cited passages from public teaching pages, one file per unit.

Never execute a lesson's JavaScript or ingest form values, revealed answers,
handouts, assessment pages or unpublished files. Do not crawl linked pages.
"""
import argparse
import json
from pathlib import Path
import re
from urllib.parse import quote

from bs4 import BeautifulSoup, SoupStrainer
from catalogue import ASSESSMENT_FORMS, COURSES

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "assets/companion"
PUBLIC = {c["dir"] for c in COURSES if c["status"] != "empty"}
SKIP_TAG = set(
    "script style noscript template svg canvas iframe audio video head nav footer "
    "details summary button form textarea input select label pre samp".split()
)
SKIP_CLASS = set(
    "masthead toc crumbs pager nav footer topbar slide-footer author instructor "
    "instructor-info kicker eyebrow reading footnote secnum qlist exam exercise "
    "exlist ex rev rev-body qwhy qopt question quiz quiz-box mcq-question "
    "practice-question exercise-box quiz-section quiz-container quiz-question "
    "quiz-option quiz-options quiz-feedback interactive-question practice-box "
    "practice-problems practice-problem problem-solution answer answers solution notebook-link "
    "solutions solution-box sample-answer question-box code-block code-body "
    "live-code output reveal feedback speaker-notes presenter-notes".split()
)
SKIP_HEADING = re.compile(
    r"\b(?:exercise[s]?|quiz(?:zes)?|self[ -]check|test yourself|quick check|assessment questions|"
    r"practice (?:problems|questions|exercises)|review questions|answer key|solutions?|"
    r"bibliography|references|further reading|learning outcomes|quick links|contact|"
    r"homework|assignment for next class|unit [0-9]+ assignment|assignment [0-9]+:|"
    r"submission (?:guidelines|requirements)|assessment criteria|by the end you can|assumed|sample output|"
    r"table of contents|learning objectives|recap questions|what you.ll learn)\b",
    re.I,
)
UNSUITABLE = re.compile(
    r"(?:@(?:\w+\.)+\w+|https?://|www\.|\b(?:UPES|dehradun|mohsin|furkh|student ID|assistant professor|"
    r"click (?:on|here|the)|tap (?:to|the)|drag the|SAP[ _-]?ID|sign in|BTech Computer Science students|"
    r"(?:model|correct|sample|your) answer|all rights reserved|time remaining|"
    r"show (?:the )?solution|show (?:the )?answer)\b|^\s*(?:[A-D]\)|[Qq]\d+\.|"
    r"Answer\s*[:.\-]|Question\s*\d+|Solution\b|©|<script))",
    re.I,
)
CARD = set("card-body hb-text body-text si-text slide-sub key-point key-definition list-item bb".split())
HEADING = {"h1", "h2", "h3", "h4", "h5"}
SPACE = re.compile(r"\s+")


def text(tag):
    # HTML text nodes retain the original punctuation around inline emphasis.
    return SPACE.sub(" ", tag.get_text()).strip()


def skipped(tag):
    classes = set(tag.get("class", ()))
    return (
        tag.name in SKIP_TAG
        or classes & SKIP_CLASS
        or tag.has_attr("hidden")
        or tag.get("id") in {"activity", "practice", "review", "quiz", "solutions"}
        or tag.get("data-mode") == "do"
        or "data-answer" in tag.attrs
        or "display:none" in tag.get("style", "").replace(" ", "").lower()
    )


def usable(s):
    return len(s) >= 24 and len(re.findall("[a-zA-Z]{2,}", s)) >= 4 and not UNSUITABLE.search(s)


def excerpts(s):
    # Never cut a formula or sentence halfway through. If no suitable sentence
    # boundary occurs, leave the long passage for the original document.
    if len(s) <= 510:
        yield s
        return
    part = ""
    for sentence in re.split(r"(?<=[.!?]) (?=[A-Z])", s):
        if len(part) + len(sentence) > 505:
            if part:
                yield part
            part = ""
        if len(sentence) <= 505:
            part = (part + " " + sentence).strip()
    if part:
        yield part


def extract(item, cid):
    path = item["path"]
    file = (ROOT / path).resolve()
    if (
        not file.is_relative_to(ROOT)
        or file.relative_to(ROOT).parts[0] not in PUBLIC
        or file != ROOT / path
        or file.suffix != ".html"
        or file.name in {"admin.html", "interactive_test.html", "selftest.html", "index.html"}
    ):
        raise ValueError("Unexpected study resource " + path)
    page = file.read_text(encoding="utf8")
    doc = BeautifulSoup(page, "html.parser", parse_only=SoupStrainer("body"))
    root = doc.find("article", class_="notes") if cid in ("math", "dsa") else doc
    if not root or root.find("input", type=re.compile("^(?:file|password|email)$", re.I)):
        raise ValueError("Review this interactive document before indexing: " + path)

    slides = {id(el): num for num, el in enumerate(root.find_all(class_="slide"), 1)}
    direct = bool(slides) and (
        "location.hash" in page and "#s" in page or cid == "automation" and "deck.js" in page
    )
    # Delete hidden content first, while retaining real slide numbers.
    for tag in root.find_all(True):
        if not tag.name:
            continue
        if "si-text" in tag.get("class", ()):
            # These decks display the bold lead on its own line via CSS.
            for lead in tag.find_all("strong"):
                lead.insert_after(" ")
        if cid == "python" and "reveal" in tag.get("class", ()):
            # In these labs reveal is the scroll-in animation for theory cards.
            tag["class"].remove("reveal")
        if skipped(tag):
            tag.decompose()
        elif tag.name == "br":
            tag.replace_with(" ")
        elif tag.name in {"sup", "sub"}:
            tag.replace_with(("^" if tag.name == "sup" else "_") + text(tag))
    title, anchor, slide, heading = item["title"], "", None, item["title"]
    rows, seen = {}, set()
    excluded_level = 0
    for tag in root.find_all(True):
        if id(tag) in slides:
            slide = slides[id(tag)]
            anchor = "#s" + str(slide) if direct else ""
            heading = tag.get("data-title") or title
            excluded_level = 0
        if tag.name in HEADING:
            level = int(tag.name[1])
            if excluded_level and level > excluded_level:
                continue
            heading = text(tag)
            excluded_level = level if SKIP_HEADING.search(heading) or UNSUITABLE.search(heading) else 0
            if not slide:
                # Match the actual heading, or the nearest real enclosing
                # section. Text fragments avoid adding IDs to legacy pages.
                parent = tag.find_parent(["article", "section", "div"], id=True)
                fragment = tag.get("id") or (parent and parent.get("id"))
                if fragment and fragment not in {"main", "content", "deck", "stage", "app", "container"}:
                    anchor = "#" + quote(fragment, safe="-_.")
                elif 4 <= len(heading) <= 110:
                    anchor = "#:~:text=" + quote(heading, safe="").replace("-", "%2D")
                else:
                    anchor = ""
            continue
        if cid == "python" and "program-header" in tag.get("class", ()):
            # The loop and set labs have no prose outside their program titles.
            # Group the public titles, omitting all code and sample output.
            heading, anchor, excluded_level = title, "", 0
            s = text(tag)
            if usable(s):
                rows.setdefault((heading, "#:~:text=" + quote(s, safe="").replace("-", "%2D")), []).append(s)
            continue
        if excluded_level:
            continue
        if cid == "python" and "code" in tag.get("class", ()):
            # Some early lessons consist entirely of annotated snippets.
            # Keep the author's standalone explanatory comments as prose.
            s = " · ".join(
                line.strip()[1:].strip()
                for line in tag.get_text().splitlines()
                if line.strip().startswith("#") and usable(line.strip()[1:])
            )
        elif tag.name == "tr":
            cells = [text(x) for x in tag.find_all(["td", "th"])]
            if not (2 <= len(cells) <= 4 and tag.find("td") and len("".join(cells)) < 385):
                continue
            s = " · ".join(cells)
        elif tag.name in {"p", "li", "dd", "blockquote"} or CARD.intersection(tag.get("class", ())):
            if tag.find(["li", "table", "p", "pre"]) or tag.find_parent(["td", "th"]):
                continue
            s = re.split(r"(?<=[.!?]) (?:Click on|Tap the)\b", text(tag), maxsplit=1)[0]
        else:
            continue
        if not heading or len(heading) > 155 or UNSUITABLE.search(heading):
            continue
        label = ("Slide " + str(slide) + " · " if slide else "") + heading
        if not anchor and not slide and len(s) >= 4:
            lead = s[:110].rsplit(" ", 1)[0] if len(s) > 110 else s
            anchor = "#:~:text=" + quote(lead, safe="").replace("-", "%2D")
        for passage in excerpts(s):
            if not usable(passage) or passage in seen:
                continue
            seen.add(passage)
            # Give definitions and opening paragraphs a chance in long decks.
            bucket = rows.setdefault((label, anchor), [])
            if bucket and len(bucket[-1]) + len(passage) < (485 if cid == "ml" else 340):
                bucket[-1] += " " + passage
            else:
                bucket.append(passage)
    # Distribute a bounded budget over the whole document, so the end of a
    # large reader remains searchable. Keep the returned list in reading order.
    slots = [(idx, j) for j in range(4) for idx, values in enumerate(rows.values()) if j < len(values)]
    selected = set(slots[:48])
    return [
        [heading, body, fragment]
        for i, ((heading, fragment), values) in enumerate(rows.items())
        for j, body in enumerate(values)
        if (i, j) in selected
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    check = parser.parse_args().check
    raw = (ROOT / "assets/learning-index.js").read_text(encoding="utf8")
    courses = json.loads(raw.split("window.portalCourses = ", 1)[1].strip().removesuffix(";"))
    files, missing, total = {}, [], 0
    for c in courses:
        if not re.fullmatch("[a-z0-9-]+", c["id"]):
            raise ValueError("Invalid course ID")
        for n, unit in enumerate(c["units"], 1):
            packet = {}
            for item in unit["items"]:
                path = item["path"]
                if path in ASSESSMENT_FORMS:
                    continue
                packet[path] = extract(item, c["id"])
                total += 1
                if not packet[path]:
                    missing.append(path)
            target = OUTPUT / f"{c['id']}-{n}.js"
            content = json.dumps(packet, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
            files[target] = (
                "// Generated by tools/build-companion.py\nwindow.portalCompanion.register("
                + content
                + ");\n"
            )
    if missing:
        raise SystemExit("No public reading passages found: " + ", ".join(missing))
    stale = [file for file, body in files.items() if not file.exists() or file.read_bytes() != body.encode()]
    old = sorted(set(OUTPUT.glob("*.js")) - files.keys())
    if old:
        raise SystemExit(f"Review unused companion files: {old}")
    if stale and check:
        raise SystemExit(f"Run python3 tools/build-companion.py ({len(stale)} stale unit files)")
    if not check:
        OUTPUT.mkdir(exist_ok=True)
        for file in stale:
            file.write_bytes(files[file].encode())
    print(f"Companion: {total} public resources across {len(files)} units. Updated {len(stale)} files.")


if __name__ == "__main__":
    main()
