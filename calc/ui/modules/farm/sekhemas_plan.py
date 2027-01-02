"""Local Sekhemas choices. Relative priorities, not odds, prices or expected profit.

Names, effects and room labels: https://poe2db.tw/us/Trial_of_the_Sekhemas
Balbala after bosses on floors 1–3, shrine costs and room objectives:
https://maxlvl.gg/guides/poe2/trial-of-the-sekhemas
https://mobalytics.gg/poe-2/guides/trial-of-the-sekhemas
1.0: https://pathofexile2.com/community/post/683 and
conhecimento/mecanicas/trial-of-the-sekhemas.md (Ward, Hourglass rares).
No game actions or requests. Merchant prices are the displayed amounts.
"""
from collections.abc import Mapping


def _entry(scores, pt, en, major=False):
    # Order: key farming, finishing safely, speed, avoiding every hit.
    return dict(scores=scores, pt=pt, en=en, major=major)


ROOMS = {
    "Hourglass Trial": _entry((3, -7, -22, -22), "Mate raros para encurtar a contagem.", "Kill rares to shorten the timer."),
    "Ritual Trial": _entry((9, 7, 13, 4), "Elimine os conjuradores do ritual.", "Focus the ritual casters."),
    "Chalice Trial": _entry((11, 5, 14, 5), "Siga as trilhas até os raros.", "Follow the trails to the rares."),
    "Escape Trial": _entry((8, 7, 20, 2), "Corra entre os cristais antes de o tempo acabar.", "Reach the crystals before time runs out."),
    "Gauntlet Trial": _entry((2, -6, -5, -15), "Espere o ciclo das armadilhas antes de acionar as alavancas.", "Time the traps before using the levers."),
    "Collapsing Cavern": _entry((0, 0, 0, 0), "Rattlecage fecha o primeiro andar.", "Face Rattlecage at the end of floor one."),
    "Ceremonial Chamber": _entry((0, 0, 0, 0), "Prepare-se para os dois Sentinelas.", "Prepare for both Terracotta Sentinels."),
    "Sand Pit": _entry((0, 0, 0, 0), "Reserve espaço para desviar de Ashar.", "Leave space to dodge Ashar."),
    "Outside of Time": _entry((0, 0, 0, 0), "Guarde mobilidade para a fase temporal de Zarokh.", "Save mobility for Zarokh’s time phase."),
}

# Death Toll has multiple effects sharing one label. Orbala's Leathers also
# appears as an empty status after a revive, not a selectable room penalty.
AFFLICTIONS = {
    "Corrosive Concoction": _entry((80, 120, 62, 8), "Anula armadura, evasão e escudo de energia.", "Removes armour, evasion and energy shield.", True),
    "Shattered Shield": _entry((33, 53, 23, 2), "Reduz o escudo de energia pela metade.", "Halves energy shield."),
    "Sharpened Arrowhead": _entry((26, 42, 19, 1), "Remove toda a armadura.", "Removes all armour."),
    "Iron Manacles": _entry((28, 46, 21, 10), "Remove toda a evasão.", "Removes all evasion."),
    "Glass Shard": _entry((70, 66, 32, 72), "A próxima bênção vira uma aflição.", "The next boon becomes an affliction.", True),
    "Chiselled Stone": _entry((65, 89, 57, 9), "Golpes inimigos petrificam.", "Enemy hits petrify you.", True),
    "Tradition's Demand": _entry((53, 44, 23, 46), "Balbala oferecerá só uma opção.", "Balbala will offer just one choice."),
    "Orb of Negation": _entry((104, 121, 55, 58), "Anula os efeitos de relíquias não únicas.", "Nullifies non-unique relic effects.", True),
    "Worn Sandals": _entry((21, 31, 32, 4), "Você fica mais lento após um golpe.", "You slow down after a hit."),
    "Fiendish Wings": _entry((76, 89, 59, 114), "Acelera monstros e limita sua desaceleração.", "Speeds up monsters and limits slows."),
    "Weakened Flesh": _entry((36, 65, 19, 0), "Corta um quarto da Honra máxima.", "Cuts maximum Honour by a quarter."),
    "Rusted Mallet": _entry((19, 32, 27, 2), "Monstros empurram você ao acertar.", "Monsters knock you back on hit."),
    "Untouchable": _entry((31, 33, 44, 38), "Enfeeble pode prolongar as lutas.", "Enfeeble can prolong fights."),
    "Chains of Binding": _entry((32, 46, 31, 2), "Golpes inimigos prendem você com correntes.", "Enemy hits bind you with chains."),
    "Costly Aid": _entry((34, 48, 17, 40), "Usar altar Maraketh dá uma aflição menor.", "Using a Maraketh shrine adds a minor affliction."),
    "Myriad Aspersions": _entry((78, 92, 49, 85), "Cada aflição traz outra menor aleatória.", "Each affliction adds another random minor one."),
    "Season of Famine": _entry((33, 27, 11, 32), "Reduz pela metade as opções da loja.", "Halves the number of shop offers."),
    "Forgotten Traditions": _entry((60, 67, 29, 39), "Reduz o efeito de relíquias não únicas.", "Weakens non-unique relics."),
    "Haemorrhage": _entry((22, 40, 8, 0), "Bloqueia cura de Honra até matar o próximo chefe.", "Honour recovery is blocked until the next boss dies."),
    "Deceptive Mirror": _entry((90, 82, 62, 97), "A rota pode desviar da sala escolhida.", "You may be sent to another room."),
    "Dishonoured Tattoo": _entry((17, 32, 9, 2), "Dobra o dano recebido com pouca vida.", "Doubles damage taken on low life."),
    "Unquenched Thirst": _entry((72, 63, 29, 52), "Impede qualquer ganho de água.", "Prevents gaining water.", True),
    "Tattered Blindfold": _entry((31, 42, 54, 70), "Esconde o minimapa e reduz a visão.", "Hides the minimap and limits vision."),
    "Spiked Exit": _entry((92, 107, 42, 150), "Causa dano físico ao concluir cada sala.", "Deals physical damage on room completion."),
    "Unassuming Brick": _entry((81, 80, 40, 90), "Bloqueia novas bênçãos.", "Blocks new boons.", True),
    "Ghastly Scythe": _entry((130, 160, 100, 5), "Perder Honra encerra a tentativa enquanto durar.", "Any Honour loss ends the run while active.", True),
    "Purple Smoke": _entry((80, 81, 41, 99), "Esconde as aflições no mapa.", "Hides afflictions on the map."),
    "Golden Smoke": _entry((79, 52, 21, 52), "Esconde as recompensas no mapa.", "Hides rewards on the map."),
    "Red Smoke": _entry((25, 34, 55, 59), "Esconde os tipos de prova.", "Hides trial types."),
    "Veiled Sight": _entry((95, 99, 74, 116), "Oculta as salas do mapa.", "Conceals rooms on the map.", True),
    "Winter Drought": _entry((40, 37, 16, 34), "Gaste a água antes do chefe. Você a perde ao fechar o andar.", "Spend water before the boss. The floor transition drains it."),
    "Trade Tariff": _entry((43, 38, 16, 35), "A loja fica 50% mais cara.", "Shop prices rise by 50%."),
    "Black Smoke": _entry((39, 39, 31, 51), "Você vê uma sala a menos na rota.", "You see one fewer room ahead."),
    "Suspected Sympathiser": _entry((20, 40, 9, 0), "Reduz a recuperação de Honra pela metade.", "Halves Honour recovery."),
    "Branded Balbalakh": _entry((52, 85, 22, 0), "Impede recuperar Honra.", "Prevents recovering Honour.", True),
    "Hungry Fangs": _entry((29, 45, 21, 2), "Golpes drenam vida, mana e escudo.", "Hits drain life, mana and energy shield."),
    "Spiked Shell": _entry((42, 49, 71, 65), "Monstros com mais vida prolongam o combate.", "Extra monster life prolongs combat."),
    "Exhausted Wells": _entry((15, 13, 4, 10), "Baús deixam de dar água.", "Chests stop granting water."),
    "Death Toll": _entry((80, 99, 41, 133), "Confira a variante. Pode causar dano ou tirar água dos monstros.", "Check the variant. It can deal damage or remove monster water drops.", True),
    "Gate Toll": _entry((41, 35, 12, 25), "Perde 30 de água por sala.", "Lose 30 water per room."),
    "Leaking Waterskin": _entry((17, 25, 8, 0), "Perde 20 de água ao sofrer um golpe.", "Lose 20 water when hit."),
    "Rapid Quicksand": _entry((32, 43, 27, 78), "Armadilhas ficam mais rápidas.", "Traps become faster."),
    "Blunt Sword": _entry((67, 76, 94, 92), "40% menos dano prolonga o combate.", "40% less damage prolongs fights."),
    "Low Rivers": _entry((43, 34, 13, 31), "Corta a água encontrada pela metade.", "Halves water found."),
    "Dark Pit": _entry((36, 53, 24, 3), "Aumenta em 100% o dano das armadilhas.", "Adds 100% trap damage."),
    "Deadly Snare": _entry((56, 73, 31, 3), "Triplica o dano das armadilhas.", "Triples trap damage.", True),
    "Honed Claws": _entry((59, 85, 35, 3), "Monstros causam 30% mais dano.", "Monsters deal 30% more damage."),
}

REWARDS = {
    "Sacred Water Fountain": _entry((21, 18, 7, 17), "Junte água para o próximo mercador.", "Save water for the next merchant."),
    "Large Sacred Water Fountain": _entry((33, 27, 11, 24), "A fonte grande reforça o orçamento.", "The large fountain boosts your budget."),
    "Pledge to Kochai": _entry((12, 7, 5, 6), "Leia a troca de Kochai e recuse se o custo for alto.", "Read Kochai’s offer and decline a bad trade."),
    "Honour Halani": _entry((18, 12, 6, 9), "Halani recupera Honra e dá água.", "Halani restores Honour and grants water."),
    "Honour Ahkeli": _entry((0, 0, 0, 0), "Ahkeli cobra uma aflição pela cura maior.", "Ahkeli trades a large heal for an affliction."),
    "Honour Orbala": _entry((27, 23, 16, 27), "Orbala oferece Honra e uma bênção.", "Orbala grants Honour and a boon."),
    "Honour Galai": _entry((29, 28, 17, 30), "A bênção do vento pode remover uma aflição.", "The wind shrine can clear an affliction."),
    "Honour Tabana": _entry((0, 0, 0, 0), "Tabana recupera Honra.", "Tabana restores Honour."),
    "Merchant": _entry((24, 22, 13, 23), "Confira as ofertas de Balbala.", "Check Balbala’s offers."),
    "Bronze Key": _entry((13, 3, 2, 1), "Guarde a chave para um baú de bronze.", "Save the key for a bronze cache."),
    "Silver Key": _entry((26, 5, 3, 2), "Guarde a chave para um baú de prata.", "Save the key for a silver cache."),
    "Gold Key": _entry((45, 8, 4, 3), "Guarde a chave para um baú de ouro.", "Save the key for a gold cache."),
    "Bronze Cache": _entry((3, 0, 0, 0), "Só abra se valer uma chave de bronze.", "Check whether it merits a bronze key."),
    "Silver Cache": _entry((6, 0, 0, 0), "Exige chave de prata. Compare com os baús do chefe.", "Needs a silver key. Compare with boss caches."),
    "Golden Cache": _entry((9, 0, 0, 0), "Exige chave de ouro. Compare com os baús do chefe.", "Needs a gold key. Compare with boss caches."),
}

# Duplicate charges/durations collapse to one name. Wooden Effigy is marked unused.
BOONS = {
    "Restore Honour": _entry((0, 0, 0, 0), "Recupera Honra agora.", "Restore Honour now."),
    "Lustrous Lacquer": _entry((18, 50, 12, 0), "Reforça armadura, evasão e escudo de energia.", "Bolsters armour, evasion and energy shield."),
    "Crystal Shard": _entry((47, 65, 34, 72), "Converte a próxima aflição em uma bênção menor.", "Turns the next affliction into a minor boon.", True),
    "Sacred Mirror": _entry((110, 14, 7, 5), "Duplica as chaves que pegar.", "Doubles future key pickups.", True),
    "Upward Path": _entry((25, 17, 5, 12), "Acumula ganho de água por sala até sua próxima compra.", "Builds water income per room until the next purchase."),
    "Chipped Dice": _entry((24, 26, 13, 27), "Permite renovar a loja. Releia os preços depois.", "Allows a shop reroll. Check the new prices afterwards."),
    "Balbala's Gift": _entry((33, 32, 17, 29), "A próxima compra sai grátis. Confira o novo preço.", "The next purchase is free. Check the updated price."),
    "Black Pearl": _entry((12, 36, 9, 0), "Reduz o dano das armadilhas pela metade.", "Halves damage from traps."),
    "Silver Chalice": _entry((40, 42, 21, 37), "Transforma a próxima bênção menor em uma maior aleatória.", "Converts the next minor boon into a random major one."),
    "Fountain of Youth": _entry((13, 39, 7, 0), "Recupera Honra ao usar altares Maraketh.", "Recover Honour at Maraketh shrines."),
    "Holy Water": _entry((44, 43, 20, 42), "Cada altar Maraketh dá uma bênção menor.", "Each Maraketh shrine adds a minor boon.", True),
    "Orbala Statuette": _entry((20, 60, 13, 0), "Amplia a Honra máxima em 25%.", "Raises maximum Honour by 25%."),
    "Mirror of Fortune": _entry((49, 7, 3, 2), "Duplique a próxima chave. Priorize ouro.", "Double the next key. Aim for gold."),
    "Adrenaline Vial": _entry((18, 52, 12, 0), "Recupera Honra ao entrar no chefe.", "Restores Honour on entering a boss room."),
    "Enchanted Urn": _entry((65, 48, 27, 28), "Amplifica o efeito de relíquias não únicas.", "Enhances non-unique relic effects."),
    "Assassin's Blade": _entry((16, 18, 31, 30), "Gasta cargas para eliminar inimigos comuns e raros ao acertar.", "Spend charges to kill non-boss enemies on hit."),
    "Ornate Dagger": _entry((71, 67, 90, 84), "50% mais dano encurta lutas e chefes.", "50% more damage shortens fights, including bosses."),
    "Sanguine Vial": _entry((67, 65, 83, 82), "Reduz a vida dos monstros em 30%.", "Cuts monster life by 30%."),
    "Viscous Ichor": _entry((34, 57, 32, 79), "Ações mais lentas dos inimigos dão tempo para desviar.", "Slower enemy actions leave more time to dodge."),
    "Lustrous Pearl": _entry((16, 31, 15, 49), "Armadilhas mais lentas facilitam a travessia.", "Slower traps make crossings easier."),
    "All-Seeing Eye": _entry((91, 64, 62, 90), "Revela o mapa para planejar desvios.", "Reveals the map for route planning.", True),
    "Raincaller": _entry((76, 52, 23, 42), "Dobra a água encontrada na tentativa.", "Doubles water collected during the run.", True),
    "Diverted River": _entry((42, 32, 11, 23), "Dobra a água apenas neste andar.", "Doubles water on this floor only."),
    "Moment's Peace": _entry((37, 57, 57, 115), "Protege contra dano até concluir a próxima sala.", "Prevents damage through the next room."),
    "Dekhara's Necklace": _entry((80, 87, 57, 95), "Bloqueia novas aflições menores.", "Blocks new minor afflictions.", True),
    "Sekhema's Cloak": _entry((59, 107, 30, 0), "Uma segunda chance com Honra cheia.", "One revival with full Honour.", True),
    "Orbala's Leathers": _entry((48, 89, 25, 0), "Revive uma vez com menos Honra.", "Grants one revival with reduced Honour.", True),
    "Glowing Orb": _entry((19, 39, 9, 0), "Cura de emergência ao cair abaixo de 20% de vida.", "Emergency recovery below 20% life."),
    "Ahkeli's Guard": _entry((34, 67, 24, 0), "Evita dano em sequência após um golpe.", "Prevents follow-up damage after a hit.", True),
    "Earned Honour": _entry((54, 99, 25, 0), "Recupera Honra a cada sala concluída.", "Recover Honour after each room.", True),
    "Garukhan's Favour": _entry((67, 94, 43, 111), "Anula o dano do primeiro golpe inimigo de cada sala.", "Negates the first damaging enemy hit in each room.", True),
    "Imperial Seal": _entry((49, 74, 73, 104), "Desativa as armadilhas.", "Disables traps.", True),
    "Silver Tongue": _entry((73, 61, 35, 55), "Reduz preços em 50%. Confira a loja de novo.", "Cuts shop prices by 50%. Recheck the shop."),
    "Scrying Crystal": _entry((60, 48, 41, 64), "Revela uma sala a mais para planejar a rota.", "See one room further to plan the route."),
    "Honoured Challenger": _entry((17, 49, 6, 0), "Aumenta a recuperação de Honra.", "Increases Honour recovery."),
    "Reparations": _entry((11, 8, 3, 0), "Gera um pouco de água ao sofrer golpes.", "Returns a little water when hit.", True),
    "Flooding Rivers": _entry((48, 36, 14, 32), "Aumenta em 50% a água encontrada.", "Collect 50% more water."),
    "Hare Foot": _entry((83, 66, 109, 90), "40% de velocidade de movimento ajuda em desvios e cristais.", "40% increased movement speed helps with dodges and crystals."),
    "Fright Mask": _entry((36, 78, 16, 0), "Reduz em 20% o dano dos monstros.", "Reduces monster damage by 20%."),
}


_GOALS = ("farm", "safe", "speed", "nohit", "relics")
_SHRINES = frozenset(k for k in REWARDS if k.startswith("Honour "))
_TRAPS = {"Dark Pit", "Deadly Snare", "Rapid Quicksand"}
_INCOME = {"Reparations", "Upward Path", "Diverted River", "Flooding Rivers", "Raincaller"}
_HEALS = {"Restore Honour", "Honoured Challenger", "Adrenaline Vial", "Fountain of Youth", "Earned Honour"}
_NO_HEAL = {"Branded Balbalakh", "Haemorrhage"}
_NO_BOON = {"Unassuming Brick", "Glass Shard"}
_ALIASES = {
    "Fountain": "Sacred Water Fountain", "Large Fountain": "Large Sacred Water Fountain",
    "Gold Cache": "Golden Cache", "Golden Key": "Gold Key", "Balbala": "Merchant",
    "Restore Honor": "Restore Honour", "Honour Tabina": "Honour Tabana",
    **{k.removesuffix(" Trial"): k for k in ROOMS if k.endswith(" Trial")},
}


def _key(name):
    return " ".join(str(name or "").replace("’", "'").split()).casefold()


_CANONICAL = {_key(name): name for pool in (ROOMS, REWARDS, BOONS, AFFLICTIONS) for name in pool}
_CANONICAL.update({_key(name): value for name, value in _ALIASES.items()})


def _name(raw):
    return _CANONICAL.get(_key(raw), str(raw or "").strip())


def _names(values):
    if isinstance(values, str):
        values = [values]
    return {_name(v) for v in values or () if isinstance(v, str) and v.strip()}


_MAP_AFFLICTIONS = ("Veiled Sight", "Red Smoke", "Golden Smoke", "Purple Smoke",
                    "Black Smoke", "Deceptive Mirror")


def vision(afflictions, relic_effects=None):
    """Only active effects, never a penalty on a prospective room.

    Black Smoke shortens the view. Deceptive Mirror can change the destination.
    Neither hides the immediate choices. Tattered Blindfold affects the minimap.
    """
    bad = _names(afflictions)
    names = [name for name in _MAP_AFFLICTIONS if name in bad]
    relic = any(_key(text) == "rooms are unknown on the trial map" for text in _names(relic_effects))
    if relic:
        names.append("Relic")
    blind = relic or "Veiled Sight" in bad
    room = blind or "Red Smoke" in bad
    reward = blind or "Golden Smoke" in bad
    penalty = blind or "Purple Smoke" in bad
    return dict(names=names, relic=relic, hiddenAll=room and reward and penalty,
                hiddenRoom=room, hiddenReward=reward, hiddenAffliction=penalty,
                shorter="Black Smoke" in bad, randomRoom="Deceptive Mirror" in bad)


def limited_map(v, rows):
    # A missing OCR field is not evidence of a map penalty. A title by
    # itself permits a type-only suggestion without assuming any debuff.
    flags = ("hiddenRoom", "hiddenReward", "hiddenAffliction")
    return any(v.get(k) for k in flags) or any(
        r.get("typeOnly") or r.get("room") == "Unknown Trial" or any(r.get(k) for k in flags)
        for r in rows)


def room_type(row, v):
    name = _name(row.get("room"))
    if (row.get("visible") is False or row.get("hiddenRoom") or v.get("hiddenRoom")
            or name not in ROOMS):
        return ""
    return name


def type_priority(row, v):
    name = room_type(row, v)
    return 1 if not name else 2 if name == "Gauntlet Trial" else 0


def rank_rooms(rows, v, avoid):
    strict = avoid and limited_map(v, rows)
    rows.sort(key=lambda r: (type_priority(r, v) if strict else 0, -r["score"]))


def _amount(value):
    if isinstance(value, str) and value.strip().isascii() and value.strip().isdigit() and len(value.strip()) <= 9:
        value = int(value)
    return value if type(value) is int and value >= 0 else None


class _Run:
    def __init__(self, state):
        self.lang = "en" if state.get("lang") == "en" else "pt"
        self.goal = state.get("goal") if state.get("goal") in _GOALS else "farm"
        self.mode = 0 if self.goal == "relics" else _GOALS.index(self.goal)
        self.avoid_gauntlet = state.get("avoidGauntlet", True)
        self.floor = min(4, max(1, _amount(state.get("floor")) or 1))
        self.water = _amount(state.get("water"))
        hp = state.get("honour")
        if isinstance(hp, str):
            hp = _amount(hp.strip().removesuffix("%"))
        self.hp = round(hp) if type(hp) in (float, int) and 0 <= hp <= 100 else None
        self.boons = _names(state.get("boons"))
        self.bad = _names(state.get("afflictions"))
        self.vision = vision(self.bad, state.get("relicEffects"))
        self.nohit = self.goal == "nohit" or "Ghastly Scythe" in self.bad
        self.urgent = self.hp is not None and self.hp < 40 and not self.nohit
        self.save = (self.goal == "relics" and self.floor < 4 and not self.urgent
                     and "Winter Drought" not in self.bad)
        self.heal = 0 if self.hp is None or self.nohit or self.bad & _NO_HEAL else 100 - self.hp
        if "Suspected Sympathiser" in self.bad:
            self.heal //= 2

    def t(self, pt, en):
        return en if self.lang == "en" else pt

    def reward(self, reward, active):
        t = self.t
        if not reward:
            return 0, ""
        if reward not in REWARDS:
            return 0, t("Confirme a recompensa.", "Check the reward.")
        item = REWARDS[reward]
        score, reason = item["scores"][self.mode], item[self.lang]
        if reward.endswith("Key"):
            if self.goal == "relics":
                score //= 3
            if {"Sacred Mirror", "Mirror of Fortune"} & self.boons:
                score *= 2
                reason = t("Sua bênção duplica a chave.", "Your boon duplicates the key.")
            if self.urgent:
                score //= 2
        elif reward.endswith("Fountain"):
            if "Unquenched Thirst" in active:
                return 0, t("Unquenched Thirst impede ganhar água.", "Unquenched Thirst blocks water gains.")
            if self.boons & {"Raincaller", "Diverted River", "Flooding Rivers"}:
                score += 11
            if "Low Rivers" in active:
                score //= 2
            if self.water is not None and self.water < 100:
                score += 10
        elif reward == "Merchant":
            if self.water is None:
                return 4, t("Confirme o saldo antes de desviar até Balbala.", "Check your water before detouring to Balbala.")
            if self.water == 0 and "Balbala's Gift" not in self.boons:
                return 0, t("Sem água para comprar agora.", "No water to spend right now.")
            if self.urgent and self.heal:
                score += 42
                reason = t("Procure cura em Balbala antes do chefe.", "Look for a heal from Balbala before the boss.")
            elif "Winter Drought" in active:
                score += 25
                reason = t("Gaste antes de perder água ao fechar o andar.", "Spend before the floor drains your water.")
            elif self.floor < 4:
                score -= 6
                reason = t("Balbala também aparece após o chefe deste andar.", "Balbala also appears after this floor’s boss.")
            else:
                score += 12
                reason = t("Último andar. Confira a loja antes de Zarokh.", "Last floor. Check the shop before Zarokh.")
            if active & _NO_BOON and not self.heal:
                return 0, t("Sem bênção aproveitável ou cura necessária.", "No usable boon or needed healing.")
            low_budget = self.water < (100 if "Silver Tongue" in self.boons else 200)
            if (self.goal == "relics" and not self.urgent and not active & (_NO_BOON | {"Orb of Negation"})
                    and "Enchanted Urn" not in self.boons and not low_budget):
                score += 25
                reason = t("Procure Enchanted Urn para reforçar suas relíquias.", "Look for Enchanted Urn to boost relic effects.")
            if "Tradition's Demand" in active or self.water < 70:
                score //= 2
            if low_budget and not self.urgent and "Balbala's Gift" not in self.boons and self.floor < 4:
                score //= 2
                reason = t("Pouca água. Priorize a fonte antes de visitar Balbala.",
                           "Low water. Prioritize a fountain before visiting Balbala.")
        elif reward in _SHRINES:
            if self.water is not None and self.water < 5:
                return 0, t("Junte 5 de água para usar o altar.", "Collect 5 water to use the shrine.")
            heal = 0 if active & _NO_HEAL else self.heal
            if reward == "Honour Ahkeli":
                if not heal or not self.urgent:
                    return 0, t("Pule o altar se a cura não compensar a aflição.", "Skip the shrine unless the heal warrants an affliction.")
                score += heal // 2
            elif reward == "Honour Galai" and active:
                score += 20
            elif reward == "Honour Orbala" and active & _NO_BOON:
                score = 0
            elif reward == "Honour Halani" and "Unquenched Thirst" in active:
                score = 0
            if heal:
                score += round(heal * (1.15 if self.goal == "safe" else .7))
                if self.urgent:
                    score += 18
            elif active & _NO_HEAL:
                reason = t("A recuperação de Honra está bloqueada.", "Honour recovery is blocked.")
            elif reward == "Honour Tabana":
                reason = t("Sem prioridade para cura agora.", "Healing is not a priority now.")
            if "Holy Water" in self.boons and not active & _NO_BOON:
                score += 14
            if "Costly Aid" in active and "Dekhara's Necklace" not in self.boons:
                score = max(0, score - 47)
                reason = t("Costly Aid adiciona uma aflição ao usar o altar.", "Costly Aid adds an affliction when you use the shrine.")
        return score, reason

    def penalty(self, affliction):
        t = self.t
        if not affliction:
            return 0, ""
        if affliction not in AFFLICTIONS:
            return (53 if self.nohit else 34), t("Aflição desconhecida. Prefira uma rota legível.", "Unknown affliction. Prefer a readable route.")
        entry = AFFLICTIONS[affliction]
        if "Dekhara's Necklace" in self.boons and not entry["major"]:
            return 0, t("O colar bloqueia esta aflição menor.", "The necklace blocks this minor affliction.")
        if "Crystal Shard" in self.boons:
            return 0, t("Crystal Shard converte a próxima aflição.", "Crystal Shard converts the next affliction.")
        if "Imperial Seal" in self.boons and affliction in _TRAPS:
            return 0, t("Imperial Seal desativa as armadilhas.", "Imperial Seal disables traps.")
        risk = entry["scores"][3 if self.nohit else self.mode]
        if self.goal == "relics" and affliction in {"Orb of Negation", "Forgotten Traditions"}:
            risk += 75
        if self.floor == 4 and affliction in {"Unquenched Thirst", "Unassuming Brick", "Winter Drought",
                                               "Trade Tariff", "Season of Famine", "Tradition's Demand", "Low Rivers"}:
            risk //= 2
        if self.urgent and affliction in _NO_HEAL | {"Spiked Exit", "Honed Claws", "Deadly Snare"}:
            risk += 34
        if "Myriad Aspersions" in self.bad:
            risk += 35
        return risk, entry[self.lang]

    def room(self, index, row):
        t = self.t
        room, reward, aff = (_name(row.get(k)) for k in ("room", "reward", "affliction"))
        hidden = row.get("visible") is False
        unknown = hidden or self.vision["hiddenAll"]
        if hidden or self.vision["hiddenRoom"] or row.get("hiddenRoom") or room == "Unknown Trial":
            room = ""
        if hidden or self.vision["hiddenReward"] or row.get("hiddenReward"):
            reward = ""
        if hidden or self.vision["hiddenAffliction"] or row.get("hiddenAffliction"):
            aff = "?"
        risk, warning = self.penalty(aff)
        if aff == "?" and (self.vision["hiddenAffliction"] or row.get("hiddenAffliction")):
            warning = t("Aflição oculta no mapa.", "Affliction hidden on the map.")
        elif row.get("typeOnly") and aff in ("", "?") and room:
            warning = t("Só o tipo foi lido.", "Only the type was read.")
        entry = ROOMS.get(room)
        score = entry["scores"][self.mode] if entry else -8
        route = entry[self.lang] if entry else t("Tipo de sala oculto ou incerto.", "Room type hidden or unclear.")
        active = self.bad | ({aff} if risk and aff in AFFLICTIONS else set())
        value, reason = self.reward(reward, active)
        if room == "Gauntlet Trial":
            if "Imperial Seal" in self.boons:
                score = 21
                route = t("Imperial Seal desativa as armadilhas.", "Imperial Seal disables traps.")
            elif _TRAPS & active:
                score -= 34
                route = t("Armadilhas agravadas nesta prova.", "Active trap penalties make this trial riskier.")
        if room == "Escape Trial" and self.floor >= 3:
            score -= 22 if self.nohit else 8
            route = t("Atenção aos disparos entre cristais nos andares finais.", "Watch for projectiles between crystals on later floors.")
        if room == "Escape Trial" and "Hare Foot" in self.boons:
            score += 9
        if "Moment's Peace" in self.boons:
            score = max(score, 4)
        if self.goal == "relics" and room in {"Chalice Trial", "Hourglass Trial"}:
            # Give a small edge to rooms where hunting rares advances the objective.
            score += 6
            route = (t("Siga as trilhas e mate os raros para buscar relíquias.",
                       "Follow the trails and hunt rares for relic drops.") if room == "Chalice Trial" else
                     t("Mate raros para buscar relíquias e encurtar a contagem.",
                       "Hunt rares for relic drops and a shorter timer."))
        if room == "Gauntlet Trial" and self.avoid_gauntlet:
            # With full vision urgent healing can change the choice. The
            # seal disables traps but leaves the levers.
            urgent_shrine = (self.urgent and self.heal and reward in _SHRINES and value > 0
                             and not active & _NO_HEAL and self.water is not None and self.water >= 5)
            if urgent_shrine and not limited_map(self.vision, [row]):
                reason = t("A cura urgente pesa mais que evitar Gauntlet. ",
                           "Urgent healing outweighs avoiding Gauntlet. ") + reason
            elif "Imperial Seal" in self.boons:
                score -= 28
                route = t("Imperial Seal desativa armadilhas, mas as alavancas ainda atrasam.",
                          "Imperial Seal disables traps, but the levers still cost time.")
            else:
                score -= 44
                route = t("Menor prioridade pelas alavancas. ", "Lower priority due to the levers. ") + route
        if self.vision["randomRoom"]:
            value //= 2
            route = t("Deceptive Mirror pode mudar sua rota.", "Deceptive Mirror can divert your route.")
        exits = _amount(row.get("exits"))
        if exits is not None and room not in {"Collapsing Cavern", "Ceremonial Chamber", "Sand Pit", "Outside of Time"}:
            score += {0: -22, 1: -9, 2: 4}.get(exits, 12)
            if exits == 1:
                route += t(" Só uma saída.", " Only one exit.")
            elif exits >= 2:
                route += t(f" {exits} saídas.", f" {exits} exits.")
        if unknown:
            score -= 10
        ranked = dict(row, index=index, score=score + value - risk,
                      reason=" ".join(x for x in (warning, reason, route) if x))
        if not room and (self.vision["hiddenRoom"] or row.get("hiddenRoom") or row.get("room") == "Unknown Trial"):
            ranked.update(room="", hiddenRoom=True)
        if not reward and (self.vision["hiddenReward"] or row.get("hiddenReward")):
            ranked.update(reward="", hiddenReward=True)
        if unknown:
            ranked["visible"] = False
        if aff == "?":
            ranked["affliction"] = "?"
        return ranked

    def usefulness(self, name, amount):
        t = self.t
        entry = BOONS.get(name)
        if not entry:
            return 0, t("Sem avaliação para esta oferta.", "This offer is not evaluated.")
        if name == "Restore Honour":
            if self.bad & _NO_HEAL:
                return 0, t("Uma aflição impede recuperar Honra.", "An affliction blocks Honour recovery.")
            if self.hp is None:
                return 0, t("Informe a Honra antes de comprar cura.", "Check Honour before buying a heal.")
            if not self.heal or amount == 0:
                return 0, t("Esta cura não ajuda agora.", "This heal is not useful right now.")
            reason = t(f"Recupera {amount} de Honra.", f"Restores {amount} Honour.") if amount else entry[self.lang]
            score = self.heal + (68 if self.urgent else 5) + (20 if self.goal == "safe" else 0)
            return score, reason
        if name in self.boons:
            return 0, t("Você já tem esta bênção.", "You already have this boon.")
        if "Unassuming Brick" in self.bad:
            return 0, t("Unassuming Brick bloqueia bênçãos.", "Unassuming Brick blocks boons.")
        if "Glass Shard" in self.bad:
            return 0, t("Glass Shard transformaria a bênção em aflição.", "Glass Shard would convert the boon into an affliction.")
        if name in _INCOME and "Unquenched Thirst" in self.bad:
            return 0, t("Não é possível ganhar água.", "Water gains are blocked.")
        if name in _HEALS and self.bad & _NO_HEAL:
            return 0, t("A recuperação de Honra está bloqueada.", "Honour recovery is blocked.")
        if name in {"Black Pearl", "Lustrous Pearl"} and "Imperial Seal" in self.boons:
            return 0, t("As armadilhas já estão desativadas.", "Traps are already disabled.")
        if name == "Enchanted Urn" and "Orb of Negation" in self.bad:
            return 0, t("Orb of Negation anula esse benefício.", "Orb of Negation cancels this benefit.")
        if name == "Viscous Ichor" and "Fiendish Wings" in self.bad:
            return 0, t("Fiendish Wings limita a desaceleração.", "Fiendish Wings limits slowing.")
        if name == "Scrying Crystal" and "All-Seeing Eye" in self.boons:
            return 0, t("O mapa já está revelado.", "The map is already revealed.")
        if name == "Lustrous Lacquer" and "Corrosive Concoction" in self.bad:
            return 0, t("Suas defesas estão anuladas.", "Those defences are disabled.")
        if "Silver Chalice" in self.boons and not entry["major"]:
            return 33, t("A próxima menor vira uma maior aleatória. Confira o resultado.", "The next minor boon becomes a random major one. Check the result.")
        score, reason = entry["scores"][self.mode], entry[self.lang]
        if self.nohit and not entry["scores"][3]:
            return 0, t("Não evita o primeiro dano.", "Does not prevent the first instance of damage.")
        if name in _INCOME | {"Silver Tongue", "Scrying Crystal", "Holy Water", "All-Seeing Eye"}:
            score = score * (6 - self.floor) // 5
        if self.urgent and name in {"Moment's Peace", "Garukhan's Favour", "Fright Mask", "Sekhema's Cloak"}:
            score += 28
        if self.goal == "relics" and name == "Enchanted Urn":
            score += 48
        if self.goal == "relics" and name == "Hare Foot":
            score += 12
        if name == "Enchanted Urn" and "Forgotten Traditions" in self.bad:
            score //= 2
        if name == "Adrenaline Vial" and self.floor == 4:
            score += 12
        return score, reason

    def offer(self, index, row):
        name, price = _name(row.get("name")), _amount(row.get("price"))
        score, reason = self.usefulness(name, _amount(row.get("amount")))
        if price is None:
            reason = self.t("Preço não confirmado. ", "Price not confirmed. ") + reason
        elif self.water is None:
            reason = self.t("Saldo desconhecido. ", "Unknown balance. ") + reason
        elif score and price > self.water:
            reason = self.t("Água insuficiente. ", "Not enough water. ") + reason
        elif score and price and name == "Restore Honour" and self.hp >= 90:
            score = 0
            reason = self.t(f"Honra em {self.hp}%. Guarde a água em vez de pagar pela cura.",
                            f"Honour is at {self.hp}%. Save the water instead of paying for a heal.")
        elif self.save and score and price >= 8 * score:
            # A farming preference. At 320 water, a minor benefit worth 40
            # points or less loses to saving for a stronger boon next floor.
            score = 0
            reason = self.t("Por esse preço, guarde a água para o próximo andar.",
                            "At this price, save your water for the next floor.")
        return dict(row, index=index, name=name, price=price, score=score, reason=reason, buy=False)

    def water_note(self):
        if "Winter Drought" in self.bad:
            return self.t("Winter Drought zera a água ao concluir o andar.",
                          "Winter Drought drains all water when the floor ends.")
        if self.floor == 4:
            return self.t("Último andar. A água não passa para outra prova.",
                          "Last floor. Water does not carry to a new trial.")
        return self.t("A água restante passa para o próximo andar, salvo Winter Drought.",
                      "Unused water carries to the next floor unless you have Winter Drought.")


def _basket(stock, budget, boons):
    """Multiple-choice knapsack. Pick at most one offer per name, using
    displayed prices only. Equal scores favour less water and earlier rows.
    """
    if budget is None:
        return 0, ()
    groups = {}
    free = "Balbala's Gift" in boons and any(r["price"] == 0 and r["score"] > 0 for r in stock)
    for row in stock:
        price = row["price"]
        if row["score"] > 0 and price is not None and price <= budget:
            name = row["name"]
            # A charged boon modifies only the next purchase. Re-read the
            # merchant before suggesting a second use of the same charge.
            if free:
                if price:
                    continue
                name = "free purchase"
            elif "Silver Chalice" in boons and name != "Restore Honour" and not BOONS[name]["major"]:
                name = "random major boon"
            groups.setdefault(name, []).append(row)
    frontier = {0: (0, ())}
    for choices in groups.values():
        nxt = frontier.copy()
        for cost, (value, indices) in frontier.items():
            for row in choices:
                total = cost + row["price"]
                if total > budget:
                    continue
                score = value + row["score"]
                pick = (*indices, row["index"])
                old = nxt.get(total)
                if old is None or score > old[0] or (score == old[0] and pick < old[1]):
                    nxt[total] = (score, pick)
        # Dominated choices can't improve any later combination.
        best, frontier = -1, {}
        for cost in sorted(nxt):
            if nxt[cost][0] > best:
                best = nxt[cost][0]
                frontier[cost] = nxt[cost]
    cost = max(frontier)
    return cost, frontier[cost][1]


def plan(state, options=None, stock=None):
    """Rank rooms and mark the optimal basket for this price snapshot.

    state: goal, floor (1..4), honour (%), water, boons, afflictions, relicEffects, avoidGauntlet, lang.
    options: room, reward, affliction ('?' unknown, '' none), visible, exits.
    stock: name, price, amount (optional Honour). Indices are zero based.
    Unknown balances never trigger a purchase. Input rows are not mutated.
    """
    state = state if isinstance(state, Mapping) else {}
    run = _Run(state)
    if options is None:
        options = state.get("options")
    if stock is None:
        stock = state.get("stock")
    rooms = [run.room(i, x if isinstance(x, Mapping) else {}) for i, x in enumerate(options or [])]
    rank_rooms(rooms, run.vision, run.avoid_gauntlet)
    offers = [run.offer(i, x if isinstance(x, Mapping) else {}) for i, x in enumerate(stock or [])]
    for gift in offers:
        if gift["name"] == "Balbala's Gift" and gift["price"] and gift["score"]:
            if not any(r["score"] and (r["price"] or 0) > gift["price"] and
                       r["name"] != gift["name"] for r in offers):
                gift.update(score=0, reason=run.t(
                    "Nenhuma compra útil visível custa mais que a bênção.",
                    "No useful visible purchase costs more than the gift."))
    budget = run.water
    if run.save and budget:
        # Set aside the price of one useful offer at this shop's prices.
        # Keep every single affordable purchase within reach.
        reserve = max((r["price"] for r in offers if r["score"] and r["price"] and r["price"] <= budget),
                      default=0)
        budget = max(reserve, budget - reserve)
    cost, picked = _basket(offers, budget, run.boons)
    # Discounts should be checked before further spending. A purchased
    # chalice or reroll should not change a boon still pending in this list.
    priority = {"Silver Tongue": -2, "Balbala's Gift": -1, "Silver Chalice": 1,
                "Chipped Dice": 2, "Upward Path": 3}
    buy = sorted(picked, key=lambda i: (priority.get(offers[i]["name"], 0), -offers[i]["score"], i))
    chosen = {offers[i]["name"] for i in buy}
    for row in offers:
        row["buy"] = row["index"] in buy
        if not row["buy"] and row["score"] and row["price"] is not None and run.water is not None:
            if row["name"] in chosen:
                row["reason"] = run.t("A cesta já inclui outra oferta igual.", "The basket already includes this choice.")
            elif budget < cost + row["price"] <= run.water:
                row["reason"] = run.t("Guarde essa água para o próximo andar.",
                                      "Keep this water for the next floor.")
            elif row["price"] <= run.water:
                row["reason"] = run.t("Outra combinação rende mais para a meta. ", "Another combination fits the goal better. ") + row["reason"]
    return dict(rooms=rooms, vision=run.vision, stock=offers, buy=buy, cost=cost, waterNote=run.water_note() if offers else "",
                remaining=run.water - cost if run.water is not None else None)
