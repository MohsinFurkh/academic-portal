#!/usr/bin/env bash
# Rebuild the search index, standalone lesson navigation and study tools.
#
# This is the only build step the site has. Run it after adding or removing
# material so the new files become findable:
#
#     ./tools/build.sh
#
# The page generators next to this script (gen_courses.py,
# gen_pages.py, reskin.py) were one-shot migration tools used for the 2026
# redesign. They read each ORIGINAL page and wrote the redesigned one over it.
# Now that the redesign is committed, the HTML files are the source of truth
# and are edited directly -- re-running those generators would parse their own
# output, and would discard any edit made since. They refuse to run for that
# reason. They are kept for reference, not for routine use.
#
# The DSA course and home page are maintained generators. Edit tools/dsa/
# and tools/catalogue.py, then run ./tools/build.sh --home.
#
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "${1:-}" = "--check" ]; then
    python3 tools/gen_dsa.py --check
    python3 tools/gen_home.py --check
    python3 tools/build-search-index.py --check
    python3 tools/lesson_navigation.py --check
    python3 tools/build-learning.py --check
    python3 tools/build-companion.py --check
    python3 tools/build-offline.py --check
    python3 tools/check-links.py
    node tools/test-courses.js
    node tools/test-companion-core.mjs
    node tools/test-offline-worker.mjs
    node --experimental-vm-modules assignment/test_submission.mjs
    node tools/test-faculty-data.mjs
    node tools/test-faculty-sources.mjs
    node tools/test-reports.mjs
    exit 0
fi

if [ "${1:-}" = "--home" ]; then
    echo "regenerating the home page from tools/catalogue.py..."
    python3 tools/gen_dsa.py
    python3 tools/gen_home.py
fi

python3 tools/build-search-index.py
python3 tools/lesson_navigation.py
python3 tools/build-learning.py
python3 tools/build-companion.py
python3 tools/build-offline.py
python3 tools/check-links.py
