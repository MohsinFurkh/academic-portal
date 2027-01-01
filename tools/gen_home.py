"""Generate the homepage."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bs4 import BeautifulSoup
import shell as S
from catalogue import SESSIONS, COURSES, IDS, by_session

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DESC = ("Lecture notes, slide decks, class tests, quizzes, assignments and reading "
        "for B.Tech, MSc and M.Tech students at UPES. Course materials "
        "by Mohsin Furkh Dar, Assistant Professor, School of Computer Science.")


def active_course(course):
    """Build a picker from published guide links, retaining the guide's numbering."""
    folder = course["dir"]
    cid = IDS[folder]
    prefix = "" if cid == "math" else cid + "-"  # Preserve existing homepage IDs.
    with open(os.path.join(ROOT, folder, "index.html"), encoding="utf-8") as fh:
        guide = BeautifulSoup(fh, "html.parser")
    units = guide.select("section.group[id^=unit-], section.group#labs")
    noun = "lecture" if units else "topic"
    learning = "learning.html?course=" + cid
    groups, lessons = [], []
    for index, unit in enumerate(units or guide.select("#content .unit"), 1):
        if units:
            label = unit.select_one(".unit-meta .label").get_text(strip=True)
            group = label + " · " + unit.h2.get_text(strip=True)
        else:
            group = unit.select_one(".unit__title").get_text(strip=True)
        options = []
        for row in unit.select(".entry"):
            item = row.select_one("a.entry__title[href]")
            if not item:
                continue
            title = item.get_text(" ", strip=True)
            n = row.select_one(".entry__no").get_text(strip=True)
            href = folder + "/" + item["href"]
            exercise = row.select_one('a[href$="#practice"]')
            practice = (folder + "/" + exercise["href"] if exercise else
                        f"{learning}&unit={index}&view=revision#practice")
            loc = f"Lab {n}" if unit.get("id") == "labs" else (f"{label} · Lecture {n}" if units else f"Topic {n}")
            lessons.append((loc, title, href, practice))
            options.append(f'<option value="{S.esc(href)}" data-label="{S.esc(loc)}" '
                           f'data-practice="{S.esc(practice)}">{n} · {S.esc(title)}</option>')
        if options:
            groups.append(f'<optgroup label="{S.esc(group)}">' + "\n".join(options) + '</optgroup>')
    loc, title, href, practice = lessons[0]
    audience = course["audience"] + (" · " + course["code"] if course["code"] else "")
    guide_link = "Course guide" if guide.select_one("#labs") else f"All {len(lessons)} {noun}s"
    roadmap = "learning.html" if cid == "math" else learning
    return f"""<section class="study__course" data-course="{cid}" data-noun="{noun}" aria-labelledby="{cid}-heading">
<h2 class="study__title" id="{cid}-heading"><a href="{S.esc(folder)}/index.html">{course['title']}</a></h2>
<p class="study__audience">{S.esc(audience)}</p>
<div class="study__picker">
<span id="{prefix}lecture-label">{S.esc(loc)}</span>
<select hidden id="{prefix}lecture-picker" aria-label="Choose a {noun}{' or lab' if guide.select_one('#labs') else ''} for {course['title']}">{''.join(groups)}</select>
</div>
<p id="{prefix}lecture-title" class="study__lesson" aria-live="polite">{S.esc(title)}</p>
<div class="study__actions">
<a class="btn btn--primary" id="{prefix}study-open" href="{S.esc(href)}"><span>Start {noun}</span> {S.icon("arrow")}</a>
<a class="btn" id="{prefix}study-practice" href="{S.esc(practice)}">Practice</a>
</div>
<div class="study__guide">
<a class="link" href="{S.esc(folder)}/index.html">{guide_link}</a>
<a class="link learn-home" href="{roadmap}" id="{prefix}my-learning"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5a15 15 0 0 1 8 2 15 15 0 0 1 8-2v14a16 16 0 0 0-8 2 16 16 0 0 0-8-2zM12 7v14"/></svg>My learning</a>
<a class="link" id="{prefix}home-revision" href="{learning}&amp;view=revision">Revision</a>
<a class="link" id="{prefix}home-companion" href="{learning}&amp;view=companion">Study companion</a>
<a class="link" href="{roadmap}#offline">Offline library</a>
<span class="study__recent" id="{prefix}study-recent" hidden>Last opened here <button type="button" class="link" id="{prefix}forget-lecture">Forget</button></span>
</div>
</section>"""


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
    current = "".join(active_course(c) for c in by_session("current"))
    period = next(s["period"] for s in SESSIONS if s["key"] == "current")
    parts = [S.head("Academic Portal", DESC, depth=0, canonical="", extra_head=S.app_head() + "\n" + S.learning_head(0)), S.masthead(home=True)]
    parts.append(f"""<div class="wrap study-home">
<div class="study">
<div class="study__current">
<h1 class="label label--accent">Current teaching <span class="study__slash">/</span> {period}</h1>
<div class="study__courses">{current}</div>
</div>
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
