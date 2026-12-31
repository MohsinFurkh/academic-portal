#!/usr/bin/python3
"""Issue a one-use classroom CA and a hotspot TLS certificate. No network or trust-store changes."""
import argparse
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from ipaddress import ip_address, ip_network
import os
from pathlib import Path
import secrets

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID


GATEWAY = ip_address("10.42.77.1")
CERT_FILE = "Quiz-Classroom.cer"
HANDOUT = "Student-setup.html"


def issue():
    """Return the leaf key and public certificates. Never serialize the signing key."""
    now = datetime.now(timezone.utc).replace(microsecond=0)
    start = now - timedelta(minutes=5)
    end = now + timedelta(days=365)
    authority_name = "Quiz Classroom " + secrets.token_hex(6).upper()

    def identity(name):
        return x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, name)])

    def certificate(name, key, ca):
        return (x509.CertificateBuilder()
                .subject_name(identity(name)).issuer_name(identity(authority_name))
                .serial_number(x509.random_serial_number()).public_key(key.public_key())
                .not_valid_before(start).not_valid_after(end)
                .add_extension(x509.BasicConstraints(ca=ca, path_length=0 if ca else None), critical=True)
                .add_extension(x509.KeyUsage(
                    digital_signature=not ca, content_commitment=False, key_encipherment=False,
                    data_encipherment=False, key_agreement=False, key_cert_sign=ca,
                    crl_sign=ca, encipher_only=False, decipher_only=False), critical=True)
                .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
                .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
                .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(signer.public_key()),
                               critical=False))

    signer = ec.generate_private_key(ec.SECP256R1())
    leaf_key = ec.generate_private_key(ec.SECP256R1())
    # Clients vary in how they apply constraints to trust anchors. Discard the
    # signing key after this single issuance even when constraints are supported.
    authority = (certificate(authority_name, signer, True)
                 .add_extension(x509.NameConstraints(
                     permitted_subtrees=[x509.IPAddress(ip_network(f"{GATEWAY}/32"))],
                     excluded_subtrees=None), critical=True)
                 .sign(signer, hashes.SHA256()))
    leaf = (certificate("Classroom quiz", leaf_key, False)
            .add_extension(x509.SubjectAlternativeName([x509.IPAddress(GATEWAY)]), critical=False)
            .sign(signer, hashes.SHA256()))
    del signer
    leaf.verify_directly_issued_by(authority)
    return (leaf_key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                   serialization.NoEncryption()),
            leaf.public_bytes(serialization.Encoding.PEM),
            authority.public_bytes(serialization.Encoding.DER),
            authority_name, end.strftime("%d %B %Y, %H:%M UTC"))


def handout(name, fingerprint, expiry):
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Classroom quiz · Student setup</title>
<style>
@page {{size:A4;margin:14mm}}
*{{box-sizing:border-box}} body{{max-width:760px;margin:0 auto;padding:26px;color:#182d3c;
font:16px/1.42 system-ui,sans-serif}} header{{border-top:5px solid #126554;padding-top:12px}}
header span{{font-size:12px;font-weight:700;letter-spacing:1.4px;color:#126554}}
h1{{margin:4px 0;font-size:29px}} h2{{font-size:18px;margin:18px 0 5px;color:#124a70}}
p{{margin:6px 0}} a{{color:#124a70}} b{{font-weight:650}}
code, a{{font: .94em/1.4 monospace;overflow-wrap:anywhere}} .hash{{border:1px solid #9eb8b2;padding:9px;
border-left:4px solid #126554;margin:10px 0}} .hash code{{display:block;font-weight:bold}}
table{{width:100%;border-collapse:collapse}}td{{padding:5px 7px;border-bottom:1px solid #d5e3e7}}
td:first-child{{font-weight:600;white-space:nowrap}}footer{{margin-top:16px;padding-top:8px;
border-top:1px solid #9eb8b2;font-size:.9em}}footer b{{color:#91371b}}
@media print{{body{{padding:0;font-size:10.5pt}} h2{{margin-top:12px;font-size:12pt}}h1{{font-size:20pt}}}}
</style></head><body>
<header><span>DESKTOP FIREFOX &nbsp; / &nbsp; OFFLINE SETUP</span>
<h1>Join the classroom quiz</h1></header>
<p>Use a laptop with Firefox already installed. Connect to the Wi-Fi network announced in class.
Stay connected if your laptop reports no internet. Check that the date and time are correct.</p>
<h2>1 &nbsp; Get the public certificate</h2>
<p>Use the instructor’s copy of <code>{CERT_FILE}</code> or, when available on the hotspot, download it from
<a href="http://{GATEWAY}:8766/{CERT_FILE}">http://{GATEWAY}:8766/{CERT_FILE}</a>.
This download is unencrypted. Save the file without opening it. Never enter credentials there.</p>
<h2>2 &nbsp; Check the file before trusting it</h2>
<p>Open a terminal in the folder containing the file. Run the command for your laptop.</p>
<table>
<tr><td>Windows PowerShell</td><td><code>(Get-FileHash .&#92;{CERT_FILE} -Algorithm SHA256).Hash</code></td></tr>
<tr><td>macOS</td><td><code>shasum -a 256 {CERT_FILE}</code></td></tr>
<tr><td>Linux</td><td><code>sha256sum {CERT_FILE}</code></td></tr>
</table>
<div class="hash"><b>SHA-256 &nbsp; · &nbsp; {name}</b><code>{fingerprint}</code></div>
<p>Compare all 64 characters with the value your instructor shows <b>in person</b>. Ignore letter case.
A downloaded handout alone cannot verify the file. Stop if the values differ.</p>
<h2>3 &nbsp; Trust it only in a separate Firefox profile</h2>
<p>Open <code>about:profiles</code> in Firefox. Note your usual profile, choose <b>Create a New Profile</b>,
name it <b>Classroom Quiz</b> and launch it in a new browser. Keep your usual profile as the default.</p>
<p>In <b>Classroom Quiz</b>, open Settings → Privacy &amp; Security → Certificates → View Certificates →
Authorities → Import. Select the verified file and trust it to identify websites only.
This adds a certificate authority to that profile. Keep it out of your operating system and personal browser profile.</p>
<h2>4 &nbsp; Open the quiz</h2>
<p><a href="https://{GATEWAY}:8765/">https://{GATEWAY}:8765/</a> &nbsp; Use your SAP ID and private admission slip.
Stay in the same tab and profile through submission.</p>
<footer><b>Never bypass a browser warning.</b> Ask the instructor for help before signing in.
The certificate expires on {expiry}. After your final quiz, save your receipt and sign out.
In the quiz profile, remove <b>{name}</b> from Authorities using Delete or Distrust.
Close the quiz profile and return to your usual one.</footer>
</body></html>""".encode("utf-8")


def install(home):
    private = home / ".local/share/academic-quiz/hotspot"
    public = home / "Documents/Quiz-Classroom"
    private.mkdir(mode=0o700, parents=True, exist_ok=True)
    public.mkdir(mode=0o700, parents=True, exist_ok=True)
    if private.is_symlink() or public.is_symlink() or private.samefile(public):
        raise ValueError("Use separate regular directories for the private files and student handout.")
    stat = private.stat()
    if stat.st_uid != os.getuid() or stat.st_mode & 0o077:
        raise ValueError(f"Use an owner-only directory for the TLS key: {private}")

    paths = (private / "server.key", private / "server.pem", private / "authority.cer",
             public / CERT_FILE, public / HANDOUT)
    for path in paths:
        if os.path.lexists(path):
            raise FileExistsError(f"Refusing to overwrite {path}. Keep the existing certificate set together.")

    key, leaf, authority, name, expiry = issue()
    fingerprint = sha256(authority).hexdigest().upper()
    contents = (key, leaf, authority, authority, handout(name, fingerprint, expiry))
    created = []
    try:
        for path, data in zip(paths, contents, strict=True):
            mode = 0o600 if path.parent == private else 0o644
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode)
            created.append(path)
            with os.fdopen(fd, "wb") as output:
                output.write(data)
                output.flush()
                os.fsync(output.fileno())
    except BaseException:
        for path in reversed(created):
            path.unlink(missing_ok=True)
        raise
    print(f"Quiz URL     https://{GATEWAY}:8765/\nExpires      {expiry}\n"
          f"Authority    {name}\nSHA-256      {fingerprint}\nStudent files  {public}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    os.umask(0o077)
    try:
        install(Path.home())
    except (OSError, ValueError) as error:
        parser.error(str(error))
