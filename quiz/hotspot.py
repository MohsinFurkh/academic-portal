#!/usr/bin/env python3
"""Launch the Ubuntu classroom hotspot. Run with the quiz virtual environment."""
import argparse
import asyncio
from contextlib import contextmanager
import hashlib
from ipaddress import ip_address, ip_network
import json
import os
from pathlib import Path
import re
import secrets
import signal
import socket
import ssl
import subprocess
import sys
import tempfile

from tornado.httpserver import HTTPServer
from tornado.web import Application, RequestHandler

from server import DEFAULT_DB, Listener, Service, Store, application, classroom, private_path, serve

SSID = "Quiz-Classroom"
IP = "10.42.77.1"
NET = ip_network("10.42.77.0/24")
PORT = 8765
PUBLIC = "Quiz-Classroom.cer"
FOLDER = DEFAULT_DB.parent / "hotspot"
NM = "/usr/bin/nmcli"
NFT = ["/usr/bin/sudo", "/usr/sbin/nft"]
TABLE = "academic_quiz_104277"
RULE_PRIORITY = 77


def run(*args, **kwargs):
    return subprocess.run(args, text=True, stdout=subprocess.PIPE, check=True, timeout=60,
                          env={**os.environ, "LC_ALL": "C"}, **kwargs).stdout.strip()


def profile():
    # Read only this profile. Do not print saved networks or their secrets.
    keys = ("connection.uuid,connection.interface-name,connection.autoconnect,wifi.ssid,wifi.mode,"
            "wifi.ap-isolation,wifi-sec.key-mgmt,wifi-sec.proto,wifi-sec.psk-flags,wifi-sec.pairwise,"
            "wifi-sec.group,ipv4.addresses,ipv4.routing-rules,ipv4.method,ipv4.never-default,ipv6.method")
    keys = keys.replace("wifi.", "802-11-wireless.").replace("wifi-sec.", "802-11-wireless-security.")
    values = run(NM, "-e", "no", "-g", keys, "connection", "show", "id", SSID).splitlines()
    if len(values) != 16 or not re.fullmatch(r"[a-zA-Z0-9_-]{1,15}", values[1]):
        raise RuntimeError("Expected exactly one Quiz-Classroom Wi-Fi profile with a fixed interface.")
    uuid, iface = values[:2]
    rule = f"priority {RULE_PRIORITY} from 0.0.0.0/0 iif {iface} type prohibit"
    if values[2:] != ["no", SSID, "ap", "1", "wpa-psk", "rsn", "2", "ccmp", "ccmp",
                      f"{IP}/24", rule, "shared", "yes", "disabled"]:
        raise RuntimeError("Hotspot security or IP settings have changed. Check the Quiz-Classroom profile.")
    if run(NM, "-g", "WIFI-PROPERTIES.AP", "device", "show", iface) != "yes":
        raise RuntimeError("The Wi-Fi adapter does not currently support access point mode.")
    return uuid, iface


def current_wifi(iface):
    return run(NM, "-g", "GENERAL.CON-UUID", "device", "show", iface)


def options():
    return argparse.Namespace(lan=IP, allow=str(NET), hostname=None, port=PORT,
                              db=DEFAULT_DB, cert=FOLDER / "server.pem", key=FOLDER / "server.key")


def public_certificate():
    # Return the DER certificate parsed by OpenSSL, never raw data from a user-supplied path.
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.load_verify_locations(cadata=(FOLDER / "authority.cer").read_bytes())
    cert, = context.get_ca_certs(binary_form=True)
    return cert


class Download(RequestHandler):
    """Only a public certificate. No forms, redirects, API, database or private key."""
    def initialize(self, cert, network, host):
        self.cert, self.network, self.host = cert, network, host

    def get(self):
        if self.request.host != self.host or ip_address(self.request.remote_ip) not in self.network:
            self.set_status(403)
            self.finish()
            return
        self.set_header("Content-Type", "application/pkix-cert")
        self.set_header("Content-Disposition", f'attachment; filename="{PUBLIC}"')
        self.set_header("X-Content-Type-Options", "nosniff")
        self.set_header("Cache-Control", "no-store")
        self.finish(self.cert)


def downloads(cert, network=NET):
    handler = dict(cert=cert, network=network, host=f"{IP}:{PORT + 1}")
    return HTTPServer(Application([(r"/Quiz-Classroom\.cer", Download, handler)],
                                  log_function=lambda handler: None),
                      xheaders=False, max_header_size=8192, max_body_size=1,
                      idle_connection_timeout=10, body_timeout=5)


async def request(port, path, *, context=None, address="127.0.0.1"):
    reader, writer = await asyncio.open_connection(address, port, ssl=context,
                                                   server_hostname=IP if context else None)
    try:
        host = f"{IP}:{PORT if context else PORT + 1}"
        writer.write(f"GET {path} HTTP/1.1\r\nHost: {host}\r\nX-Quiz: 1\r\nConnection: close\r\n\r\n".encode())
        await writer.drain()
        headers, body = (await reader.read()).split(b"\r\n\r\n", 1)
        return int(headers.split()[1]), body
    finally:
        writer.close()
        await writer.wait_closed()


async def check_services(cert, tls):
    # Test the actual IP SAN and supplied classroom issuer on ephemeral loopback
    # sockets, without exposing any real quiz or modifying the laptop's trust store.
    local = ip_network("127.0.0.0/8")
    listener = Listener(IP, PORT, local)
    client = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    client.load_verify_locations(cadata=cert)
    with tempfile.TemporaryDirectory() as tmp:
        svc = Service(Store(Path(tmp) / "check.sqlite3"), listener.url)
        web = HTTPServer(application(svc, listener), ssl_options=tls)
        files = downloads(cert, local)
        try:
            from tornado.netutil import bind_sockets
            a, b = (bind_sockets(0, address="127.0.0.1") for _ in range(2))
            https, http = a[0].getsockname()[1], b[0].getsockname()[1]
            web.add_sockets(a)
            files.add_sockets(b)
            login = await request(https, "/", context=client)
            if (login[0] != 200 or b"Student sign-in" not in login[1]
                    or (await request(https, "/api/admin/session", context=client))[0] != 404
                    or await request(http, "/" + PUBLIC) != (200, cert)
                    or (await request(http, "/server.key"))[0] != 404):
                raise RuntimeError("Classroom endpoint checks failed.")
        finally:
            web.stop()
            files.stop()
            svc.close()


def check():
    uuid, iface = profile()
    if current_wifi(iface) == uuid:
        raise RuntimeError("The classroom hotspot is already active. Stop it before starting another session.")
    if (FOLDER / "server.key").stat().st_mode & 0o077:
        raise RuntimeError("The classroom TLS key must be private to your account.")
    cert = public_certificate()
    _, tls = classroom(options())
    asyncio.run(asyncio.wait_for(check_services(cert, tls), timeout=12))
    for port in (PORT, PORT + 1):
        with socket.socket() as probe:
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                probe.bind(("127.0.0.1", port))
            except OSError as exc:
                raise RuntimeError(f"Port {port} is busy. Stop the previous quiz server before starting.") from exc
    print(f"Verified profile {SSID} on {iface}, TLS for {IP}, the student page, blocked faculty API "
          "and exact public certificate download on loopback.")
    print("Classroom certificate SHA-256", hashlib.sha256(cert).hexdigest().upper())
    return uuid, iface, cert


def rules(iface):
    # No global flush or policy change. Only the designated Wi-Fi interface
    # and hotspot subnet are affected, including after an interrupted cleanup.
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,15}", iface):
        raise ValueError("Unsupported interface name.")
    return f"""create table inet {TABLE}
add chain inet {TABLE} classroom_input {{ type filter hook input priority -10; policy accept; }}
add rule inet {TABLE} classroom_input iifname != "{iface}" iifname != "lo" ip daddr {IP} tcp dport {{ {PORT}, {PORT + 1} }} drop
add rule inet {TABLE} classroom_input iifname "{iface}" udp sport 68 udp dport 67 accept
add rule inet {TABLE} classroom_input iifname "{iface}" ip saddr {NET} ip daddr {IP} tcp dport {{ {PORT}, {PORT + 1} }} accept
add rule inet {TABLE} classroom_input iifname "{iface}" ip daddr {IP} drop
add rule inet {TABLE} classroom_input iifname "{iface}" ip saddr {NET} drop
add chain inet {TABLE} classroom_forward {{ type filter hook forward priority -10; policy accept; }}
add rule inet {TABLE} classroom_forward iifname "{iface}" ip saddr {NET} drop
add rule inet {TABLE} classroom_forward oifname "{iface}" ip daddr {NET} drop
"""


def verify_network(uuid, iface):
    if current_wifi(iface) != uuid:
        raise RuntimeError("The classroom connection is no longer active.")
    addresses = json.loads(run("/usr/sbin/ip", "-j", "-4", "address", "show", "dev", iface))
    if not any(item["local"] == IP and item["prefixlen"] == 24
               for device in addresses for item in device["addr_info"]):
        raise RuntimeError("Hotspot did not acquire the classroom address.")
    route_rules = run("/usr/sbin/ip", "-4", "rule", "show")
    if not re.search(rf"^{RULE_PRIORITY}:.*\biif {re.escape(iface)}\b.*\bprohibit\b", route_rules, re.M):
        raise RuntimeError("The hotspot forwarding block is missing. Stopping.")


@contextmanager
def hotspot(uuid, iface):
    old = current_wifi(iface)
    if old == uuid:
        raise RuntimeError("Another classroom session is active.")
    # The PSK is never put in process arguments, stored in the NM profile or
    # included in the certificate handout. Use a fresh value for each sitting.
    password = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(16))
    print("Ubuntu may ask for your laptop password to isolate the hotspot. The quiz runs as your own user.")
    config = rules(iface)
    try:
        subprocess.run([*NFT, "--check", "-f", "-"], input=config, text=True, check=True)
    except subprocess.CalledProcessError:
        print("Firewall preflight failed before switching Wi-Fi. See the hotspot recovery notes in quiz/README.md.")
        raise
    try:
        subprocess.run([*NFT, "-f", "-"], input=config, text=True, check=True)
    except subprocess.CalledProcessError:
        # nft applies a batch atomically. Never delete an existing table on a failed create.
        raise RuntimeError("Could not install the classroom firewall. Wi-Fi unchanged.") from None
    except KeyboardInterrupt:
        print(f"If the new table was installed, remove it with sudo nft delete table inet {TABLE}")
        raise
    try:
        with tempfile.NamedTemporaryFile(mode="w", dir=os.environ.get("XDG_RUNTIME_DIR")) as secret:
            secret.write(f"802-11-wireless-security.psk:{password}\n")
            secret.flush()
            run(NM, "--wait", "35", "connection", "up", "uuid", uuid,
                "ifname", iface, "passwd-file", secret.name)
        verify_network(uuid, iface)
        yield password
    finally:
        # Never tear down somebody else's chosen connection.
        try:
            if current_wifi(iface) == uuid:
                run(NM, "--wait", "15", "connection", "down", "uuid", uuid)
            if old and old != "--" and current_wifi(iface) in ("", "--"):
                run(NM, "--wait", "25", "connection", "up", "uuid", old, "ifname", iface)
        finally:
            if current_wifi(iface) != uuid:
                print("Restoring normal networking. Ubuntu may ask for your password to remove the quiz rules.")
                if subprocess.run([*NFT, "delete", "table", "inet", TABLE]).returncode:
                    print(f"Cleanup needed after stopping the hotspot: sudo nft delete table inet {TABLE}")
            else:
                print(f"Hotspot is still active. Stop it with nmcli connection down {SSID} before removing rules.")


async def run_classroom(cert, uuid, iface):
    files = downloads(cert)
    try:
        files.listen(PORT + 1, address=IP)
        # The same server and database as the ordinary local quiz.
        server = asyncio.create_task(serve(options()))
        try:
            while not server.done():
                await asyncio.wait({server}, timeout=5)
                if not server.done():
                    await asyncio.to_thread(verify_network, uuid, iface)
            await server
        finally:
            if not server.done():
                server.cancel()
                await asyncio.gather(server, return_exceptions=True)
    finally:
        files.stop()


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="preflight without switching Wi-Fi")
    args = parser.parse_args()
    if os.geteuid() == 0:
        raise RuntimeError("Run this as the normal instructor account, without sudo.")
    uuid, iface, cert = check()
    if args.check:
        print("Wi-Fi unchanged. The live radio and firewall are checked at activation.")
        return
    private_path(DEFAULT_DB)
    print("\nSwitching to the offline hotspot disconnects normal Wi-Fi. Keep this terminal private.")
    if input("Press Enter to start, or type q then Enter to cancel. ").strip():
        return
    with hotspot(uuid, iface) as password:
        print(f"\nWi-Fi         {SSID}\nWi-Fi code    {password}\n"
              f"Public CA     http://{IP}:{PORT + 1}/{PUBLIC}\n"
              "Compare the public certificate hash with the handout before importing it.\n"
              "Keep the faculty passphrase below private. Close the quiz, then press Ctrl+C to stop.\n")
        asyncio.run(run_classroom(cert, uuid, iface))


if __name__ == "__main__":
    def interrupt(*_):
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, interrupt)
    signal.signal(signal.SIGHUP, interrupt)
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        print("\nClassroom session ended.")
    except (RuntimeError, OSError, ValueError, subprocess.SubprocessError) as err:
        print(f"Cannot run classroom mode. {err}", file=sys.stderr)
        sys.exit(1)
