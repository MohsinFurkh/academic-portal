# Academic Portal

Teaching material for Computer Science students at UPES — lecture notes, slide
decks, lab sheets, class tests, quizzes and reading lists.

Live at <https://mohsinfurkh.github.io/academic-portal/>

GitHub Pages serves the static course material and assessment instructions.
The [classroom quiz](quiz/README.md) runs separately on the instructor’s computer
and stores its data in SQLite. Students use the classroom URL and the individual
admission slip their instructor gives them in person.

## Layout

```
index.html              Current lecture, assessments, course library and search
learning.html           Roadmaps, revision, study companion and offline library
manifest.webmanifest    App name, icons, launch URL and scope
sw.js                   Public offline reading and version updates
offline-catalogue.js    Generated public file list and integrity hashes
faculty/                Faculty dashboard, teaching plan and assessment reports
about.html              Profile, teaching history, contact
research.html           Student mentorship, research threads and publications
research-resources/     Editable project templates and reproducibility checklist
blog/                   Notes & thoughts
<Course Name>/          One folder per subject
  index.html              The course page
  Unit I/ Unit II/ ...    Lecture documents and slide decks
quiz/                   Local MCQ quiz server, student view and faculty dashboard
exam/  assignment/      Descriptive tests and assignments (Firebase)
assets/                 Design system, search index and study tools
tools/                  Build scripts, regression checks and migration tools
css/ js/                Used only by older lecture documents
```

## My learning

Open **My learning** on the homepage, or **Roadmap** on a course guide. Use
the course title to switch subjects. Each unit lists its outcome, prerequisites,
related units, published material and practice. Opening a lesson updates
**Resume**. Use **Mark complete** to count it towards unit and course progress.
Select the check mark again to undo it. **Forget** clears just the last visit.

Use the **Study** button in the lesson bar or the controls on a Discrete
Mathematics lecture to bookmark a resource, flag it for revision, or save or
delete a note. **Saved** can filter these items across courses. Machine
Learning Foundations shares its existing Phase A and Phase B completion
records with the roadmap. Only published resources count towards completion.
The five Java units with syllabus outlines have revision sheets while their
lecture files are pending.

Progress, last visits, bookmarks, flags and notes use local storage on this
site. They are visible to anyone sharing that browser profile. They do not
sync between devices and clearing site data removes them. If storage is
blocked, reading and self-checks still work. **Revision** includes worked
examples, practice and an ungraded self-check. Answers stay on the page and
do not affect assessment records. **Print sheet** includes solutions and the
answer key and omits personal notes.

### Reading offline

Visit over HTTPS or localhost. In **My learning → Roadmap**, choose a course
and unit, select **Download unit** and wait for **Available offline**. Check
**Offline** for saved units and up to 30 individually opened lessons. Open
the portal in the same browser profile on the same device. When offered,
use **Install portal**, the browser's install menu or **Add to Home Screen**.
If the installed app uses separate storage, download the material there.

Public HTML lessons, local illustrations, course guides, revision and
companion passages are available for reading. External runtimes, fonts,
equation renderers, media and linked downloads can still need a connection.
The five syllabus-only units have revision material but no lecture pack.
Check availability before disconnecting. Browsers may reclaim storage.
Removing a download or clearing reading copies preserves the portal shell,
progress, flags, bookmarks and notes. Opening a public lesson again online
can save a new reading copy.

The service worker uses the project subpath as its scope. It serves online
requests from the network first and falls back only for listed public files.
The offline library excludes assessment applications, the database viva
form, faculty pages, Firebase data and third-party responses. Download
requests omit credentials. The worker checks each file against its build
digest and discards a partial pack if a file fails. Reconnection or **Check
for updates** requests a worker update. The old library stays active until
the new shared files and retained packs are ready. Reload to see new content.

### Study companion

Use **Ask this lecture** from a lesson, **Study companion** on the homepage
or **Companion** in My learning. The selected reading determines the sources.
Questions are matched in the browser against passages with section links.
Some older decks open at the beginning and identify the slide in the citation.
When there is no matching passage, try a term from the lecture. Questions
and practice responses are transient. The companion does not use notes,
marks, assessment answers or an external model service.

**Explain differently** gives a plain-language example. **Give me a hint**
keeps the worked answer behind a second action. **Test my understanding**
combines ungraded checks with generated missing-word practice. **Find my
prerequisite gap** links missed topics to earlier revision material. Units
without readings use their own revision material for these activities.

On browsers with an available [on-device language model](https://developer.chrome.com/docs/ai/prompt-api),
students can request a generated explanation after seeing a source. The
browser may require a large initial model download. This is optional and
requires an explicit click. Check any generated explanation against the
original reading. Do not enter personal or assessment information.

Exam work, assignment work and the legacy database viva screen pause the
companion across tabs on this portal in the same browser profile. Shared
Web Locks signal activity. A fallback uses anonymous expiring time stamps
when Web Locks are unavailable. The gate does not alter submission data or
timers. It cannot detect another profile, device or origin, including the
separate classroom quiz server. None of the graded applications includes
the companion. Continue to use the existing assessment controls.

## Research mentorship

Open **Research → Student mentorship** for undergraduate and postgraduate
project ideas, a synthetic Dice example, a paper-reading guide, datasets,
experiment guidance and the supervision enquiry outline. The editable
Markdown templates live in `research-resources/`. Publish student project
summaries in the completed-project section of `research.html` only when
the work and permission to share it are confirmed.

## Faculty dashboard

Open **Faculty dashboard** in the homepage footer or either online assessment
editor. Use the existing faculty email and password. The dashboard uses a
separate, tab-scoped Firebase session. Follow its links in the same tab to
open an editor under that session. A direct visit to an editor still uses
its original sign-in. Sign out of each session on a shared computer.

1. Choose a course and semester. **+ Semester** starts a separate teaching
   plan and roster for the same course. Mark resources covered under
   **Teaching plan**. This has no effect on student progress.
2. In **Student roster**, import a CSV, paste a tab-separated range or edit
   the three columns in place. Use the header `SAP ID,Name,Batch` or omit it.
   Keep SAP IDs as text, including leading zeros. Save replaces the reporting
   roster. Each test, assignment and quiz continues to enforce its own
   admission list. Editing the reporting roster cannot grant or revoke entry.
3. Use **Assessment centre** to open an editor, then link the relevant tests
   and assignments. **Refresh** reloads server data after grading. Unlinking
   removes the association and its mappings from this semester, leaving the
   original assessment and grades intact.
4. For an offline quiz, use **Export for faculty dashboard** in the
   [local quiz monitor](quiz/README.md). Import the private JSON in
   **Assessment centre** after reconnecting. The dashboard keeps results
   in page memory and saves the quiz ID and any explicit mappings in the
   semester record. Reimport after reloading the dashboard or changing
   results. Combined reports pause whenever a linked source is missing.
5. Use **Evaluation** to reach the marking screens. **Attendance** compares
   SAP IDs and distinguishes check-in, participation, submission and grading.
   A restricted assessment can cover a subset of the class. Group activity
   cannot establish physical attendance for each student.
6. In **Outcome mapping**, enter the course outcome (CO), topic and Bloom’s
   level for each item. Add the approved percentage target and CO to
   programme outcome (PO) weights only when the method below applies.
   **Analytics** and **Reports** update from the selected data. Choose an
   assessment and batch before printing or downloading a CSV.
7. **Announcements** publishes one plain-text notice per course, visible
   across semesters to anyone opening **Announcements** on the course guide.
   Replacing or withdrawing it changes the public notice immediately. Keep
   student data, private links and assessment material out of announcements.

### How reports are calculated

- Student and batch percentages divide points earned by the possible points
  on graded work. A recorded zero and a negative quiz score both count.
  Missing marks stay blank. Partial submissions and missing grades do not
  silently lower the mean. Individual adjustments count in student totals.
- CO and topic scores use marked items. A student meets a target when the
  student's mapped percentage reaches the selected minimum. Attainment is
  the percentage of students with evidence who meet it. A shared section
  contributes group evidence to each graded member. Question statistics
  count each team paper once. Topics below the target by aggregate point
  percentage are highlighted for review.
- PO values are weighted means of the linked CO scores or attainment rates.
  Each mapping row is `CO,PO,Weight`. Weights must be positive. Missing
  CO evidence leaves the PO blank. No target or institutional weighting is
  assumed. For a different institutional formula, export the component
  reports and apply the approved method separately.
- Question difficulty is 100 minus mean percentage earned, including
  penalties. Discrimination uses the Pearson correlation between the item
  and the sum of the other marked items on complete papers. It is omitted
  for fewer than three complete papers, a single scored item or constant
  scores. Interpret estimates from small classes cautiously.

### Access and rollout

Serve the full checkout over HTTPS or a loopback development server with
JavaScript MIME types for `.js` and `.mjs`. Use the existing Firebase project
and faculty allowlist. Publish the complete [Firestore rules](firestore.rules)
with the site for the new functionality. The private records under
`facultyWorkspaces/{uid}/terms/{termId}` are restricted to the owning faculty
account. Version checks reject conflicting edits. If another tab saved first,
copy your edits before refreshing. Only the notice text, semester and timestamp
under `courseNotices/{course}` have public document access.

The dashboard reads existing test and assignment records without modifying
them. Reports may contain unreleased marks and personal feedback. Keep
downloads outside the checkout. Import SAP IDs as text when opening a CSV
in spreadsheet software.

## Adding material

Add the file, link it from the course's `index.html`, then rebuild search,
standalone lesson links and My learning.

```bash
./tools/build.sh
```

The build updates a marked block in each standalone lesson's head and its
`data-reader` attribute. The lesson body stays hand-authored. Previous and
next follow the course guide within each resource type. Run
`./tools/build.sh --home` when the catalogue or current lecture list changes.
The build checks local links, anchors and indexed destinations. Search matches
course codes, titles, headings, units and lecture numbers, including queries
such as `CSEG2006 Unit 2` and `lecture 34`. The type selector filters results.
Only public entry points are indexed for the assessment applications.
The builder uses Git to exclude ignored files. Keep private files outside the
checkout, since untracked course files are included during development.

Keep existing resource paths stable because saved work is keyed by path.
For a new teaching unit, add a sheet under `tools/study/*.json` using the
course directory and unit label from the guide. Follow a neighbouring entry
for the outcome, prerequisite, three key ideas, common mistake, worked
example, three practice pairs and three self-checks. Each self-check has a
prompt, three distinct choices, a zero-based answer index and an explanation.
The `review` list can link to earlier units in that course. For a new course,
also give its directory a permanent short ID in `tools/build-learning.py`.
Add the matching unit to `tools/coaching/*.json` with an `explain` example
and three `hints` in the same order as its practice questions. List any
legacy assessment form in `ASSESSMENT_FORMS` in `tools/catalogue.py`.
The build checks these files and generates `learning.html` and
`assets/learning-index.js`. Keep all practice content suitable for public
release.

Rebuild after editing any shared asset, template or public lesson. Publish
the generated unit scripts, offline catalogue and worker with the exact
files used to generate them. A host that rewrites those files, returns a
login page or marks them private or no-store will prevent offline saving.

For new lectures, start with objectives, prerequisites and a motivating
problem. Introduce the intuition and formal concepts, then give worked
examples, a demonstration and independent practice. Close with common
mistakes, a self-check, further reading and the next lecture.

## Regression checks

From the checkout root, with Python 3, Beautiful Soup 4, and Node.js 18 or later,
run the read-only check for a stale homepage, search index or lesson links,
broken links, course progress, assignment submission and recovery, faculty
data conversion, academic reports, companion sources and offline cache rules.

```bash
./tools/build.sh --check
```

For the browser checks, install Puppeteer in your development environment or set
`PUPPETEER_MODULE` to its JavaScript entry point. Set `CHROME_BIN` to select a
local Chrome executable. The portal suite serves local files through request
interception and blocks external requests. For the quiz tests, use the virtual
environment described in [the classroom guide](quiz/README.md).

```bash
node tools/test-portal.mjs
node tools/test-study-tools.mjs
node tools/test-revision.mjs
node tools/test-mentorship.mjs
node tools/test-companion.mjs
node tools/test-offline.mjs
node tools/test-quiz-import.mjs
node tools/test-layout.mjs 320 390 768 1366
quiz/.venv/bin/python -B -m unittest discover -s quiz -p 'test_*.py'
```

The offline suite starts a temporary loopback server under a project subpath
and disconnects it to check real service-worker responses. The companion
suite exercises both normal lecture retrieval and a simulated language
model, including opt-in, failures and cancellation during assessments.

The online assessment suite also needs a **disposable Firestore emulator**
and local copies of `firebase-app.js` and `firebase-firestore.js` from
`https://www.gstatic.com/firebasejs/10.12.0/`. Save those dependencies outside
the repository. Start the emulator in one terminal, using the local rules.

```bash
java -jar /path/to/cloud-firestore-emulator-v1.19.8.jar \
  --host 127.0.0.1 --port 18161 --project_id demo-portal-phase1 \
  --rules firestore.rules --single_project_mode true --single_project_mode_error true
```

In a second terminal run the browser integration suite.

```bash
PORTAL_SDK_DIR=/path/to/firebase-modules node tools/test-assessments.mjs
PORTAL_SDK_DIR=/path/to/firebase-modules node tools/test-faculty-access.mjs
PORTAL_SDK_DIR=/path/to/firebase-modules node tools/test-faculty.mjs
```

This uses synthetic identities, the real Firestore client and local demo data.
It exercises draft publication, timer grants, force-submit, marking, a network
interruption, a deliberately rejected assignment write and retry, group editing,
receipts, and individual grade release. Permission denials are expected for the
rejected writes. The faculty tests check authorization with synthetic
identities, semesters, linked editors, the offline import, report output,
notice publication and withdrawal, stale edits and narrow layouts. The
dashboard test writes synthetic documents and a temporary course notice
in the demo emulator. Stop the emulator after testing. These checks do not deploy
anything. The live portal needs both the site files and the complete
[Firestore rules](firestore.rules) published together.

## The design system

`assets/portal.css` holds the shared colours, type, spacing, borders and
components for the homepage, course guides, blog and lecture notes that
use the portal masthead. Standalone presentations keep their own palettes.

`assets/course-page.css` re-dresses the three course pages that carry their own
bespoke structure (DevOps Automation, Research Methodology, Modelling and
Simulation) without touching their markup or their scripts.

`assets/portal.js` handles theme, navigation, search and the current lecture
picker. The Discrete Mathematics resume record in `portal-last-CSEG2006`
contains the relative path of the last lecture. With storage disabled the page
starts at the first lecture. The course guide and assessment links work without JS.

`assets/learning.js` connects the lesson controls, guides and homepage to
local study records. `assets/learning-page.js` renders the roadmap, saved
lessons and revision views. `assets/learning.css` includes the print layout.

`assets/lesson-nav.js` adds an isolated course bar to standalone lessons.
`assets/lesson-nav.css`, `reading.css`, `c-db-mobile.css` and `python-mobile.css`
adapt the different presentation and reading layouts. The original slide
commands and print layouts remain available. The layout suite checks public
pages for document overflow, automatic zoom, collapsed slide decks and
unreachable course menus at the requested widths.

Dark mode follows the system preference and remembers an explicit choice in
`localStorage`.

## The generators

Edit course guides and lesson bodies directly. The original migration scripts
are kept for reference and refuse to overwrite the redesigned pages. Generate
the homepage from the catalogue and the current course guide.

```bash
python3 tools/gen_home.py      # after editing tools/catalogue.py
```

| file | what it does |
|---|---|
| `build-search-index.py` | crawls the site and writes `assets/search-index.json` |
| `build-learning.py` | validates revision material and generates the study catalogue, links and learning page |
| `build-companion.py` | extracts cited passages from public readings into `assets/companion/` |
| `build-offline.py` | builds the scoped public file list, per-unit sizes and content hashes |
| `catalogue.py` | the course list: titles, codes, sessions, status |
| `gen_home.py` | the home page, from the catalogue and current course guide |
| `lesson_navigation.py` | synchronizes standalone lesson links with the guides and index |
| `shell.py` | shared head, masthead, search and footer |
| `gen_courses.py` | *(migration)* rebuilt the standard course pages |
| `gen_pages.py` | *(migration)* research, about and the blog index |
| `reskin.py` | *(migration)* re-dressed the bespoke pages and blog posts |
| `fix-links.py` | *(migration)* repaired known broken relative paths |

## Local preview

To preview static pages on your computer, bind the file server to loopback.
The command serves the entire checkout, including ignored files.

```bash
npx -y http-server . -a 127.0.0.1 -p 8123 -c-1
```

For a live quiz, follow the [quiz server instructions](quiz/README.md).
Keep question files, rosters, admission slips, databases and exports outside
the checkout.

## Private material

`Claude outputs/` is in `.gitignore`. Question papers and answer keys must
never be committed — GitHub Pages serves every file in the repository at a
guessable URL, whether or not anything links to it.
