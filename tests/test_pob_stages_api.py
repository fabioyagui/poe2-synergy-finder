"""Endpoints do overlay de campanha (src/lab/pob_api, src/lab/diagnose): leitura pura dos loadouts, rotas GET
/api/pob/stages/builds, /api/pob/stages e /api/pob/diagnose no app.py, e o diagnóstico no PoB 2 headless.

A build de teste é um arquivo de loadouts sintético (Huntress Spirit Walker, L15 e L30, Twister), no formato que
`lab stages` grava (um Spec, SkillSet, ItemSet e ConfigSet por etapa, mesmo título). O teste com o motor real usa
builds-teste/starter-spiritwalker-twister quando a pasta e o motor existem.
"""
import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock

from src import pob_engine
from src.lab import diagnose, judge, pob_api, stages

REPO = Path(__file__).resolve().parent.parent
TWISTER = REPO / "builds-teste" / "starter-spiritwalker-twister"

try:
    POB_SKIP = "" if pob_engine.setup_status()["ready"] else "Motor PoB não configurado nesta máquina"
except Exception as exc:  # pragma: no cover
    POB_SKIP = f"diagnóstico do motor falhou: {exc}"


def catalog_ok() -> bool:
    try:
        from src.lab import data
        return bool(data.gem_levels("Twister"))
    except Exception:
        return False


SPEAR = """Rarity: MAGIC
Heavy Hunting Spear of the Hunter
Hunting Spear
Quality: 20
LevelReq: 10
Implicits: 1
Grants Skill: Spear Throw
Adds 6 to 11 Physical Damage"""
RING = """Rarity: NORMAL
Two-Stone Ring
Two-Stone Ring
LevelReq: 0
Implicits: 1
+16% to Fire and Cold Resistances"""
BODY = """Rarity: MAGIC
Healthy Rogue Armour
Rogue Armour
LevelReq: 11
Implicits: 0
+29 to maximum Life"""


def _skill(gems, source=None):
    src = f' source="{source}"' if source else ""
    rows = "".join(f'<Gem nameSpec="{n}" level="{l}" quality="0" enabled="true" skillId="{s}"/>' for n, l, s in gems)
    return f'<Skill{src} label="" mainActiveSkill="1" enabled="true">{rows}</Skill>'


LOADOUTS = f"""<PathOfBuilding2>
<Build characterLevelAutoMode="false" mainSocketGroup="1" ascendClassName="Spirit Walker" className="Huntress" level="30" targetVersion="0_1"/>
<Tree activeSpec="2">
<Spec treeVersion="0_5" classId="8" ascendClassId="2" nodes="28992,42781,50459,30695,22049,56651,35660,22795,63493,4313,55429,13783,60505,6789,18548,35234" title="L15"/>
<Spec treeVersion="0_5" classId="8" ascendClassId="2" nodes="42781,50459,18818,50912,63493,4313,55429,56651,35234,56493,34233,62743,21746,65009,29517,22049,56045,28992,46782,31855,35660,51522,43877,20916,32701,6789,21314,61196,30695,37408,22795,18548,19808,43691,24647,32545,13783,37769,53698,49461,60505" title="L30"/>
</Tree>
<Skills activeSkillSet="2">
<SkillSet id="1" title="L15">{_skill([("Twister", 5, "TwisterPlayer"), ("Heft", 1, "SupportHeftPlayer")])}{_skill([("Whirling Slash", 5, "WhirlingSlashPlayer")])}{_skill([("Spear Throw", 1, "SpearThrowPlayer")], "Item:1:Hunting Spear")}</SkillSet>
<SkillSet id="2" title="L30">{_skill([("Twister", 8, "TwisterPlayer"), ("Heft", 1, "SupportHeftPlayer"), ("Rapid Attacks I", 1, "SupportRapidAttacksPlayer")])}{_skill([("Whirling Slash", 8, "WhirlingSlashPlayer")])}{_skill([("Spear Throw", 1, "SpearThrowPlayer")], "Item:1:Hunting Spear")}</SkillSet>
</Skills>
<Items activeItemSet="2">
<Item id="1">{SPEAR}</Item><Item id="2">{RING}</Item><Item id="3">{BODY}</Item>
<ItemSet useSecondWeaponSet="false" id="1" title="L15"><Slot name="Weapon 1" itemId="1"/><Slot name="Ring 1" itemId="2"/><Slot name="Body Armour" itemId="0"/></ItemSet>
<ItemSet useSecondWeaponSet="false" id="2" title="L30"><Slot name="Weapon 1" itemId="1"/><Slot name="Ring 1" itemId="2"/><Slot name="Body Armour" itemId="3"/></ItemSet>
</Items>
<Config activeConfigSet="2">
<ConfigSet title="L15" id="1"><Input name="enemyLevel" number="15"/><Input name="resistancePenalty" number="0"/></ConfigSet>
<ConfigSet title="L30" id="2"><Input name="enemyLevel" number="30"/></ConfigSet>
</Config>
<Notes>teste</Notes>
</PathOfBuilding2>"""

ETAPAS_MD = """# teste

Classe: Huntress (Spirit Walker). Etapas: L15.xml, L30.xml.

## L15

Arquivo: `L15.xml`. Inimigo nível 15, penalidade de resistência 0.
Pontos: 14 de 18 disponíveis, 83 do plano fora do orçamento.

Gems:

- grupo 1: Twister 5, Heft 1, ~~Rapid Attacks I~~ (libera no L18, nível mínimo acima de 15)
- grupo 2: Whirling Slash 5

Gear:

- Weapon 1: Heavy Hunting Spear of the Hunter (Hunting Spear) · degrau 2 · lança mágica: dano físico plano (Transmute)
- Ring 1: Two-Stone Ring · degrau 1 · +16% fogo e gelo implícito

Regex para a busca nos vendedores (bases e afixos desta etapa, até 250 caracteres): `hunting spear|phys|two-stone`

| Stat | Valor |
|---|---|
| Life | 338 |

- Aviso: 4 pontos de passiva sem uso

## L30 respec - mais dano

Motivo: mais dano.
"""

GUIDE = """<PathOfBuilding2><Build level="90" className="Witch" mainSocketGroup="1"/>
<Tree activeSpec="1"><Spec title="Act 1" nodes=""/><Spec title="Act 3" nodes=""/><Spec title="---- Maps ----" nodes=""/>
<Spec title="Level 75 - Swap {1}" nodes=""/><Spec title="Endgame {2,3}" nodes=""/></Tree>
<Skills><SkillSet id="1" title="Act 1"><Skill><Gem nameSpec="Spark"/></Skill></SkillSet>
<SkillSet id="2" title="Acts 2-3"><Skill><Gem nameSpec="Arc"/></Skill></SkillSet>
<SkillSet id="3" title="Swap {1}"><Skill><Gem nameSpec="Fireball"/></Skill></SkillSet>
<SkillSet id="4" title="End {2,3}"><Skill><Gem nameSpec="Frostbolt"/></Skill></SkillSet></Skills>
<Items><ItemSet id="1" title="Acts 1-4 Gear"/><ItemSet id="2" title="Gear {1,2,3}"/></Items>
<Config><ConfigSet id="1" title="A {1}"/><ConfigSet id="2" title="B {2,3}"/></Config></PathOfBuilding2>"""


class PureTests(unittest.TestCase):
    def setUp(self):
        # Use a small item catalog even without a configured PoB installation.
        for patch in (mock.patch.object(judge, "_bases_ok", return_value=True),
                      mock.patch.object(judge.data, "all_bases", return_value=["Hunting Spear", "Rogue Armour"])):
            patch.start()
            self.addCleanup(patch.stop)

    def test_title_level_and_md_parsing(self):
        self.assertEqual(pob_api.title_level("L45 respec - dano", 1), 45)
        self.assertEqual(pob_api.title_level("A1 Nome (L12)", 1), 12)
        self.assertEqual(pob_api.title_level("Level 75 - Swap {1}", 90), 75)
        self.assertEqual(pob_api.title_level("Default", 7), 7)
        self.assertEqual(pob_api.title_level("Act 2", 90), sorted(stages.load_acts())[2][0])
        parsed = pob_api.parse_etapas_md(ETAPAS_MD)
        self.assertEqual(parsed["L15"]["gear"], {"Weapon 1": {"degrau": "2", "nota": "lança mágica: dano físico plano (Transmute)"},
                                                 "Ring 1": {"degrau": "1", "nota": "+16% fogo e gelo implícito"}})
        self.assertEqual((parsed["L15"]["regex"], parsed["L15"]["avisos"]), ("hunting spear|phys|two-stone", ["4 pontos de passiva sem uso"]))
        self.assertEqual(parsed["L15"]["presas"], {1: ["Rapid Attacks I"], 2: []})
        self.assertEqual(parsed["L30 respec - mais dano"]["motivo"], "mais dano")

    def test_parse_loadouts_one_per_stage(self):
        parsed = pob_api.parse_loadouts(LOADOUTS)
        self.assertEqual((parsed["classe"], parsed["ascendencia"], parsed["level"]), ("Huntress", "Spirit Walker", 30))
        self.assertNotIn("bandit", parsed)
        self.assertEqual([l["titulo"] for l in parsed["loadouts"]], ["L15", "L30"])
        self.assertEqual([l["ativo"] for l in parsed["loadouts"]], [False, True])
        l15, l30 = parsed["loadouts"]
        self.assertEqual([g["name"] for grp in l15["grupos"] for g in grp["gems"]], ["Twister", "Heft", "Whirling Slash", "Spear Throw"])
        self.assertTrue(l15["grupos"][2]["source"])  # grupo concedido pelo item fica na lista para o índice bater com o PoB
        self.assertEqual([g["slot"] for g in l15["gear"]], ["Weapon 1", "Ring 1"])  # itemId 0 não é item
        self.assertEqual([g["slot"] for g in l30["gear"]], ["Weapon 1", "Ring 1", "Body Armour"])
        weapon = l15["gear"][0]
        self.assertEqual((weapon["base"], weapon["raridade"], weapon["mods"]), ("Hunting Spear", "MAGIC", ["Adds 6 to 11 Physical Damage"]))
        self.assertEqual(l15["config"], {"enemyLevel": "15", "resistancePenalty": "0"})
        self.assertEqual(len(l15["nodes"]), 16)

    def test_guide_link_ids_and_act_sets(self):
        """Como o menu Loadouts do PoB: o mesmo id entre chaves liga conjuntos de nomes diferentes; guia com "Act 3"
        na árvore e "Acts 2-3" nas gems vira uma etapa por ato, marcada `inferido`."""
        p = pob_api.parse_loadouts(GUIDE)
        got = [(l["titulo"], l["inferido"], [g["name"] for grp in l["grupos"] for g in grp["gems"]]) for l in p["loadouts"]]
        self.assertEqual(got, [("Act 1", True, ["Spark"]), ("Act 3", True, ["Arc"]), ("Level 75 - Swap {1}", False, ["Fireball"]),
                               ("Endgame {2}", False, ["Frostbolt"]), ("Endgame {3}", False, ["Frostbolt"])])

    def test_vendor_affix_regex(self):
        items = pob_api.parse_loadouts(LOADOUTS)["loadouts"][1]["gear"]
        self.assertEqual(stages.vendor_affix_regex(items), r'"to \d+ ph|\d.+m life"')
        self.assertTrue(stages.vendor_regex(items).startswith(r'"hunting spear|to \d+ ph|\d.+m life|two-stone ring'), stages.vendor_regex(items))

    @unittest.skipUnless(catalog_ok(), "catálogo de gems do PoB 2 indisponível")
    def test_alloc_order_is_connected_prefix(self):
        """A ordem de alocação gravada para `stages` segue a ordem pedida enquanto ela é um caminho ligado ao início; um nó
        pedido antes do seu caminho espera até ficar alcançável; o que não liga ao início vai ao fim."""
        from src.lab import service
        def node(i, kind, links, allocated=True):
            return {"id": i, "kind": kind, "links": links, "allocated": allocated}
        # start 1 - 2 - 3 - 4 ; 2 - 5 ; 9 isolado (ascendência sem início alocado)
        nodes = [node(1, "ClassStart", [2]), node(2, "Normal", [1, 3, 5]), node(3, "Normal", [2, 4]), node(4, "Notable", [3]),
                 node(5, "Normal", [2]), node(9, "Notable", [8]), node(8, "Normal", [9], allocated=False)]
        new = {2, 3, 4, 5, 9}
        self.assertEqual(service.alloc_order(nodes, new, [2, 3, 4, 5]), [2, 3, 4, 5, 9])
        self.assertEqual(service.alloc_order(nodes, new, [4, 5, 3, 2]), [2, 5, 3, 4, 9])  # 4 pedido primeiro espera 2 e 3
        self.assertEqual(service.alloc_order(nodes, new, []), [2, 3, 4, 5, 9])  # sem preferência: menor id alcançável
        self.assertEqual(service.alloc_order(nodes, {4}, []), [4])

    def test_stages_for_pob_reads_folder_and_next_milestone(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "teste"
            folder.mkdir()
            (folder / "etapas.md").write_text(ETAPAS_MD, encoding="utf-8")
            (folder / "juiz.json").write_text(json.dumps({"etapas": [{"arquivo": "L15.xml", "aprovada": True, "medidas": {"DPS": 369.5},
                                                                       "reprovas": [], "avisos": ["aviso do juiz"]}]}), encoding="utf-8")
            out = pob_api.stages_for_pob(LOADOUTS, str(folder / "teste.loadouts.xml"))
        self.assertTrue(out["ok"])
        self.assertEqual((out["ativo"], out["recompensas"], out["fonte"]), ("L30", {}, {"etapas_md": True, "juiz_json": True, "rota_campanha": False}))
        self.assertEqual([e["titulo"] for e in out["etapas"]], ["L15", "L30"])
        e15, e30 = out["etapas"]
        # config da etapa: o Input vale; sem Input, a penalidade da faixa (stages.RESIST_PENALTY) marcada como estimada
        self.assertEqual((e15["config"]["resistancePenalty"], e15["config"]["penalidade_estimada"]), (0, False))
        self.assertEqual((e30["config"]["resistancePenalty"], e30["config"]["penalidade_estimada"]), (stages.resistance_penalty(30), True))
        # pontos sem bandido; nós menos os inícios e a ascendência do nível (bate com o etapas.md: 14 de 18)
        self.assertEqual(e15["pontos"], {"disponiveis": stages.passive_points(15, stages.load_acts()), "usados_estimado": 14, "ascendencia": 0})
        self.assertNotIn("bandido", e15["pontos"])
        self.assertEqual(e15["metas"]["trilha"], "campanha")
        self.assertEqual((e15["metas"]["resistencia"], e15["metas"]["gear_campanha"]), (0, {"pecas_com_afixo": 3, "afixos_por_peca": 1}))
        # gear com degrau e nota do etapas.md; juiz.json por etapa
        weapon = next(g for g in e15["gear"] if g["slot"] == "Weapon 1")
        self.assertEqual((weapon["degrau"], weapon["base"]), ("2", "Hunting Spear"))
        self.assertNotIn("texto", weapon)
        self.assertEqual((e15["aprovada"], e15["medidas"]), (True, {"DPS": 369.5}))
        self.assertEqual(e15["avisos"], ["4 pontos de passiva sem uso", "aviso do juiz"])
        self.assertIsNone(e30["aprovada"])
        # gem presa do etapas.md entra riscada no grupo do plano; `onde` diz a gema bruta
        gems15 = {g["name"]: g for grp in e15["gems"] for g in grp["gems"]}
        self.assertFalse(gems15["Rapid Attacks I"]["liberada"])
        self.assertTrue(gems15["Twister"]["liberada"] and gems15["Twister"]["nova"])
        self.assertTrue(gems15["Twister"]["onde"].startswith("gema bruta de skill"))
        self.assertTrue(gems15["Heft"]["suporte"] and gems15["Heft"]["onde"].startswith("gema bruta de suporte"))
        self.assertEqual(gems15["Twister"]["marco"], "")
        self.assertEqual(e15["grupo_principal"], 1)
        # regex: bases e afixos do gear, sem loja por ato nem soquetes
        self.assertEqual(e15["regex_vendedor"], r'"hunting spear|to \d+ ph|two-stone ring"')
        self.assertIsNone(e15["regex_por_ato"])
        self.assertEqual(e30["regex_afixos"], r'"to \d+ ph|\d.+m life"')
        # o que pegar: na primeira etapa tudo que está liberado (como drop de gema bruta); na segunda só o novo
        self.assertEqual(sorted(p["name"] for p in e15["pegar"]), ["Heft", "Twister", "Whirling Slash"])
        self.assertTrue(all(p["tipo"] == "drop" and p["npc"] == "" and p["onde"] for p in e15["pegar"]))
        self.assertEqual([p["name"] for p in e30["pegar"]], ["Rapid Attacks I"])
        # próximo marco
        self.assertEqual(e15["proximo"]["titulo"], "L30")
        self.assertIn("gems que liberam: Rapid Attacks I", e15["proximo"]["mudancas"])
        self.assertIn("gear nova: Body Armour", e15["proximo"]["mudancas"])
        self.assertIn(f"+{e30['pontos']['disponiveis'] - e15['pontos']['disponiveis']} pontos de passiva", e15["proximo"]["mudancas"])
        self.assertIsNone(e30["proximo"])
        with self.assertRaises(ValueError):
            pob_api.stages_for_pob("<nope", None)
        with self.assertRaises(ValueError):
            pob_api.stages_for_pob("", None)

    def test_maps_stage_targets(self):
        """Do nível de mapas em diante a trilha é a da build e a resistência conta (sem gear de campanha)."""
        xml = LOADOUTS.replace('title="L30"', 'title="L70"').replace('level="30"', 'level="70"')
        e70 = pob_api.stages_for_pob(xml, None)["etapas"][1]
        self.assertEqual((e70["level"], e70["metas"]["trilha"], e70["metas"]["resistencia"], e70["metas"]["gear_campanha"]), (70, "starter", 75, None))
        self.assertEqual(e70["config"]["resistancePenalty"], -60)


class FileTests(unittest.TestCase):
    def test_list_and_read_from_known_folders(self):
        with tempfile.TemporaryDirectory() as tmp:
            etapas = Path(tmp) / "etapas"
            (etapas / "Teste").mkdir(parents=True)
            (etapas / "Teste" / "Teste.loadouts.xml").write_text(LOADOUTS, encoding="utf-8")
            pob = Path(tmp) / "pob"
            pob.mkdir()
            (pob / "Guia.xml").write_text(GUIDE, encoding="utf-8")
            (pob / "Teste.xml").write_text(GUIDE, encoding="utf-8")  # mesmo nome da build de etapas: vale a de etapas
            outside = Path(tmp) / "fora.loadouts.xml"
            outside.write_text(LOADOUTS, encoding="utf-8")
            from src.lab import service
            with mock.patch.object(service, "_pob_builds_dir", return_value=pob), \
                    mock.patch.object(pob_api, "_project", return_value=Path(tmp) / "nada"):
                with mock.patch.object(pob_api, "_loadout_dirs", return_value=[pob, etapas]):
                    builds = {b["nome"]: b["tipo"] for b in pob_api.list_loadout_builds()}
                    self.assertEqual(builds, {"Teste": "etapas", "Guia (PoB)": "pob"})
                    out = pob_api.stages_for_file(str(etapas / "Teste" / "Teste.loadouts.xml"))
                    self.assertEqual([e["titulo"] for e in out["etapas"]], ["L15", "L30"])
                    self.assertEqual(out["arquivo"]["nome"], "Teste.loadouts.xml")
                    self.assertEqual(len(pob_api.stages_for_file(str(pob / "Guia.xml"))["etapas"]), 5)
                    with self.assertRaises(FileNotFoundError):
                        pob_api.stages_for_file(str(outside))
                    with self.assertRaises(FileNotFoundError):
                        diagnose.diagnose_files(str(outside))


class DiagnosePureTests(unittest.TestCase):
    def test_select_loadout_and_stage_for(self):
        plan = pob_api.parse_loadouts(LOADOUTS)
        self.assertEqual(diagnose.stage_for(plan, 20, {"Twister"}, "Twister")["titulo"], "L15")
        self.assertEqual(diagnose.stage_for(plan, 31, {"Twister"}, "Twister")["titulo"], "L30")
        low = diagnose.stage_for(plan, 9, set(), None)   # abaixo da primeira etapa: comparado com ela, a caminho
        self.assertEqual((low["titulo"], low.get("abaixo")), ("L15", True))
        # quem ainda usa a skill antiga é comparado com a etapa de antes da troca
        swapped = LOADOUTS.replace('nameSpec="Twister" level="8"', 'nameSpec="Lightning Spear" level="8"')
        plan2 = pob_api.parse_loadouts(swapped)
        self.assertEqual(diagnose.stage_for(plan2, 40, {"Twister", "Heft"}, "Twister")["titulo"], "L15")
        self.assertEqual(diagnose.stage_for(plan2, 40, {"Lightning Spear"}, "Lightning Spear")["titulo"], "L30")
        one = diagnose.select_loadout(LOADOUTS, "L15")
        import xml.etree.ElementTree as ET
        root = ET.fromstring(one)
        self.assertEqual([s.get("title") for s in root.findall("Tree/Spec")], ["L15"])
        self.assertEqual([s.get("title") for s in root.findall("Items/ItemSet")], ["L15"])
        self.assertEqual(sorted(i.get("id") for i in root.findall("Items/Item")), ["1", "2"])  # só os itens que o loadout usa
        with self.assertRaises(ValueError):
            diagnose.select_loadout(LOADOUTS, "L99")
        from src.lab import judge
        facts = judge.parse_build(one)
        self.assertEqual(diagnose.main_of(facts["groups"]), ("Twister", 1, 1))


class HttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import app
        from src import storage
        cls.temp = tempfile.TemporaryDirectory()
        cls.folder = Path(cls.temp.name) / "builds"
        cls.folder.mkdir()
        (cls.folder / "Teste.loadouts.xml").write_text(LOADOUTS, encoding="utf-8")
        from src.lab import service
        cls.patches = [mock.patch.object(storage, "DB", Path(cls.temp.name) / "db.sqlite"),
                       mock.patch.object(pob_api, "_loadout_dirs", return_value=[cls.folder]),
                       mock.patch.object(service, "_pob_builds_dir", return_value=None)]
        for p in cls.patches:
            p.start()
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), app.make_handler(app.Application()))
        cls.url = f"http://127.0.0.1:{cls.server.server_port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        for p in reversed(cls.patches):
            p.stop()
        cls.temp.cleanup()

    def get(self, route, app_name="poe2-overlay"):
        headers = {"X-Local-App": app_name} if app_name else {}
        req = urllib.request.Request(self.url + route, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            return e.code, json.load(e)

    def test_routes_contract(self):
        from urllib.parse import quote
        code, out = self.get("/api/pob/stages/builds")
        self.assertEqual(code, 200, out)
        self.assertEqual([b["nome"] for b in out["builds"]], ["Teste"])
        path = out["builds"][0]["path"]
        code, out = self.get("/api/pob/stages?path=" + quote(path))
        self.assertEqual(code, 200, out)
        self.assertEqual([e["titulo"] for e in out["etapas"]], ["L15", "L30"])
        self.assertEqual(out["pob_stages_api"], pob_api.POB_STAGES_API)
        self.assertEqual(self.get("/api/pob/stages?path=" + quote(str(self.folder / "nada.xml")))[0], 404)
        # sem o cabeçalho da app local, ou com outro nome: recusado
        self.assertEqual(self.get("/api/pob/stages/builds", app_name=None)[0], 403)
        self.assertEqual(self.get("/api/pob/stages/builds", app_name="poe1-overlay")[0], 403)
        self.assertEqual(self.get("/api/pob/stages/builds", app_name="poe2-explorer")[0], 200)

    def post(self, route, body, app_name="poe2-overlay"):
        headers = {"Content-Type": "application/json"}
        if app_name:
            headers["X-Local-App"] = app_name
        req = urllib.request.Request(self.url + route, data=json.dumps(body).encode(), headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            return e.code, json.load(e)

    def test_item_preview_route(self):
        from src.lab import ficha, item_preview
        snap = Path(self.temp.name) / "Snapshot X.xml"
        snap.write_text("<PathOfBuilding/>", encoding="utf-8")
        cached = {"personagem": {"nome": "X"}, "snapshot": {"path": str(snap)}}
        fake = {"ok": True, "item": {"classe": "Rings"}, "slots": []}
        with mock.patch.object(ficha, "load_cached", return_value=cached), mock.patch.object(item_preview, "preview", return_value=fake) as pv, \
                mock.patch("src.lab.service._require_engine"):
            code, out = self.post("/api/pob/item-preview", {"text": "Rarity: Magic\nX", "name": "X"})
            self.assertEqual(code, 200, out)
            self.assertEqual(out["personagem"], "X")
            pv.assert_called_once_with("Rarity: Magic\nX", "<PathOfBuilding/>", slot=None, plan_path=None)
        with mock.patch.object(ficha, "load_cached", return_value=None):
            self.assertEqual(self.post("/api/pob/item-preview", {"text": "x"})[0], 404)
        with mock.patch.object(ficha, "load_cached", return_value=cached), mock.patch.object(item_preview, "preview", side_effect=ValueError("frasco")), \
                mock.patch("src.lab.service._require_engine"):
            self.assertEqual(self.post("/api/pob/item-preview", {"text": "x"})[0], 400)
        self.assertEqual(self.post("/api/pob/item-preview", {"text": "x"}, app_name=None)[0], 403)

    def test_guide_import_route(self):
        from src.lab import guide_import
        fake = {"ok": True, "slug": "x", "nome": "X", "variantes": [], "avisos": []}
        with mock.patch.object(guide_import, "import_doc", return_value=fake) as imp:
            code, out = self.post("/api/guide/import", {"url": "https://mobalytics.gg/poe-2/builds/x", "doc": {"data": {}}})
            self.assertEqual((code, out), (200, fake))
            imp.assert_called_once_with({"data": {}}, "https://mobalytics.gg/poe-2/builds/x", None, True)
        with mock.patch.object(guide_import, "import_doc", side_effect=ValueError("link inválido")):
            self.assertEqual(self.post("/api/guide/import", {"url": "x", "doc": {}})[0], 400)
        self.assertEqual(self.post("/api/guide/import", {"url": "x"}, app_name=None)[0], 403)

    def test_generate_stages_route(self):
        from urllib.parse import quote
        fake = {"ok": True, "pasta": "x", "loadouts": "x/x.loadouts.xml", "nome": "x", "etapas": [], "aprovada": False, "nota": 0.0}
        with mock.patch.object(pob_api, "generate_stages", return_value=fake) as gen:
            code, out = self.get("/api/pob/stages/generate?source=xml&path=" + quote("C:/b/a.xml") + "&name=teste")
            self.assertEqual((code, out), (200, fake))
            gen.assert_called_once_with("xml", "C:/b/a.xml", "teste")
            code, out = self.get("/api/pob/stages/generate")
            self.assertEqual(code, 200, out)
            gen.assert_called_with("current", None, None)
        # motor fora: a rota devolve o erro, nao cai
        with mock.patch.object(pob_api, "generate_stages", side_effect=RuntimeError("PoB 2 nao configurado")):
            code, out = self.get("/api/pob/stages/generate")
            self.assertNotEqual(code, 200)
            self.assertIn("PoB 2", out["erro"])
        self.assertEqual(self.get("/api/pob/stages/generate", app_name=None)[0], 403)

    def test_diagnose_route_passthrough_and_errors(self):
        from urllib.parse import quote
        from src.lab import service
        plan = str(self.folder / "Teste.loadouts.xml")
        with mock.patch.object(service, "_require_engine"), \
                mock.patch.object(diagnose, "diagnose_files", return_value={"ok": True, "nivel": 20, "etapa": "L15", "consertar": [], "em_dia": []}) as d:
            code, out = self.get("/api/pob/diagnose?plan=" + quote(plan))
            self.assertEqual((code, out["etapa"]), (200, "L15"))
            d.assert_called_once_with(plan, None)
        with mock.patch.object(service, "_require_engine"), \
                mock.patch.object(diagnose, "diagnose_files", side_effect=FileNotFoundError("não achei o snapshot")):
            code, out = self.get("/api/pob/diagnose?plan=" + quote(plan))
            self.assertEqual((code, out["ok"]), (404, False))
            self.assertIn("snapshot", out["erro"])
        with mock.patch.object(service, "_require_engine", side_effect=RuntimeError("Motor PoB não configurado")):
            self.assertEqual(self.get("/api/pob/diagnose?plan=" + quote(plan))[0], 503)
        self.assertEqual(self.get("/api/pob/diagnose?plan=" + quote(plan), app_name=None)[0], 403)
        # sem plano: o diagnóstico compara com os alvos do juiz (plan=None)
        with mock.patch.object(service, "_require_engine"), \
                mock.patch.object(diagnose, "diagnose_files", return_value={"ok": True, "nivel": 20, "etapa": "alvos do juiz (sem plano)", "consertar": [], "em_dia": []}) as d:
            code, out = self.get("/api/pob/diagnose")
            self.assertEqual((code, out["etapa"]), (200, "alvos do juiz (sem plano)"))
            d.assert_called_once_with(None, None)

    def test_ficha_and_icon_routes(self):
        """Ficha do personagem para o painel: sem `refresh` devolve a última gravada (ou 404 sem nenhuma); com `refresh=1`
        e `name=` baixa da conta GGG e monta pelo `ficha.build` dentro do lock do motor. Ícone: só a CDN da GGG, e o
        cache em disco responde sem rede."""
        import hashlib
        from src.lab import ficha, ggg_pob, service
        with mock.patch.object(ficha, "load_cached", return_value=None):
            self.assertEqual(self.get("/api/pob/ficha?cache=1&name=Exile")[0], 404)
        cached = {"ok": True, "cache": True, "personagem": {"nome": "Exile"}}
        with mock.patch.object(ficha, "load_cached", return_value=cached) as lc:
            code, out = self.get("/api/pob/ficha?name=Exile")
            self.assertEqual((code, out["personagem"]["nome"]), (200, "Exile"))
            lc.assert_called_once_with("Exile")
        payload = {"character": {"name": "Exile", "class": "Witch", "level": 12}}
        built = {"ok": True, "personagem": {"nome": "Exile"}, "urgente": []}
        with mock.patch.object(service, "_require_engine"), mock.patch.object(ggg_pob, "fetch_character", return_value=payload) as fc,                 mock.patch.object(ficha, "build", return_value=built) as fb:
            code, out = self.get("/api/pob/ficha?refresh=1&name=Exile")
            self.assertEqual((code, out), (200, built))
            fc.assert_called_once_with("Exile")
            fb.assert_called_once_with(payload, plan_path=None)
        with mock.patch.object(ggg_pob, "fetch_character", side_effect=ValueError("autorize a conta")):
            self.assertEqual(self.get("/api/pob/ficha?refresh=1&name=Exile")[0], 502)
        self.assertEqual(self.get("/api/pob/ficha?name=Exile", app_name=None)[0], 403)
        # ícone: origem fora da CDN -> 400; PNG já no cache -> 200 image/png sem pedir à rede (a tag <img> não manda cabeçalho)
        self.assertEqual(self.get("/api/pob/icon?u=https://example.com/x.png", app_name=None)[0], 400)
        url = "https://web.poecdn.com/gen/image/abc/Ring.png"
        with tempfile.TemporaryDirectory() as d, mock.patch.object(ficha, "ICONS", Path(d)):
            (Path(d) / (hashlib.sha1(url.encode()).hexdigest() + ".png")).write_bytes(bytes([0x89]) + b"PNG teste")
            with urllib.request.urlopen(self.url + "/api/pob/icon?u=" + urllib.parse.quote(url, safe="")) as r:
                self.assertEqual((r.status, r.headers.get("Content-Type"), r.read()[1:4]), (200, "image/png", b"PNG"))
            # ícone de guia (CDN do Mobalytics, webp) já no cache -> image/webp; fora da pasta do PoE 2 ou outro formato -> 400
            url2 = "https://cdn.mobalytics.gg/assets/poe-2/images/game/Art/2DArt/SkillIcons/DruidEntangle.webp"
            (Path(d) / (hashlib.sha1(url2.encode()).hexdigest() + ".webp")).write_bytes(b"RIFF\x00\x00\x00\x00WEBPteste")
            with urllib.request.urlopen(self.url + "/api/pob/icon?u=" + urllib.parse.quote(url2, safe="")) as r:
                self.assertEqual((r.status, r.headers.get("Content-Type"), r.read()[8:12]), (200, "image/webp", b"WEBP"))
            self.assertEqual(self.get("/api/pob/icon?u=https://cdn.mobalytics.gg/assets/lol/x.webp", app_name=None)[0], 400)
            self.assertEqual(self.get("/api/pob/icon?u=https://cdn.mobalytics.gg/assets/poe-2/x.svg", app_name=None)[0], 400)

    def test_tree_view_route(self):
        """GET /api/pob/tree/view: só app local; ids do guia + classe -> nós com posição e texto do tree.json instalado."""
        from src.lab import usage
        self.assertEqual(self.get("/api/pob/tree/view?ids=2,3&classe=Druid", app_name=None)[0], 403)
        with mock.patch.object(usage, "_tree", return_value=TREE_MINI):
            code, out = self.get("/api/pob/tree/view?ids=2,3&classe=Druid&ascendencia=Oracle")
            self.assertEqual((code, out["ok"], out["inicio"], out["inicio_asc"]), (200, True, 1, 9))
            self.assertEqual([n["nome"] for n in out["nos"]], ["Início (Druid)", "Spell Damage", "Guardian of the Wilds", "Oracle"])
            self.assertEqual(self.get("/api/pob/tree/view?ids=2,x&classe=Druid")[0], 400)
            self.assertEqual(self.get("/api/pob/tree/view?ids=" + ",".join(["1"] * 401))[0], 400)
            code, out = self.get("/api/pob/tree/full")
            self.assertEqual((code, out["ok"], len(out["nos"]), len(out["ligacoes"])), (200, True, 4, 3))
        self.assertEqual(self.get("/api/pob/tree/full", app_name=None)[0], 403)

    def test_characters_and_import_character_routes(self):
        """Personagens guardados no Finder (JSON da API da GGG) e a conversão em snapshot XML pelo motor: a rota
        passa o payload da biblioteca para `snapshot_import.save_snapshot` dentro do lock do motor."""
        from src import build_library, pob_bridge
        from src.lab import service, snapshot_import
        chars = [{"id": "a" * 16, "nome": "Exile", "classe": "Witch", "ascendencia": "", "nivel": 12, "liga": "Standard", "importado_em": ""}]
        with mock.patch.object(pob_bridge, "library_characters", return_value=chars):
            code, out = self.get("/api/pob/characters")
            self.assertEqual((code, out["personagens"]), (200, chars))
        self.assertEqual(self.get("/api/pob/characters", app_name=None)[0], 403)
        payload = {"character": {"name": "Exile", "class": "Witch", "level": 12}}
        with mock.patch.object(service, "_require_engine"), \
                mock.patch.object(build_library, "get_native_payload", return_value=payload) as g, \
                mock.patch.object(snapshot_import, "save_snapshot", return_value={"ok": True, "path": "x", "nome": "Exile", "nivel": 12}) as sv:
            code, out = self.get("/api/pob/import-character?build=" + "a" * 16)
            self.assertEqual((code, out["nome"]), (200, "Exile"))
            g.assert_called_once_with("a" * 16)
            sv.assert_called_once_with(payload)
        with mock.patch.object(service, "_require_engine"), \
                mock.patch.object(build_library, "get_native_payload", side_effect=ValueError("Snapshot nativo não encontrado")):
            self.assertEqual(self.get("/api/pob/import-character?build=" + "b" * 16)[0], 404)
        with mock.patch.object(service, "_require_engine", side_effect=RuntimeError("Motor PoB não configurado")):
            self.assertEqual(self.get("/api/pob/import-character?build=" + "a" * 16)[0], 503)
        # conta GGG pela sessão do PoB 2: name= baixa o personagem; sem sessão válida, 502 com a explicação
        from src.lab import ggg_pob
        with mock.patch.object(service, "_require_engine"),                 mock.patch.object(ggg_pob, "fetch_character", return_value=payload) as fc,                 mock.patch.object(snapshot_import, "save_snapshot", return_value={"ok": True, "path": "x", "nome": "Exile", "nivel": 12}) as sv:
            code, out = self.get("/api/pob/import-character?name=Exile")
            self.assertEqual((code, out["nome"]), (200, "Exile"))
            fc.assert_called_once_with("Exile")
            sv.assert_called_once_with(payload)
        with mock.patch.object(service, "_require_engine"), mock.patch.object(ggg_pob, "fetch_character", side_effect=ValueError("autorize a conta")):
            code, out = self.get("/api/pob/import-character?name=Exile")
            self.assertEqual((code, out["ok"]), (502, False))
        ggg_chars = [{"nome": "A", "classe": "Monk", "nivel": 3, "liga": "Standard", "atual": True}]
        with mock.patch.object(ggg_pob, "list_characters", return_value=ggg_chars):
            code, out = self.get("/api/pob/characters?source=ggg")
            self.assertEqual((code, out["personagens"]), (200, ggg_chars))
        with mock.patch.object(ggg_pob, "list_characters", side_effect=ValueError("sem conta")):
            self.assertEqual(self.get("/api/pob/characters?source=ggg")[0], 502)


class GggPobTests(unittest.TestCase):
    """Sessão OAuth do PoB 2 (Settings.xml): token vencido renova e grava de volta; 401 renova uma vez; invalid_grant
    vira ValueError que manda reautorizar no PoB. Tudo com o HTTP simulado."""

    SETTINGS = ('<?xml version="1.0" encoding="UTF-8"?>\n<PathOfBuilding2>\n<Misc x="1"/>\n'
                '<Accounts lastToken="old" lastRefreshToken="ref1" tokenExpiry="1000"/>\n</PathOfBuilding2>\n')

    def setUp(self):
        from src.lab import ggg_pob
        self.mod = ggg_pob
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / "Settings.xml"
        self.path.write_text(self.SETTINGS, encoding="utf-8")
        self.calls = []

    def tearDown(self):
        self.temp.cleanup()

    def fake_http(self, script):
        def http(url, data=None, headers=None):
            self.calls.append((url, data, headers or {}))
            return script.pop(0)
        return http

    def test_refresh_writes_back_and_fetches(self):
        script = [(200, {"access_token": "new", "refresh_token": "ref2", "expires_in": 3600}, {}),
                  (200, {"character": {"name": "Exile", "class": "Witch", "level": 9}}, {})]
        with mock.patch.object(self.mod, "settings_path", return_value=self.path), mock.patch.object(self.mod, "_http", self.fake_http(script)):
            body = self.mod.fetch_character("Exile")
        self.assertEqual(body["character"]["name"], "Exile")
        self.assertEqual(self.calls[0][0], self.mod.TOKEN_URL)
        self.assertIn(b"grant_type=refresh_token", self.calls[0][1])
        self.assertIn(b"refresh_token=ref1", self.calls[0][1])
        self.assertEqual(self.calls[1][0], self.mod.API_BASE + "/character/poe2/Exile")
        self.assertEqual(self.calls[1][2]["Authorization"], "Bearer new")
        text = self.path.read_text(encoding="utf-8")
        self.assertIn('lastToken="new" lastRefreshToken="ref2"', text)
        self.assertIn('<Misc x="1"/>', text)  # o resto do arquivo fica como estava
        self.assertGreater(self.mod.read_tokens(self.path)["expiry"], 1000)

    def test_401_refreshes_once_and_invalid_grant_explains(self):
        self.path.write_text(self.SETTINGS.replace('tokenExpiry="1000"', 'tokenExpiry="9999999999"'), encoding="utf-8")
        script = [(401, {}, {}), (200, {"access_token": "new", "refresh_token": "ref2", "expires_in": 3600}, {}),
                  (200, {"characters": [{"name": "A", "class": "Monk", "level": 3, "league": "Standard", "current": True}]}, {})]
        with mock.patch.object(self.mod, "settings_path", return_value=self.path), mock.patch.object(self.mod, "_http", self.fake_http(script)):
            chars = self.mod.list_characters()
        self.assertEqual(chars, [{"nome": "A", "classe": "Monk", "nivel": 3, "liga": "Standard", "atual": True}])
        self.assertEqual([c[0] for c in self.calls], [self.mod.API_BASE + "/character/poe2", self.mod.TOKEN_URL, self.mod.API_BASE + "/character/poe2"])
        self.calls.clear()
        with mock.patch.object(self.mod, "settings_path", return_value=self.path),                 mock.patch.object(self.mod, "_http", self.fake_http([(401, {}, {}), (400, {"error": "invalid_grant"}, {})])):
            with self.assertRaises(ValueError) as ctx:
                self.mod.list_characters()
        self.assertIn("autorize a conta", str(ctx.exception))
        self.assertIn("invalid_grant", str(ctx.exception))

    def test_missing_settings_or_account(self):
        with mock.patch.object(self.mod, "settings_path", return_value=None):
            with self.assertRaises(ValueError):
                self.mod.read_tokens()
        self.path.write_text('<PathOfBuilding2><Accounts/></PathOfBuilding2>', encoding="utf-8")
        with self.assertRaises(ValueError):
            self.mod.read_tokens(self.path)
        with mock.patch.object(self.mod, "settings_path", return_value=None):
            self.assertFalse(self.mod.status()["ok"])


class FichaPureTests(unittest.TestCase):
    """Itens e gems da ficha a partir do JSON da GGG (tamanho em células, raridade, frascos x charms, supports e encaixes vazios)."""
    CHAR = {"character": {"name": "Exile", "class": "Huntress3", "level": 31, "league": "Standard", "equipment": [
        {"inventoryId": "Offhand", "x": 0, "y": 0, "w": 2, "h": 3, "name": "Dragon Arrow", "typeLine": "Broadhead Quiver", "rarity": "Rare", "ilvl": 10,
         "icon": "https://web.poecdn.com/gen/image/x/Q.png", "corrupted": True, "implicitMods": [{"description": "Adds 1 to 3 [Physical|Physical] Damage to [Attack|Attacks]"}],
         "explicitMods": [{"description": "+1 to Level of all [Projectile] Skills"}], "enchantMods": ["30% increased Damage"], "requirements": [{"name": "Level", "values": [["6", 0]]}]},
        {"inventoryId": "Flask", "x": 0, "w": 1, "h": 2, "typeLine": "Lesser Life Flask", "rarity": "Normal"},
        {"inventoryId": "Flask", "x": 2, "w": 1, "h": 1, "typeLine": "Ruby Charm", "rarity": "Magic", "sockets": [{"group": 0, "type": "rune"}, {"group": 0, "type": "rune"}], "socketedItems": [{"typeLine": "Iron Rune", "socket": 1, "explicitMods": [{"description": "+1 to [Strength|Strength]"}]}, {"typeLine": "Mana Drain", "socket": None}],
         "runeMods": ["+1 to [Strength|Strength]"], "grantedSkills": [{"name": "Grants Skill", "values": [["Level 3 Mana Drain", 25]], "icon": "https://web.poecdn.com/x/MD.png"}]}],
        "jewels": [{"inventoryId": "PassiveJewels", "x": 12, "w": 1, "h": 1, "typeLine": "Emerald", "rarity": "Rare"}],
        "skills": [{"typeLine": "Blood Boil", "properties": [{"name": "[Buff], [Physical]", "values": []}, {"name": "Level", "values": [["9", 0]]}], "gemSockets": ["W", "W"], "socketedItems": []},
                   {"typeLine": "Lightning Arrow", "properties": [{"name": "Level", "values": [["8", 0]]}, {"name": "Cost", "values": [["14 Mana", 0]]}], "gemSockets": ["W", "W", "W"],
                    "socketedItems": [{"typeLine": "Elemental Focus", "support": True, "icon": "https://web.poecdn.com/gen/image/x/EF.png"}]},
                   {"typeLine": "Solto", "support": True}]}}

    def test_equipment_and_skills(self):
        from src.lab import ficha
        ch = ficha.snapshot_import.character_of(self.CHAR)
        eq = ficha.equipment_of(ch)
        self.assertEqual([(e["slot"], e["tipo"], e["w"], e["h"]) for e in eq], [("Offhand", "gear", 2, 3), ("Flask", "flask", 1, 2), ("Flask", "charm", 1, 1), ("PassiveJewels", "jewel", 1, 1)])
        q = eq[0]
        self.assertEqual((q["nome"], q["base"], q["raridade"], q["ilvl"], q["corrompido"]), ("Dragon Arrow", "Broadhead Quiver", "Rare", 10, True))
        self.assertEqual((q["implicitos"], q["explicitos"], q["encantos"], q["requisitos"]),
                         (["Adds 1 to 3 Physical Damage to Attacks"], ["+1 to Level of all Projectile Skills"], ["30% increased Damage"], ["Level 6"]))
        self.assertEqual((eq[2]["encaixes"], [(r["nome"], r["encaixe"], r["efeito"]) for r in eq[2]["runas"]]), (2, [("Iron Rune", 1, ["+1 to Strength"])]))
        self.assertEqual((eq[2]["mods_runa"], eq[2]["concede"]), (["+1 to Strength"], [{"nome": "Level 3 Mana Drain", "icon": "https://web.poecdn.com/x/MD.png"}]))
        sk = ficha.skills_of(ch)
        self.assertEqual([(g["nome"], g["nivel"], g["encaixes"], g["vazios"], len(g["supports"])) for g in sk], [("Blood Boil", "9", 2, 2, 0), ("Lightning Arrow", "8", 3, 2, 1)])
        self.assertEqual((sk[1]["custo"], sk[1]["supports"][0]["nome"], sk[0]["tags"]), ("14 Mana", "Elemental Focus", "Buff, Physical"))
        self.assertEqual(ficha._urgent([{"estado": "ok", "distancia": 0}, {"estado": "longe", "distancia": 0.9}, {"estado": "perto", "distancia": 0.1}, {"estado": "médio", "distancia": 0.3}])[0]["distancia"], 0.9)
        with self.assertRaises(ValueError):
            ficha.icon_bytes("https://example.com/x.png")
        with self.assertRaises(ValueError):
            ficha.icon_bytes("https://web.poecdn.com/gen/image/x.jpg")


class GuideImportPureTests(unittest.TestCase):
    def test_slug_names_and_plan(self):
        from src.lab import guide_import as gi
        self.assertEqual(gi.slug_of("https://mobalytics.gg/poe-2/builds/plant-oracle-druid-leveling-build-guide#x"), "plant-oracle-druid-leveling-build-guide")
        with self.assertRaises(ValueError):
            gi.slug_of("https://maxroll.gg/poe2/x")
        doc = {"data": {"name": "G", "buildVariants": {"values": [
            {"id": "v1", "skillGems": {"gems": [{"activeSkill": {"name": "Spark", "gemSlug": "spark", "level": 5}, "subSkills": [{"gemSlug": "unleash-2"}, {"gemSlug": "gema-inexistente-xyz"}]},
                                            {"activeSkill": {"name": "Spark", "gemSlug": "spark"}, "subSkills": [], "weaponSet": "set2"},
                                            {"activeSkill": {"name": "Spark", "gemSlug": "spark"}, "subSkills": [], "grantedByWeaponSet": "set1"}]},
             "passiveTree": {"mainTree": {"selectedSlugs": ["node-50084", "node-28446"]}, "ascendancyTree": {"selectedSlugs": None}},
             "equipment": {"helmet": {"commonItem": {"name": "Horned Crown"}}, "body": {"commonItem": {"name": "Goldrim", "isUnique": True}},
                           "mainHand": {"set1": {"commonItem": {"name": "Voltaic Staff"}, "blocksOffHand": True}}, "offHand": {"set1": {"commonItem": {"name": "X Focus"}}}}},
            {"id": "v2", "skillGems": {"gems": []}, "passiveTree": {"mainTree": {"selectedSlugs": ["node-1"]}, "ascendancyTree": {}}, "equipment": {}}]}},
            "content": [{"id": "c", "data": {"childrenVariants": [{"id": "v1", "title": "Act 1"}, {"id": "v2", "title": "Act 3"}]}}],
            "tags": {"data": [{"groupSlug": "class", "name": "Druid"}, {"groupSlug": "ascendancy", "name": "Oracle"}]}, "author": {"name": "A"}}
        with mock.patch.object(gi.data, "gem_info", side_effect=lambda n: {"name": n} if n in ("Spark", "Unleash") else None):
            plan = gi.plan_from_doc(doc, "g")
        self.assertEqual((plan["classe"], plan["ascendencia"]), ("Druid", "Oracle"))
        v1, v2 = plan["variantes"]
        self.assertEqual((v1["titulo"], v1["nivel"], v1["gems"], v1["nos"]), ("Act 1", 1, [["Spark", "Unleash"], ["Spark"]], [50084, 28446]))   # set 2 entra (com aviso); concedida por set fica fora
        self.assertEqual([(g["slot"], g["base"]) for g in v1["gear"]], [("Helmet", "Horned Crown"), ("Weapon 1", "Voltaic Staff")])   # unique fora, mão 2 bloqueada
        self.assertEqual((v2["titulo"], v2["nivel"]), ("Act 3", 33))
        self.assertTrue(any("gema-inexistente-xyz" in a for a in plan["avisos"]) and any("Goldrim" in a for a in plan["avisos"]))
        self.assertTrue(any("Spark no set 2" in a for a in plan["avisos"]))



# Árvore sintética para tree_view: o `group` dos nós é 1-based e `groups` é uma lista 0-based (como sai do tojson do PoB)
TREE_MINI = {
    "constants": {"orbitRadii": [0, 82, 162], "orbitAnglesByOrbit": [[0], [0, 1.0471975511966, 2.0943951023932, 3.1415926535898, 4.1887902047864, 5.2359877559830,
                                                                       0, 0, 0, 0, 0, 0], [0] * 24]},
    "groups": [{"x": 0, "y": 0, "nodes": [1]}, {"x": 1000, "y": 0, "nodes": [2, 3, 4]}, {"x": 5000, "y": 5000, "nodes": [9, 10]}],
    "nodes": {
        "1": {"skill": 1, "name": "TEMPLAR", "classesStart": ["Templar", "Druid"], "group": 1, "orbit": 0, "orbitIndex": 0, "connections": [{"id": 2}, {"id": 9}]},
        "2": {"skill": 2, "name": "Spell Damage", "stats": ["10% increased Spell Damage"], "group": 2, "orbit": 1, "orbitIndex": 0, "connections": [{"id": 3}, {"id": 4}],
              "icon": "Art/2DArt/SkillIcons/passives/damagespells.dds"},
        "3": {"skill": 3, "name": "Relentless Vindicator", "isNotable": True, "isSwitchable": True, "stats": ["10% increased Damage", "10% increased Critical Hit Chance"],
              "options": {"Druid": {"id": 7197, "name": "Guardian of the Wilds", "stats": ["10% increased Damage", "+5 to Strength and Intelligence"], "icon": "Art/x/stormborn.dds"}},
              "group": 2, "orbit": 1, "orbitIndex": 3, "connections": []},
        "4": {"skill": 4, "name": "Attribute", "isAttribute": True, "stats": [], "group": 2, "orbit": 1, "orbitIndex": 1, "connections": [{"id": 99}]},
        "9": {"skill": 9, "name": "Oracle", "isAscendancyStart": True, "ascendancyName": "Oracle", "group": 3, "orbit": 0, "orbitIndex": 0, "connections": [{"id": 10}]},
        "10": {"skill": 10, "name": "The Lesser Harm", "isNotable": True, "ascendancyName": "Oracle", "stats": ["Enemies are Unlucky"], "group": 3, "orbit": 1, "orbitIndex": 0, "connections": []},
    },
}

class TreeViewPureTests(unittest.TestCase):
    def test_view_positions_options_and_edges(self):
        from src.lab import tree_view
        r = tree_view.view([2, 3, 4, 10, 777], cls="Druid", ascendancy="Oracle", tree=TREE_MINI)
        by = {n["id"]: n for n in r["nos"]}
        # início da classe e da ascendência entram sozinhos; id que não existe volta em `faltam`
        self.assertEqual((r["inicio"], r["inicio_asc"], r["faltam"]), (1, 9, [777]))
        self.assertEqual(sorted(by), [1, 2, 3, 4, 9, 10])
        # posição: centro do grupo (lista 0-based, group 1-based) + raio da órbita; índice 0 = para cima (y menor), 3 = para baixo
        self.assertEqual((by[1]["x"], by[1]["y"]), (0, 0))
        self.assertEqual((by[2]["x"], by[2]["y"]), (1000, -82))
        self.assertEqual((by[3]["x"], by[3]["y"]), (1000, 82))
        # nó trocável mostra a opção da classe (nome, texto, ícone do site no caminho do .dds); atributo vira "+5 a um atributo"
        self.assertEqual((by[3]["nome"], by[3]["tipo"], by[3]["stats"][1]), ("Guardian of the Wilds", "notable", "+5 to Strength and Intelligence"))
        self.assertEqual(by[3]["icone"], tree_view.ICON_PREFIX + "Art/x/stormborn.webp")
        self.assertEqual((by[4]["nome"], by[4]["tipo"]), ("+5 a um atributo", "attribute"))
        self.assertEqual((by[1]["tipo"], by[9]["tipo"], by[10]["asc"]), ("start", "asc_start", "Oracle"))
        # ligações só entre nós pedidos (o 99 fica de fora)
        self.assertEqual(sorted(map(tuple, r["ligacoes"])), [(1, 2), (1, 9), (2, 3), (2, 4), (9, 10)])
        # sem classe: o nó trocável fica com o nome base e não há início
        r2 = tree_view.view(["3"], tree=TREE_MINI)
        self.assertEqual((r2["inicio"], r2["nos"][0]["nome"]), (None, "Relentless Vindicator"))

    def test_full_tree_skips_ascendancy_and_is_compact(self):
        from src.lab import tree_view
        r = tree_view.full(tree=TREE_MINI)
        by = {n["id"]: n for n in r["nos"]}
        # ascendência (9, 10) fora; tipos em uma letra; início de classe com as classes; atributo sem texto; nome base do nó trocável
        self.assertEqual(sorted(by), [1, 2, 3, 4])
        self.assertEqual((by[1]["t"], by[1]["n"], by[2]["t"], by[3]["t"], by[4]["t"]), ("c", "Templar / Druid", "s", "n", "a"))
        self.assertEqual((by[3]["n"], by[3]["s"][0], by[4]["n"], "s" in by[4]), ("Relentless Vindicator", "10% increased Damage", "+5 a um atributo", False))
        self.assertEqual(sorted(map(tuple, r["ligacoes"])), [(1, 2), (2, 3), (2, 4)])
        self.assertEqual(r["limites"], [0, -82, 1071, 82])   # o atributo (índice 1 = 60°) fica em x = 1000 + 82·sin 60°


class WeaponSetPureTests(unittest.TestCase):
    def test_second_weapon_set_flag_and_has_swap(self):
        from src.lab import diagnose, stages
        xml = '<Items useSecondWeaponSet="nil" activeItemSet="1"><ItemSet id="1" useSecondWeaponSet="nil"/></Items>'
        self.assertEqual(stages.second_weapon_set(xml).count('useSecondWeaponSet="true"'), 2)
        self.assertEqual(stages.second_weapon_set(xml, on=False).count('useSecondWeaponSet="false"'), 2)
        self.assertTrue(diagnose.has_swap({"slots": {"Weapon 1": 10, "Weapon 1 Swap": 6}}))
        self.assertFalse(diagnose.has_swap({"slots": {"Weapon 1": 10, "Weapon 1 Swap": 0}}))


class GemNumbersPureTests(unittest.TestCase):
    def test_game_numbers_and_extras_from_pob_output(self):
        """Entangle no PoB (inimigo da faixa com armadura, EffMult 0,908; selos ×1,23) vira os números da tela do jogo:
        35–50 de dano, 47,6 por hit, 52,9 DPS (o jogo mostrava 35–50, 47,18 e 52,37: o PoB soma ~5% ao dano crítico que a
        tela do jogo não soma; diferença de 1%)."""
        from src.lab import ficha
        s = {"PhysicalMin": 31.784, "PhysicalMax": 45.406, "PhysicalHitAverage": 38.595, "PhysicalCritAverage": 85.148, "PhysicalEffMult": 0.90812,
             "CritChance": 10, "CritMultiplier": 2.1, "Speed": 1.1111, "Time": 0.9, "Duration": 9.207, "AreaOfEffectRadiusMetres": 8.1,
             "SealMax": 2, "SealCooldown": 1.8, "DpsMultiplier": 1.23, "ManaCost": 27, "GemLevel": 4, "HitChance": 100, "Repeats": 1}
        j = ficha.game_numbers(s)
        self.assertEqual((j["min"], j["max"], j["hit"], j["dps"]), (35, 50, 47.6, 52.9))
        x = dict(ficha.extras_of(s, 2))
        self.assertEqual(x["Selos"], "máx 2, um a cada 1.8 s")
        self.assertEqual(x["Conjunto de armas"], "II")
        self.assertTrue(x["Multiplicador de DPS"].startswith("×1.23"))
        self.assertTrue(x["Inimigo da faixa"].startswith("físico ×0.91"))
        self.assertNotIn("Cooldown", x)
        # DoT sem hit: sem números do jogo
        self.assertIsNone(ficha.game_numbers({"TotalDot": 16.5, "Speed": 1}))


class ItemPreviewPureTests(unittest.TestCase):
    def test_extra_ring(self):
        from src.lab import item_preview
        normal = {"Ring 1": 3, "Ring 2": 4}
        rings = {**normal, "Ring 3": 5}
        self.assertEqual(item_preview.slots_for("Rings", filled=normal, third_ring=True), ["Ring 3"])
        self.assertEqual(item_preview.slots_for("Rings", filled=rings), list(rings))
        self.assertEqual(item_preview.slots_for("Rings", "Ring 3", rings), ["Ring 3"])
        self.assertEqual(item_preview.SLOT_GGG["Ring 3"], "Ring3")

    def test_header_and_slots(self):
        from src.lab import item_preview
        h = item_preview.parse_header("Item Class: Rings\nRarity: Magic\nRotund Sapphire Ring\nSapphire Ring\n--------\nItem Level: 9\n--------\n+21 to maximum Life\n")
        self.assertEqual((h["classe"], h["raridade"], h["nome"], h["base"], h["ilvl"]), ("Rings", "Magic", "Rotund Sapphire Ring", "Sapphire Ring", 9))
        self.assertIsNone(item_preview.parse_header("Item Class: Wands\nRarity: Normal\nAttuned Wand\n--------\nx")["nome"])
        with self.assertRaises(ValueError):
            item_preview.parse_header("texto qualquer")
        self.assertEqual(item_preview.slots_for("Rings", None, {"Ring 1": 3}), ["Ring 2"])
        self.assertEqual(item_preview.slots_for("Rings", None, {"Ring 1": 3, "Ring 2": 4}), ["Ring 1", "Ring 2"])
        self.assertEqual(item_preview.slots_for("Quarterstaves"), ["Weapon 1"])
        self.assertEqual(item_preview.slots_for("Foci", "Weapon 2"), ["Weapon 2"])
        for bad in ("Life Flasks", "Charms", "Jewels", "Coisa"):
            with self.assertRaises(ValueError):
                item_preview.slots_for(bad)


class SnapshotImportPureTests(unittest.TestCase):
    def test_character_of_and_safe_name(self):
        from src.lab import snapshot_import
        char = {"name": "Ex/ile:1", "class": "Witch", "level": 3}
        self.assertIs(snapshot_import.character_of({"character": char}), char)
        self.assertIs(snapshot_import.character_of(char), char)
        with self.assertRaises(ValueError):
            snapshot_import.character_of({"foo": 1})
        with self.assertRaises(ValueError):
            snapshot_import.character_of("texto")
        self.assertEqual(snapshot_import.safe_name(char["name"]), "Ex_ile_1")
        self.assertEqual(snapshot_import.safe_name(""), "personagem")


@unittest.skipIf(POB_SKIP, POB_SKIP)
@unittest.skipUnless((TWISTER / "starter-spiritwalker-twister.loadouts.xml").exists(), "build de etapas da Twister ausente")
class RealEngineTests(unittest.TestCase):
    """O diagnóstico mede snapshot e etapa no PoB 2 headless: a própria etapa L30 como snapshot (nível 30) tem de sair
    toda em dia, e um personagem sem nada tem de ficar longe do alvo em vida, dano e gems."""

    def test_diagnose_stage_against_itself_and_against_nothing(self):
        import xml.etree.ElementTree as ET
        from src.lab.engine import Lab
        plan_xml = (TWISTER / "starter-spiritwalker-twister.loadouts.xml").read_text(encoding="utf-8")
        snap_xml = diagnose.select_loadout(plan_xml, "L30")
        root = ET.fromstring(snap_xml)
        root.find("Build").set("level", "30")
        snap_xml = ET.tostring(root, encoding="unicode")
        with Lab() as lab:
            out = diagnose.diagnose(snap_xml, plan_xml, lab)
            self.assertEqual((out["ok"], out["nivel"], out["etapa"], out["classe"], out["set_armas"]), (True, 30, "L30", "Huntress", 1))
            self.assertEqual([r["nome"] for r in out["consertar"]], [], out["consertar"])
            names = {r["nome"] for r in out["em_dia"]}
            self.assertIn("Vida", names)
            self.assertIn("Supports na skill principal (Twister)", names)
            self.assertTrue(any(n.startswith("Dano da skill principal") for n in names))
            # personagem nu no nível 30: longe em vida, dano, gems e gear; cada linha traz distância e como consertar
            bare = ('<PathOfBuilding2><Build level="30" className="Huntress" ascendClassName="Spirit Walker" mainSocketGroup="1"/>'
                    '<Tree activeSpec="1"><Spec treeVersion="0_5" classId="8" ascendClassId="2" nodes="28992"/></Tree>'
                    '<Skills activeSkillSet="1"><SkillSet id="1"/></Skills><Items activeItemSet="1"><ItemSet id="1"/></Items>'
                    '<Config activeConfigSet="1"><ConfigSet id="1"/></Config></PathOfBuilding2>')
            out2 = diagnose.diagnose(bare, plan_xml, lab)
            far = {r["nome"]: r for r in out2["consertar"]}
            self.assertEqual(out2["etapa"], "L30")  # sem a skill do plano, vale a última etapa de nível <= 30
            self.assertEqual(far["Gems da etapa no personagem"]["atual"], 0)
            self.assertTrue(far["Gems da etapa no personagem"]["detalhe"] and "gema bruta" in far["Gems da etapa no personagem"]["detalhe"][0])
            self.assertEqual(far["Slots de equipamento preenchidos"]["atual"], 0)
            self.assertGreaterEqual(far["Vida"]["distancia"], 0.15)
            self.assertEqual(out2["consertar"], sorted(out2["consertar"], key=lambda r: -r["distancia"]))
            self.assertTrue(all(r["estado"] in ("longe", "médio", "perto") and r["como"] for r in out2["consertar"]))

    def test_judge_only_and_import_character(self):
        """Sem plano, o juiz por faixa: a etapa L30 passa em vida+ES, atributos, pontos, supports e mana (resistência
        não é cobrada antes do L65). Um personagem no formato da API da GGG (árvore da etapa, 2 itens, uma skill sem
        supports) entra pelo ImportTab do PoB no motor e sai como XML que o juiz mede: longe em supports e slots."""
        import xml.etree.ElementTree as ET
        from src.lab import snapshot_import
        from src.lab.engine import Lab
        plan_xml = (TWISTER / "starter-spiritwalker-twister.loadouts.xml").read_text(encoding="utf-8")
        snap_xml = diagnose.select_loadout(plan_xml, "L30")
        root = ET.fromstring(snap_xml)
        root.find("Build").set("level", "30")
        snap_xml = ET.tostring(root, encoding="unicode")
        with Lab() as lab:
            out = diagnose.judge_only(snap_xml, lab)
            self.assertEqual((out["ok"], out["nivel"], out["classe"]), (True, 30, "Huntress"))
            self.assertIn("sem plano", out["etapa"])
            ok = {r["nome"] for r in out["em_dia"]}
            for nome in ("Vida + escudo de energia", "Resistência a fogo", "Destreza para usar gems e itens", "Pontos de passiva gastos",
                         "Supports na skill principal (Twister)", "Mana por segundo da skill principal"):
                self.assertIn(nome, ok, out["consertar"])
            self.assertEqual([r["alvo"] for r in out["em_dia"] if r["nome"].startswith("Resistência")], [0, 0, 0])
            far = [r["nome"] for r in out["consertar"]]
            self.assertTrue(far == [] or far == ["Slots de equipamento preenchidos"], far)  # a lança sem buckler
            # personagem da API da GGG -> XML do PoB pelo motor
            facts = judge.parse_build(snap_xml)
            char = {"name": "Teste_Twister", "class": "Spirit Walker", "level": 30, "league": "Standard",
                    "passives": {"hashes": facts["nodes"]}, "jewels": [],
                    "equipment": [{"id": "w", "inventoryId": "Weapon", "name": "", "typeLine": "Hunting Spear", "frameType": 0, "ilvl": 30, "x": 0, "y": 0,
                                   "properties": [], "requirements": [], "implicitMods": [], "explicitMods": []},
                                  {"id": "b", "inventoryId": "BodyArmour", "name": "Grim Shell", "typeLine": "Leather Vest", "frameType": 2, "ilvl": 30, "x": 0, "y": 0,
                                   "properties": [], "requirements": [], "implicitMods": [], "explicitMods": ["+45 to maximum Life"]}],
                    "skills": [{"typeLine": "Twister", "support": False, "properties": [{"name": "Level", "values": [["5", 0]]}]}]}
            xml, info = snapshot_import.to_xml(char, lab)
            self.assertEqual((info["class"], info["level"], info["items"], info["nodes"]), ("Spirit Walker", 30, 2, len(facts["nodes"])))
            got = judge.parse_build(xml)
            self.assertEqual((got["class"], got["ascendancy"], got["level"], sorted(got["nodes"])), ("Huntress", "Spirit Walker", 30, sorted(facts["nodes"])))
            self.assertEqual(sorted(got["slots"]), ["Body Armour", "Weapon 1"])
            self.assertIn("Twister", [g["name"] for grp in got["groups"] for g in grp["gems"]])
            out2 = diagnose.judge_only(xml, lab)
            far = {r["nome"]: r for r in out2["consertar"]}
            self.assertEqual(far["Supports na skill principal (Twister)"]["atual"], 0)
            self.assertEqual(far["Slots de equipamento preenchidos"]["atual"], 2)
            with tempfile.TemporaryDirectory() as tmp:
                saved = snapshot_import.save_snapshot({"character": char}, lab, folder=tmp)
                self.assertEqual(Path(saved["path"]).name, "Snapshot Teste_Twister.xml")
                self.assertTrue(Path(saved["path"]).is_file())

    def test_druid_switchable_names_and_guide_order(self):
        """A árvore 0_5 instalada é o export GGG 0.5.5: para o Druid, o nó 6898 é Guardian of the Wilds (opção de classe do
        nó trocável Relentless Vindicator) e o 64299 Harbinger of Disaster, com os stats da opção. Alocar os nós do Ato 1 do
        guia do Raxx na ordem do guia (sem caminho do PoB) grava essa ordem, que é um caminho ligado ao início."""
        from src.lab import service
        guide = [50084, 28446, 12430, 17584, 6898, 17517, 17655, 64299, 12462, 50558, 32194, 29652, 6008, 58096, 34096, 61444, 49357, 38856, 50423]
        service._require_engine()
        service.act_open({"from": "new", "class": "Druid", "ascendancy": "Oracle", "level": 1, "name": "teste-druid"})
        try:
            ctx = {n["id"]: n for n in service._session["lab"].tree_context()["nodes"]}
            self.assertEqual((ctx[6898]["name"], ctx[6898].get("name_base")), ("Guardian of the Wilds", "Relentless Vindicator"))
            self.assertEqual((ctx[64299]["name"], ctx[64299].get("name_base")), ("Harbinger of Disaster", "Bolstering Presence"))
            self.assertIn("Gain 5% of Damage as Extra Damage of a random Element", ctx[6898]["stats"])
            self.assertIsNone(ctx[58096].get("name_base"))
            out = service.act_allocate({"add": guide, "path": False})
            self.assertFalse(out.get("dropped"))
            self.assertEqual(service._session["ordem"], guide)
            # fora de ordem: o notável pedido primeiro espera o seu caminho
            service.act_allocate({"nodes": []})
            service.act_allocate({"add": [6898, 17584, 12430, 28446, 50084], "path": False})
            self.assertEqual(service._session["ordem"], [50084, 28446, 12430, 17584, 6898])
        finally:
            service.act_close({})


if __name__ == "__main__":
    unittest.main()
