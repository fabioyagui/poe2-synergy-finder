"""python -m unittest test_caca (nesta pasta). Regras do veredito e a medida de conjuntos, sem PoB."""
import json, unittest
import caca

BASE = {"class": "Sorceress", "ascendancy": "Stormweaver", "level": 80, "passives": [], "items": [{"slot": "Weapon 1", "text": "Rarity: NORMAL\nWithered Wand\nImplicits: 0"}],
        "skills": [{"gems": [{"name": "Comet", "level": 15}]}], "main": {"group": 1}, "config": {"enemyIsBoss": "Boss"}}


def cand(**k):
    return {"pecas": ["support:A", "unique:B"], "ganho": 2.0, "sub": 1.5, "sub_pecas": ["support:A"], "sobre_sub": 1.33, "sinergia": 1.2, "avisos": [],
            "outras": {"cabe": 5, "vale": 3}, "pob": {"ganho": 2.0, "sobre_sub": 1.33}, **k}


class Veredito(unittest.TestCase):
    def v(self, **k): return caca.veredito(cand(**k))[0]
    def test_de_pe(self): self.assertEqual(self.v(), "fica de pé")
    def test_subconjunto_vence(self): self.assertEqual(self.v(sobre_sub=1.01), "cai")
    def test_substituto_vence(self): self.assertEqual(self.v(substituto={"support:A": {"por": "support:C", "ganho": 2.1}}), "cai")
    def test_barra(self): self.assertEqual(self.v(avisos=[{"codigo": "custo_impossivel", "nivel": "barra", "msg": ""}]), "cai")
    def test_atributo_e_custo(self): self.assertEqual(self.v(avisos=[{"codigo": "atributo_faltando", "nivel": "barra", "msg": ""}]), "fica de pé")
    def test_pob_discorda(self): self.assertEqual(self.v(pob={"ganho": 1.5, "sobre_sub": 1.0}), "cai")
    def test_sem_pob(self): self.assertEqual(self.v(pob=None), "sem PoB")
    def test_nao_se_repete(self): self.assertEqual(self.v(outras={"cabe": 5, "vale": 0}), "só nesta build")

    def test_texto_proibe(self):
        c = cand(pecas=["unique:A", "unique:B"])
        caca.ler_texto(c, {"unique:A": "Your Critical Hit Chance cannot be Rerolled", "unique:B": "Inevitable Attack Critical Hits"}, {})
        self.assertEqual(caca.veredito(c)[0], "cai")


class Medida(unittest.TestCase):
    def test_conta_do_par(self):
        """O todo sai contra o melhor subconjunto e contra o produto das sozinhas; peça removida do jogo não é candidata."""
        d = caca.buscar(BASE, "TotalDPS", "--kinds", "support", "--pairs", "none")["sozinhas"]
        todos = {s["chave"] for s in d}
        a, b = [s for s in d if s["estado"] == "muda o campo" and (s["ganho"] or 0) > .05][:2]
        r = caca.ablar(BASE, "TotalDPS", [[a["chave"], b["chave"]]])[0]
        self.assertAlmostEqual(r["sobre_sub"], r["ganho"] / r["sub"], 4)
        self.assertGreaterEqual(r["sub"], 1)
        self.assertFalse({"support:Bleed III", "support:Poison III"} & todos)

    def test_caminho_ate_o_no(self):
        """O PoB descarta nó solto: o caminho até a ascendência ou até a árvore alocada tem de ir junto."""
        arv = caca.ler(caca.INDICE / "tree.json"); viz = {}
        for x, y, *_ in arv["links"]: viz.setdefault(x, set()).add(y); viz.setdefault(y, set()).add(x)
        ini = arv["asc_starts"]["Stormweaver"]; a = arv["ascendancies"].index("Stormweaver")
        longe = next(n["i"] for n in arv["nodes"] if n.get("a") == a and n["k"] == "notable" and n["i"] not in viz[ini])
        via = caca.caminho(BASE, [f"ascendancy:x#{longe}"])
        self.assertTrue(via); self.assertNotIn(longe, via)
        visto, fila = {ini}, [ini]
        for n in fila:
            for v in viz[n] & {*via, longe} - visto: visto.add(v); fila.append(v)
        self.assertIn(longe, visto)

    def test_familia_igual_nao_cabe(self):
        _, r = caca.medir(BASE, "TotalDPS", [["support:Execute I", "support:Execute III"], ["support:Nao Existe"]])
        self.assertIsNone(r[0]["v"]); self.assertIn("não é candidata", r[1]["motivo"])


if __name__ == "__main__": unittest.main()
