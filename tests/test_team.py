import json
import sqlite3
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from src.team import build, evidence, model
from src.team.memory import Memory
from src.team.roles import SPECIALISTS, TEAM
from src.team.service import run

XML = """<PathOfBuilding2><Build className="Monk" ascendClassName="Invoker" level="82" mainSocketGroup="1"/>
<Tree activeSpec="1"><Spec treeVersion="1_0" nodes="1,2,3"/></Tree>
<Items activeItemSet="2"><Item id="8">
Rarity: UNIQUE
Coat
Robe
Unique ID: never-copy
Grants Skill: Level 17 Wave
</Item><ItemSet id="1"/><ItemSet id="2" weaponSet="2"><Slot name="Body Armour" itemId="8"/></ItemSet></Items>
<Skills activeSkillSet="2"><SkillSet id="1"><Skill><Gem nameSpec="Wrong"/></Skill></SkillSet>
<SkillSet id="2"><Skill mainActiveSkill="3"><Gem nameSpec="Wave"/><Gem nameSpec="Cold Boost"/>
<Gem nameSpec="Disabled" enabled="false"/></Skill></SkillSet></Skills></PathOfBuilding2>"""


def record(kind, name, line, owner=""):
    return dict(kind=kind, name=name, id=name, lines=[line], owner=owner)


@pytest.fixture()
def ctx(tmp_path):
    records = [record("SKILL", "Wave", "Gain a Power Charge"),
               record("SUPPORT", "Cold Boost", "Consume a Power Charge"),
               record("UNIQUE", "Coat", "Grants Skill: Level 20 Wave", "Robe"),
               record("MOD", "Blazing", "+10 to Strength", "ring"),
               record("MOD", "Quick", "+10 to Strength", "boots"),
               record("SKILL", "Unrelated", "Cold damage against enemies")]
    edges = [dict(i=i, text=records[i]["lines"][0], resource="power charge", verb=v)
             for i, v in enumerate(("PRODUCES", "CONSUMES"))]
    return dict(db=Memory(tmp_path / "m.sqlite"), catalog=SimpleNamespace(records=records, edges=edges, meta={}))


def test_list_lazy_and_unique():
    with patch("src.team.service.economy.current_map", side_effect=AssertionError):
        agents = run({})["agentes"]
    assert len(agents) == len(TEAM) == 35
    assert len(SPECIALISTS) == 30
    assert all(r.matches(evidence.norm(r.name)) for r in SPECIALISTS.values())
    assert len({a["tarefa"] for a in agents}) == 35


def test_plan_lazy_and_scoped(ctx):
    result = run(dict(op="planejar", objetivo="Atributos dos anéis"), **ctx)
    assert set(result["plano"]) == {"attributes", "ring"}
    assert not ctx["db"].path.exists()
    r = run(dict(op="analisar", objetivo="Strength", agentes=["ring"]), **ctx)
    assert r["ativados"] == ["orchestrator", "ring", "skeptic"]
    assert [h["nome"] for h in r["especialistas"]["ring"]["evidencias"]] == ["Blazing"]
    assert not r["pob"] and r["chamadas_ia"] == 0


def test_chain_peer_and_budget(ctx):
    r = run(dict(op="analisar", objetivo="Wave", limite=2), **ctx)
    assert r["plano"]["supports"].startswith("skills pediu")
    assert r["cadeias"][0]["para"] == "Cold Boost"
    assert r["ativados"] == ["orchestrator", "skills", "supports", "connector", "engineer", "skeptic"]
    r = run(dict(op="analisar", objetivo="Wave", limite=1), **ctx)
    assert not r["cadeias"] and len(r["especialistas"]) == 1


def test_ignore_unrelated_gear_and_ambiguous_projectile(ctx):
    rows = [{"id": "boots", "nome": "Boots", "elos": [("power charge", "READS")]}]
    assert evidence.request_peer(rows, ctx["catalog"], {}, "Wave", {"skill": "Wave"}) is None
    a = dict(id="A", nome="A", linha="Projectile damage", elos=[("projectile", "PRODUCES")])
    b = dict(id="B", nome="B", linha="Damage from projectiles", elos=[("projectile", "READS")])
    assert not evidence.connect({"tree": {"evidencias": [a]}, "defence": {"evidencias": [b]}})


def test_ai_handoff_dedup_and_shared_context(ctx):
    seen = []
    def infer(provider, role, packet):
        seen.append(role.id)
        if len(seen) > 1:
            assert packet["pareceres"]["skills"] == "Checar custo"
        return {"parecer": "Checar custo", "solicitar": "resources", "motivo": "custo"}
    p = dict(op="analisar", objetivo="Wave", agentes=["skills", "skills"], limite=2)
    r = run(p, provider="codex", budget=2, infer=infer, **ctx)
    assert seen == ["skills", "resources"]
    assert r["chamadas_ia"] == 2 and not r["pob"]
    assert r["plano"]["resources"].startswith("skills pediu")


def test_ai_failure_stops_calls(ctx):
    def fail(*args):
        raise RuntimeError("private")
    r = run(dict(op="analisar", objetivo="Wave"), provider="claude", infer=fail, **ctx)
    assert r["chamadas_ia"] == 1 and r["avisos"] and "private" not in str(r["avisos"])
    assert r["cadeias"]


def test_active_sets_xml_and_ab():
    data, _, _ = build.parse(XML)
    assert data["skill"] == "Wave" and data["parte"] == "3"
    assert data["suportes"] == ["Cold Boost"] and data["nos"] == 3
    assert data["conjunto"] == "2" and data["concedida_por"][0]["item"] == "Coat"
    assert "never-copy" not in json.dumps(data)
    class Lab:
        def __enter__(self): return self
        def __exit__(self, *exc): pass
        def load_xml(self, xml, name): self.enabled = bool(build.parse(xml)[0]["suportes"])
        def stats(self, fields): return {"Life": 120, "SpiritUnreserved": None, "TotalDPS": 50 if self.enabled else 40}
    m = build.measure(XML, "Cold Boost", Lab)
    assert m["delta"] == {"TotalDPS": -10}
    assert "SpiritUnreserved" not in m["original"]
    with pytest.raises(ValueError):
        build.measure(XML, "Disabled", Lab)


def test_memory_scope_recall_and_patch(ctx):
    p = dict(op="analisar", objetivo="Wave Cold Boost damage", xml=XML)
    def measure(xml, remove): return {"original": {"Life": 120}}
    with patch("src.team.memory.version", return_value="A"):
        r = run(p, measure=measure, **ctx)
        assert r["gravados"] > 0
        assert r["cadeias"][0]["linhas"] == ["Grants Skill: Level 17 Wave"]
        assert "Unrelated" not in str(r)
        r2 = run(p, measure=measure, **ctx)
        assert r2["gravados"] == 0 and any(m["agente"] == "pob" for m in r2["memoria"])
        assert not run(dict(p, xml=""), **ctx)["memoria"]
        assert not run(dict(p, xml=XML.replace("82", "83")), measure=measure, **ctx)["memoria"][0].get("build")
    with patch("src.team.memory.version", return_value="B"):
        assert not run(p, measure=measure, **ctx)["memoria"]
        history = run({"op": "memoria", "objetivo": "Wave"}, **ctx)["memoria"]
        assert any(m["revalidar"] for m in history)
    with sqlite3.connect(ctx["db"].path) as db:
        assert "never-copy" not in str(db.execute("SELECT * FROM findings").fetchall())


@pytest.mark.parametrize("p", [dict(limite=31), dict(agentes=["unknown"]), dict(ia="codex"),
                               dict(xml="<!DOCTYPE t><x/>"), dict(sem_suporte="X"), dict(agentes="ring")])
def test_invalid(ctx, p):
    with pytest.raises(ValueError):
        run(dict(op="analisar", objetivo="X", **p), **ctx)


def test_current_build_or_explicit_export(ctx):
    p = dict(op="analisar", objetivo="Veja o que dá pra melhorar na minha build atual")
    with patch("src.pob_bridge.load_current_xml", return_value=XML) as read:
        r = run(p, measure=lambda *_: {"original": {"MissingColdResist": 7}}, **ctx)
        assert r["fonte"] == "build atual do Finder"
        assert "7 pontos" in r["melhorias"][0] and len(r["melhorias"]) == 1
        assert run(dict(p, op="planejar", xml=XML), **ctx)["fonte"] == "XML selecionado"
        read.assert_called_once()
    with patch("src.pob_bridge.load_current_xml", side_effect=ValueError("Sem build")):
        with pytest.raises(ValueError, match="Download XML"):
            run(p, **ctx)


def test_lab_and_mcp():
    from src.lab import service
    import mcp_server
    assert len(service.handle("equipe", {"op": "listar"})["agentes"]) == 35
    with patch.object(mcp_server, "post", return_value={}) as send:
        mcp_server.tool_lab({"action": "equipe", "params": {"op": "listar"}})
        send.assert_called_once_with("/api/lab/equipe", {"op": "listar"})


def test_cli_transport_no_shell(monkeypatch):
    monkeypatch.setattr(model.shutil, "which", lambda name: name)
    def fake(cmd, **args):
        assert args["capture_output"] and "shell" not in args
        assert "--tools" in cmd and "--strict-mcp-config" in cmd
        answer = {"parecer": "ok", "solicitar": "", "motivo": ""}
        return SimpleNamespace(returncode=0, stdout=json.dumps({"structured_output": answer}))
    monkeypatch.setattr(model.subprocess, "run", fake)
    assert model.ask("claude", TEAM["connector"], {})["parecer"] == "ok"


def test_all_roles_on_demand_and_no_network(ctx):
    p = dict(op="analisar", objetivo="Wave", xml=XML, agentes=list(SPECIALISTS), limite=30)
    with patch("src.team.build.tree_context", return_value={}), patch("src.team.model.subprocess.run", side_effect=AssertionError):
        result = run(p, measure=lambda *_: {"original": {"Int": 80}}, **ctx)
    assert set(result["ativados"]) == set(TEAM)
    assert len(result["ativados"]) == 35
    assert result["especialistas"]["attributes"]["contexto"]["PoB"] == {"Int": 80}
    assert result["chamadas_ia"] == 0


def test_ui_routes_and_local_api():
    import app
    import threading
    from urllib.request import Request, urlopen
    from http.server import ThreadingHTTPServer
    handler = app.make_handler(SimpleNamespace(catalog=None))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        url = f"http://127.0.0.1:{server.server_port}"
        try:
            for route, token in [("/", b"/team.js"), ("/team.js", b"/api/lab/equipe"), ("/team.css", b"#team-panel")]:
                with urlopen(url + route, timeout=5) as response:
                    assert token in response.read()
            req = Request(url + "/api/lab/equipe", b'{"op":"listar"}',
                          headers={"Origin": url, "X-Local-App": "poe2-explorer", "Content-Type": "application/json"})
            with urlopen(req, timeout=5) as response:
                assert len(json.load(response)["agentes"]) == 35
        finally:
            server.shutdown()
            thread.join(timeout=5)
