"""Plain text lesson records shared by the three pairs of syllabus units."""
from typing import NamedTuple


class L(NamedTuple):
    title: str
    intro: str
    concepts: list[tuple[str, str]]
    code: str
    worked: tuple[str, list[str]]
    frames: tuple[str, list[tuple[list[str], list[int], str]]]
    practice: list[tuple[str, str]]
