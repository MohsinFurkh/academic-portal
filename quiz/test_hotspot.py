"""Launcher lifecycle tests. Never operate the machine's radio or firewall."""
from contextlib import redirect_stdout
import io
from pathlib import Path
import subprocess
import tempfile
from unittest import TestCase, mock

import hotspot as hs


class LauncherTests(TestCase):
    def setUp(self):
        runtime = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(mock.patch.dict("os.environ", {"XDG_RUNTIME_DIR": runtime}))
        self.iface = "wlan0"
        self.profile = "exam"
        self.active = "ordinary"
        self.switches = []
        self.enterContext(redirect_stdout(io.StringIO()))
        self.run = self.patch("run", side_effect=self.network)
        self.privileged = self.patch("subprocess.run", return_value=subprocess.CompletedProcess([], 0))

    def patch(self, name, **kwargs):
        patcher = mock.patch("hotspot." + name, **kwargs)
        self.addCleanup(patcher.stop)
        return patcher.start()

    def network(self, *args):
        if "GENERAL.CON-UUID" in args:
            return self.active
        if "address" in args:
            return '[{"addr_info":[{"local":"10.42.77.1", "prefixlen":24}]}]'
        if "rule" in args:
            return "0: from all lookup local\n77: from all iif wlan0 prohibit"
        if "up" in args:
            self.active = args[args.index("uuid") + 1]
            if self.active == self.profile:
                self.temp = Path(args[-1])
                self.assertEqual(self.temp.stat().st_mode & 0o077, 0)
                self.psk = self.temp.read_text().strip().split(":")[1]
                self.assertNotIn(self.psk, " ".join(args))
        elif "down" in args:
            self.active = ""
        else:
            self.fail(f"Unexpected call {args}")
        self.switches.append(self.active)
        return ""

    def test_start_rotation_and_ctrl_c(self):
        with self.assertRaises(KeyboardInterrupt):
            with hs.hotspot(self.profile, self.iface) as password:
                self.assertEqual(password, self.psk)
                self.assertFalse(self.temp.exists())
                raise KeyboardInterrupt
        self.assertEqual(self.switches, ["exam", "", "ordinary"])
        self.assertIn("--check", self.privileged.call_args_list[0].args[0])
        self.assertEqual(self.privileged.call_args.args[0], hs.NFT + ["delete", "table", "inet", hs.TABLE])
        with hs.hotspot(self.profile, self.iface) as fresh:
            self.assertNotEqual(password, fresh)

    def test_firewall_failure_leaves_wifi_untouched(self):
        self.privileged.side_effect = subprocess.CalledProcessError(1, ["nft"])
        with self.assertRaises(subprocess.CalledProcessError):
            with hs.hotspot(self.profile, self.iface):
                self.fail("Opened the hotspot without a firewall")
        self.assertEqual(self.switches, [])
        self.assertEqual(self.privileged.call_count, 1)

    def test_activation_failure_restores_previous_wifi(self):
        self.patch("verify_network", side_effect=RuntimeError("no routing rule"))
        with self.assertRaises(RuntimeError):
            with hs.hotspot(self.profile, self.iface):
                self.fail("Accepted a hotspot without the routing rule")
        self.assertEqual(self.switches, ["exam", "", "ordinary"])
        self.assertIn("delete", self.privileged.call_args.args[0])

    def test_new_user_network_is_preserved(self):
        with hs.hotspot(self.profile, self.iface):
            self.active = "new-network"
            with self.assertRaises(RuntimeError):
                hs.verify_network(self.profile, self.iface)
        self.assertEqual(self.active, "new-network")

    def test_specific_firewall_only(self):
        config = hs.rules(self.iface)
        self.assertNotIn("flush", config)
        self.assertIn('iifname != "wlan0"', config)
        self.assertIn('ip daddr 10.42.77.1 tcp dport { 8765, 8766 } accept', config)
        self.assertIn('ip saddr 10.42.77.0/24 drop', config)
        with self.assertRaises(ValueError):
            hs.rules('invalid" interface')
