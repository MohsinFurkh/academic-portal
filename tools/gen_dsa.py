#!/usr/bin/env python3
"""Generate static DSA guides, lectures and practicals. Run via build.sh --home."""
import argparse
from html import escape as e
from pathlib import Path
from urllib.parse import quote
import os
import sys

import shell as S

ROOT = Path(__file__).resolve().parents[1]
FOLDER = "Data Structures and Algorithms"
sys.path.insert(0, str(ROOT / "tools/dsa"))
from course import LAB_LINKS, LAB_UNITS, LEGACY, SLUGS, UNIT, UNITS, path
from labs import LABS
import u12, u34, u56

LECTURES = u12.LESSONS + u34.LESSONS + u56.LESSONS
TITLE = "Data Structures &amp; Algorithms"


def head(title, desc, rel):
    depth = 1 + rel.count("/")
    base = "../" * depth
    extra = f"""
<link rel="stylesheet" href="{base}Discrete%20Mathematics/assets/course.css">
<link rel="stylesheet" href="{base}assets/dsa.css">
<script defer src="{base}assets/dsa.js"></script>""" + S.learning_head(depth)
    return (S.head(title, desc, depth, quote(FOLDER + "/" + rel), extra, "article")
            + S.masthead("courses", depth) + '\n<div class="wrap dm dsa">\n')


def toc(label, links):
    entries = "".join(f'<a class="toc__link" href="#{k}">{e(title)}</a>' for k, title in links)
    return f'<aside class="split__aside"><p class="label">{label}</p><nav class="toc" aria-label="{label}">{entries}</nav></aside>'


def entry(n, lesson, lab=False):
    href = quote(path(n, lab))
    label = "Lab" if lab else "Lecture"
    terms = lesson.intro if lab else " ".join([lesson.intro, *(h for h, _ in lesson.concepts)])
    return f"""<li class="entry" data-terms="{e(terms)}">
<span class="entry__no">{n:02}</span><span><a class="entry__title" href="{href}">{e(lesson.title)}</a>
<span class="entry__note">{e(lesson.tasks[0] if lab else lesson.frames[0])}</span></span>
<span class="entry__acts"><a class="act" href="{href}#activity" aria-label="{label} {n} visualisation">Explore</a>
<a class="act" href="{href}#practice" aria-label="{label} {n} practice">Practice</a></span></li>"""


def guide():
    nav = [(f"unit-{r}", f"{r} · {name}") for r, name, *_ in UNITS] + [("labs","Lab experiments"), ("syllabus","Syllabus")]
    chunks = [head("Data Structures & Algorithms", "Six units, 60 lectures and ten programming labs in C. Step through algorithms, try new inputs and practise with worked solutions.", "index.html"), f"""
<nav aria-label="Breadcrumb"><ol class="crumbs"><li><a href="../index.html#courses">Courses</a></li><li>{TITLE}</li></ol></nav>
<header class="page-head">
<p class="label label--accent">Current teaching &nbsp; / &nbsp; January – May 2027</p>
<h1 class="page-head__title">{TITLE}</h1>
<p class="page-head__meta"><span>MSc Data Science</span><span>B.Tech CSE · CSEG2079</span><span>6 units</span><span>60 lectures</span><span>10 labs</span></p>
<p class="lead">Which job runs next? How do you find the cheapest route? Trace what happens in memory, change the input and test your reasoning in C.</p>
<div class="page-head__actions"><a class="btn btn--primary" href="{quote(path(1))}">Start lecture 01 {S.icon("arrow")}</a>
<a class="btn" href="#labs">Programming labs</a><a class="btn" href="#syllabus">Course syllabus</a></div></header>
<div class="split" id="content">{toc("Course guide", nav)}
<div class="contents">
<div class="filter" hidden><label class="label" for="find">Find material</label><input id="find" type="search" placeholder="Topic, unit, lecture or lab number" autocomplete="off"><output for="find" aria-live="polite"></output></div>
<p id="empty" hidden>No matching lectures or labs. Try a shorter term or <button type="button" class="link">clear the filter</button>.</p>"""]
    for i, (roman, name, _, hours, desc) in enumerate(UNITS):
        chunks.append(f"""<section class="group" id="unit-{roman}"><div class="unit-meta"><span class="label label--accent">Unit {roman}</span><span>{hours} lecture hours</span></div>
<h2>{e(name)}</h2><p class="lede">{e(desc)}</p><ol class="entries">""")
        chunks.extend(entry(n, lesson) for n, lesson in enumerate(LECTURES, 1) if UNIT[n-1] == i)
        chunks.append("</ol></section>")
    chunks.append("""<section class="group" id="labs"><div class="unit-meta"><span class="label label--accent">Laboratory</span><span>30 hours</span></div>
<h2>Programming experiments in C</h2><p class="lede">Each three-hour session includes a specification, test cases, a visual model and a reference implementation. Try your own program before opening the listing.</p><ol class="entries">""")
    chunks.extend(entry(n, lab, True) for n, lab in enumerate(LABS, 1))
    chunks.append("""</ol></section>
<section class="group guide" id="syllabus"><span class="label label--accent">Syllabus · CSEG1043 · Version 1.0</span>
<h2>Course outline</h2><p>The Semester II syllabus allocates 60 hours to lectures and 30 to practical work for 5 credits. It assumes Programming in C (CSEG1025). Each lecture here covers one contact hour.</p>
<h3>By the end of the course</h3>
<ol><li>Describe the layout and operations of the core data structures.</li>
<li>Implement them in C and handle invalid input, memory exhaustion and cleanup.</li>
<li>Trace and implement sorting and searching algorithms and compare their costs.</li>
<li>Choose a representation for a real problem and justify the time and space trade-offs.</li></ol>
<h3>Reading</h3>
<p>S. Lipschutz, <cite>Data Structures with C</cite>, Schaum’s Outline Series, 2017. Y. Kanetkar, <cite>Data Structures Through C</cite>, 4th edition, 2022.</p>
<p>For further study, see A. V. Aho, J. E. Hopcroft and J. D. Ullman, <cite>Data Structures and Algorithms</cite>, and E. Horowitz and S. Sahni, <cite>Fundamentals of Data Structures in C</cite>.</p></section>
</div></div></div>
""")
    return "\n".join(chunks) + S.footer(1)


def pager(n, lab):
    seq = LABS if lab else LECTURES
    def target(j):
        if 1 <= j <= len(seq):
            href = quote(os.path.relpath(path(j, lab), os.path.dirname(path(n, lab))))
            name = ("Lab" if lab else "Lecture") + f" {j:02}"
            title = seq[j-1].title
        else:
            href, name, title = "../index.html", "Course guide", "All lectures and labs"
            if lab:
                href, title = href + "#labs", "All experiments"
        return f'<a href="{href}"><span>{name}</span>{e(title)}</a>'
    return f'<nav class="pager" aria-label="Adjacent lessons">{target(n-1)}{target(n+1)}</nav>'


def questions(pairs):
    return "".join(f"""<div class="exercise"><span class="label">{level}</span><p>{e(q)}</p>
<details><summary>Show solution</summary><p>{e(a)}</p></details></div>"""
                   for level,(q,a) in zip(["Warm-up","Apply","Challenge"],pairs))


def activity(n):
    return f"""<section id="activity"><span class="label">Interactive visualisation</span>
<h2>Try a different input</h2><div class="lab sandbox" data-model="{n}" hidden></div>
<noscript>Enable JavaScript to change inputs. You can still follow the steps and solve the questions on this page.</noscript></section>"""


def page(n, item, lab=False):
    unit = (LAB_UNITS if lab else UNIT)[n-1]
    roman, name = UNITS[unit][:2]
    label = ("Lab" if lab else "Lecture") + f" {n:02}"
    links = ([("ideas", "Brief"), ("method","Test cases"), ("activity","Explore"), ("reference","C program")] if lab else
             [("ideas","Concepts"), ("trace","Step through"), ("activity","Explore"), ("example","Worked example"), ("method","Implementation")])
    links.append(("practice","Practice"))
    trail = "labs" if lab else f"unit-{roman}"
    crumb = "Programming labs" if lab else "Unit " + roman
    intro = head(label + " · " + item.title if lab else f"L{n:02} · " + item.title, item.intro, path(n,lab))
    intro += f"""<nav aria-label="Breadcrumb"><ol class="crumbs"><li><a href="../../index.html#courses">Courses</a></li><li><a href="../index.html">{TITLE}</a></li><li><a href="../index.html#{trail}">{crumb}</a></li><li>{label}</li></ol></nav>
<header class="page-head"><p class="label label--accent">Unit {roman} &nbsp; / &nbsp; {e(name)} &nbsp; / &nbsp; {label} of {10 if lab else 60}</p>
<h1 class="page-head__title">{e(item.title)}</h1><p class="lead">{e(item.intro)}</p></header>
<div class="split">{toc("In this lab" if lab else "In this lecture", links)}<article class="notes">
"""
    if lab:
        body = practical(n, item)
    else:
        body = lecture(n, item)
    return intro + body + f"""
<section id="practice"><span class="label">Practice</span><h2>Check your reasoning</h2>
{questions(item.practice)}</section>
{pager(n, lab)}</article></div></div>
""" + S.footer(2)


def listing(code):
    return f'<pre tabindex="0" aria-label="Code listing"><code>{e(code.strip())}</code></pre>'


def lecture(n, item):
    content = "".join(f'<h3>{e(k)}</h3><p>{e(v)}</p>\n' for k,v in item.concepts[1:])
    steps = "".join(f"<li>{e(step)}</li>" for step in item.worked[1])
    frames = []
    for cells,active,explanation in item.frames[1]:
        labels = "".join(f'<span class="cell{" hot" if i in active else ""}">{e(str(c))}</span>' for i,c in enumerate(cells))
        frames.append(f'<li><div class="cells">{labels}</div><p>{e(explanation)}</p></li>')
    return f"""<section id="ideas"><span class="label">Concepts</span><h2>{e(item.concepts[0][0])}</h2>
<p>{e(item.concepts[0][1])}</p>{content}</section>
<section id="trace"><span class="label">Step by step</span><h2>{e(item.frames[0])}</h2>
<div class="trace"><ol>{"".join(frames)}</ol></div></section>
{activity(n)}
<section id="example"><span class="label">Worked example</span><h2>{e(item.worked[0])}</h2><ol>{steps}</ol></section>
<section id="method"><span class="label">Implementation</span><h2>From the idea to code</h2>{listing(item.code)}</section>"""


def practical(n, lab):
    tasks = "".join(f"<li>{e(t)}</li>" for t in lab.tasks)
    related = " · ".join(f'<a href="../{quote(path(i))}">L{i:02} {e(LECTURES[i-1].title)}</a>' for i in LAB_LINKS[n-1])
    cases = "".join(f'<tr><td>{e(inputs)}</td><td>{e(expected)}</td></tr>' for inputs,expected in lab.cases)
    code = (ROOT / f"tools/dsa/labs/lab{n:02}.c").read_text()
    return f"""<section id="ideas"><span class="label">Experiment {n} · 3 hours</span>
<h2>Implementation brief</h2><p>{e(lab.goal)}</p><ol>{tasks}</ol>
<p class="reading"><strong>Related lectures</strong> {related}</p></section>
<section id="method"><span class="label">Worked example</span><h2>Test your implementation</h2><p>{e(lab.worked)}</p>
<div class="scroll-table" tabindex="0" role="region" aria-label="Test cases"><table><thead><tr><th>Test</th><th>Expected behaviour</th></tr></thead><tbody>{cases}</tbody></table></div>
<p>Record the actual result for each case. Add an edge case of your own and explain the time and extra space used by your implementation.</p></section>
{activity(lab.model)}
<section id="reference"><span class="label">Reference implementation</span><h2>Run the core case in C11</h2>
<p>This small program demonstrates the core operation. Extend it to cover the full brief and test cases above.</p>
<details><summary>Show reference program</summary>{listing(code)}
<p>Save as lab{n:02}.c and compile with a C11 compiler.</p>{listing(f'cc -std=c11 -Wall -Wextra -pedantic lab{n:02}.c -o lab{n:02}' + chr(10) + f'./lab{n:02}')}
<h3>Expected output</h3>{listing(lab.output)}</details></section>"""


def render():
    assert [len(m.LESSONS) for m in (u12,u34,u56)] == [22,20,18]
    assert len(SLUGS) == len(LECTURES) == sum(x[3] for x in UNITS) == 60
    assert len(LABS) == 10
    assert len({x.title for x in LECTURES + LABS}) == 70
    assert len({q for x in LECTURES + LABS for q, _ in x.practice}) == 210
    yield "index.html", guide()
    for n, item in enumerate(LECTURES,1):
        assert item.title and item.code.strip() and len(item.concepts) >= 3 and len(item.worked[1]) >= 3, n
        assert len(item.practice) == 3 and len(item.frames[1]) >= 4, n
        for cells, active, text in item.frames[1]:
            assert text.strip() and all(0 <= i < len(cells) for i in active), (n, cells, active)
        yield path(n), page(n, item)
    for n, item in enumerate(LABS,1):
        assert len(item.practice) == 3 and len(item.cases) >= 3, n
        yield path(n, True), page(n, item, True)
    # Retire old lesson bodies without stranding bookmarks in previous cohorts.
    for name, dest in LEGACY.items():
        yield name, f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url={dest}">
<title>Course guide · {TITLE}</title></head><body><a href="{dest}">Open the updated {TITLE} course</a></body></html>
'''


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    check = parser.parse_args().check
    changed = []
    for rel, data in render():
        file = ROOT / FOLDER / rel
        if not file.exists() or data.encode() != file.read_bytes():
            changed.append(rel)
            if not check:
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text(data)
    if changed and check:
        raise SystemExit(f"Run ./tools/build.sh --home to update DSA, including {changed[0]}")
    print(f"DSA: 60 lectures and 10 labs over 6 units. Updated {len(changed)} files.")
