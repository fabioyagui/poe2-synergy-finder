"""python -B -m unittest test_session_control (em calc/ui). Sem rede nem processos do jogador."""
from unittest import TestCase
from unittest.mock import Mock, patch, call

import session_control as ctl


class SessionControl(TestCase):
    def setUp(self):
        for name in ("local", "event", "busy", "start"):
            mock = patch.object(ctl, name)
            self.addCleanup(mock.stop)
            setattr(self, name, mock.start())
        self.busy.return_value = False
        self.local.return_value = {}
        self.event.return_value = False

    def test_state_cannot_launch_or_control(self):
        state = ctl.manage("state")
        self.assertFalse(state["office"]["online"])
        self.assertFalse(state["marker"]["ready"])
        self.assertIsNone(state["finder"])
        self.start.assert_not_called()
        self.local.assert_called_once_with(47800, "/health")
        self.assertTrue(all(len(c.args) == 1 for c in self.event.call_args_list))

    def test_finder_ignores_poe1_and_reuses_poe2(self):
        self.busy.side_effect = lambda port: port in (8777, 8779)
        self.local.side_effect = lambda port, path: {"app_version": "1", "game": "poe2" if port == 8779 else "poe1"}
        self.assertEqual(ctl.finder(), 8779)
        self.assertTrue(ctl.manage("finder-start")["ok"])
        self.start.assert_not_called()

    @patch.object(ctl, "office_supported", return_value=False)
    def test_incompatible_workshop_never_starts(self, _):
        self.assertEqual(ctl.manage("office-start")["error"], "upgrade")
        self.start.assert_not_called()

    @patch.object(ctl, "office_supported", return_value=True)
    def test_session_only_starts_workshop_and_marker_once(self, _):
        ports = set()
        self.busy.side_effect = ports.__contains__
        self.local.return_value = {"ok": True, "uiReady": True, "version": "1"}
        self.event.side_effect = lambda key: key == "ready"
        self.start.side_effect = lambda name, *_: ports.add(8799 if name == "office" else 47800)
        self.assertTrue(ctl.manage("start")["openedOffice"])
        self.assertFalse(ctl.manage("start")["openedOffice"])
        self.assertEqual(self.start.call_args_list, [call("office", ctl.OFFICE, "--hideout"), call("marker", ctl.MARKER)])
        self.assertNotIn(call("listen-on", True), self.event.call_args_list)

    def test_no_stop_for_external_workshop(self):
        self.event.side_effect = lambda key: key == "ready"
        self.assertEqual(ctl.manage("office-stop")["error"], "legacy")
        self.assertNotIn(call("stop", True), self.event.call_args_list)

    def test_explicit_controls(self):
        self.event.return_value = True
        self.assertTrue(ctl.manage("office-craft-on")["ok"])
        self.event.assert_any_call("craft-on", True)
        self.local.return_value = {"ok": True, "version": "1", "uiReady": True,
                                   "phone": {"ligado": True, "pausa": 0, "canal": "private"}}
        self.assertNotIn("canal", ctl.marker()["phone"])
        self.assertTrue(ctl.manage("marker-phone-pause")["ok"])
        self.local.assert_called_with(47800, "/control", {"command": "phone-pause", "minutes": 30})

    def test_unknown_actions_have_no_side_effect(self):
        for name in ("office-shell", "marker-phone-test", "office-start?args", "stop", "shutdown", "../"):
            self.assertEqual(ctl.manage(name)["error"], "unknown")
        for mock in (self.local, self.start, self.event):
            mock.assert_not_called()

    def test_headers_and_origin_required(self):
        handler = Mock(path="/local/central/state")
        handler.server.server_address = ("127.0.0.1", 8790)
        handler.server.silent_launcher = True
        handler.own_page.return_value = True
        headers = {"Host": "127.0.0.1:8790", "Origin": "http://127.0.0.1:8790", "X-Hideout": "central"}
        for change in ({"Origin": "https://example.org"}, {"Origin": "null"}, {"X-Hideout": "wrong"}, {"Content-Length": "1"}):
            handler.headers = {**headers, **change}
            ctl.handle(handler)
            handler.send_error.assert_called_once_with(403)
            handler.send_error.reset_mock()
        self.local.assert_not_called()
        handler.headers = headers
        ctl.handle(handler)
        self.assertTrue(handler.answer.call_args.args[0]["silent"])
