"""overlay/renderer/gear-lib.js: trocas de gear por área e por build, rodado em node sobre os dados reais do overlay
(items.js gerado do RePoE, areas.js, route.js, guides.js). Pula sem node."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1] / "overlay"
NODE = shutil.which("node")

SCRIPT = r"""
const fs = require('fs'), vm = require('vm');
const ctx = { window: {}, console }; vm.createContext(ctx);
for (const f of ['renderer/data/classes.js', 'renderer/data/areas.js', 'renderer/data/items-notes.js', 'renderer/data/items.js',
                 'renderer/data/route.js', 'renderer/data/guides.js', 'renderer/gear-lib.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx);
const W = ctx.window, G = W.GearLib;
const all = []; W.ROUTE.acts.forEach((a) => a.steps.forEach((s) => all.push({ ...s, act: a.act })));
const steps = all.filter((s) => (!s.modes || s.modes.includes('rush')) && (s.req === 'req' || s.req === 'cheap' || s.req === 'asc'));
const out = {};
const summarize = (k) => ({ kit: k, swaps: steps.map((s, i) => [s.area, G.swapsAt(k, steps, i).map((r) => [r.cls, r.n, r.prev])]).filter((x) => x[1].length),
  notes: steps.map((s) => [s.area, G.notesFor(s.area, k).filter((n) => n.hit).length]).filter((x) => x[1]),
  best21: G.bestNow(k, steps, 21).map((b) => [b.cls, b.cur && b.cur.n, b.next && b.next.n]),
  html: G.sectionHtml(k, steps, steps.findIndex((s) => s.area === 'G1_5'), 5) });
out.warrior = summarize(G.kit({ cls: 'Warrior' }));
out.witch = summarize(G.kit({ cls: 'Witch' }));
out.bow = summarize(G.kit({ stageGear: [{ slot: 'Weapon 1', nome: 'Crude Bow (degrau 2)' }] }));
const g = Object.values(W.GUIDES)[0];
out.guide = g ? summarize(G.kit({ guideGear: g.variants[0].gear })) : null;
out.none = { kit: G.kit({}), notes: G.notesFor('G1_5', G.kit({})) };
out.bases = Object.fromEntries(Object.entries(W.ITEMS.bases).map(([k, v]) => [k, v.length]));
process.stdout.write(JSON.stringify(out));
"""


@pytest.fixture(scope="module")
def run():
    if not NODE:
        pytest.skip("node não instalado")
    r = subprocess.run([NODE, "-e", SCRIPT], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_items_js_tem_bases_por_classe(run):
    b = run["bases"]
    for cls in ("Two Hand Mace", "Bow", "Wand", "Focus", "Body Armour", "Boots"):
        assert b.get(cls, 0) > 5, cls


def test_kit_pela_classe_e_pela_etapa(run):
    w = run["warrior"]["kit"]
    assert w["kind"] == "martial" and "Two Hand Mace" in w["classes"] and w["def"] == ["str"] and w["source"] == "classe"
    assert run["witch"]["kit"]["kind"] == "caster" and run["witch"]["kit"]["def"] == ["int"]
    assert run["bow"]["kit"]["classes"][0] == "Bow" and run["bow"]["kit"]["source"] == "etapa"


def test_trocas_de_arma_por_area_na_rota(run):
    swaps = dict(run["warrior"]["swaps"])
    # Grelwood (L4): a 2ª base de maça já cai; a base nova só conta onde a rota alcança o nível de drop pela 1ª vez
    assert any(r[0] == "Two Hand Mace" for r in swaps["G1_4"])
    # cada troca aponta a base recomendada anterior
    for rows in swaps.values():
        for cls, name, prev in rows:
            assert prev and prev != name
    # a cadeia de peças compara com a última troca, não com o máximo: Maraketh Cuirass (178) entra sobre Iron Cuirass (115)
    bodies = [(area, r[1], r[2]) for area, rows in run["warrior"]["swaps"] for r in rows if r[0] == "Body Armour"]
    assert ("G2_3", "Maraketh Cuirass", "Iron Cuirass") in bodies


def test_red_vale_vale_para_marcial_e_nao_para_caster(run):
    notes_w = dict(run["warrior"]["notes"]); notes_c = dict(run["witch"]["notes"])
    assert notes_w.get("G1_5") == 1 and notes_c.get("G1_5") == 1      # cada build vê a sua nota (uma por tipo)
    # sem build nenhuma: as notas aparecem sem destaque
    assert run["none"]["kit"]["kind"] is None and all(not n["hit"] for n in run["none"]["notes"])
    assert "GEAR SWAP" not in run["witch"]["html"] or "Focus" in run["witch"]["html"]
    assert "Refined Arms" not in run["witch"]["html"]   # a nota vai fora da seção, filtrada por notesFor


def test_melhor_base_agora_e_proxima_troca(run):
    best = {r[0]: r for r in run["warrior"]["best21"]}
    assert best["Two Hand Mace"][1] == "Studded Greatclub" and best["Two Hand Mace"][2]   # próxima troca existe
    caster = {r[0]: r for r in run["witch"]["best21"]}
    assert caster["Focus"][1] and caster["Wand"][1]   # varinha sem número: só a 1ª base, a troca vem do afixo


def test_guia_define_o_kit(run):
    if not run["guide"]:
        pytest.skip("guides.js vazio")
    k = run["guide"]["kit"]
    assert k["source"] == "guia" and k["classes"] and len(k["def"]) == 1


SCRIPT_TABLE = r"""
const fs = require('fs'), vm = require('vm');
const ctx = { window: {}, console }; vm.createContext(ctx);
for (const f of ['renderer/data/classes.js', 'renderer/data/areas.js', 'renderer/data/items-notes.js', 'renderer/data/items.js',
                 'renderer/data/route.js', 'renderer/data/guides.js', 'renderer/gear-lib.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx);
const W = ctx.window, G = W.GearLib;
const all = []; W.ROUTE.acts.forEach((a) => a.steps.forEach((s) => all.push({ ...s, act: a.act })));
const steps = all.filter((s) => (!s.modes || s.modes.includes('rush')) && (s.req === 'req' || s.req === 'cheap' || s.req === 'asc'));
const k = G.kit({ cls: 'Warrior' });
const idx = steps.findIndex((s) => s.area === 'G1_12');   // Freythorn, L11
const equip = [{ slot: 'Weapon', base: 'Oak Greathammer', raridade: 'Magic' }, { slot: 'BodyArmour', base: 'Iron Cuirass', raridade: 'Rare' },
               { slot: 'Boots', base: 'Hallowed Boots', raridade: 'Unique' }, { slot: 'Helm', base: 'Rusted Greathelm', raridade: 'Normal' }];
const out = { sem: G.table(k, steps, idx, 11, null), com: G.table(k, steps, idx, 11, equip),
  bow: G.table(G.kit({ stageGear: [{ nome: 'Crude Bow' }] }), steps, idx, 11, [{ slot: 'Weapon', base: 'Oak Greathammer' }]),
  html: G.tableHtml(k, steps, idx, 11, equip) };
process.stdout.write(JSON.stringify(out));
"""


@pytest.fixture(scope="module")
def table():
    if not NODE:
        pytest.skip("node não instalado")
    r = subprocess.run([NODE, "-e", SCRIPT_TABLE], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_tabela_sem_ficha_vermelho_e_a_troca_que_chega_na_zona(table):
    rows = {r["cls"]: r for r in table["sem"]}
    assert rows["Two Hand Mace"]["state"] == "troca" and rows["Two Hand Mace"]["quer"]["n"] == "Forge Maul"   # Freythorn L11
    assert rows["One Hand Mace"]["state"] == "procurar" and rows["One Hand Mace"]["tem"] is None
    assert all(r["afixo"] for r in table["sem"])   # cada slot diz o afixo que já rola


def test_tabela_com_ficha_compara_a_peca_equipada(table):
    rows = {r["cls"]: r for r in table["com"]}
    assert rows["Two Hand Mace"]["state"] == "troca" and rows["Two Hand Mace"]["tem"]["base"] == "Oak Greathammer"   # 23 x 30.5
    assert rows["Body Armour"]["state"] == "ok"            # Iron Cuirass já é a recomendada
    assert rows["Boots"]["state"] == "ok" and "not in the list" in rows["Boots"]["why"]   # unique: compare à mão
    assert rows["Helmet"]["state"] == "ok"                 # Rusted Greathelm: a próxima só no L12 (Soldier Greathelm)
    # arma de outra classe na mão: vermelho na 1ª arma do kit
    bow = {r["cls"]: r for r in table["bow"]}
    assert bow["Bow"]["state"] == "troca" and "in hand" in bow["Bow"]["why"]
    assert "tag-troca" in table["html"] and "st-ok" in table["html"]
