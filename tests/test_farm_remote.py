import http.client
import json
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock

from src.farm import remote

TOKEN = "senha-de-teste-123"


class FarmRemoteTest(unittest.TestCase):
    def setUp(self):
        self.guard = remote.Guard()
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), remote.make_handler(TOKEN, self.guard))
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.cookie = f"{remote.COOKIE}={remote.session_value(TOKEN)}"

    def req(self, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        h = {"Host": f"192.168.0.10:{self.port}", **(headers or {})}
        conn.request(method, path, body=body, headers=h)
        r = conn.getresponse()
        data = r.read()
        conn.close()
        return r.status, dict(r.getheaders()), data

    def api(self, action, params=None, cookie=True, **headers):
        h = {"Content-Type": "application/json", "X-Local-App": "poe2-explorer",
             "Origin": f"http://192.168.0.10:{self.port}", **headers}
        if cookie:
            h["Cookie"] = self.cookie
        return self.req("POST", "/api/farm/" + action, json.dumps(params or {}), h)

    def test_page_needs_login_and_link_sets_cookie(self):
        status, _, body = self.req("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn(b'action="/entrar"', body)
        self.assertNotIn(b"farmWorkspace", body)
        status, headers, _ = self.req("GET", "/?t=" + TOKEN)
        self.assertEqual(status, 303)
        self.assertEqual(headers["Location"], "/")
        self.assertIn("HttpOnly", headers["Set-Cookie"])
        self.assertIn("SameSite=Strict", headers["Set-Cookie"])
        self.assertNotIn(TOKEN, headers["Set-Cookie"])
        status, headers, body = self.req("GET", "/", headers={"Cookie": self.cookie})
        self.assertEqual(status, 200)
        self.assertIn(b'id="farmWorkspace"', body)
        self.assertNotIn(b"openTerminal", body)  # só a seção Farm, sem o topo do Finder
        self.assertIn("frame-ancestors 'none'", headers["Content-Security-Policy"])

    def test_login_form_and_wrong_password_lockout(self):
        status, headers, _ = self.req("POST", "/entrar", "senha=" + TOKEN,
                                      {"Content-Type": "application/x-www-form-urlencoded"})
        self.assertEqual(status, 303)
        for _ in range(remote.MAX_FAILS):
            status, _, body = self.req("POST", "/entrar", "senha=errada",
                                       {"Content-Type": "application/x-www-form-urlencoded"})
            self.assertEqual(status, 403)
        self.assertIn("Tente de novo".encode(), body)
        # bloqueado: nem a senha certa entra
        status, _, _ = self.req("GET", "/?t=" + TOKEN)
        self.assertEqual(status, 403)

    def test_api_requires_cookie_header_and_origin(self):
        with mock.patch.object(remote.service, "handle", return_value={"ok": 1}) as handle:
            self.assertEqual(self.api("ligas", cookie=False)[0], 401)
            self.assertEqual(self.api("ligas", **{"X-Local-App": "x"})[0], 403)
            self.assertEqual(self.api("ligas", Origin="http://evil.example")[0], 403)
            status, _, body = self.api("sessoes", {"limite": 2})
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {"ok": 1})
        handle.assert_called_once_with("sessoes", {"limite": 2})

    def test_api_error_is_400(self):
        with mock.patch.object(remote.service, "handle", side_effect=ValueError("liga obrigatória")):
            status, _, body = self.api("janelas")
        self.assertEqual(status, 400)
        self.assertEqual(json.loads(body)["error"], "liga obrigatória")

    def test_nothing_else_of_the_finder_is_reachable(self):
        for path in ("/app.js", "/api/status", "/api/terminal/status", "/ws/terminal", "/index.html", "/../data/x"):
            self.assertEqual(self.req("GET", path, headers={"Cookie": self.cookie})[0], 404, path)
        status, _, _ = self.req("POST", "/api/lab/open", "{}", {"Cookie": self.cookie, "X-Local-App": "poe2-explorer"})
        self.assertEqual(status, 404)
        self.assertEqual(self.req("GET", "/farm.js")[0], 200)

    def test_logout_clears_cookie(self):
        status, headers, _ = self.req("POST", "/sair", "", {"Cookie": self.cookie})
        self.assertEqual(status, 303)
        self.assertIn("Max-Age=0", headers["Set-Cookie"])


class FarmRemoteUnitTest(unittest.TestCase):
    def test_token_persists_and_rotates(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "farm_celular.json"
            first = remote.load_token(path=path)
            self.assertEqual(remote.load_token(path=path), first)
            other = remote.load_token(new=True, path=path)
            self.assertNotEqual(other, first)
            self.assertNotEqual(remote.session_value(first), remote.session_value(other))

    def test_section_cut_from_index(self):
        html = (remote.WEB / "index.html").read_text(encoding="utf-8")
        section = remote.farm_section(html)
        self.assertTrue(section.startswith('<section id="farmWorkspace" class="farm-workspace farm-remote">'))
        self.assertIn('data-farm-panel="ranking"', section)
        self.assertNotIn("buildWorkspace", section)


if __name__ == "__main__":
    unittest.main()
