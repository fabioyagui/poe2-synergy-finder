"""Montar sozinho com as condições do jogo: par "quem pede + quem gera", config do ailment do hit e conceitos."""
import unittest
from unittest import mock

from src.lab import brainstorm as bs
from src.lab import brainstorm_auto as A

FROZEN = {"nome": "Enemy Frozen", "ator": "enemy", "classe": "estado", "recurso": "freeze", "var": "Frozen",
          "config": [{"var": "conditionEnemyFrozen"}], "ids": ["sup:biting"]}
BLEEDING_ME = {"nome": "Bleeding", "ator": "self", "classe": "estado", "recurso": "bleed", "var": "Bleeding",
               "config": [{"var": "conditionBleeding"}], "ids": []}
LOW_LIFE = {"nome": "Low Life", "ator": "self", "classe": "estado", "recurso": "low life", "var": "LowLife",
            "config": [{"var": "conditionLowLife"}], "ids": []}


def item(iid, nome, mapa=(), condicoes=(), tipo="SUPPORT"):
    return {"id": iid, "nome": nome, "tipo": tipo, "grupo": tipo, "tags": [], "tipos": [], "textos": [nome + " text"],
            "mapa": list(mapa), "relacoes": [], "condicoes": list(condicoes)}


class CondKeyTests(unittest.TestCase):
    def test_self_ailment_is_not_made_by_whoever_applies_it_to_enemies(self):
        self.assertEqual(A.cond_key(FROZEN), "FREEZE")
        self.assertIsNone(A.cond_key(BLEEDING_ME))  # Bleeding em você: Bleed Chance no inimigo não liga
        self.assertEqual(A.cond_key(LOW_LIFE), bs._concept("low life"))


class PairTests(unittest.TestCase):
    def setUp(self):
        biting = item("sup:biting", "Biting Frost", condicoes=["Enemy Frozen"])
        freeze = item("sup:freeze", "Chance to Freeze",
                      mapa=[{"verbo": "PRODUCES", "recurso": "freeze", "conceito": "FREEZE", "texto": "causing Freeze"}])
        cool = item("sup:cool", "Cool Headed",
                    mapa=[{"verbo": "PRODUCES", "recurso": "freeze", "conceito": "FREEZE", "texto": "Freeze applied to you"}])
        idx = mock.Mock()
        idx.items = {i["id"]: i for i in (biting, freeze, cool)}
        idx.by_concept = {"FREEZE": {"sup:freeze", "sup:cool"}}
        m = object.__new__(A.Montagem)
        m.idx, m.skill, m.trilha, m.foco = idx, "Spark", "starter", "recursos"
        m.slots, m.nodes, m.asc_nodes, m.phase = 5, 2, 4, "principal"
        m.discarded, m.keywords, m.pool, m.pair_dead, m._compat_cache = set(), {}, {}, set(), {}
        m.cond = {"Enemy Frozen": FROZEN}
        m.cond_by_key = {"FREEZE": [FROZEN]}
        m.base_config = {}
        m._compat = lambda sups: {}
        m._families = lambda name: frozenset()
        self.m = m
        self.patch = mock.patch.object(bs, "resource_config", lambda: {"freeze": {"conditionEnemyFrozen": True}})
        self.patch.start()
        self.addCleanup(self.patch.stop)
        m._add(biting, "freeze", None, "pede Enemy Frozen")

    def test_consumer_without_producer_pairs_with_the_producer(self):
        m = self.m
        c = m.pool["sup:biting"]
        self.assertEqual([r["nome"] for r in m.unmet(c, m.flow_cfg([]))], ["Enemy Frozen"])
        pairs = m.pairs([], m.flow_cfg([]), set())
        self.assertEqual([(c["nome"], p["nome"]) for c, p, _ in pairs], [("Biting Frost", "Chance to Freeze")])
        # "applied to you" não gera a condição no inimigo
        self.assertNotIn("Cool Headed", {p["nome"] for _, p, _ in pairs})

    def test_condition_already_on_needs_no_pair(self):
        m = self.m
        m.base_config = {"conditionEnemyFrozen": True}  # o hit da skill ou o autor já ligou
        self.assertEqual(m.unmet(m.pool["sup:biting"], m.flow_cfg([])), [])
        self.assertEqual(m.pairs([], m.flow_cfg([]), set()), [])


class HitAilmentConfigTests(unittest.TestCase):
    def test_ignite_on_only_with_real_chance(self):
        table = {"ignite": {"conditionEnemyIgnited": True}, "chill": {"conditionEnemyChilled": True}}
        with mock.patch.object(bs, "resource_config", lambda: table):
            fire = {"tags": ["spell", "fire"], "mapa": []}
            self.assertEqual(bs.hit_ailment_config(fire, {"IgniteChance": 0.4}), {})  # 0,4% por hit não deixa o alvo em ignite
            self.assertEqual(bs.hit_ailment_config(fire, {"IgniteChance": 60}), {"conditionEnemyIgnited": True})
            self.assertEqual(bs.hit_ailment_config({"tags": ["spell", "cold"], "mapa": []}, {}),
                             {"conditionEnemyChilled": True})


if __name__ == "__main__":
    unittest.main()
