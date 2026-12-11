import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from src import conhecimento as kb

FICHA = """---
nome: Breach
grupo: liga
farm: breach
estado: permanente
atualizado: 2026-12-11
---

## O que é

Fendas no mapa. [VERIFY] nomes na 1.0.

## Como entrar

- Mapa com Breach

## Fontes

- 2026-12-08 · notas · GGG, Content Update 1.0.0 (c683) https://www.pathofexile2.com/x · confirmado como texto das notas
- 2026-09-03 · guia · Maxroll, Breach Rare Monster Farming · [VERIFY] na 1.0

## Minha seção extra

Texto que o parser não conhece.
"""


class ParseRenderTests(unittest.TestCase):
    def test_parse_reads_meta_sections_and_extras(self):
        d = kb.parse(FICHA)
        self.assertEqual(d["meta"]["nome"], "Breach")
        self.assertEqual(d["meta"]["farm"], "breach")
        self.assertEqual(d["secoes"]["o_que_e"], "Fendas no mapa. [VERIFY] nomes na 1.0.")
        self.assertEqual(d["secoes"]["como_entrar"], "- Mapa com Breach")
        self.assertEqual(d["secoes"]["setup"], "")
        self.assertEqual(d["extras"], [("Minha seção extra", "Texto que o parser não conhece.")])

    def test_render_round_trip_keeps_every_section_in_order(self):
        d = kb.parse(FICHA)
        text = kb.render(d["meta"], d["secoes"], d["extras"])
        again = kb.parse(text)
        self.assertEqual(again["meta"], d["meta"])
        self.assertEqual(again["secoes"], d["secoes"])
        self.assertEqual(again["extras"], d["extras"])
        titles = [l for l in text.splitlines() if l.startswith("## ")]
        self.assertEqual(titles[:7], [f"## {t}" for _, t, _ in kb.SECOES])
        self.assertEqual(titles[-1], "## Minha seção extra")

    def test_section_title_matching_ignores_accents_and_case(self):
        d = kb.parse("---\nnome: X\n---\n## O QUE E\n\ntexto\n\n## o que cai e como vira moeda\n\nsaida\n")
        self.assertEqual(d["secoes"]["o_que_e"], "texto")
        self.assertEqual(d["secoes"]["o_que_cai"], "saida")

    def test_fontes_parse_date_url_and_state(self):
        rows = kb.fontes(kb.parse(FICHA)["secoes"]["fontes"])
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["data"], "2026-12-08")
        self.assertEqual(rows[0]["url"], "https://www.pathofexile2.com/x")
        self.assertTrue(rows[0]["confirmado"])
        self.assertFalse(rows[0]["hipotese"])
        self.assertTrue(rows[1]["hipotese"])
        self.assertFalse(rows[1]["confirmado"])

    def test_slug(self):
        self.assertEqual(kb.slug("Trial of the Sekhemas"), "trial-of-the-sekhemas")
        self.assertEqual(kb.slug("Mecânica da liga Conquerors!"), "mecanica-da-liga-conquerors")


class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name)
        self.pasta = base / "conhecimento" / "mecanicas"
        self.pasta.mkdir(parents=True)
        self.privado = base / "private" / "mecanicas"
        (self.pasta / "breach.md").write_text(FICHA, encoding="utf-8")
        (self.pasta / "README.md").write_text("# leia-me\n", encoding="utf-8")
        (self.pasta / "_ligas.json").write_text(json.dumps({
            "atual": {"nome": "Forbidden Rites", "versao": "0.5.5", "inicio": "2026-09-05", "mecanica": "wildwood"},
            "historico": [{"nome": "Runes of Aldur", "versao": "0.5.0", "inicio": "2026-05-30", "fim": "2026-09-05",
                           "mecanica": "runes-of-aldur", "destino": "removida"}]}), encoding="utf-8")
        (self.pasta / "wildwood.md").write_text("---\nnome: Wildwood\ngrupo: passadas\nestado: liga\n---\n\n## O que é\n\nWisps.\n",
                                                encoding="utf-8")
        self.patches = [mock.patch.object(kb, "PASTA", self.pasta), mock.patch.object(kb, "LIGAS", self.pasta / "_ligas.json"),
                        mock.patch.object(kb, "PRIVADO", self.privado),
                        # sem o cliente do jogo: o registro da Farm vem só do catálogo escrito à mão
                        mock.patch("src.farm.mecanicas.catalogo", side_effect=RuntimeError("sem cliente"))]
        for p in self.patches:
            p.start()
            self.addCleanup(p.stop)
        self.addCleanup(self.tmp.cleanup)

    def test_lista_groups_counts_and_farm_without_sheet(self):
        out = kb.handle("lista", {})
        slugs = {m["slug"] for m in out["mecanicas"]}
        self.assertEqual(slugs, {"breach", "wildwood"})  # README e _ligas.json ficam fora
        b = next(m for m in out["mecanicas"] if m["slug"] == "breach")
        self.assertEqual(b["grupo"], "liga")
        self.assertEqual(b["farm_nome"], "Breach")
        self.assertEqual(b["verify"], 2)       # uma no texto, uma na fonte
        self.assertEqual(b["fontes"], 2)
        self.assertEqual(b["preenchidas"], 2)  # o que é + como entrar (fontes não conta)
        self.assertFalse(b["tem_nota"])
        self.assertEqual(out["ligas"]["atual"]["ficha"]["slug"], "wildwood")
        missing = {m["id"] for m in out["farm_sem_ficha"]}
        self.assertIn("ritual", missing)
        self.assertNotIn("breach", missing)
        self.assertNotIn("exchange_flip", missing)  # mecânicas de mercado não pedem ficha

    def test_ficha_brings_farm_record_without_prices(self):
        f = kb.handle("ficha", {"slug": "breach"})
        self.assertEqual(f["farm"]["id"], "breach")
        self.assertIn("entrada", f["farm"])
        self.assertNotIn("precos", f["farm"])
        self.assertEqual(f["farm"]["mestres"], [])
        self.assertEqual([x["titulo"] for x in f["extras"]], ["Minha seção extra"])
        self.assertEqual(f["nota"], "")
        self.assertEqual(f["verify"], 2)

    def test_salvar_section_keeps_others_and_extras_and_dates_it(self):
        f = kb.handle("salvar", {"slug": "breach", "secoes": {"setup": "- Jado\r\n- Breach Tablet [VERIFY]"}})
        self.assertEqual(f["secoes"]["setup"], "- Jado\n- Breach Tablet [VERIFY]")
        self.assertEqual(f["secoes"]["como_entrar"], "- Mapa com Breach")
        self.assertEqual(f["verify"], 3)
        text = (self.pasta / "breach.md").read_text(encoding="utf-8")
        self.assertIn("## Minha seção extra", text)
        self.assertRegex(text, r"atualizado: \d{4}-\d{2}-\d{2}")
        with self.assertRaises(ValueError):
            kb.handle("salvar", {"slug": "breach", "secoes": {"inventada": "x"}})
        with self.assertRaises(ValueError):
            kb.handle("salvar", {"slug": "nao-existe", "secoes": {"setup": "x"}})

    def test_salvar_meta_validates_state_group_and_farm(self):
        f = kb.handle("salvar", {"slug": "breach", "meta": {"estado": "removida", "liga_origem": "", "resumo": "Fendas."}})
        self.assertEqual(f["meta"]["estado"], "removida")
        self.assertEqual(f["meta"]["resumo"], "Fendas.")
        self.assertNotIn("liga_origem", f["meta"])
        for bad in ({"estado": "sumida"}, {"grupo": "outro"}, {"farm": "nao-existe"}, {"nome": ""}):
            with self.assertRaises(ValueError):
                kb.handle("salvar", {"slug": "breach", "meta": bad})

    def test_criar_from_farm_prefills_and_marks_verify(self):
        f = kb.handle("criar", {"farm": "ritual"})
        self.assertEqual(f["slug"], "ritual")
        self.assertEqual(f["meta"]["nome"], "Ritual")
        self.assertEqual(f["meta"]["grupo"], "liga")
        self.assertEqual(f["meta"]["farm"], "ritual")
        self.assertIn("Ritual Altars", f["secoes"]["o_que_e"])
        self.assertIn("Ritual Tablet", f["secoes"]["setup"])
        self.assertGreaterEqual(f["verify"], 2)
        self.assertTrue((self.pasta / "ritual.md").is_file())
        with self.assertRaises(ValueError):
            kb.handle("criar", {"farm": "ritual"})  # já existe
        with self.assertRaises(ValueError):
            kb.handle("criar", {"farm": "xyz"})
        with self.assertRaises(ValueError):
            kb.handle("criar", {})

    def test_criar_free_sheet(self):
        f = kb.handle("criar", {"nome": "Mecânica Nova", "estado": "pendente"})
        self.assertEqual(f["slug"], "mecanica-nova")
        self.assertEqual(f["meta"]["grupo"], "passadas")
        self.assertIsNone(f["farm"])
        self.assertEqual(f["secoes"]["o_que_e"], "")

    def test_nota_privada_lives_outside_the_tracked_folder(self):
        r = kb.handle("nota_salvar", {"slug": "breach", "texto": "Minha sessão: 12 mapas, 3 div.\r\n"})
        self.assertTrue(r["privado"])
        self.assertEqual(Path(r["arquivo"]), self.privado / "breach.md")
        self.assertEqual((self.privado / "breach.md").read_text(encoding="utf-8"), "Minha sessão: 12 mapas, 3 div.\n")
        self.assertNotIn("Minha sessão", (self.pasta / "breach.md").read_text(encoding="utf-8"))
        self.assertEqual(kb.handle("ficha", {"slug": "breach"})["nota"], "Minha sessão: 12 mapas, 3 div.\n")
        self.assertTrue(next(m for m in kb.lista()["mecanicas"] if m["slug"] == "breach")["tem_nota"])
        kb.handle("nota_salvar", {"slug": "breach", "texto": "  "})
        self.assertFalse((self.privado / "breach.md").exists())
        with self.assertRaises(ValueError):
            kb.handle("nota_salvar", {"slug": "nao-existe", "texto": "x"})

    def test_nova_liga_archives_current_and_opens_empty_sheet(self):
        out = kb.handle("nova_liga", {"nome": "Conquerors of Wraeclast", "versao": "1.0.0", "inicio": "2026-12-11",
                                      "mecanica_nome": "Conquerors of Wraeclast", "notas": "c683",
                                      "destino_anterior": "removida"})
        atual = out["ligas"]["atual"]
        self.assertEqual(atual["nome"], "Conquerors of Wraeclast")
        self.assertEqual(atual["mecanica"], "conquerors-of-wraeclast")
        self.assertEqual(atual["ficha"]["estado"], "liga")
        self.assertEqual(atual["ficha"]["preenchidas"], 0)
        hist = out["ligas"]["historico"]
        self.assertEqual([h["nome"] for h in hist], ["Runes of Aldur", "Forbidden Rites"])
        self.assertEqual(hist[-1]["fim"], "2026-12-11")
        self.assertEqual(hist[-1]["destino"], "removida")
        old = kb.parse((self.pasta / "wildwood.md").read_text(encoding="utf-8"))
        self.assertEqual(old["meta"]["estado"], "removida")
        self.assertEqual(old["secoes"]["o_que_e"], "Wisps.")  # o texto da liga anterior fica no histórico
        new = kb.handle("ficha", {"slug": "conquerors-of-wraeclast"})
        self.assertEqual(new["liga_atual"]["nome"], "Conquerors of Wraeclast")
        self.assertIn("[VERIFY]", new["secoes"]["fontes"])
        saved = json.loads((self.pasta / "_ligas.json").read_text(encoding="utf-8"))
        self.assertEqual(saved["atual"]["versao"], "1.0.0")
        with self.assertRaises(ValueError):
            kb.handle("nova_liga", {"nome": "Conquerors of Wraeclast"})  # já é a atual
        with self.assertRaises(ValueError):
            kb.handle("nova_liga", {"nome": "Outra", "inicio": "11/12/2026"})

    def test_nova_liga_permanent_destination_moves_old_sheet_to_atlas_group(self):
        kb.handle("nova_liga", {"nome": "Liga X", "inicio": "2026-12-11", "destino_anterior": "permanente"})
        old = kb.parse((self.pasta / "wildwood.md").read_text(encoding="utf-8"))
        self.assertEqual(old["meta"]["estado"], "permanente")
        self.assertEqual(old["meta"]["grupo"], "liga")

    def test_unknown_action(self):
        with self.assertRaises(ValueError):
            kb.handle("apagar_tudo", {})


class RealSheetsTests(unittest.TestCase):
    """As fichas versionadas em conhecimento/mecanicas/ seguem o formato e não trazem texto privado."""

    def test_tracked_sheets_parse_and_have_sources(self):
        files = [f for f in kb.PASTA.glob("*.md") if f.name.lower() != "readme.md"]
        self.assertGreaterEqual(len(files), 3)
        farm_ids = set(kb._farm_catalogo())
        for f in files:
            d = kb.parse(f.read_text(encoding="utf-8"))
            self.assertTrue(d["meta"].get("nome"), f.name)
            self.assertIn(d["meta"].get("estado", "permanente"), kb.ESTADOS, f.name)
            self.assertTrue(kb.fontes(d["secoes"]["fontes"]), f"{f.name} sem fontes")
            if d["meta"].get("farm"):
                self.assertIn(d["meta"]["farm"], farm_ids, f.name)
            # O round trip não perde texto: editar pela página mantém o arquivo equivalente.
            again = kb.parse(kb.render(d["meta"], d["secoes"], d["extras"]))
            self.assertEqual(again["secoes"], d["secoes"], f.name)

    def test_current_league_sheet_exists_and_is_marked(self):
        ligas = json.loads(kb.LIGAS.read_text(encoding="utf-8"))
        s = ligas["atual"]["mecanica"]
        d = kb.parse((kb.PASTA / f"{s}.md").read_text(encoding="utf-8"))
        self.assertEqual(d["meta"]["estado"], "liga")
        for h in ligas["historico"]:
            self.assertTrue((kb.PASTA / f"{h['mecanica']}.md").is_file(), h["mecanica"])
            self.assertIn(h["destino"], ("permanente", "removida", "pendente"))


if __name__ == "__main__":
    unittest.main()
