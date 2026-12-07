import unittest

from src import economy
from src.lab import hit_spread as H
from tests.test_economy import entity


def verbs(text, kind="SUPPORT"):
    record = economy.record_from_entity(entity("X", kind, text))
    return {(e["resource"], e["verb"]) for e in economy.edges_for(record)}


class SpreadEdgesTests(unittest.TestCase):
    def test_spread_and_explode_on_death_replicate_the_ailment(self):
        cases = {
            "While active, killing a [Poisoned|Poisoned] enemy spreads its [Poison|Poison] to other nearby enemies": "poison",
            "Supports any skill that Hits enemies, Spreading [Ignite|Ignites] it inflicts to nearby enemies after a delay": "ignite",
            "[Curse|Curses] from Supported Skills spread to enemies within 3 metres when a Cursed enemy dies": "curse",
            "Supports any skill that Hits enemies, causing enemies it [Ignite|Ignites] to have a chance to explode on death": "ignite",
            "[Curse|Cursed] Enemies Killed by you, or by Allies in your Presence, have a 33% chance to Explode": "curse",
        }
        for text, ailment in cases.items():
            with self.subTest(text=text):
                found = verbs(text)
                self.assertIn((ailment, "REPLICATES"), found)
                self.assertIn(("ailment spread", "REPLICATES"), found)

    def test_spreading_ground_and_totem_explosions_are_not_ailment_spread(self):
        for text in ("Creates spreading [ChilledGround|Chilled Ground] around Ice Crystals created by Supported Skills",
                     "Using a different Slam on a Molten Fissure creates a spreading [Aftershock|Aftershock]",
                     "[Totem|Totems] created by Supported Skills explode on death, dealing Physical damage"):
            with self.subTest(text=text):
                self.assertNotIn(("ailment spread", "REPLICATES"), verbs(text))
                self.assertFalse(any(v == "REPLICATES" for _r, v in verbs(text)))


class AilmentOfTests(unittest.TestCase):
    def test_damage_type_gives_the_ailment(self):
        self.assertEqual(H._ailments_of({"tags": ["spell", "fire"]}), {"ignite": "dano fire"})
        ails = H._ailments_of({"tags": ["attack", "melee"]})  # ataque sem tipo bate com a arma (físico)
        self.assertEqual(ails, {"bleed": "dano physical (precisa de chance)"})
        self.assertEqual(H._ailments_of({"tags": ["spell"], "mapa": [{"recurso": "poison", "verbo": "PRODUCES"}]}),
                         {"poison": "texto"})


class SpreadersTests(unittest.TestCase):
    class Idx:
        def __init__(self, items):
            self.items = {i["id"]: i for i in items}

    def item(self, iid, nome, grupo, mapa, textos=()):
        return {"id": iid, "nome": nome, "tipo": grupo, "grupo": grupo, "mapa": mapa, "textos": list(textos)}

    def test_spreaders_by_ailment_skip_self_only_skill(self):
        idx = self.Idx([
            self.item("a", "Wildfire", "SUPPORT", [{"recurso": "ignite", "verbo": "REPLICATES", "texto": "Spreading Ignites"},
                                                    {"recurso": "ailment spread", "verbo": "REPLICATES", "texto": "Spreading Ignites"}]),
            self.item("b", "Phantasmal Arrow", "SKILL", [{"recurso": "ignite", "verbo": "REPLICATES", "texto": "x"}],
                      ["Ignites inflicted by this Skill Spread to other enemies"]),
            self.item("c", "Snap", "SKILL", [{"recurso": "ailment spread", "verbo": "REPLICATES",
                                              "texto": "The blast will spread to other enemies affected by the same Ailment"}]),
        ])
        out = H.spreaders(idx)
        self.assertEqual([p["nome"] for p in out["ignite"]], ["Wildfire"])
        self.assertEqual([p["nome"] for p in out["qualquer"]], ["Snap"])


if __name__ == "__main__":
    unittest.main()
