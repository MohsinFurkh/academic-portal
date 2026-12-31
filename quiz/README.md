# Classroom MCQ quiz

The instructor’s computer runs the quiz and stores its papers, rosters, attempts,
receipts and marks in SQLite. It needs no Firebase account, external scripts or
internet connection during a sitting. GitHub Pages displays joining instructions
and a link back to assessments. Students use the address provided in class to
sign in or retry a failed connection. The [descriptive tests](../exam/README.md) and [assignments](../assignment/README.md)
still use their existing Firebase project.

**Recommended setup for a graded quiz** — use a dedicated classroom network,
check each student's identity and hand out one private admission slip per person.
A shared campus network can span many buildings. Even a dedicated access point
can reach the corridor. For strict room boundaries, use supervised lab computers
on an isolated wired network with wireless and remote access disabled.

## Try it on this computer

Run commands from the project root. The prepared checkout already has an isolated
Python environment. To install on a fresh machine, use Python 3.11 or newer and run
these commands while online.

```bash
python3 -m venv quiz/.venv
quiz/.venv/bin/python -m pip install -r quiz/requirements.txt
```

Start the server in a private terminal, with screen sharing turned off.

```bash
quiz/.venv/bin/python quiz/server.py
```

- Open [the faculty dashboard](http://127.0.0.1:8765/admin.html) and enter the
  random passphrase printed in the terminal. It changes on every restart.
- Use [the student page](http://127.0.0.1:8765/) in a separate browser profile for
  practice. The default server listens only on this computer. On a student laptop,
  `localhost` would point to that student's own laptop.
- Keep the terminal open. **Ctrl+C** stops the server. Closing a terminal does
  not close a quiz. Previously open quizzes remain open on restart.
- For practice with a separate database, append
  `--db "$HOME/.local/share/academic-quiz/practice.sqlite3"`. Use `--port 8766`
  if the default port is busy. Use the addresses printed at startup.

## Offline laptop hotspot on this Ubuntu installation

The **Quiz Classroom** Ubuntu application launches the saved **Quiz-Classroom**
Wi-Fi profile, the student HTTPS site and the faculty dashboard together. The
profile stays inactive until you start a session. Start this application instead
of running a second copy of `server.py`. The same local database is used.

1. Before class, open a normal terminal and run `~/.local/bin/quiz-classroom --check`.
   This reads the saved profile and tests the installed certificate, student sign-in
   page, public certificate download and faculty isolation over loopback.
2. When ready to disconnect from normal Wi-Fi, open **Quiz Classroom** from
   Applications or run `~/.local/bin/quiz-classroom`. Press Enter to start. Type
   your Ubuntu password only in your terminal if prompted. The launcher uses
   `sudo nft` to check and install temporary rules for the classroom network.
   A failed firewall check cancels startup before the Wi-Fi switch.
3. Keep the terminal private. Share only the **Quiz-Classroom** Wi-Fi name, the
   new Wi-Fi code shown for that session, and the student handout. The faculty
   passphrase is separate. Open <http://127.0.0.1:8765/admin.html> on the host.
4. Students connect to **Quiz-Classroom**, choose to stay connected without
   internet and use **<https://10.42.77.1:8765/>**. Give each student their own
   admission slip. The hotspot password alone cannot start an attempt.
5. **Close quiz** after the students finish, export the results, then press
   **Ctrl+C** in the launcher terminal. Allow cleanup to finish and enter the Ubuntu
   password again if prompted. The launcher stops the hotspot, tries to restore
   the prior Wi-Fi profile and removes the temporary classroom firewall table.

### First use on a student laptop

Have desktop Firefox installed before class. Use a dedicated quiz profile.
Share the two files in `~/Documents/Quiz-Classroom/` over an authenticated
channel or USB, or show **Student-setup.html** on the projector. The public
certificate can also be saved from `http://10.42.77.1:8766/Quiz-Classroom.cer`
while the hotspot is running. That unencrypted port is only for the certificate.
Compare the complete SHA-256 file hash with the value shown by the instructor
in person **before** importing it. Never enter credentials on that port.

Follow the handout to import the verified authority into that Firefox profile
and open the HTTPS address. [Mozilla documents local CA trust](https://support.mozilla.org/en-US/kb/setting-certificate-authorities-firefox).
Never bypass a certificate warning. Remove the authority from the quiz profile
after the final sitting. Use campus IT for devices that restrict certificate
installation. The laptop's private directory and the terminal must stay private.

### Operation and recovery

- The profile uses WPA2/CCMP, client isolation, the fixed address
  `10.42.77.1/24`, DHCP and disabled IPv6. [NetworkManager shared mode](https://networkmanager.pages.freedesktop.org/NetworkManager/NetworkManager/nm-settings-nmcli.html)
  can normally share an upstream connection. The profile adds an incoming
  forwarding prohibition. The launcher also filters forwarded traffic and
  limits classroom access to DHCP, HTTPS and the certificate download. Start
  from the launcher so these checks and rules are in effect.
- Rehearse on a second physical laptop first. Confirm DHCP provides a
  `10.42.77.x` address, the trusted quiz page opens, the student connection
  cannot reach the faculty page or the internet through the host, and normal
  Wi-Fi returns after shutdown. Do not assume the Wi-Fi chipset supports the
  same number of clients as the application rehearsal.
- If startup reports a busy port, stop the earlier server using its terminal.
  If a crash left the hotspot running, use `nmcli connection down Quiz-Classroom`
  and reconnect normal Wi-Fi. Check `sudo nft list table inet academic_quiz_104277`.
  Only if it is the stale launcher table and the hotspot is off, remove just
  that table with `sudo nft delete table inet academic_quiz_104277`.
- The server key and public certificates live in
  `~/.local/share/academic-quiz/hotspot/`. The one-use CA signing key was never
  saved. Before the handout's expiry date, stop the launcher, archive that
  private directory and the two public files separately, and run
  `/usr/bin/python3 -I quiz/issue_hotspot_cert.py` from the project root using
  Ubuntu's Python with `python3-cryptography`. It refuses to overwrite files.
  Check the new files and replace the old authority in student quiz profiles.

## Set up a classroom on a separate network

Arrange the following with campus IT before the first sitting.

1. Put the host and students on a dedicated private IPv4 subnet. Give the host a
   stable address. Allow students to reach the host on TCP 8765. Block connections
   from other networks, VPNs and the internet at the firewall. Keep client-to-client
   traffic isolated where possible. Do not add a public tunnel, proxy or port forward.
2. Obtain a TLS certificate and key for a name that student devices trust, such as
   an institutional hostname that resolves to the host's private IP on classroom
   DNS. Keep the private key outside this repository and readable only by the host
   account. If the certificate covers the private IP directly, omit `--hostname`.
3. Start the server with the real address, network, DNS name and certificate files.
   The following values are examples. The network must contain the host, use a
   private IPv4 range and have a prefix of /20 or narrower. Use the smallest
   dedicated classroom range. The service refuses wildcard and public binds.

```bash
quiz/.venv/bin/python quiz/server.py \
  --lan 192.168.50.10 --allow 192.168.50.0/24 \
  --hostname quiz.school.example \
  --cert "$HOME/quiz-tls/fullchain.pem" --key "$HOME/quiz-tls/privkey.pem"
```

The faculty dashboard remains at `http://127.0.0.1:8765/admin.html` on the host.
Only share the **Students** address, for example `https://quiz.school.example:8765/`.
Every classroom request is checked against the actual connection address. The
HTTPS listener has no faculty routes. The service uses [Tornado's HTTPS
server](https://www.tornadoweb.org/en/stable/httpserver.html) directly.

### Rehearse before using real marks

- On two student laptops open the student URL. Any certificate warning, inaccessible
  page or DNS failure needs fixing before the quiz. Do not bypass warnings.
  Check that `/admin.html` on that same address is unavailable.
- Try the student URL on mobile data and on the ordinary campus Wi-Fi. Both should
  fail. Check coverage outside the door. If the hallway works, change the network
  or use a supervised wired lab. The application cannot verify physical presence.
- Use two dummy roster entries. Try a wrong code and a used code. Save answers,
  disconnect one device, reconnect, and check the saved answers after refresh.
  Practise replacing a code and submitting from the dashboard. Check both exports.
- Check capacity with the expected number of devices. Plug in the host, disable
  sleep, verify its clock, check free disk space and have a backup power plan.
  Avoid adjusting the host clock or switching networks during a sitting.

## Run a quiz

1. Choose **Create a quiz**. Write the questions or upload JSON. Review the correct
   options, order, duration, reading time, violation limit and marks. Paste or upload
   a single column of SAP IDs with no header, names or other fields. Check the count.
2. **Save as a new quiz** in draft. Each save creates a new paper and new codes.
   The short identifier on the slip helps distinguish papers with the same title.
   Use **Download admission slips** to print the private HTML file, then cut the
   slips apart. It contains all unclaimed codes. Never project or circulate the file.
3. Select **Open quiz** at the start of class. Check each ID card and hand out the
   matching slip. Students enter their name, SAP ID and code. A successful claim
   consumes that code. A student can refresh in the same browser on the same IP.
   Only one attempt is stored per quiz and SAP ID.
4. After attendance, choose **Lock entry** to stop new admissions. Students already
   signed in can still start, recover and finish. Choose **Unlock entry** if you
   decide to admit a late student with an unused slip. Lock entry again afterwards.
   The monitor refreshes every five seconds. Check **Joined / roster** and
   expand **Show SAP IDs that have not joined** to reconcile attendance.
   A student marked stale
   has not checked in for a minute. Look into connectivity and focus events in person.
5. Once everyone has finished, choose **Close quiz**. **This immediately submits
   all unfinished attempts, including students still reading.** It uses only
   answers saved by the server. Reopening admissions leaves submitted attempts closed.
6. **Export CSV** includes the full roster, marks, violation records and receipts.
   **Download all attempts** includes the roster summary and an answer sheet for
   each student who started, with the answer key, explanations and option order.
   **Export for faculty dashboard** creates a JSON file for the unified dashboard.
   It includes SAP IDs, participant names, status, question topics and marks.
   It omits prompts, answers, answer keys, admission codes and receipts.
   Keep all three exports private and outside the published portal folder.
   Compare submitted and expected counts, back up the database, sign out
   and stop the server.

After reconnecting to the internet, sign in to the faculty dashboard and
import the JSON file for the appropriate course. The classroom server makes
no external requests. Each file is a snapshot. Export and import a fresh copy
after any reopening or new submissions. Check the quiz title and roster against
the local monitor before recording results.

### Reading the results

| Status in the CSV | Meaning | Treatment in the monitor and exports |
|---|---|---|
| `never-joined` | The SAP ID has no attempt. | Marks are blank. Check attendance separately. |
| `reading` or `in-progress` | The student signed in and can still start or finish. | Marks are blank until submission. |
| `never-started` | The attempt ended before the paper opened. | Review with the student. The receipt is retained and marks are blank. |
| `submitted` | The student started and the paper was submitted manually or automatically. | The score counts in the average, including a genuine zero or negative mark. |

The monitor and exports use the recorded start time to distinguish a paper closed
during reading from a completed assessment. This also applies to earlier quizzes.
The stored submission, original grading data and receipt stay unchanged. If the
student should take the quiz, open the quiz and use **Reopen** for that student.

### Question formats

The builder accepts an array or an object with a `questions` array. For example,

```json
{
  "assessment": "Practice",
  "instructions": "Select all correct answers where indicated.",
  "questions": [
    {"question": "Which numbers are prime?", "options": {"A":"2", "B":"4", "C":"7"},
     "correct_answers": ["A", "C"], "explanation": "Four is divisible by two."},
    {"question": "What is 2 + 2?", "options": ["3", "4", "5"], "correctAnswer": 1}
  ]
}
```

For keyed options, use `correct_answer` for one key or `correct_answers` for a
list. Array options use a zero-based `correctAnswer`. Set `shuffleOptions` to
`false` for ordered choices. Each quiz allows 1–300 questions, 2–26 options per
question and 1–2,000 roster entries, with a 4 MiB creation request limit. These
are input limits. Actual class capacity depends on the host and network.

## Recovery and grading

| Situation | What to do |
|---|---|
| Work shows **Saving** or **Save unconfirmed** | Stay in the tab and restore the connection immediately. Unconfirmed work is retried and mirrored in tab storage where available. The screen covers the paper after 30 seconds without server contact. Time continues. |
| Browser refreshed | Reopen the same URL in the same browser and resume in full screen. Use one tab. Stale revisions cannot overwrite newer answers. |
| Device, browser session or IP changed | Check the student's identity in person. Choose **Replace code**, issue the new slip privately and grant extra minutes if needed. This revokes the previous code and browser session. Only server-saved answers carry over. |
| Deadline passed or accidental submission | With the quiz open, use **Reopen** for that student. Grant enough additional minutes to move the original deadline into the future. The original receipt and snapshot remain in SQLite. A new submission gets a new receipt. |
| Student cannot return | Use **Force submit** to grade the last saved answers. |
| Server restarted | Use the same database, addresses and port. Sign in again with the new passphrase. Students should reconnect with the same browsers. Expired attempts are finalized on restart. |
| No receipt | Verify the attempt on the monitor and in the CSV. A local screenshot or an unconfirmed selection does not establish that a save reached the server. |

The server checks the reading gate, starts the timer, generates the question order,
validates selections and computes grades. Only a running attempt receives questions.
The student never receives the key, explanations or score. A correct set of choices
earns full marks. A wrong or partial answer incurs the configured penalty. Blanks
score zero. **Clear response** removes the choices for a single question and
saves it as unanswered. Wait for **Saved on server** before leaving the page.
At the deadline, the server grades the last committed answers even if
the student is offline. A late save cannot change them.

Focus events come from the browser. They can be missed or caused by legitimate
interruptions. The server timestamps received events and submits at the configured
limit. A faculty reopening after the limit permits one more event. Browser controls
cannot prevent copying a displayed question, collaboration, a second device or a
remote helper. Continue to supervise the room.

## Database and backups

The default file is `~/.local/share/academic-quiz/quiz.sqlite3`. Keep the database
on a local disk outside the website. New files are private to the host account.
The database contains personal information, answer keys and unused codes in
readable form. Use an encrypted disk and protect backups, downloads and printouts.
The server issues HttpOnly session cookies. Student sessions are tied to the
connection IP, expire after 12 hours and store only a token hash in SQLite.
Faculty sessions expire after eight hours or on server restart.

Use the [SQLite online backup API](https://www.sqlite.org/backup.html) through
the included command. It works while the server is running, checks integrity and
refuses to overwrite an existing backup. Specify the same `--db` if you use a
custom location. Copy the verified backup to separate protected storage.

```bash
quiz/.venv/bin/python quiz/server.py --backup "$HOME/quiz-backups/quiz-$(date +%Y%m%d-%H%M%S).sqlite3"
```

To restore, stop the server, preserve the current database and any `-wal` and
`-shm` files, and copy the verified backup to a **new filename**. Start in
loopback mode with `--db` pointing at that copy. Check submissions and close
any outdated open papers before enabling classroom access again. A restored
snapshot can contain earlier admission codes and sessions. Never replace a
running database or copy its main file alone while it is in use.

## Retiring the previous online quiz

No historical records are copied or deleted automatically. Archive any needed
Firebase reports before switching. Use original question JSON and rosters to
create new local quizzes. After the last online sitting, publish the updated
portal and separately review and publish the **complete** [Firestore rules](../firestore.rules).
They restrict legacy MCQ collections to faculty reads while preserving descriptive
test and assignment rules. Until deployment, old clients may still reach the
previous online service. There is no Firebase fallback in the local application.

## Automated checks

```bash
quiz/.venv/bin/python -m unittest discover -s quiz -v
quiz/.venv/bin/python quiz/rehearse.py
```

The second command runs 150 synthetic students against a temporary HTTPS server
on loopback, with up to 50 concurrent HTTP requests. It checks 150 unique receipts
and scores without touching the live database. It does not measure your Wi-Fi.
The [browser self-test](http://127.0.0.1:8765/selftest.html) covers import,
display, clearing responses, roster summaries and focus handling while the local
server is running.
