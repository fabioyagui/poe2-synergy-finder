"""Read English Sekhemas pop-ups. No game input, screen scraping outside the client or network."""
import re
from difflib import get_close_matches

import cv2
import numpy as np

from .sekhemas_plan import AFFLICTIONS, BOONS, REWARDS, ROOMS
from .sekhemas_shop import quick_shop, read_shop, _digits
from .sekhemas_altar import read_altar
from .sekhemas_effects import read_effects
from .sekhemas_hud import read_hud


def _key(text):
    return re.sub("[^a-z]", "", text.lower())


def _match(text, names, threshold=.82):
    table = {_key(n): n for n in names}
    match = get_close_matches(_key(text), table, n=1, cutoff=threshold)
    return table[match[0]] if match else ""


def _reward(line):
    key = _key(line)
    for word, name in (("merchant", "Merchant"), ("balbala", "Merchant"),
                       ("kochai", "Pledge to Kochai"), ("goldcache", "Golden Cache"),
                       ("goldenkey", "Gold Key"), ("fickle", "Honour Galai"),
                       ("ofthewind", "Honour Galai"), ("burdens", "Honour Ahkeli"),
                       ("greatlyrestore", "Honour Ahkeli"), ("boon", "Honour Orbala"),
                       ("honourandgain", "Honour Halani"), ("restorehonour", "Honour Tabana")):
        if word in key:
            return name
    if "fountain" in key:
        return ("Large " if "large" in key else "") + "Sacred Water Fountain"
    value = re.sub(r"^(awards?|contains?|grants?)\s+(an? |the )?", "", line.lower())
    return _match(value, REWARDS)


def _affliction(line):
    key = _key(line)
    if "unknown" in key or "hidden" in key:
        return "?"
    return _match(re.sub(r"^(?:.*?with|afflictsyou)|onentry$", "", key), AFFLICTIONS, .79) or "?"


def parse(lines, width, height):
    """Match text by its position under each heading, even with several pinned cards."""
    centers = [(text.strip(), (x + w / 2) / width, (y + h / 2) / height, h / height)
               for text, x, y, w, h in lines if .006 <= h / height <= .044]
    result = []
    for title, x, y, size in sorted(centers, key=lambda r: r[1]):
        room = _match(title, ROOMS, .86)
        if not room or not .04 < y < .91:
            continue
        rows = sorted([(yy - y, txt) for txt, xx, yy, _ in centers
                       if abs(x - xx) * width < .052 * height and .024 < yy - y < .17])
        if not rows:
            continue
        boss = not room.endswith(" Trial")
        first = _key(rows[0][1])
        reward = _reward(rows[0][1])
        if not boss and not (reward or first.startswith(("award", "contain", "reward", "afflict", "unknown"))):
            continue
        penalty = next((_affliction(text) for _, text in rows
                        if "afflict" in _key(text) and not _key(text).startswith("award")
                        or "onentry" in _key(text)), "")
        if not penalty and not boss and len(rows) > 1 and rows[1][0] - rows[0][0] < .038:
            # A second, unrecognised line could hide an affliction or wrap a long reward.
            joined = _reward(rows[0][1] + " " + rows[1][1])
            if joined and joined != reward:
                reward = joined
            else:
                penalty = "?"
        if not boss and not reward and not penalty:
            penalty = "?"
        result.append(dict(room=room, reward=reward, affliction=penalty, visible=True,
                           _center=(x, y), _end=y+rows[-1][0]))
    return result


def _links(small, mid, pitch, ys):
    """Scan only the gaps between rooms. A reachable affliction may have a purple rim."""
    # Adjacent columns may differ by half a row. The door is slightly farther away.
    b, g, r = small.astype(np.int16).transpose(2, 0, 1)
    ys = ys[(ys >= 119) & (ys <= 420)]
    starts = mid + (np.arange(-3, 3) - .5) * pitch
    starts[0] -= .12*pitch
    ends = mid + (np.arange(-3, 3) + .5) * pitch
    t = np.linspace(.35, .65, 15)
    x = np.rint(starts[:, None]*(1-t) + ends[:, None]*t).astype(int)
    if x.min() < 0 or x.max() >= small.shape[1]:
        return []
    y = (ys[:, None, None] + np.arange(-2, 3)[None, :, None] * (.393*pitch) * (1-t))
    # Score the length of the gold stripe. Demand contrast with the paper
    # behind it, so dim ochre connections on later columns don't count.
    y = np.rint(y[..., None] + np.arange(-4, 5)).astype(int)
    pixels = y[:, None], x[None, :, None, :, None]
    green = g[pixels]
    yellow = green-b[pixels]
    strong = ((yellow >= 37) & (green > 101) & (r[pixels] >= green)
              & (green > np.minimum(g[y[:, None]-5, pixels[1]], g[y[:, None]+5, pixels[1]]) + 21))
    score = strong.mean(-2).max(-1)
    peak = score.max()
    if peak < .65:
        return []
    # Gold branches leave one common origin. Pick that junction first,
    # then recover the destination for each distinct line direction.
    iy, col, dy = np.where(score >= peak - .28)
    links = [(int(j), int(i+d-2)) for i, j, d in zip(iy, col, dy)]
    c, src = max(links, key=lambda l: (links.count(l), -l[0]))
    return [(c, float(ends[c]), float(ys[i])) for i, j, d in zip(iy, col, dy)
            if j == c and i+d-2 == src]


def board(im):
    """Locate a repeated lattice of circular nodes on the parchment, independent of HUD scale."""
    h, w = im.shape[:2]
    if h < 300 or w < 400:
        return None
    ratio = 540 / h
    small = cv2.resize(im, None, fx=ratio, fy=ratio, interpolation=cv2.INTER_AREA)
    mid = small.shape[1] / 2
    left = max(0, int(mid - 339))
    cut = small[78:442, left:small.shape[1]-left]
    grey = cv2.cvtColor(cut, cv2.COLOR_BGR2GRAY)
    circles = cv2.HoughCircles(cv2.GaussianBlur(grey, (5, 5), 1.3), cv2.HOUGH_GRADIENT,
                               1.15, 32, param1=65, param2=28, minRadius=12, maxRadius=26)
    if circles is None or len(circles[0]) < 7:
        return None
    cs = circles[0, :, :2] + [left, 78]
    # A column contains either an even or an odd number of vertically centred rooms.
    pitches = np.arange(48, 81, .5)
    ix = (cs[None, :, 0] - mid) / pitches[:, None] - .5
    # Cropped screenshots may be off centre by a fraction of a column.
    offsets = np.angle(np.exp(2j*np.pi*ix).mean(1)) / (2*np.pi)
    ix -= offsets[:, None]
    fit = np.abs(ix - np.rint(ix)) * pitches[:, None] < 4
    which = int((fit.sum(1) - np.minimum(abs(ix-np.rint(ix)), .1).sum(1)).argmax())
    pitch = float(pitches[which])
    mid += offsets[which]*pitch
    aligned = cs[fit[which]]
    cols = np.rint((aligned[:, 0]-mid) / pitch - .5).astype(int)
    if len(aligned) < 7 or len(set(cols)) < 4 or len(aligned) < len(cs)*.53:
        return None
    # Refine pitch against the centres actually found. Rim is bright gold only on
    # the current node and immediate choices. Purple and grey are future rooms.
    pitch = float(np.median((aligned[:, 0] - mid) / (cols + .5)))
    gap = .786 * pitch
    ys = aligned[:, 1]
    phase = np.exp(4j * np.pi * ys / gap).mean()
    if abs(phase) < .51:
        return None
    origin = float(np.angle(phase) * gap / (4 * np.pi))
    cols = np.arange(-3, 3)
    ys = np.arange(origin, 455, gap/2)
    links = _links(small, mid, pitch, ys)
    if links:
        return dict(step=pitch/540, column=links[0][0],
                    nodes=[[round(x/small.shape[1],4), round(y/540,4)] for _,x,y in links])
    xs, ys = np.meshgrid(mid + (cols + .5) * pitch, ys[ys > 108])
    angle = np.arange(64) * np.pi / 32
    rr = np.arange(.285, .331, .008)[:, None] * pitch
    xx = np.rint(xs[..., None, None] + np.cos(angle) * rr).astype(int)
    yy = np.rint(ys[..., None, None] + np.sin(angle) * rr).astype(int)
    b, g, r = cv2.split(small)
    pts = (yy, np.clip(xx, 0, len(r[0])-1))
    gold = (r[pts] > 130) & (g[pts] > 94) & (cv2.subtract(r, b)[pts] > 32)
    strength = gold.mean(-1).max(-1)
    inner = gold[..., :2, :].mean((-1, -2))
    bright = (strength > .6) & (strength-inner > .12)
    found = np.where(bright.any(0))[0]
    # If there are two neighbours, the left is the current location.
    chosen = int(found[-1]) if len(found) and found[-1]-found[0] <= 1 else None
    points = [] if chosen is None else [[round(float(x / small.shape[1]), 4), round(float(y / 540), 4)]
              for x, y in zip(xs[:, chosen][bright[:, chosen]], ys[:, chosen][bright[:, chosen]])]
    return dict(step=pitch/540, nodes=points, column=chosen)


def _map_water(im, ocr, step):
    """The newer HUD's blue water gem sits to the left of the three key counts."""
    h, w = im.shape[:2]
    pitch = step*h
    x, y = round(w/2 + pitch), round(.73*h)
    panel = im[y:, x:round(w/2 + 2.1*pitch)]
    if panel.size == 0:
        return None
    b, _, r = cv2.split(panel)
    mask = cv2.inRange(panel, (115,80,0), (255,255,255))
    mask[cv2.subtract(b,r) < 35] = 0
    _, _, stats, centers = cv2.connectedComponentsWithStats(mask)
    cups = [(cx+x, cy+y) for (_,_,sw,sh,_), (cx,cy) in zip(stats[1:], centers[1:])
            if .05*pitch < sw < .21*pitch and .05*pitch < sh < .22*pitch]
    if len(cups) != 1:
        return None
    xx, yy = cups[0]
    digits = im[round(yy-.13*pitch):round(yy+.15*pitch),round(xx+.125*pitch):round(xx+.62*pitch)]
    if not digits.size:
        return None
    words = ocr(cv2.resize(digits, (165,86), interpolation=cv2.INTER_CUBIC))
    return _digits(words[0][0]) if len(words) == 1 else None


def read_map(im, ocr, grid, cursor=None):
    h, w = im.shape[:2]
    k = grid["step"] / .107
    # Raise the legibility of small-caps headers, white/gold and violet text.
    f = min(1500 / (h*k), 2600 / w)
    full = cv2.resize(im, None, fx=f, fy=f, interpolation=cv2.INTER_AREA if f < 1 else cv2.INTER_LINEAR)
    mono = 255 - cv2.convertScaleAbs(np.maximum(full.max(axis=2), 80), alpha=1.6, beta=-127)
    hh, ww = mono.shape
    lines = ocr(mono)
    cards = parse(lines, ww, hh)
    nodes = grid["nodes"]
    rooms, preview = [], []
    for card in cards:
        x, y = card.pop("_center")
        end = card.pop("_end")
        if len(cards) > 1:
            card["pos"] = [round(x, 4), round(max(.04, y-.045), 4)]
        if len(cards) == 1 and card["room"].endswith(" Trial"):
            # A single tooltip sits over (or under) the node. Never send
            # the player to a grey/purple future column when looking ahead.
            step = grid["step"]
            if cursor and abs(cursor[0]-x)*w/h < step*.55 and y-.9*step < cursor[1] < end+step:
                x, yy = cursor
            else:
                yy = end + step * .49
            p = next((p for p in nodes if abs(p[0]-x)*w/h < step*.50 and abs(p[1]-yy) < step*.37), None)
            if p:
                card["pos"] = p
            elif nodes:
                preview.append(card)
                continue
            elif cursor:
                card["pos"] = [round(x, 4), round(yy, 4)]
        rooms.append(card)
    hud = read_hud(im, ocr, grid)
    water = hud.get("water")
    if water is None:
        water = _map_water(im, ocr, grid["step"])
    return dict(kind="rooms", options=rooms, nodes=nodes, column=grid["column"], preview=preview,
                water=water, hud=hud, **read_effects(lines, ww, hh),
                pinned=len(cards)>1, partial=any(r["affliction"] == "?" for r in rooms))


def inspect(im, ocr, cursor=None):
    if quick_shop(im):
        shop = read_shop(im, ocr, list(BOONS))
        if shop:
            return dict(shop, kind="shop", hud=read_hud(im, ocr, kind="shop"))
    grid = board(im)
    if grid:
        return read_map(im, ocr, grid, cursor)
    altar = read_altar(im, ocr, cursor)
    if altar:
        return altar
    hud = read_hud(im, ocr)
    return dict(kind="hud", hud=hud) if hud else None
