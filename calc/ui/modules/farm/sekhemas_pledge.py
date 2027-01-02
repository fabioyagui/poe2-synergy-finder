"""Kochai exchanges. The two cells of one row are an indivisible deal.

Effects: https://poe2db.tw/us/Trial_of_the_Sekhemas#Pledges
Priorities are local heuristics, not a prediction of the random result.
"""
import re

from .sekhemas_plan import AFFLICTIONS, BOONS, _Run, _NO_HEAL, _NO_BOON

KEY = "Gain a Key when you are Afflicted"
BOSS = "50% less Honour lost in Boss Rooms"
SHOP = "50% less Merchant prices"
CHEST = "Can Open 1 Reward Chest in each Room without using a Key"
PAIRS = {KEY: "10% reduced Honour Restored",
         BOSS: "100% more Honour lost in non-Boss Rooms",
         SHOP: "Monsters do not drop Sacred Water"}
LOSE_BOON = "Lose a random Minor Boon"
LOSE_BAD = "Lose a random Minor Affliction"
RANDOM_BAD = "Gain a random Minor Affliction"
RANDOM_BOON = "Gain a random Minor Boon"
THREE_BAD = "Gain 3 random Minor Afflictions"
_PROTECT = {"Enchanted Urn", "Hare Foot", "Ornate Dagger", "Sanguine Vial", "Silver Tongue"}
_BOONS = BOONS.keys() - {"Restore Honour"}


def _key(text):
    return re.sub(r"[\s'’.,-]", "", text.casefold()).replace("honor", "honour")


_PHRASES = {
    "gain": [*PAIRS, CHEST, LOSE_BAD, RANDOM_BOON, "Gain 3 random Minor Boons",
             "Gain a random Major Boon", *("Gain "+s for s in _BOONS), *("Remove "+s for s in AFFLICTIONS)],
    "cost": [*PAIRS.values(), LOSE_BOON, RANDOM_BAD, THREE_BAD,
             *("Gain "+s for s in AFFLICTIONS), *("Remove "+s for s in _BOONS)]
}
_TABLE = {side: {_key(p): p for p in phrases} for side, phrases in _PHRASES.items()}
_AMOUNTS = {
    "gain": ("Restore {} of your Honour", "Restore {} Honour", "Gain {} Sacred Water"),
    "cost": ("Take {} Physical Damage on opening a Key Chest without using a Key",
             "Take {} Physical Damage", "Lose {} Honour")
}


def canonical(text, side):
    """Never pass through free text or fuzzy-match one effect to another."""
    if not text or side not in _TABLE:
        return ""
    clean = re.sub(r"(?<=\d),(?=\d{3}\b)", "", text.strip())
    key = _key(clean)
    if key.startswith("cain"):
        key = "gain" + key[4:]  # Windows OCR at small client sizes
    key = key.replace("gainthreerandom", "gain3random")
    if key in _TABLE[side]:
        return _TABLE[side][key]
    if re.search(r"\d\s*[-.,+]\s*\d|[-+]\s*\d", clean):
        return ""
    for template in _AMOUNTS[side]:
        m = re.fullmatch(_key(template).replace("{}", "([1-9][0-9]{0,5})"), key)
        if m:
            return template.format(m[1])
    return ""


def _judge(run, gain, cost, effects):
    """Return a preference and one short, localized reason. Zero means pass."""
    t = run.t
    if not gain or not cost:
        return None, t("Confira os dois lados.", "Check both sides.")
    if (gain in PAIRS or cost in PAIRS.values()) and PAIRS.get(gain) != cost:
        return None, t("Par incompatível. Confira a linha.", "Mismatched sides. Check the row.")
    if gain == KEY:
        if run.goal == "farm" and run.hp is not None and run.hp >= 80 and run.floor < 4:
            return 15, t("Só dá chave ao sofrer aflição. Reduz a cura.", "Keys require afflictions. Reduces healing.")
        return 0, t("Só dá chave ao sofrer aflição e reduz a cura em 10%.",
                    "Keys require afflictions and healing drops by 10%.")
    if gain == BOSS:
        return 0, t("Dobra a perda de Honra fora dos chefes.", "Doubles Honour lost outside boss rooms.")
    if gain == SHOP:
        if run.water is None or run.floor == 4 or run.water < 400 or "Silver Tongue" in run.boons:
            return 0, t("Sem água dos monstros nas próximas salas.", "No more water drops from monsters.")
        return 30, t("Você já tem água para aproveitar o desconto.", "You already have water for discounted purchases.")
    if gain == CHEST or (cost.startswith(("Take ", "Lose ")) and cost != LOSE_BOON):
        return 0, t("Evite o custo em dano ou Honra.", "Avoid paying with damage or Honour.")
    if cost == LOSE_BOON:
        held = sorted(run.boons & _PROTECT)
        if held:
            return 0, t(f"Pode perder {held[0]}.", f"You could lose {held[0]}.")
        return 0, t("Não dá para escolher a bênção perdida.", "You cannot choose which boon is lost.")
    if cost in (RANDOM_BAD, THREE_BAD):
        if gain == "Remove Rapid Quicksand":
            return 0, t("Uma aflição aleatória pode ser pior que armadilhas rápidas.",
                        "A random affliction could be worse than faster traps.")
        return 0, t("A aflição aleatória pode prejudicar a run.", "The random affliction could jeopardize the run.")

    risk = 0
    if cost.startswith("Remove "):
        lost = cost[7:]
        if lost in _PROTECT:
            return 0, t(f"Preserve {lost}.", f"Keep {lost}.")
        risk = BOONS[lost]["scores"][run.mode]
        if lost == "Diverted River":
            if not run.urgent:
                return 0, t("Preserve o dobro de água deste andar.", "Keep double water on this floor.")
            risk = 15
    elif cost.startswith("Gain "):
        bad = cost[5:]
        risk, reason = run.penalty(bad)
        if (risk >= 45 or AFFLICTIONS[bad]["major"] or run.nohit or "Myriad Aspersions" in run.bad
                or bad in {"Hungry Fangs", "Orb of Negation", "Forgotten Traditions"}):
            return 0, reason
        if "Crystal Shard" in run.boons or "Dekhara's Necklace" in run.boons:
            # Do not assume a pledge cost is negated by an ordinary boon.
            risk = max(risk, AFFLICTIONS[bad]["scores"][run.mode])
    else:
        return None, t("Confira o custo.", "Check the cost.")

    if gain.startswith("Restore "):
        if run.hp is None:
            return None, t("Confira a Honra atual antes de trocar.", "Check your current Honour first.")
        if run.nohit or run.bad & _NO_HEAL or "Cannot restore Honour" in effects or not run.urgent:
            return 0, t("A cura não compensa o custo agora.", "Healing is not worth this cost now.")
        value, reason = run.usefulness("Restore Honour", int(gain.split()[1]))
    elif gain.startswith("Remove "):
        removed = gain[7:]
        value, _ = run.penalty(removed)
        reason = t(f"Vale remover {removed}.", f"Removing {removed} is worthwhile.")
    elif gain.endswith(" Sacred Water"):
        return 0, t("Guarde a bênção para a próxima sala.", "Keep the boon for the next room.")
    elif gain.startswith("Gain ") and gain[5:] in _BOONS:
        name = gain[5:]
        if run.bad & _NO_BOON or "Cannot have Boons" in effects:
            return 0, t("Uma restrição impede receber a bênção.", "A restriction blocks the boon.")
        if "Silver Chalice" in run.boons and not BOONS[name]["major"]:
            return 0, t("A bênção pode ser trocada por uma aleatória.", "The boon could change into a random one.")
        value, reason = run.usefulness(name, None)
    else:
        return 0, t("Benefício aleatório. Preserve a run.", "Random benefit. Protect the run.")
    if value - risk < 25:
        return 0, t("Ganho pequeno para o custo.", "Small benefit for the cost.")
    return value - risk, reason


def advise(state, reading):
    run = _Run(state)
    t = run.t
    offers, candidates = [], []
    complete = not reading.get("partial") and len(reading.get("offers", [])) == 3
    for index, row in enumerate(reading.get("offers", [])):
        gain, cost = (canonical(row.get(side), side) for side in ("gain", "cost"))
        score, reason = _judge(run, gain, cost, state.get("relicEffects") or [])
        complete &= bool(gain and cost and row.get("index") == index)
        if score:
            candidates.append((score, -index))
        offers.append(dict(index=index, gain=gain, cost=cost, reason=reason,
                           action="check" if score is None else "consider" if score else "skip"))
    pick = None
    if not complete or any(r["action"] == "check" for r in offers):
        hint = t("Confira os dois lados antes de aceitar.", "Check both sides before accepting.")
        for row in offers:
            if row["action"] == "consider":
                row.update(action="check", reason=t("Aguarde a confirmação.", "Wait for confirmation."))
    elif candidates:
        pick = -max(candidates)[1]
        offers[pick]["action"] = "take"
        hint = t(f"Escolha a linha {pick+1} e confira o custo.", f"Select row {pick+1} and verify the cost.")
    else:
        hint = t("Feche no X e siga para o mapa.", "Close with X and return to the map.")
    return dict(offers=offers, pick=pick, complete=complete, partial=not complete, hint=hint,
                panel=reading.get("panel"), cards=reading.get("cards", []))
