"""python -m unittest test_guardas.py (rode dentro da pasta). Cada guarda: um caso ruim e um bom."""
import copy, unittest
from guardas import verificar, verificar_sinergia
from caca import rodar
N = lambda b, *m, r="NORMAL": f"Rarity: {r}\n" + ("T\n" if r != "NORMAL" else "") + f"{b}\nImplicits: 0" + "".join("\n" + x for x in m)
def g(*n, lv=20): return {"gems": [{"name": x, "level": lv if i == 0 else 1} for i, x in enumerate(n)]}
I = lambda s, t: {"slot": s, "text": t}
ARMA = I("Weapon 1", N("Withered Wand"))
BOA = {"class": "Witch", "ascendancy": "Lich", "level": 90, "items": [ARMA], "skills": [g("Spark", lv=1)], "config": {"enemyIsBoss": "None"}}
def cod(**k):
    b = copy.deepcopy(BOA); b.update(k); return {x["codigo"] for x in verificar(b, rodar(b))}
COIL = "Rarity: UNIQUE\nLiminal Coil\nTwisted Wand\nImplicits: 0\n48% more Spell Damage\n"
CASOS = {  # codigo: (ruim, bom)
 "supports_demais": ({"skills": [g("Spark", "Execute III", "Elemental Focus", "Controlled Destruction", "Rapid Casting II", "Lightning Attunement", "Chain II")]}, {"skills": [g("Spark", "Controlled Destruction")]}),
 "familia_repetida": ({"skills": [g("Spark", "Execute I", "Execute III")]}, {"skills": [g("Spark", "Execute III")]}),
 "gem_desconhecida": ({"skills": [g("Spark", "Nao Existe")]}, {}),
 "support_incompativel": ({"skills": [g("Spark", "Heavy Swing")]}, {"skills": [g("Spark", "Controlled Destruction")]}),
 "gem_impossivel": ({"skills": [g("Spark", lv=40)]}, {"skills": [g("Spark", lv=20)]}),
 "nivel_gem": ({"level": 10, "skills": [g("Spark", lv=20)]}, {"skills": [g("Spark", lv=20)]}),
 "lineage_repetida": ({"skills": [g("Despair", "Doedre's Undoing"), g("Enfeeble", "Doedre's Undoing")]}, {"skills": [g("Despair", "Doedre's Undoing")]}),
 "slot_duplicado": ({"items": [ARMA, I("Ring 1", N("Iron Ring")), I("Ring 1", N("Ruby Ring"))]}, {"items": [ARMA, I("Ring 1", N("Iron Ring")), I("Ring 2", N("Ruby Ring"))]}),
 "slot_errado": ({"items": [ARMA, I("Helmet", N("Iron Ring"))]}, {"items": [ARMA, I("Ring 1", N("Iron Ring"))]}),
 "duas_maos": ({"items": [I("Weapon 1", N("Chiming Staff")), I("Weapon 2", N("Crystal Focus"))]}, {"items": [ARMA, I("Weapon 2", N("Crystal Focus"))]}),
 "nivel_item": ({"level": 5, "items": [I("Weapon 1", N("Chiming Staff"))]}, {"items": [I("Weapon 1", N("Chiming Staff"))]}),
 "unique_antigo": ({"items": [I("Weapon 1", COIL + "113% increased Spell Damage")]}, {"items": [I("Weapon 1", COIL)]}),
 "rolagem_impossivel": ({"items": [ARMA, I("Ring 1", N("Iron Ring", "+5000 to maximum Life", r="RARE"))]}, {"items": [ARMA, I("Ring 1", N("Iron Ring", "+80 to maximum Life", r="RARE"))]}),
 "linha_sem_fonte": ({"items": [ARMA, I("Ring 1", N("Iron Ring", "30% more Damage", r="RARE"))]}, {"items": [ARMA, I("Ring 1", N("Iron Ring", "+80 to maximum Life", r="RARE"))]}),
 "ascendencia_alheia": ({"passives": [49874]}, {}),
 "no_desconectado": ({"passives": [11160]}, {"passives": []}),
 "condicao_sem_produtor": ({"config": {"enemyIsBoss": "None", "usePowerCharges": True}}, {"config": {"enemyIsBoss": "None", "conditionEnemyShocked": True}}),
 "inimigo_editado": ({"config": {"enemyIsBoss": "None", "enemyColdResist": -200}}, {}),
 "config_forcada": ({"config": {"enemyIsBoss": "None", "conditionShockEffect": 500}}, {}),
 "inimigo_implicito": ({"config": {}}, {}),
 "mods_soltos": ({"mods": [{"stat": "Damage", "kind": "more", "value": 50, "source": "x"}]}, {}),
 "custo_impossivel": ({"level": 1, "skills": [g("Comet")]}, {}),
 "atributo_faltando": ({"skills": [g("Comet")]}, {}),
 "arma_errada": ({"skills": [g("Falling Thunder", lv=1)]}, {}),
 "spirit_negativo": ({"skills": [g("Spark", lv=1), g("Archmage", lv=1), g("Trinity", lv=1), g("Berserk", lv=1)]}, {}),
 "linha_nao_modelada": ({"items": [ARMA, I("Boots", "Rarity: UNIQUE\nTorchoak Step\nReefsteel Greaves\nImplicits: 0\nTotems gain Fire Thorns damage equal to 90% of their maximum Life")]}, {}),
}
class T(unittest.TestCase):
    def test_pares(self):
        for c, (ruim, bom) in CASOS.items():
            with self.subTest(c, caso="ruim"): self.assertIn(c, cod(**ruim))
            with self.subTest(c, caso="bom"): self.assertNotIn(c, cod(**bom))
    def test_pontos(self):
        from guardas import dados
        ids = [n for n, x in dados()["nos"].items() if not x.get("ascendancy")][:300]
        self.assertIn("pontos_demais", cod(passives=ids)); self.assertNotIn("pontos_demais", cod(passives=ids[:50]))
    def test_saida_sintetica(self):
        f = lambda **o: {x["codigo"] for x in verificar(BOA, {"output": {"AverageDamage": 100, "TotalDPS": 100, "Life": 1000, "Mana": 500, **o}})}
        self.assertIn("custo_impossivel", f(LifeCost=1000)); self.assertIn("custo_alto", f(LifeCost=400)); self.assertNotIn("custo_alto", f(LifeCost=50))
        self.assertIn("custo_insustentavel", f(LifePerSecondCost=900, LifeLeechGainRate=90)); self.assertNotIn("custo_insustentavel", f(LifePerSecondCost=90, LifeLeechGainRate=90))
        self.assertIn("campo_trocado", f(CombinedDPS=100, TotalDPS=700)); self.assertNotIn("campo_trocado", f(CombinedDPS=100))
        self.assertIn("reserva_negativa", f(LifeUnreserved=-5)); self.assertNotIn("reserva_negativa", f(LifeUnreserved=5))
        self.assertIn("sem_medida", {x["codigo"] for x in verificar(BOA, {"output": {"Life": 1}})})
    def test_contexto(self):
        ctx = (BOA, {"output": {"AverageDamage": 1, "SpiritUnreserved": -60}}); s = lambda v: {x["codigo"] for x in verificar(BOA, {"output": {"AverageDamage": 1, "SpiritUnreserved": v}}, ctx)}
        self.assertNotIn("spirit_negativo", s(-60)); self.assertIn("spirit_negativo", s(-90))
    def test_sinergia(self):
        F = frozenset; c = lambda v: {x["codigo"] for x in verificar_sinergia(v)}
        # Essence Drain real: Coil 2215, 3 curses 5048, juntos 4428: "sinergia" 1,35 e mesmo assim perde
        self.assertIn("subconjunto_vence", c({F(): 3406, F({"coil"}): 2215, F({"curses"}): 5048, F({"coil", "curses"}): 4428}))
        self.assertEqual(set(), c({F(): 100, F({"a"}): 120, F({"b"}): 110, F({"a", "b"}): 200}))
if __name__ == "__main__": unittest.main()
