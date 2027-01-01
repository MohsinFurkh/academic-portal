"""The course catalogue.

Every figure here is taken from the existing pages; nothing is invented.
`units` / `items` are counts of material that actually exists on disk.
`status` is one of: current, completed, archived, empty.
"""

# A legacy evaluation form is listed in a lab guide for navigation only.
# Keep it out of study downloads, lecture retrieval and companion links.
ASSESSMENT_FORMS = {"Database Systems/database_lab_viva.html"}

# Stable IDs shared by course links and browser-local learning records.
IDS = {
    "Discrete Mathematics": "math", "Machine Learning Foundations": "ml",
    "Devops Overview": "overview", "DevOps": "devops", "DevOps Automation": "automation",
    "Modeling and Simulation": "simulation", "Research Methodology": "research",
    "Python Programming": "python", "Object Oriented Programming": "java",
    "C Programming": "c", "Database Systems": "database", "Data Structures and Algorithms": "dsa",
}

SESSIONS = [
    {
        "key": "current",
        "name": "Current teaching",
        "period": "January – May 2027",
        "quiet": False,
        "note": "Lecture notes, worked examples and practice for the current semester.",
    },
    {
        "key": "open",
        "name": "Open courses",
        "period": "Self-paced",
        "quiet": False,
        "note": "Not tied to a semester or a timetable. Written to be worked through "
                "alone, in order, by anyone who wants the mathematics as well as the "
                "algorithms.",
    },
    {
        "key": "completed",
        "name": "Completed courses",
        "period": "June – December 2026",
        "quiet": True,
        "note": "Course materials remain available for revision.",
    },
    {
        "key": "previous",
        "name": "Previous session",
        "period": "August 2025 – June 2026",
        "quiet": True,
        "note": "Complete and left online for revision.",
    },
    {
        "key": "archive",
        "name": "Archive",
        "period": "Prior to August 2025",
        "quiet": True,
        "note": "Earlier subjects. Some hold only a few topics; where a subject is "
                "empty it is marked so, rather than hidden.",
    },
]

COURSES = [
    # ---- Current ---------------------------------------------------------
    {
        "dir": "Discrete Mathematics",
        "title": "Discrete Mathematics",
        "code": "CSEG2006",
        "audience": "B.Tech AI/ML",
        "aliases": "BTech",
        "field": "Core CS",
        "session": "current",
        "status": "current",
        "desc": "Discrete Mathematical Structures covers logic, relations, number theory, "
                "induction, counting, graph theory and network science with worked examples "
                "and interactive exercises.",
        "meta": ["7 units", "45 lectures"],
    },

    {
        "dir": "Data Structures and Algorithms",
        "title": "Data Structures &amp; Algorithms",
        # CSEG2079 applies to the B.Tech section only. Keep the shared DSA ID.
        "code": "",
        "search_code": "CSEG2079",
        "syllabus_code": "CSEG1043",
        "audience": "MSc Data Science · B.Tech CSE (CSEG2079)",
        "aliases": "DSA Algorithms and Data Structures BTech",
        "field": "Core CS",
        "session": "current",
        "status": "current",
        "desc": "Interactive C lessons on arrays, linked lists, stacks, queues, trees, heaps, hash tables, graphs, sorting and searching.",
        "meta": ["6 units", "60 lectures", "10 labs"],
    },

    # ---- Open ------------------------------------------------------------
    {
        "dir": "Machine Learning Foundations",
        "title": "Machine Learning Foundations",
        "code": "",
        "field": "Mathematics &amp; ML",
        "session": "open",
        "status": "current",
        "desc": "Machine learning from first principles, deriving every step rather "
                "than quoting it: the functions, calculus, linear algebra and "
                "probability it rests on, then the classical algorithms built on top. "
                "Interactive lectures with editable Python that runs in the browser.",
        "meta": ["2 of 4 phases", "26 lectures", "Self-paced"],
    },

    # ---- Completed -------------------------------------------------------
    {
        "dir": "Devops Overview",
        "title": "DevOps Overview",
        "code": "CSDV3016",
        "field": "Software Engineering",
        "session": "completed",
        "status": "completed",
        "desc": "The evolution from waterfall to agile, the DevOps principles that "
                "followed, the CI/CD toolchain, distributed version control, and "
                "monitoring through to DevSecOps.",
        "meta": ["5 units", "18 lectures"],
    },
    {
        "dir": "DevOps",
        "title": "DevOps",
        "code": "CSDV3017",
        "field": "Software Engineering",
        "session": "completed",
        "status": "completed",
        "desc": "DevOps in depth: business context and team dynamics, adoption and "
                "architecture, core practices, tooling, testing and deployment, and "
                "issue tracking.",
        "meta": ["7 units", "18 lectures"],
    },
    {
        "dir": "DevOps Automation",
        "title": "DevOps Automation",
        "code": "CSDV2008",
        "field": "Linux &amp; Automation",
        "session": "completed",
        "status": "completed",
        "desc": "The software delivery pipeline, Linux automation scenarios, cron "
                "scheduling, the Linux environment, and production-quality shell "
                "scripting. Activity-led, with a terminal open throughout.",
        "meta": ["5 units", "10 lectures", "Syllabus PDF"],
    },
    {
        "dir": "Modeling and Simulation",
        "title": "Modelling and Simulation",
        "code": "CSEG8003",
        "field": "Computational Science",
        "session": "completed",
        "status": "completed",
        "desc": "Simulation basics and numerical error, agent-based and complex-system "
                "models, parallel and distributed simulation, probability and statistics "
                "for simulation, and results analysis.",
        "meta": ["5 units", "Unit notes", "10 experiments"],
    },
    {
        "dir": "Research Methodology",
        "title": "Research Methodology in CS",
        "code": "CSEG3060",
        "field": "Research Practice",
        "session": "completed",
        "status": "completed",
        "desc": "Formulating a research problem, research methods in computing science, "
                "literature study and research ethics, technical writing and proposals, "
                "and intellectual property and patents.",
        "meta": ["6 units", "30 lecture decks", "2 unit notes"],
    },

    # ---- Previous session -------------------------------------------------
    {
        "dir": "Python Programming",
        "title": "Python Programming",
        "code": "",
        "field": "Programming",
        "session": "previous",
        "status": "completed",
        "desc": "Python from the interpreter up: collections and functions, files and "
                "exceptions, GUI programming and data connectivity, object orientation, "
                "and data analysis with NumPy and pandas.",
        "meta": ["6 units", "29 published lectures", "12 lab experiments"],
    },
    {
        "dir": "Object Oriented Programming",
        "title": "Object Oriented Programming",
        "code": "",
        "field": "Programming",
        "session": "previous",
        "status": "completed",
        "desc": "Object orientation in Java: classes, inheritance, packages and "
                "interfaces, exceptions and threads, generics and lambdas, Swing and "
                "JDBC, collections, and a capstone project.",
        "meta": ["6 units", "Unit I published", "3 slide decks"],
    },
    {
        "dir": "C Programming",
        "title": "C Programming",
        "code": "",
        "field": "Programming",
        "session": "previous",
        "status": "completed",
        "desc": "Computing fundamentals and the C language: control flow, arrays and "
                "functions, structures and pointers, files and memory management, and "
                "the preprocessor and libraries.",
        "meta": ["6 units", "25 lectures", "5 labs · project"],
    },
    {
        "dir": "Database Systems",
        "title": "Database Management Systems",
        "code": "",
        "field": "Data Systems",
        "session": "previous",
        "status": "completed",
        "desc": "Relational databases and SQL, transaction management, storage and "
                "indexing, distributed and NoSQL systems, dimensional design, and case "
                "studies.",
        "meta": ["6 units", "26 lectures", "13 labs"],
    },

    # ---- Archive ----------------------------------------------------------
    {"dir": "Operating Systems", "title": "Operating Systems", "code": "",
     "field": "Core CS", "session": "archive", "status": "empty",
     "desc": "No material published yet.", "meta": []},
    {"dir": "Computer Networks", "title": "Computer Networks", "code": "",
     "field": "Core CS", "session": "archive", "status": "empty",
     "desc": "No material published yet.", "meta": []},
    {"dir": "Computer Architecture", "title": "Computer Architecture", "code": "",
     "field": "Core CS", "session": "archive", "status": "empty",
     "desc": "No material published yet.", "meta": []},
    {"dir": "Compiler Design", "title": "Compiler Design", "code": "",
     "field": "Core CS", "session": "archive", "status": "empty",
     "desc": "No material published yet.", "meta": []},
    {"dir": "Theory of Computation", "title": "Theory of Computation", "code": "",
     "field": "Core CS", "session": "archive", "status": "empty",
     "desc": "No material published yet.", "meta": []},
    {"dir": "Software Engineering", "title": "Software Engineering", "code": "",
     "field": "Core CS", "session": "archive", "status": "empty",
     "desc": "No material published yet.", "meta": []},
    {"dir": "Artificial Intelligence", "title": "Artificial Intelligence", "code": "",
     "field": "Core CS", "session": "archive", "status": "empty",
     "desc": "No material published yet.", "meta": []},
]

STATUS_LABEL = {
    "current": "Current",
    "completed": "Completed",
    "archived": "Archived",
    "empty": "No material",
}


def by_session(key):
    return [c for c in COURSES if c["session"] == key]
