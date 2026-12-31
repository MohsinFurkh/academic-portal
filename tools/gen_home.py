"""Generate the homepage."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bs4 import BeautifulSoup
import shell as S
from catalogue import SESSIONS, COURSES, by_session

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DESC = ("Lecture notes, slide decks, class tests, quizzes, assignments and reading "
        "for B.Tech and M.Tech Computer Science students at UPES. Course materials "
        "by Mohsin Furkh Dar, Assistant Professor, School of Computer Science.")


def lecture_picker(course):
    """Use the live course guide's sequence, titles and practice links."""
    folder = course["dir"]
    with open(os.path.join(ROOT, folder, "index.html"), encoding="utf-8") as fh:
        guide = BeautifulSoup(fh, "html.parser")
    groups, lessons = [], []
    for unit in guide.select("section.group[id^=unit-]"):
        label = unit.select_one(".unit-meta .label").get_text(strip=True)
        group = label + " · " + unit.h2.get_text(strip=True)
        options = []
        for row in unit.select(".entry"):
            item = row.select_one(".entry__title")
            title = item.get_text(" ", strip=True)
            n = row.select_one(".entry__no").get_text(strip=True)
            href = folder + "/" + item["href"]
            practice = folder + "/" + row.select_one('a[href$="#practice"]')["href"]
            loc = f"{label} · Lecture {n}"
            lessons.append((loc, title, href, practice))
            options.append(f'<option value="{S.esc(href)}" data-label="{S.esc(loc)}" '
                           f'data-practice="{S.esc(practice)}">{n} · {S.esc(title)}</option>')
        groups.append(f'<optgroup label="{S.esc(group)}">' + "\n".join(options) + '</optgroup>')
    loc, title, href, practice = lessons[0]
    return f"""<div class="study__picker">
<span id="lecture-label">{S.esc(loc)}</span>
<select hidden id="lecture-picker" aria-label="Choose a lecture">{''.join(groups)}</select>
</div>
<p id="lecture-title" class="study__lesson" aria-live="polite">{S.esc(title)}</p>
<div class="study__actions">
<a class="btn btn--primary" id="study-open" href="{S.esc(href)}"><span>Start lecture</span> {S.icon("arrow")}</a>
<a class="btn" id="study-practice" href="{S.esc(practice)}">Practice</a>
</div>
<div class="study__guide">
<a class="link" href="{S.esc(folder)}/index.html">All {len(lessons)} lectures</a>
<a class="link learn-home" href="learning.html" id="my-learning"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5a15 15 0 0 1 8 2 15 15 0 0 1 8-2v14a16 16 0 0 0-8 2 16 16 0 0 0-8-2zM12 7v14"/></svg>My learning</a>
<a class="link" id="home-revision" href="learning.html?course=math&amp;view=revision">Revision</a>
<a class="link" id="home-companion" href="learning.html?course=math&amp;view=companion">Study companion</a>
<a class="link" href="learning.html#offline">Offline library</a>
<span id="study-recent" hidden>Last opened here <button type="button" class="link" id="forget-lecture">Forget</button></span>
</div>"""


def course_library():
    """Keep every original course URL, with as-yet empty subjects grouped separately."""
    groups = []
    for session in SESSIONS:
        courses = [c for c in by_session(session["key"]) if c["status"] != "empty"]
        if not courses:
            continue
        rows = []
        for c in courses:
            meta = " · ".join(c["meta"])
            code = f'<span class="library__code">{c["code"]}</span>' if c["code"] else ""
            rows.append(f"""<li><a href="{S.esc(c['dir'])}/index.html" class="library__course">
<span class="library__name">{c['title']}{code}</span>
<span class="library__meta">{meta}</span>{S.icon("arrow")}</a></li>""")
        groups.append(f"""<section class="library__session">
<h3>{session["name"]}<span>{session["period"]}</span></h3>
<ul>{''.join(rows)}</ul></section>""")
    empty = [c for c in COURSES if c["status"] == "empty"]
    upcoming = "".join(f'<li><a class="link" href="{S.esc(c["dir"])}/index.html">{c["title"]}</a></li>'
                       for c in empty)
    return f"""<details id="courses" class="library" open>
<summary><h2>Course library</h2><span>{len(COURSES) - len(empty)} subjects with material</span></summary>
{''.join(groups)}
<details class="library__upcoming">
<summary>Upcoming subjects <span>{len(empty)} without material yet</span></summary>
<ul>{upcoming}</ul>
</details>
</details>"""


def assessment_links():
    labels = {
        "quiz/index.html": ("Classroom quiz", "In class · How to join"),
        "exam/index.html": ("Class test", "Online · Full screen"),
        "assignment/index.html": ("Assignments", "Individual or group"),
    }
    items = []
    for href, _, _, _ in ASSESSMENTS:
        name, info = labels[href]
        items.append(f"""<li><a class="study-link" href="{href}">
<span>{name}<small>{info}</small></span>{S.icon('arrow')}</a></li>""")
    return "\n".join(items)


ASSESSMENTS = [
    ("quiz/index.html", "Classroom quiz",
     "Connect to the classroom network and open the address your teacher provides. "
     "Use your SAP ID and the one-time code on your admission slip.", "In class · multiple choice"),
    ("exam/index.html", "Descriptive class test",
     "Written class test with a proctored, full-screen paper and server-side timing.",
     "Full screen · server-timed"),
    ("assignment/index.html", "Assignments",
     "Individual and group assignments written online over several days. Sign in with "
     "your own account. The work closes automatically at the deadline.",
     "Individual · group · deadline"),
]

POSTS = [
    ("blog/the-lost-art-of-learning.html", "The Lost Art of Learning",
     "Vivekananda’s wisdom for today’s students: concentration, calmness, "
     "reflection, and learning with the whole being."),
    ("blog/the-art-of-effective-note-taking.html", "The Art of Effective Note-Taking",
     "Note-taking methods that improve learning, retention and how you organise "
     "what you read."),
    ("blog/patience-sabr-lessons-from-ayyub.html",
     "Patience (Sabr) — Lessons from Ayyub (AS)",
     "Lessons in patience and perseverance from the story of Prophet Ayyub (AS), "
     "and their relevance today."),
]


def small_row(href, n, title, desc, aside=""):
    return f"""<li><a class="row row--quiet" href="{S.esc(href)}">
<span class="row__no">{n:02d}</span>
<span class="row__body">
<span class="row__title">{title}</span>
<span class="row__desc">{desc}</span>
</span>
<span class="row__aside">{f'<span class="status">{aside}</span>' if aside else ''}
{S.icon('arrow', 'row__arrow')}</span>
</a></li>"""


def build(check=False):
    current = next(c for c in COURSES if c['session'] == 'current')
    period = next(s["period"] for s in SESSIONS if s["key"] == current["session"])
    parts = [S.head("Academic Portal", DESC, depth=0, canonical="", extra_head=S.app_head() + "\n" + S.learning_head(0)), S.masthead(home=True)]
    parts.append(f"""<div class="wrap study-home">
<div class="study">
<section class="study__course" aria-label="Current course">
<p class="label label--accent">{current['code']} <span class="study__slash">/</span> {period}</p>
<h1><a href="{S.esc(current['dir'])}/index.html">{current["title"]}</a></h1>
{lecture_picker(current)}
</section>
<section id="assessments" aria-labelledby="assessment-heading">
<h2 id="assessment-heading" class="label">Assessments</h2>
<ul>{assessment_links()}</ul>
</section>
</div>
{course_library()}
</div>
""")

    # --- Research + writing ----------------------------------------------
    posts = "\n".join(
        small_row(h, i + 1, t, d) for i, (h, t, d) in enumerate(POSTS))
    parts.append(f"""<div class="wrap section duo">
<section id="research">
<div class="section-head">
<h2 class="section-head__title">Research</h2>
</div>
<p class="lede">Doctoral work on deep learning for medical image analysis —
segmentation architectures, loss function design and feature selection, mostly on
breast ultrasound. Seven peer-reviewed papers, each linked to its DOI.</p>
<p style="margin-top:var(--sp-5)">
<a class="link" href="research.html#mentorship">Research mentorship</a></p>
<p style="margin-top:var(--sp-4)"><a class="btn" href="research.html">Open research archive {S.icon('arrow')}</a>
</p>
</section>
<section id="writing">
<div class="section-head">
<h2 class="section-head__title">Writing</h2>
<p class="section-head__note"><a class="link" href="blog/index.html">All posts</a></p>
</div>
<ul class="index">
{posts}
</ul>
</section>
</div>
""")

    parts.append(S.footer(0, faculty_link=True))
    path = os.path.join(ROOT, "index.html")
    if check:
        with open(path, encoding="utf-8") as fh:
            if fh.read() != "".join(parts):
                raise SystemExit("Homepage is stale. Run ./tools/build.sh --home")
        print("Homepage matches the catalogue and lecture guide.")
    else:
        S.write(path, parts)


if __name__ == "__main__":
    build(check="--check" in sys.argv)
