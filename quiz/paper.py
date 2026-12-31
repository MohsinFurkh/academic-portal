"""Validation, public views and exact-match marking for the local quiz."""
import re
from decimal import Decimal


class Problem(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def require(condition, message="Invalid request.", status=400):
    if not condition:
        raise Problem(status, message)


def fields(obj, *names):
    require(isinstance(obj, dict) and obj.keys() == set(names), "Unexpected or missing fields.")


def integer(value, low, high, label):
    require(type(value) is int and low <= value <= high,
            f"{label} must be an integer between {low} and {high}.")
    return value


def text(value, size, label, *, optional=False):
    require(isinstance(value, str) and len(value) <= size and (optional or value.strip())
            and not re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]", value),
            f"Invalid {label} (maximum {size} characters).")
    return value.strip()


def sap_id(value):
    require(isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,40}", value),
            "Check the SAP ID. Use only letters, digits, hyphens and underscores.")
    return value


def validate_paper(data):
    fields(data, "title", "instructions", "durationMinutes", "readingMinutes", "marksPerQuestion",
           "negativeMarks", "maxViolations", "shuffle", "active", "roster", "questions")
    roster = data["roster"]
    require(isinstance(roster, list) and 1 <= len(roster) <= 2000, "Supply 1–2,000 SAP IDs.")
    require(len({sap_id(s) for s in roster}) == len(roster), "Remove duplicate SAP IDs.")
    text(data["title"], 200, "title")
    text(data["instructions"], 10000, "instructions", optional=True)
    integer(data["durationMinutes"], 1, 360, "Duration")
    integer(data["readingMinutes"], 0, 30, "Reading time")
    integer(data["maxViolations"], 1, 10, "Violation limit")
    for field, minimum in (("marksPerQuestion", 0.01), ("negativeMarks", 0)):
        n = data[field]
        require(type(n) in (int, float) and minimum <= n <= 1000 and
                Decimal(str(n)) * 100 == int(Decimal(str(n)) * 100),
                f"Use {minimum} to 1000 with at most two decimal places for {field}.")
    require(type(data["active"]) is bool and type(data["shuffle"]) is bool)
    questions = data["questions"]
    require(isinstance(questions, list) and 1 <= len(questions) <= 300, "Supply 1–300 questions.")
    for i, q in enumerate(questions, 1):
        fields(q, "id", "question", "explanation", "topic", "multi", "shuffleOptions", "options", "correct")
        require(q["id"] == str(i), "Question IDs must be sequential from 1.")
        text(q["question"], 20000, "question")
        text(q["explanation"], 20000, "explanation", optional=True)
        text(q["topic"], 500, "topic", optional=True)
        require(type(q["multi"]) is bool and type(q["shuffleOptions"]) is bool)
        opts = q["options"]
        require(isinstance(opts, list) and 2 <= len(opts) <= 26, f"Q{i} needs 2–26 options.")
        for j, opt in enumerate(opts):
            fields(opt, "key", "text")
            require(opt["key"] == chr(65 + j), "Options must be labelled consecutively from A.")
            text(opt["text"], 10000, "option")
        require(q["correct"] and valid_selection(q, q["correct"]), f"Check the answer key for Q{i}.")
    return {k: v for k, v in data.items() if k not in ("roster", "active")}


def valid_selection(question, keys):
    options = {o["key"] for o in question["options"]}
    return (isinstance(keys, list) and len(keys) <= (len(options) if question["multi"] else 1)
            and all(isinstance(k, str) and k in options for k in keys) and len(keys) == len(set(keys)))


def validate_answers(paper, answers):
    questions = {q["id"]: q for q in paper["questions"]}
    require(isinstance(answers, dict) and answers.keys() <= questions.keys() and
            all(valid_selection(questions[key], keys) for key, keys in answers.items()),
            "Invalid answer selection.")


def student_view(paper, attempt, now, *, show_paper):
    quiz = {k: paper[k] for k in ("id", "title", "instructions", "durationMinutes", "readingMinutes",
                                  "marksPerQuestion", "negativeMarks", "shuffle", "totalQuestions")}
    quiz["maxViolations"] = attempt["limit"]
    if show_paper and attempt["status"] == "in-progress":
        quiz["questions"] = [
            {k: q[k] for k in ("id", "question", "multi", "shuffleOptions", "options")}
            for q in paper["questions"]
        ]
    visible = ("_id", "name", "sapId", "status", "readyAt", "startedAt", "deadline", "extraMinutes",
               "order", "answers", "violations", "revision", "receipt", "submitReason", "submittedAt",
               "generation", "lastRequestId")
    return {"now": now, "quiz": quiz, "attempt": {k: attempt[k] for k in visible}}


def grade(paper, answers):
    # Decimal input is restricted to whole hundredths. Round only for transport.
    marks = Decimal(str(paper["marksPerQuestion"]))
    penalty = Decimal(str(paper["negativeMarks"]))
    right = wrong = 0
    for q in paper["questions"]:
        selected = answers.get(q["id"])
        if selected:
            if set(selected) == set(q["correct"]):
                right += 1
            else:
                wrong += 1
    return {"score": float(right * marks - wrong * penalty), "correctCount": right,
            "maxScore": float(len(paper["questions"]) * marks), "graded": True}
