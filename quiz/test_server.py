"""HTTP boundary tests. Bind only ephemeral loopback sockets with synthetic data."""
from argparse import Namespace
import asyncio
from ipaddress import ip_network
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

from tornado.testing import AsyncHTTPTestCase, AsyncHTTPSTestCase, gen_test

from paper import Problem
from server import Listener, Service, Store, application, backup, classroom, private_path


def sample():
    return dict(title="Practice", instructions="Choose one.", readingMinutes=0, durationMinutes=10,
                active=True, roster=["5001"], marksPerQuestion=1, negativeMarks=0, maxViolations=2,
                shuffle=True, questions=[dict(
                    id="1", question="Sample", multi=False, shuffleOptions=True, topic="Logic",
                    options=[dict(key="A", text="Yes"), dict(key="B", text="No")],
                    correct=["B"], explanation="Private marking note")])


class BoundaryTests(unittest.TestCase):
    def test_network_configuration(self):
        args = Namespace(lan=None, allow=None, cert=None, key=None, port=8765, hostname=None)
        self.assertEqual(classroom(args), (None, None))
        args.lan = "192.168.50.10"
        with self.assertRaises(ValueError):
            classroom(args)
        options = AsyncHTTPSTestCase.default_ssl_options()
        args.cert, args.key = options["certfile"], options["keyfile"]
        for network in ("0.0.0.0/0", "192.168.0.0/16", "192.168.51.0/24", "192.168.50.10/24"):
            args.allow = network
            with self.assertRaises(ValueError):
                classroom(args)
        args.allow = "192.168.50.0/24"
        args.hostname = "quiz.school.example"
        listener, tls = classroom(args)
        self.assertIsNotNone(tls)
        self.assertEqual(listener.url, "https://quiz.school.example:8765")
        request = SimpleNamespace(remote_ip="192.168.50.22", protocol="https",
                                  host="quiz.school.example:8765", headers={}, method="GET")
        listener.check(request)
        request.remote_ip = "192.168.51.22"
        request.headers["X-Forwarded-For"] = "192.168.50.22"
        with self.assertRaises(Problem):
            listener.check(request)
        args.lan, args.allow = "203.0.113.8", "203.0.113.0/24"
        with self.assertRaises(ValueError):
            classroom(args)

    def test_backup_is_independent_and_never_overwritten(self):
        with self.assertRaises(ValueError):
            private_path(Path(__file__).parent / "live.sqlite3")
        with TemporaryDirectory() as directory:
            db = Path(directory) / "original.sqlite3"
            target = db.with_name("copy.sqlite3")
            store = Store(db)
            try:
                qid = store.run(store.create, sample())["id"]
                backup(db, target)
                with self.assertRaises(FileExistsError):
                    backup(db, target)
                store.run(store.activate, qid, {"active": False})
                restored = Store(target)
                try:
                    self.assertTrue(restored.run(restored.monitor, qid)["quiz"]["active"])
                finally:
                    restored.db.close()
            finally:
                store.db.close()


class API:
    def get_app(self):
        self.directory = TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        is_tls = self.get_protocol() == "https"
        network = ip_network("127.0.0.0/8") if is_tls else None
        listener = Listener("127.0.0.1", self.get_http_port(), network)
        self.db = Store(Path(self.directory.name) / "quiz.sqlite3")
        self.svc = Service(self.db, listener.url)
        self.addCleanup(self.svc.close)
        return application(self.svc, listener)

    def call(self, path, data=None, *, cookie="", status=200, **headers):
        values = {"X-Quiz": "1", "Content-Type": "application/json", "Origin": self.get_url("")}
        if cookie:
            values["Cookie"] = cookie
        values.update(headers)
        response = self.fetch(path, method="GET" if data is None else "POST", headers=values,
                              body=None if data is None else json.dumps(data))
        self.assertEqual(response.code, status, (path, response.body[:250]))
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        return json.loads(response.body), response.headers.get("Set-Cookie", "")


class FacultyHTTP(API, AsyncHTTPTestCase):
    def test_exact_origin_host_and_files(self):
        page = self.fetch("/")
        self.assertEqual(page.code, 200)
        self.assertIn("frame-ancestors 'none'", page.headers["Content-Security-Policy"])
        for path in ("/admin.html", "/student.js", "/common.js", "/selftest.html"):
            self.assertEqual(self.fetch(path).code, 200)
        for path in ("/server.py", "/quiz.sqlite3", "/README.md", "/firestore.rules", "/.git/config"):
            self.assertEqual(self.fetch(path).code, 404)
        self.assertEqual(self.fetch("/api/quizzes").code, 403)
        self.call("/api/quizzes", status=403, Host="example.org")
        self.call("/api/admin/login", {"password": self.svc.password}, Origin="null", status=403)
        self.call("/api/admin/login", {"password": self.svc.password}, status=415,
                  **{"Content-Type": "text/plain"})
        self.call("/api/admin/quizzes", status=401)
        self.call("/api/state", status=401)
        self.call("/api/start", {}, status=401)
        self.call("/api/save", {}, status=401)

    def test_local_login_and_logout(self):
        self.call("/api/admin/login", {"password": "wrong"}, status=401)
        session, cookie = self.call("/api/admin/login", {"password": self.svc.password})
        self.assertTrue(session["authenticated"])
        self.assertIn("HttpOnly", cookie)
        self.assertIn("SameSite=Strict", cookie)
        cookie = cookie.split(";")[0]
        result, _ = self.call("/api/admin/quizzes", sample(), cookie=cookie)
        url = "/api/admin/quizzes/" + result["id"]
        self.call(url + "/tickets", status=401)
        tickets, _ = self.call(url + "/tickets", cookie=cookie)
        self.assertEqual(len(tickets["tickets"]), 1)
        self.call(url + "/entry", {"locked": True}, status=401)
        self.call(url + "/entry", {"locked": True}, cookie=cookie)
        self.assertTrue(self.call(url, cookie=cookie)[0]["quiz"]["entryLocked"])
        self.call(url + "/active", {"active": False}, cookie=cookie)
        self.assertEqual(self.call("/api/quizzes")[0]["quizzes"], [])
        self.call("/api/admin/logout", {}, cookie=cookie)
        self.call(url, cookie=cookie, status=401)

    def test_failed_signins_throttled(self):
        for i in range(8):
            self.call("/api/admin/login", {"password": f"incorrect{i}"}, status=401)
        self.call("/api/admin/login", {"password": "incorrect"}, status=429)


class ClassroomHTTPS(API, AsyncHTTPSTestCase):
    @gen_test
    async def test_simultaneous_valid_logins_are_not_failed_logins(self):
        data = sample()
        data["roster"] = [str(i) for i in range(15)]
        qid = self.db.run(self.db.create, data)["id"]
        tickets = self.db.run(self.db.tickets, qid)["tickets"]
        claims = [self.svc.run(self.svc.admit, dict(t, name="Test", quizId=qid),
                               "127.0.0.1", "", f"session-{i}") for i, t in enumerate(tickets)]
        results = await asyncio.gather(*claims)
        self.assertEqual({s["attempt"]["sapId"] for s in results}, set(data["roster"]))

    def test_failed_student_signins_are_throttled(self):
        data = dict(quizId="closed", sapId="1001", name="Test", code="unused")
        for _ in range(8):
            self.call("/api/join", data, status=403)
        self.call("/api/join", data, status=429)

    def test_no_faculty_routes_and_saves_require_real_session(self):
        self.assertEqual(self.fetch("/admin.html").code, 404)
        self.assertEqual(self.fetch("/admin.js").code, 404)
        self.call("/api/admin/session", status=404)
        self.call("/api/admin/login", {"password": self.svc.password}, status=404)
        self.call("/api/admin/quizzes", status=404, **{"X-Forwarded-For": "127.0.0.1"})
        qid = self.db.run(self.db.create, sample())["id"]
        ticket = self.db.run(self.db.tickets, qid)["tickets"][0]
        result, _ = self.call("/api/quizzes")
        self.assertEqual(result["quizzes"], [{"id": qid, "title": "Practice"}])
        data = dict(quizId=qid, name="Student", **ticket)
        state, cookie = self.call("/api/join", data)
        self.assertNotIn("questions", state["quiz"])
        self.assertTrue(cookie.startswith("__Host-quiz="))
        for flag in ("HttpOnly", "Secure", "SameSite=Strict"):
            self.assertIn(flag, cookie)
        cookie = cookie.split(";")[0]
        self.call("/api/join", data, status=403)
        self.call("/api/admin/quizzes/" + qid, cookie=cookie, status=404)
        aid = state["attempt"]["_id"]
        state, _ = self.call("/api/start", {"attemptId": aid}, cookie=cookie)
        self.assertNotIn("Private marking note", json.dumps(state))
        self.assertNotIn("correct", state["quiz"]["questions"][0])
        save = dict(attemptId=aid, requestId="sample-request-001", revision=state["attempt"]["revision"],
                    answers={"1": ["B"]}, events=[], submit=True)
        self.call("/api/save", {**save, "score": 50}, cookie=cookie, status=400)
        final, _ = self.call("/api/save", save, cookie=cookie)
        self.assertNotIn("score", final["attempt"])
        self.assertEqual(final["attempt"]["status"], "submitted")
        self.assertEqual(self.db.run(self.db.monitor, qid)["rows"][0]["score"], 1)
        self.call("/api/leave", {"attemptId": aid}, cookie=cookie)
        self.call("/api/state", cookie=cookie, status=401)
