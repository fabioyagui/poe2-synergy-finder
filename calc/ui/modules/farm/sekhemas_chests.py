"""English reward plaques. Priorities are a farming preference, not market quotes."""

import re

import cv2
import numpy as np


# Compare uses of the same key by reward first, then quality. The metal in
# "Gold Royal Cache" pays for a jewel. Hoarder's is the coin reward.
_REWARDS = (
    (("Spectrum",), "Joia Grand Spectrum", "Grand Spectrum jewel"),
    (("Time-Lost",), "Joias Time-Lost", "Time-Lost jewels"),
    (("Royal",), "Joias comuns", "Regular jewels"),
    (("Arcanist's",), "Moedas de criação", "Crafting currency"),
    (("Small Relic", "Medium Relic", "Large Relic", "Relic"), "Relíquias", "Relics"),
    (("Mysterious",), "Recompensas variadas", "Mixed rewards"),
    (("Cartographer's",), "Pedras-guia", "Waystones"),
    (("Warrior's", "Mage's", "Ranger's", "Weapon", "Armour", "Jewellery", "Shield",
      "Helmet", "Body Armour", "Gloves", "Boots", "Belt", "Amulet", "Ring", "Quiver",
      "Focus", "Flask", "Charm"), "Equipamento", "Equipment"),
    (("Hoarder's",), "Ouro", "Gold coins"),
)
_METALS = ("Gold", "Silver", "Bronze")
_QUALITY = ("Prime", "Superior", "")


def _clean(text):
    return re.sub("[^a-z0-9]", "", text.lower())


def _labels():
    labels = {}
    for group, (types, pt, en) in enumerate(_REWARDS):
        for reward in types:
            for metal in _METALS:
                if reward == "Spectrum" and metal != "Gold":
                    continue
                for quality, prefix in enumerate(_QUALITY):
                    name = f"{prefix} {metal} {reward} Cache".strip()
                    labels[_clean(name)] = (name, metal.lower(), group, quality, pt, en)
    return labels


_LABELS = _labels()


def rank_chests(chests, hud, lang="pt"):
    """Return a fresh priority list. Each open=True consumes one available key."""
    items = []
    for chest in chests:
        label = _LABELS.get(_clean(chest.get("name", "")))
        if label:
            # Overlapping detections from different pairs of ornamental ends
            # on the same plaque should consume just one key. Preserve nearby
            # but separate names, including identical plaques on other rows.
            p = chest.get("pos")
            if p and any(other == label and row.get("pos") and
                         abs(p[1]-row["pos"][1]) < .009 and abs(p[0]-row["pos"][0]) < .035
                         for other, row in items):
                continue
            items.append((label, chest))
    # One cache can also appear before the boss. Several visible caches or a
    # Spectrum cache identify the final reward room on a four-floor run.
    finished = (hud.get("afterZarokh") is True or any(label[2] == 0 for label, _ in items)
                or (hud.get("floor") == 4 and len(items) > 1))
    used = {}
    rows = []
    english = lang == "en"
    for (name, key, _, quality, pt, en), chest in sorted(items, key=lambda item: item[0][2:4]):
        count = hud.get(key)
        spent = used.get(key, 0)
        reason = en if english else pt
        if quality < 2:
            reason += " · " + _QUALITY[quality]
        if type(count) is not int or count < 0:
            note = "Key count unknown" if english else "Saldo de chaves desconhecido"
        elif count == 0:
            note = "Missing key" if english else "Falta a chave"
        elif count <= spent:
            note = "Prefer higher priority" if english else "Priorize os primeiros"
        elif key == "gold" and not finished and count - spent <= 1:
            note = "Save 1 for Zarokh" if english else "Guarde 1 para Zarokh"
        elif not finished and en in ("Equipment", "Gold coins"):
            note = "Save for better rewards" if english else "Guarde para baús melhores"
        else:
            note = ""
            used[key] = spent + 1
        if note:
            reason += " · " + note
        rows.append(dict(chest, name=name, key=key, reason=reason, open=not note))
    rows.sort(key=lambda row: not row["open"])
    return [dict(row, rank=i) for i, row in enumerate(rows, 1)]


def is_paused(im, ocr):
    """Check the title and first button of the centered English pause menu."""
    if im is None or im.ndim != 3 or im.shape[2] != 3 or min(im.shape[:2]) < 250:
        return False
    h, w = im.shape[:2]
    title = im[round(.187*h):round(.269*h), max(0, round(w/2-.125*h)):round(w/2+.125*h), 2]
    center = title[:, title.shape[1]//4:3*title.shape[1]//4]
    for band in np.array_split(center, 2):
        # Bright letters against a dark menu in both expected rows.
        if ((np.ptp(band, axis=0) > 70) & (band.max(0) > 110)).mean() < .42:
            return False
    paper = cv2.resize(title, (500, 164), interpolation=cv2.INTER_CUBIC)
    paper = 255 - cv2.convertScaleAbs(np.maximum(paper, 70), alpha=1.7, beta=-119)
    rows = [[], []]
    for word, x, y, width, height in ocr(paper):
        rows[int(y + height/2 > 82)].append((x, word))
    names = [_clean("".join(t for _, t in sorted(row))) for row in rows]
    return names == ["gamepaused", "resumegame"]


def _plaques(im):
    """Locate the two dark circular ends of each nameplate before calling OCR."""
    h, w = im.shape[:2]
    ratio = 720 / h
    small = cv2.resize(im, None, fx=ratio, fy=ratio, interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    mask = cv2.morphologyEx(cv2.inRange(gray, 0, 25), cv2.MORPH_OPEN,
                            cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
    _, _, stats, centres = cv2.connectedComponentsWithStats(mask)
    dots = [(x, y, height) for (_, _, width, height, area), (x, y) in
            zip(stats[1:].tolist(), centres[1:].tolist())
            if 8 <= height <= 42 and .77*height < width < 1.33*height
            and .53 < area/(width*height) < .93 and y < 625]
    dots.sort(key=lambda dot: dot[1])
    plaques = []
    for i, (x, y, d) in enumerate(dots):
        for j in range(i+1, len(dots)):
            xx, yy, dd = dots[j]
            if yy - y > .24*d:
                break
            if abs(d-dd) > .21*d or not 8*d < abs(xx-x) < 26*d:
                continue
            left, right = sorted((x, xx))
            mid, size = (y+yy)/2, (d+dd)/2
            strip = small[max(0, round(mid-.72*size)):round(mid+.35*size),
                          round(left+size):round(right-size), 2]
            # Thin bright letters on a dark bar. Avoid OCR on regular game
            # frames, the floor map, ground textures and the bottom HUD.
            if ((strip.max(0) > 92).mean() > .4 and (strip > 92).mean() < .55
                    and np.median(strip) < 80):
                plaques.append((left/ratio, right/ratio, mid/ratio, size/ratio))
                if len(plaques) == 28:
                    return plaques
    return plaques


def read_chests(im, ocr, hud):
    """Read only complete key + reward + Cache labels. Positions and rectangles are normalized."""
    if im is None or im.ndim != 3 or im.shape[2] != 3 or min(im.shape[:2]) < 250:
        return None
    plaques = _plaques(im)
    if not plaques:
        return None
    # Isolate each label and pack all of them into a single Windows OCR pass.
    h, w = im.shape[:2]
    sheet = np.zeros((len(plaques)*76, 960), dtype=np.uint8)
    for i, (left, right, y, d) in enumerate(plaques):
        # On a tight crop the ornamental line below the caption can join
        # letters in the OCR image. Remove it when the text is large enough.
        top, bottom, pad = (.73, .12, .95) if d > h*.029 else (.85, .38, .92)
        text = im[max(0, round(y-top*d)):round(y+bottom*d), round(left+pad*d):round(right-pad*d), 2]
        width = min(920, round(text.shape[1]*50/text.shape[0]))
        sheet[76*i+13:76*i+63, 20:20+width] = cv2.resize(text, (width, 50), interpolation=cv2.INTER_CUBIC)
    paper = 255 - cv2.convertScaleAbs(np.maximum(sheet, 63), alpha=2.3, beta=-145)
    parts = [[] for _ in plaques]
    for text, x, y, width, height in ocr(paper):
        i = (y + height//2)//76
        if 0 <= i < len(parts):
            parts[i].append((x, text))
    chests = []
    for pieces, (left, right, y, d) in zip(parts, plaques):
        label = _LABELS.get(_clean(" ".join(text for _, text in sorted(pieces))))
        if not label:
            continue
        x1, x2 = max(0, left-2*d), min(w, right+2*d)
        y1, y2 = max(0, y-1.85*d), min(h, y+1.85*d)
        pos = [round((left+right)/(2*w), 5), round(y/h, 5)]
        rect = [round(v, 5) for v in (x1/w, y1/h, (x2-x1)/w, (y2-y1)/h)]
        chests.append(dict(name=label[0], pos=pos, rect=rect))
    if chests:
        return dict(kind="chests", hud=dict(hud), chests=rank_chests(chests, hud))
    return None
