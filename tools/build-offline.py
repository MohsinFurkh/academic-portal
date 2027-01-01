#!/usr/bin/env python3
"""Build the public offline allowlist. Never crawl arbitrary page links or cache a directory."""
import argparse
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import posixpath
import re
import subprocess
from urllib.parse import unquote, urlsplit

from catalogue import ASSESSMENT_FORMS, COURSES

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "offline-catalogue.js"
# Public routes and their shared static dependencies, including scripts loaded lazily.
# No Firebase configuration, instructor pages, assessment entry points or submissions.
CORE = {
    "index.html", "learning.html", "research.html", "manifest.webmanifest",
    "images/icon.jpg", "images/app-192.png", "images/app-512.png",
    "assets/search-index.json", "assets/learning-index.js", "assets/learning-page.js",
    "assets/portal.css", "assets/portal.js", "assets/learning.css", "assets/learning.js",
    "assets/reading.css", "assets/lesson-nav.css", "assets/lesson-nav.js",
    "assets/c-db-mobile.css", "assets/c-db-mobile.js", "assets/python-mobile.css",
    "assets/python-mobile.js", "assets/course-page.css", "assets/offline.js",
    "assets/assessment-lock.js", "assets/companion.js", "assets/companion-core.js",
    "assets/companion.css", "css/style.css", "js/script.js",
    "assets/dsa.css", "assets/dsa.js", "Discrete Mathematics/assets/course.css", "Discrete Mathematics/assets/course.js",
    "Research Methodology/assets/notes.css", "Research Methodology/assets/notes.js",
    "Modeling and Simulation/assets/notes.css", "Modeling and Simulation/assets/notes.js",
    "DevOps Automation/assets/deck.css", "DevOps Automation/assets/deck.js",
}
EXTRAS = {
    "assets/mentorship.css", "assets/mentorship.js",
    "research-resources/proposal-template.md", "research-resources/literature-review-template.md",
    "research-resources/reproducibility-checklist.md",
}
RESTRICTED = re.compile(r"(?:^|[/_. -])(?:admin|private|firebase|faculty|quiz|exam|assignment|"
                        r"attempts?|submissions?|roster|answers?|selftest|test|solutions?)(?:[/_. -]|$)", re.I)


class Images(HTMLParser):
    """Only pack actual local images used by the lesson. Never follow anchors, forms or embeds."""

    def __init__(self, page):
        super().__init__()
        self.page = page
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        if tag != "img":
            return
        src = urlsplit(dict(attrs).get("src") or "")
        if src.scheme or src.netloc or src.query or not src.path:
            return
        path = posixpath.normpath(posixpath.join(posixpath.dirname(self.page), unquote(src.path)))
        if (path.split("/")[0] == self.page.split("/")[0] and
                path.lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg")) and
                not RESTRICTED.search(path)):
            self.paths.add(path)


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def catalogue():
    public = set(subprocess.check_output(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        cwd=ROOT, text=True).split("\0"))
    core = CORE | (EXTRAS & public)
    source = (ROOT / "assets/learning-index.js").read_text(encoding="utf-8")
    courses = json.loads(source.split("window.portalCourses = ", 1)[1].strip().removesuffix(";"))
    roots = {c["dir"] for c in COURSES if c["status"] != "empty"}
    units, images, excluded = {}, {}, []
    for course in courses:
        guide = course["guide"]
        folder = guide.split("/")[0]
        if folder not in roots or guide != folder + "/index.html" or not re.fullmatch("[a-z0-9-]+", course["id"]):
            raise ValueError(f"Unrecognised course guide: {guide}")
        core.add(guide)
        for i, unit in enumerate(course["units"], 1):
            key = f"{course['id']}:{i}"
            lessons = []
            for item in unit["items"]:
                path = item["path"]
                if path in ASSESSMENT_FORMS or RESTRICTED.search(path):
                    excluded.append(path)
                    continue
                if not path.startswith(folder + "/") or not path.endswith(".html"):
                    raise ValueError(f"Unexpected lecture in offline list: {path}")
                validate(path, public)
                html = (ROOT / path).read_text(encoding="utf-8")
                if "<img" in html.lower():
                    parser = Images(path)
                    parser.feed(html)
                    if parser.paths:
                        images[path] = sorted(parser.paths)
                lessons.append(path)
            units[key] = {"lessons": lessons, "corpus": f"assets/companion/{course['id']}-{i}.js"}

    def files(unit):
        result = {unit["corpus"], *unit["lessons"]}
        for page in unit["lessons"]:
            result.update(images.get(page, []))
        return result

    digest, sizes = {}, {}
    resources = core.union(*(files(u) for u in units.values()))
    for path in sorted(resources):
        validate(path, public)
        data = (ROOT / path).read_bytes()
        digest[path] = hashlib.sha256(data).hexdigest()
        sizes[path] = len(data)
    for unit in units.values():
        unit["size"] = sum(sizes[path] for path in files(unit))
    result = {"core": sorted(core), "hashes": digest, "images": images,
              "units": units, "disabledPaths": sorted(excluded)}
    result["version"] = hashlib.sha256(encode(result).encode()).hexdigest()[:20]
    return result


def validate(path, public):
    target = ROOT / path
    if (path not in public or not target.is_file() or target.resolve() != target or
            not target.is_relative_to(ROOT) or "\\" in path or ".." in path.split("/") or
            any(mark in path for mark in "?#%:")):
        raise ValueError(f"Expected a public, local offline file: {path}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    opts = parser.parse_args()
    data = catalogue()
    payload = "// Generated by tools/build-offline.py. Public study material only.\n"
    payload += "self.PORTAL_OFFLINE = " + encode(data) + ";\n"
    if not OUTPUT.exists() or OUTPUT.read_text(encoding="utf-8") != payload:
        if opts.check:
            raise SystemExit("Offline catalogue is stale. Run ./tools/build.sh to rebuild it.")
        OUTPUT.write_text(payload, encoding="utf-8")
    count = sum(len(u["lessons"]) for u in data["units"].values())
    print(f"Offline library: {len(data['units'])} units, {count} resources, "
          f"{len(data['core'])} shared files. {len(data['disabledPaths'])} excluded.")


if __name__ == "__main__":
    main()
