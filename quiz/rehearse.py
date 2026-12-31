"""Optional class-sized rehearsal on loopback with disposable data and a test certificate."""
import asyncio
import json
import secrets
import time
import unittest

from tornado.httpclient import AsyncHTTPClient
from tornado.testing import AsyncHTTPSTestCase, gen_test

from test_server import API, sample


class ClassRehearsal(API, AsyncHTTPSTestCase):
    def get_http_client(self):
        # Use Tornado's self-signed loopback fixture. No external addresses or credentials.
        return AsyncHTTPClient(force_instance=True, max_clients=50, defaults=dict(validate_cert=False))

    async def send(self, action, data, cookie=""):
        headers = {"Origin": self.get_url(""), "X-Quiz": "1", "Content-Type": "application/json"}
        if cookie:
            headers["Cookie"] = cookie
        res = await self.http_client.fetch(self.get_url("/api/" + action), method="POST",
                                           headers=headers, body=json.dumps(data), request_timeout=60)
        return json.loads(res.body)["attempt"], res.headers.get("Set-Cookie", "").split(";")[0]

    @gen_test(timeout=180)
    async def test_sitting(self):
        quiz = sample()
        quiz["roster"] = [str(i + 500000) for i in range(150)]
        quiz["questions"] = [
            dict(quiz["questions"][0], id=str(i + 1), question=f"Item {i + 1} • " + "example " * 16)
            for i in range(25)
        ]
        qid = self.db.run(self.db.create, quiz)["id"]
        tickets = self.db.run(self.db.tickets, qid)["tickets"]
        started = time.monotonic()

        async def run_one(ticket):
            a, cookie = await self.send("join", dict(ticket, name="Example", quizId=qid))
            a, _ = await self.send("start", dict(attemptId=a["_id"]), cookie)
            for n in (12, 25):
                save = dict(attemptId=a["_id"], revision=a["revision"], requestId=secrets.token_hex(16),
                            answers={str(i + 1): ["B"] for i in range(n)}, events=[], submit=n == 25)
                a, _ = await self.send("save", save, cookie)
            return a["receipt"]

        receipts = await asyncio.gather(*(run_one(ticket) for ticket in tickets))
        rows = self.db.run(self.db.monitor, qid)["rows"]
        self.assertEqual(len(rows), 150)
        self.assertEqual(len(set(receipts)), 150)
        self.assertEqual({row["receipt"] for row in rows}, set(receipts))
        self.assertTrue(all(row["status"] == "submitted" and row["score"] == 25 for row in rows))
        print(f"150 students, 25 questions, 600 HTTPS requests, 150 confirmed submissions "
              f"with expected scores in {time.monotonic() - started:.2f} seconds on loopback.")


if __name__ == "__main__":
    unittest.main()
