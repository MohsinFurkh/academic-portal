#!/usr/bin/env python3
"""Run the classroom quiz locally. See README.md for LAN setup and recovery."""
import argparse
import asyncio
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from dataclasses import dataclass
from ipaddress import ip_address, ip_network
import json
import logging
import os
from pathlib import Path
import re
import secrets
import sqlite3
import ssl
import time

from tornado.httpserver import HTTPServer
from tornado.httputil import ParseBodyConfig, ParseMultipartConfig, set_parse_body_config
from tornado.ioloop import PeriodicCallback
from tornado.web import Application, RequestHandler

from paper import Problem, fields, require, text
from store import Store

HERE = Path(__file__).resolve().parent
DEFAULT_DB = Path.home() / ".local/share/academic-quiz/quiz.sqlite3"
PRIVATE = [ip_network(s) for s in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")]
STUDENT_FILES = {"index.html", "styles.css", "api.js", "common.js", "proctor.js", "student.js"}
LOCAL_FILES = {"admin.html", "admin.js", "selftest.html", "selftest.js"}
ADMIN_QUIZ = re.compile(r"/api/admin/quizzes/([0-9a-f]{24})(?:/(tickets|active|entry|submit|rescue))?")


@dataclass(frozen=True)
class Listener:
    host: str
    port: int
    network: object = None
    hostname: str = ""

    @property
    def local(self):
        return self.network is None

    @property
    def url(self):
        scheme = "http" if self.local else "https"
        return f"{scheme}://{self.hostname or self.host}:{self.port}"

    def check(self, request):
        # The listener, not a client header, determines faculty access.
        peer = ip_address(request.remote_ip)
        allowed = str(peer) == "127.0.0.1" if self.local else peer in self.network
        require(allowed, "Outside the classroom network.", 403)
        origin = f"{request.protocol}://{request.host}"
        origins = {self.url}
        if self.local:
            origins.add(f"http://localhost:{self.port}")
        require(origin in origins, "Use the printed server address.", 403)
        if request.method == "POST" or "Origin" in request.headers:
            require(request.headers.get("Origin") == origin, "Wrong origin.", 403)


class Service:
    def __init__(self, store, student_url):
        self.store = store
        self.student_url = student_url
        self.password = secrets.token_urlsafe(18)
        self.admin_sessions = {}
        self.failures = {}
        self.worker = ThreadPoolExecutor(max_workers=1)
        self.pending = 0

    async def run(self, operation, *args):
        require(self.pending < 512, "Server busy. Please retry.", 503)
        self.pending += 1
        try:
            return await asyncio.get_running_loop().run_in_executor(
                self.worker, self.store.run, operation, *args)
        finally:
            self.pending -= 1

    def close(self):
        self.worker.shutdown(wait=True)
        self.store.db.close()

    def admit(self, now, data, peer, token, new_token):
        # Run the check and the claim on the same serial worker. Concurrent
        # successful joins from one address must not look like failed logins.
        self.throttle(peer)
        result = self.store.join(now, data, peer, token, new_token)
        self.failures.pop(peer, None)
        return result

    def throttle(self, key):
        now = time.monotonic()
        recent = [t for t in self.failures.get(key, []) if now - t < 60]
        require(len(recent) < 8, "Too many failed sign-ins. Wait a minute before retrying.", 429)
        self.failures[key] = recent + [now]


class Handler(RequestHandler):
    def initialize(self, service, listener):
        self.service = service
        self.listener = listener

    def set_default_headers(self):
        self.set_header("Cache-Control", "no-store")
        self.set_header("X-Content-Type-Options", "nosniff")
        self.set_header("Referrer-Policy", "same-origin")
        self.set_header("Cross-Origin-Resource-Policy", "same-origin")
        self.set_header("X-Frame-Options", "DENY")
        self.set_header("Content-Security-Policy",
                        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                        "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")

    async def get(self):
        try:
            self.listener.check(self.request)
            path = self.request.path
            if not path.startswith("/api/"):
                self.asset(path)
                return
            require(self.request.headers.get("X-Quiz") == "1", "Use the classroom application.", 403)
            data = {}
            if self.request.method == "POST":
                require(self.request.headers.get("Content-Type", "").split(";")[0].strip() == "application/json",
                        "JSON is required.", 415)
                try:
                    data = json.loads(self.request.body.decode("utf-8"))
                except (ValueError, RecursionError):
                    raise Problem(400, "Malformed JSON.") from None
                require(isinstance(data, dict))
            if path.startswith("/api/admin/"):
                require(self.listener.local, "Not found.", 404)
                result = await self.faculty(path, data)
            else:
                result = await self.student(path, data)
            self.finish(result)
        except Problem as error:
            self.set_status(error.status)
            self.finish({"error": str(error)})
        except sqlite3.Error:
            logging.exception("Quiz database operation failed")
            self.set_status(503)
            self.finish({"error": "Database unavailable. Keep this tab open and tell your instructor."})

    post = get

    def asset(self, path):
        name = "index.html" if path == "/" else path[1:]
        require(self.request.method == "GET" and
                (name in STUDENT_FILES or self.listener.local and name in LOCAL_FILES), "Not found.", 404)
        types = {"html": "text/html", "js": "text/javascript", "css": "text/css"}
        self.set_header("Content-Type", types[name.split(".")[-1]] + "; charset=utf-8")
        self.finish((HERE / name).read_bytes())

    async def faculty(self, path, data):
        svc = self.service
        db = svc.store
        method = self.request.method
        token = self.get_cookie("faculty", "")
        now = time.monotonic()
        if (method, path) == ("POST", "/api/admin/login"):
            svc.throttle("admin")
            fields(data, "password")
            password = text(data["password"], 128, "passphrase")
            require(secrets.compare_digest(password.encode(), svc.password.encode()), "Check the passphrase.", 401)
            svc.failures.pop("admin", None)
            svc.admin_sessions.pop(token, None)
            token = secrets.token_urlsafe(32)
            svc.admin_sessions[token] = now + 8 * 3600
            self.set_cookie("faculty", token, path="/api/admin", httponly=True, samesite="Strict")
        logged_in = svc.admin_sessions.get(token, 0) > now
        if (method, path) in (("GET", "/api/admin/session"), ("POST", "/api/admin/login")):
            return {"authenticated": logged_in, "studentUrl": svc.student_url + "/"}
        require(logged_in, "Sign in on the host computer.", 401)
        if (method, path) == ("POST", "/api/admin/logout"):
            svc.admin_sessions.pop(token, None)
            self.clear_cookie("faculty", path="/api/admin")
            return {"authenticated": False}
        if path == "/api/admin/quizzes":
            if method == "GET":
                return await svc.run(db.quizzes, True)
            return await svc.run(db.create, data)
        match = ADMIN_QUIZ.fullmatch(path)
        if match:
            qid, action = match.groups()
            if method == "GET" and action in (None, "tickets"):
                return await svc.run(db.tickets if action else db.monitor, qid)
            if method == "POST" and action == "entry":
                return await svc.run(db.lock_entry, qid, data)
            if method == "POST" and action == "active":
                return await svc.run(db.activate, qid, data)
            if method == "POST" and action in ("submit", "rescue"):
                return await svc.run(db.intervene, qid, action, data)
        raise Problem(404, "Not found.")

    async def student(self, path, data):
        svc = self.service
        db = svc.store
        peer = self.request.remote_ip
        method = self.request.method
        secure = not self.listener.local
        cookie = "__Host-quiz" if secure else "local_quiz"
        token = self.get_cookie(cookie, "")
        if (method, path) == ("GET", "/api/quizzes"):
            return await svc.run(db.quizzes, False)
        if (method, path) == ("POST", "/api/join"):
            new_token = secrets.token_urlsafe(32)
            result = await svc.run(svc.admit, data, peer, token, new_token)
            self.set_cookie(cookie, new_token, httponly=True, secure=secure, samesite="Strict")
            return result
        if (method, path) in (("GET", "/api/state"), ("POST", "/api/start"),
                              ("POST", "/api/save"), ("POST", "/api/leave")):
            result = await svc.run(db.student, path[5:], data, peer, token)
            if path == "/api/leave":
                self.clear_cookie(cookie, secure=secure)
            return result
        raise Problem(404, "Not found.")


def application(service, listener):
    return Application([(r"/.*", Handler, dict(service=service, listener=listener))],
                       log_function=lambda handler: None)


def classroom(args):
    if not any((args.lan, args.allow, args.hostname, args.cert, args.key)):
        return None, None
    if not all((args.lan, args.allow, args.cert, args.key)):
        raise ValueError("Use --lan, --allow, --cert and --key together for classroom HTTPS.")
    host, network = ip_address(args.lan), ip_network(args.allow)
    if (host.version != 4 or not any(network.version == 4 and network.subnet_of(n) for n in PRIVATE)
            or network.prefixlen < 20 or host not in network.hosts()):
        raise ValueError("Specify a private classroom IPv4 subnet (/20 or narrower) containing the host IP.")
    if args.hostname and not re.fullmatch(r"(?=.{1,253}$)(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}", args.hostname):
        raise ValueError("Use a lower-case fully qualified DNS name, without a port.")
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(args.cert, args.key)
    return Listener(str(host), args.port, network, args.hostname), context


async def serve(args):
    set_parse_body_config(ParseBodyConfig(multipart=ParseMultipartConfig(enabled=False)))
    local = Listener("127.0.0.1", args.port)
    lan, context = classroom(args)
    service = Service(Store(args.db), (lan or local).url)
    servers = []
    sweep = PeriodicCallback(lambda: service.run(service.store.sweep), 2000)
    try:
        for listener, tls in ((local, None), (lan, context)):
            if not listener:
                continue
            server = HTTPServer(application(service, listener), ssl_options=tls, xheaders=False,
                                max_body_size=4_194_304 if listener.local else 131072,
                                max_header_size=16384, idle_connection_timeout=30, body_timeout=15)
            server.listen(listener.port, address=listener.host)
            servers.append(server)
        print(f"Database     {args.db}\nFaculty      {local.url}/admin.html\n"
              f"Passphrase   {service.password}   (private, changes on restart)\n"
              f"Students     {service.student_url}/" + (f"   from {lan.network}" if lan else "   (this computer only)"),
              flush=True)
        sweep.start()
        await asyncio.Event().wait()
    finally:
        sweep.stop()
        for server in servers:
            server.stop()
        service.close()


def private_path(path):
    path = path.expanduser().resolve()
    if path.is_relative_to(HERE.parent):
        raise ValueError("Keep databases and backups outside the published portal directory.")
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    return path


def backup(source, target):
    if not source.is_file():
        raise ValueError("No existing quiz database to back up.")
    with target.open("xb"):
        pass  # Refuse to overwrite an earlier backup.
    with closing(sqlite3.connect(source)) as src, closing(sqlite3.connect(target)) as dst:
        src.backup(dst)
        if dst.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise ValueError("Backup integrity check failed. Do not use this backup.")
    print(f"Verified backup saved to {target}")


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--backup", type=Path, help="save a verified SQLite snapshot and exit")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--lan", help="specific private IPv4 address of the classroom interface")
    parser.add_argument("--allow", help="permitted classroom IPv4 CIDR, e.g. 192.168.50.0/24")
    parser.add_argument("--hostname", help="classroom DNS name on the certificate (IP by default)")
    parser.add_argument("--cert", help="PEM certificate chain for the student address")
    parser.add_argument("--key", help="PEM private key")
    args = parser.parse_args()
    try:
        args.db = private_path(args.db)
        if args.backup:
            backup(args.db, private_path(args.backup))
            return
        if not 1024 <= args.port <= 65535:
            raise ValueError("Select a port between 1024 and 65535.")
        asyncio.run(serve(args))
    except KeyboardInterrupt:
        pass
    except (ValueError, OSError, sqlite3.Error, RuntimeError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
