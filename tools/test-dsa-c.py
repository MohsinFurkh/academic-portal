#!/usr/bin/env python3
"""Check the exact C shown to students, including every lab's printed result."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1] / "Data Structures and Algorithms"
FLAGS = ["cc", "-std=c11", "-Wall", "-Wextra", "-Werror", "-pedantic"]
compiled = pseudocode = labs = 0
with TemporaryDirectory() as tmp:
    binary = str(Path(tmp) / "experiment")
    for file in sorted(ROOT.glob("Unit */L*.html")):
        doc = BeautifulSoup(file.read_text(), "html.parser")
        if file.name.startswith("Lab"):
            program, command, expected = [block.get_text() for block in doc.select("#reference code")]
            assert file.stem.lower() + ".c" in command
            subprocess.run(FLAGS + ["-x", "c", "-", "-o", binary], input=program, text=True, check=True)
            result = subprocess.run([binary], capture_output=True, text=True, check=True, timeout=5)
            assert result.stdout.strip() == expected, (file, result.stdout, expected)
            labs += 1
        else:
            code = doc.select_one("#method code").get_text()
            if code.startswith("// Pseudocode"):
                pseudocode += 1
                continue
            subprocess.run(FLAGS + ["-x", "c", "-fsyntax-only", "-"], input=code, text=True, check=True)
            compiled += 1
assert compiled + pseudocode == 60 and labs == 10
print(f"DSA: {compiled} C11 lecture snippets compiled, {pseudocode} pseudocode listings, {labs} lab outputs verified.")
