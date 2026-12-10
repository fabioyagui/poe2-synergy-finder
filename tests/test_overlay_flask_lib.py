"""overlay/renderer/flask-lib.js: frascos e charms por zona e por build, rodado em node sobre os dados reais do overlay
(items.js gerado do RePoE, areas.js, route.js, guides.js, tips.js). Pula sem node."""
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
                 'renderer/data/route.js', 'renderer/data/guides.js', 'renderer/data/tips.js', 'renderer/gear-lib.js', 'renderer/flask-lib.js'])
  vm.runInContext(fs.readFileSync(f, 'utf8'), ctx);
const W = ctx.window, F = W.FlaskLib;
const all = []; W.ROUTE.acts.forEach((a) => a.steps.forEach((s) => all.push({ ...s, act: a.act })));
const steps = all.filter((s) => (!s.modes || s.modes.includes('rush')) && (s.req === 'req' || s.req === 'cheap' || s.req === 'asc'));
const idx = steps.findIndex((s) => s.area === 'G1_12'), lv = 11;
const brief = (rows) => rows.map((r) => ({ label: r.label, state: r.state, quer: r.quer && r.quer.n, mods: (r.quer && r.quer.mods || []).map((m) => m.t), why: r.why }));
const out = { flasks: { life: W.ITEMS.flasks.life.map((r) => [r.n, r.lv, r.rec]), charm: W.ITEMS.flasks.charm.map((r) => [r.n, r.lv]), mods: Object.keys(W.ITEMS.flasks.mods) } };
const k = F.kit({ kind: 'martial' });
out.sem = brief(F.table(k, steps, idx, lv, null, 1));
const belt1 = { slot: 'Belt', implicitos: ['Has 1 Charm Slot'] };
out.atras = brief(F.table(k, steps, idx, lv, [{ slot: 'Flask', tipo: 'flask', x: 0, base: 'Medium Life Flask', explicitos: ['30% increased Amount Recovered'] },
  { slot: 'Flask', tipo: 'flask', x: 1, base: 'Greater Mana Flask', explicitos: [] }, { slot: 'Flask', tipo: 'charm', x: 2, base: 'Sapphire Charm', explicitos: [] }, belt1], 1));
out.emDia = brief(F.table(k, steps, idx, lv, [{ slot: 'Flask', tipo: 'flask', x: 0, base: 'Greater Life Flask', explicitos: ['25% Chance to gain a Charge when you kill an enemy'] },
  { slot: 'Belt', implicitos: ['Has 2 Charm Slots'] }], 1));
const g = W.GUIDES['deadrabbit-crossbow-lich'];
const v = g && g.variants.find((x) => (x.flasks || []).some((f) => f.n === 'Thawing Charm'));
out.guia = v ? { kit: F.kit({ guideFlasks: v.flasks, kind: 'caster' }),
  rows: brief(F.table(F.kit({ guideFlasks: v.flasks, kind: 'caster' }), steps, steps.findIndex((s) => s.area === 'G2_3'), 20,
    [{ slot: 'Flask', tipo: 'charm', x: 2, base: 'Sapphire Charm', explicitos: [] }, { slot: 'Belt', implicitos: ['Has 2 Charm Slots'] }], 2)) } : null;
out.news = steps.map((s, i) => [s.area, F.newsAt(steps, i).map((n) => n.n)]).filter((x) => x[1].length);
out.modAt = { kill: F.modAt('FlaskChanceRechargeOnKill', 11), used: F.modAt('FlaskChargesUsed', 20) };
out.html = F.sectionHtml(k, steps, steps.findIndex((s) => s.area === 'G1_11'), 10, { equip: null, act: 1 });
process.stdout.write(JSON.stringify(out));
"""


@pytest.fixture(scope="module")
def run():
    if not NODE:
        pytest.skip("node não instalado")
    r = subprocess.run([NODE, "-e", SCRIPT], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_items_js_tem_tiers_de_flask_e_afixos(run):
    life = dict((n, (lv, rec)) for n, lv, rec in run["flasks"]["life"])
    assert life["Greater Life Flask"] == (10, 150) and life["Ultimate Life Flask"][0] == 60
    charm = dict(run["flasks"]["charm"])
    assert charm["Thawing Charm"] == 12 and charm["Sapphire Charm"] == 5
    mods = run["flasks"]["mods"]
    assert "FlaskChanceRechargeOnKill" in mods and "CharmIncreasedDuration" in mods
    assert "FlaskChillFreezeImmunity" not in mods, "imunidade de frasco do PoE 1 não rola no PoE 2 (peso zero)"


def test_sem_ficha_sugere_tier_da_zona_e_charm_do_chefe(run):
    rows = {r["label"]: r for r in run["sem"]}
    assert rows["Life Flask"]["quer"] == "Greater Life Flask" and rows["Life Flask"]["state"] == "procurar"
    assert any("Charge on kill" in m for m in rows["Life Flask"]["mods"])
    assert rows["Charm 1"]["quer"] == "Sapphire Charm" and "Geonor" in rows["Charm 1"]["why"]
    assert "Charm 2" not in rows, "sem ficha e antes de Ancient Vows: 1 slot"


def test_ficha_tier_atras_fica_vermelho_e_tier_sem_afixo_verde(run):
    rows = {r["label"]: r for r in run["atras"]}
    assert rows["Life Flask"]["state"] == "troca" and "Medium Life Flask" in rows["Life Flask"]["why"]
    assert rows["Mana Flask"]["state"] == "procurar" and "no good affix" in rows["Mana Flask"]["why"]
    assert rows["Charm 1"]["state"] == "ok"
    ok = {r["label"]: r for r in run["emDia"]}
    assert ok["Life Flask"]["state"] == "ok" and "Chance to gain a Charge" in ok["Life Flask"]["why"]
    assert ok["Mana Flask"]["state"] == "procurar" and "no Mana Flask" in ok["Mana Flask"]["why"]
    assert "Charm 2" in ok, "o cinto da ficha diz 2 slots"


def test_guia_que_pede_charm_marca_troca(run):
    g = run["guia"]
    assert g, "guia deadrabbit com Thawing Charm na variante"
    assert g["kit"]["src"] == "guia" and g["kit"]["life"]["n"].endswith("Life Flask")
    rows = {r["label"]: r for r in g["rows"]}
    assert rows["Charm 1"]["state"] == "troca" and "Thawing Charm" in rows["Charm 1"]["why"]
    assert rows["Charm 2"]["quer"] == "Topaz Charm" and rows["Charm 2"]["state"] == "troca"
    assert rows["Mana Flask"]["quer"] == "Grand Mana Flask"


def test_tiers_novos_por_zona_e_texto_dos_afixos(run):
    news = dict(run["news"])
    assert "Greater Life Flask" in news["G1_11"] and "Thawing Charm" in news["G1_13_1"]
    assert run["modAt"]["kill"]["t"].startswith("of the Medic 21-25%")
    assert "18-20%" in run["modAt"]["used"]["t"], "valor negativo do RePoE mostrado como faixa positiva"
    assert "FLASK SWAP" in run["html"] and "flask-tb" in run["html"] and "Una" in run["html"]
