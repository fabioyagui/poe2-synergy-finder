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
from .sekhemas_pledge_read import read_pledge


def _key(text):
    return re.sub("[^a-z]", "", text.lower())


def _match(text, names, threshold=.82):
    table = {_key(n): n for n in names}
    match = get_close_matches(_key(text), table, n=1, cutoff=threshold)
    return table[match[0]] if match else ""


_REWARD_NAMES = {_key(name): name for name in REWARDS}
_REWARD_NAMES.update({"goldcache": "Golden Cache", "goldenkey": "Gold Key",
                      "balbala": "Merchant", "fountain": "Sacred Water Fountain",
                      "largefountain": "Large Sacred Water Fountain", "honourtabina": "Honour Tabana"})
_SHRINES = ("Halani", "Ahkeli", "Orbala", "Galai", "Tabana")


def _reward(line, exact=False):
    # English client reward text. The instruction to spend a key is part of
    # the cache reward. The affliction at Ahkeli is a shrine cost, not on entry.
    key = _key(line).replace("honor", "honour")
    value = re.sub(r"^(?:awards?|contains?|grants?|rewards?)(?:an?|the)?", "", key)
    value = re.sub(r"requiresa?(?:bronze|silver|gold(?:en)?)keytoopen$", "", value)
    if value in _REWARD_NAMES:
        return _REWARD_NAMES[value]
    for name in _SHRINES:
        if re.fullmatch(r"(?:honour|shrine(?:to|of)?)?" + name.lower() + r"(?:sshrine)?", value):
            return "Honour " + name
    if re.fullmatch(r"pledge(?:whichcanbeacceptedtochangethetrialsparameters)?", value):
        return "Pledge to Kochai"
    if value.startswith("shrine"):
        for suffix, name in (("burdensyouwithanaffliction", "Ahkeli"), ("grantsyouaboon", "Orbala"),
                             ("ofthewind", "Galai"), ("andgainsacredwater", "Halani"),
                             ("torestorehonour", "Tabana")):
            if value.endswith(suffix):
                return "Honour " + name
    if exact:
        return ""
    if "merchant" in value or "balbala" in value:
        return "Merchant"
    if "kochai" in value or "pledge" in value:
        return "Pledge to Kochai"
    if "fountain" in value:
        return ("Large " if "large" in value else "") + "Sacred Water Fountain"
    return _match(value, REWARDS)


def _reward_span(rows):
    # Only consume extra lines if the whole phrase is recognized. A loose
    # match could swallow an unreadable penalty below an otherwise clear key.
    if _key(rows[0][1]).startswith("afflict"):
        return "", 0
    for size in range(min(4, len(rows)), 0, -1):
        group = rows[:size]
        if size > 1 and any(not _key(t) for _, t in group):
            continue
        name = _reward(" ".join(text for _, text in group), exact=True)
        if name:
            return name, size
    return _reward(rows[0][1]), 1


def _affliction(line):
    key = _key(line)
    if "unknown" in key or "hidden" in key:
        return "?"
    return _match(re.sub(r"^(?:.*?with|afflictsyou)|onentry$", "", key), AFFLICTIONS, .89) or "?"


def _penalty(rows):
    for i, (_, text) in enumerate(rows):
        key = _key(text)
        if "afflict" in key or "onentry" in key:
            # The name and even "on Entry" may be wrapped. Do not guess a
            # penalty from its description when the explicit name is unknown.
            line = text
            for _, more in rows[i+1:i+4]:
                if "onentry" in _key(line) or _affliction(line) != "?":
                    break
                line += " " + more
            return _affliction(line)
    for _, text in rows:
        if "lesssacredwaterfound" in _key(text) and "50" in text:
            return "Low Rivers"
        name = _match(text, AFFLICTIONS, .92)
        if name:
            return name
    return "?" if rows else ""


def _text_rows(lines, width, height):
    # Pinned cards can be only 1.4% of a screen height apart. Join adjacent
    # OCR fragments within a line, never complete descriptions side by side.
    groups = []
    for text, x, y, w, h in sorted(lines, key=lambda row: row[2]+row[4]/2):
        if not .006 <= h / height <= .044:
            continue
        mid = y + h/2
        if not groups or mid - groups[-1][0] > .4*h:
            groups.append((mid, []))
        groups[-1][1].append((x, x+w, text.strip()))
    for mid, parts in groups:
        merged = []
        for x, right, text in sorted(parts):
            if (merged and 0 <= x-merged[-1][1] < .012*height
                    and not _key(text).startswith(("afflicts", "awards", "contains"))):
                x, _, prev = merged.pop()
                text = prev + " " + text
            merged.append((x, right, text))
        for x, right, text in merged:
            yield text, (x+right)/(2*width), mid/height, (right-x)/(2*width)


def parse(lines, width, height, allow_title=False):
    """Match text by its position under each heading, even with several pinned cards."""
    centers = list(_text_rows(lines, width, height))
    result = []
    for title, x, y, _ in sorted(centers, key=lambda r: r[1]):
        room = _match(title, ROOMS, .86)
        if not room and _key(title) in ("unknownroom", "unknowntrial", "hiddentrial"):
            room = "Unknown Trial"
        if not room or not .04 < y < .91:
            continue
        rows = sorted([(yy - y, txt) for txt, xx, yy, _ in centers
                       if abs(x - xx) * width < .075 * height and .024 < yy - y < .17])
        boss = not room.endswith(" Trial")
        if not rows:
            # The caller must bind an isolated title to the hovered exit.
            if allow_title and not boss and (_key(title) == _key(room) or room == "Unknown Trial"):
                result.append(dict(room=room, reward="", affliction="?", typeOnly=True,
                                   hiddenRoom=room == "Unknown Trial", visible=True,
                                   _center=(x, y), _end=y, _box=[x-.14*height/width, y-.034, .28*height/width, .068]))
            continue
        first = _key(rows[0][1])
        reward, count = _reward_span(rows)
        if not boss and not (reward or first.startswith(("award", "contain", "reward", "afflict", "unknown", "hidden"))):
            continue
        penalty = "" if boss else _penalty(rows[count:])
        flags = {}
        if room == "Unknown Trial":
            flags["hiddenRoom"] = True
        for _, txt in rows:
            key = _key(txt)
            if "unknown" in key or "hidden" in key:
                if "reward" in key:
                    flags["hiddenReward"] = True
                    reward = ""
                if "affliction" in key:
                    flags["hiddenAffliction"] = True
                    penalty = "?"
        if not boss and not reward and not penalty:
            penalty = "?"
        if not boss and not reward and (_key(title) == _key(room) or room == "Unknown Trial"):
            # Golden Smoke can leave the title and a penalty but no reward.
            # This is useful for avoiding Gauntlet, never a full scan.
            flags["typeOnly"] = True
        end = y + rows[-1][0]
        half = max([.142 * height/width] + [span + .019 * height/width
                   for _, xx, yy, span in centers if abs(xx-x)*width < .075 * height and y-.02 <= yy <= end+.01])
        result.append(dict(room=room, reward=reward, affliction=penalty, visible=True, **flags,
                           _center=(x, y), _end=end, _box=[x-half, y-.034, half*2, end-y+.058]))
    return result


def _gold_rim(samples):
    """Fraction of angles with a bright, thin, gold ring around a dark inset."""
    b, g, r = np.moveaxis(samples, -1, 0)
    bright = (g > 86) & (r > 110) & (g-b >= 19) & (r-g >= 10)
    rim = g[..., 8:15, :]
    ring = bright[..., 8:15, :] & (rim > g[..., :6, :].mean(-2, keepdims=True)+18)
    ring &= rim > g[..., 15:, :].mean(-2, keepdims=True)+7
    return ring.any(-2).mean(-1)


def _links(small, centers, ys, gold, marked):
    """Follow bright branches from one origin. A choice can have a purple rim."""
    b, g, r = small.astype(np.int16).transpose(2, 0, 1)
    starts, ends = centers[:-1], centers[1:]
    t = np.linspace(.35, .65, 15)
    x = np.rint(starts[:, None]*(1-t) + ends[:, None]*t).astype(int)
    y = ys[:, None, None] + np.arange(-4, 5)[None, :, None] * (ys[1]-ys[0]) * (1-t)
    y = np.rint(y[..., None] + np.arange(-4, 5)).astype(int)
    y = np.clip(y, 5, len(small)-6)
    pixels = y[:, None], np.clip(x[None, :, None, :, None], 0, small.shape[1]-1)
    green = g[pixels]
    yellow = green-b[pixels]
    strong = ((yellow >= 37) & (green > 101) & (r[pixels] >= green)
              & (green > np.minimum(g[y[:, None]-5, pixels[1]], g[y[:, None]+5, pixels[1]]) + 21))
    score = strong.mean(-2).max(-1)
    # Only count paths to marked rooms. A gold title, text on a tooltip and
    # dim ochre lines beyond the current junction are not connections.
    paths = {}
    for i, col, direction in zip(*np.where((score >= .53) & marked[:, 1:, None])):
        src = i + direction - 4
        if not 0 <= src < len(ys):
            continue
        paths.setdefault((col+1, src), {})[i] = score[i, col, direction]
    source = None
    groups = np.flatnonzero(gold.any(0))
    if len(groups) == 2 and groups[1] == groups[0] + 1:
        # Only the left room has been visited. Its outgoing line or the
        # destination's rim can be hidden by the tooltip independently.
        col = groups[1]
        choices = set(np.flatnonzero(gold[:, col]))
        for src in np.flatnonzero(gold[:, col-1]):
            choices.update(paths.get((col, src), {}))
    elif paths:
        def confidence(key):
            col, src = key
            origin = col == 1 or gold[src, col - 1]
            return origin, sum(paths[key].values())

        col, src = max(paths, key=confidence)
        choices = set(paths[col, src])
        choices.update(np.flatnonzero(gold[:, col]))
        if sum(c == col for c, _ in paths) == 1:
            source = (centers[col-1], ys[src])
    elif len(groups) == 1 and gold[:, groups[0]].sum() > 1:
        col = groups[0]
        choices = set(np.flatnonzero(gold[:, col]))
    else:
        # A single bright rim without an incoming path may be the current room.
        return [], None
    return [(int(col), float(centers[col]), float(ys[i])) for i in sorted(choices)], source


def _has_reward(patch):
    """A blank disk behind an edge of the tooltip is not a revealed icon."""
    light = patch.max(axis=2)
    if light.std() < 11:
        return False
    # The thin silver key is dim and narrow, but extends vertically across
    # the centre. A bright edge or sliver of a title can have high contrast
    # while lighting up just one side or a few rows of the disk.
    bright = light >= 56
    if bright.mean() < .04 or bright.any(axis=1).mean() < .24:
        return False
    y, x = np.nonzero(bright)
    return (abs((y.mean()+.5)/light.shape[0]-.5) < .23
            and abs((x.mean()+.5)/light.shape[1]-.5) < .23)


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
    offsets = np.angle(np.exp(2j*np.pi*ix).mean(1)) / (2*np.pi)
    ix -= offsets[:, None]
    fit = np.abs(ix - np.rint(ix)) * pitches[:, None] < 4
    which = int((fit.sum(1) - np.minimum(abs(ix-np.rint(ix)), .1).sum(1)).argmax())
    aligned = cs[fit[which]]
    cols = np.rint(ix[which, fit[which]]).astype(int)
    if len(aligned) < 7 or len(set(cols)) < 4 or len(aligned) < len(cs)*.53:
        return None

    # A cropped game window can shift the centre by whole columns. Align
    # the six regular columns, excluding isolated end diamonds and HUD icons.
    repeated = np.array([c for c in np.unique(cols) if (cols == c).sum() >= 2])
    shift = min(range(-4, 5), key=lambda n: (-(abs(repeated+.5-n) < 3).sum(), abs(n)))
    cols -= shift
    keep = (cols >= -3) & (cols < 3)
    aligned, cols = aligned[keep], cols[keep]
    if len(aligned) < 7 or len(set(cols)) < 4:
        return None
    pitch, mid = np.polyfit(cols + .5, aligned[:, 0], 1)
    # Fit the half-row phase and spacing to the actual centres. A fixed top
    # margin can cut the highest reachable room off a cropped screenshot.
    gap = .393 * pitch
    yy = aligned[:, 1]
    phase = np.exp(2j * np.pi * yy / gap).mean()
    if abs(phase) < .51:
        return None
    rows = np.rint(yy/gap - np.angle(phase)/(2*np.pi))
    if len(set(rows)) < 3:
        return None
    spacing, origin = np.polyfit(rows, yy, 1)
    if abs(spacing-gap) > .05*gap:
        return None
    ys = origin + np.arange(rows.min()-2, rows.max()+3) * spacing
    ys = ys[(ys > .4*pitch) & (ys < len(small)-.4*pitch)]
    if len(ys) < 2:
        return None
    # The thin ring is brighter than both the dark inset and the parchment.
    # Search a range of radii separately at each angle to tolerate rounding.
    # The entrance at the left of the six regular columns can itself be a
    # column of playable rooms. Keep it at index 0 internally, -1 in the UI.
    centers = mid + np.r_[-3.58, np.arange(-3, 3)+.5] * pitch
    xs, grid_y = np.meshgrid(centers, ys)
    angle = np.arange(64) * np.pi / 32
    rr = np.arange(.20, .39, .01)[:, None] * pitch
    xx = np.rint(xs[..., None, None] + np.cos(angle) * rr).astype(int)
    yy = np.rint(grid_y[..., None, None] + np.sin(angle) * rr).astype(int)
    samples = small[yy, np.clip(xx, 0, small.shape[1]-1)].astype(np.int16)
    b, g, r = samples.transpose(4, 0, 1, 2, 3)
    gold = _gold_rim(samples)
    purple = ((b > 63) & (b-g > 28) & (b-r >= 7)).any(2).mean(-1)
    # On the second floor the entrance has its own vertical spacing. The
    # completed room can be between two half-rows of the rest of the map.
    # Keep the precise height for the diary, snapping only for path matching.
    entrance = centers[0]
    entrance_y = None
    if .40*pitch < entrance < small.shape[1]-.40*pitch and (gold[:, 1] > .45).any():
        scan = np.arange(round(ys[0]), round(ys[-1])+1)
        ix = np.rint(entrance + np.cos(angle)*rr).astype(int)
        iy = np.rint(scan[:, None, None] + np.sin(angle)*rr).astype(int)
        score = _gold_rim(small[iy, ix].astype(np.int16))
        strong = scan[score > .64]
        if len(strong) and strong[-1]-strong[0] < .35*pitch:
            entrance_y = strong.mean()
            gold[:, 0] = 0
            gold[np.argmin(abs(ys-entrance_y)), 0] = score.max()
    # A partially covered arc requires a visible incoming stripe.
    links, source = _links(small, centers, ys, gold > .64, (gold > .45) | (purple > .45))
    if not links and not (gold > .64).any():
        # The entrance can have no bright paths at the start of a new floor.
        # Its rooms can be a full pitch apart, off the regular half-row grid.
        # Find the centers of strong violet arcs independently along this axis.
        peaks = []
        if .40*pitch < entrance < small.shape[1]-.40*pitch and purple[:, 0].max() > .24:
            scan = np.arange(round(ys[0]), round(ys[-1])+1)
            ix = np.rint(entrance + np.cos(angle)*rr).astype(int)
            iy = np.rint(scan[:, None, None] + np.sin(angle)*rr).astype(int)
            b, g, r = small[iy, ix].astype(np.int16).transpose(3, 0, 1, 2)
            strength = ((b > 63) & (b-g > 28) & (b-r >= 7)).any(1).mean(-1)
            strong = scan[strength > .70]
            for run in np.split(strong, np.flatnonzero(np.diff(strong) > 1)+1):
                if 2 <= len(run) < .45*pitch:
                    peaks.append(run.mean())
            # A tooltip may cover part of one of the three entrance rings.
            # Require two strong anchors and an arc at the missing position.
            if len(peaks) == 2:
                a, b = peaks
                if .90*pitch < b-a < 1.10*pitch:
                    expected = [a-pitch, b+pitch]
                elif 1.80*pitch < b-a < 2.20*pitch:
                    expected = [(a+b)/2]
                else:
                    expected = []
                for y in expected:
                    arc = scan[(abs(scan-y) < .12*pitch) & (strength > .38)]
                    if len(arc) > .09*pitch:
                        peaks = sorted([*peaks, arc.mean()])
                        break
        gaps = np.diff(peaks)
        if len(peaks) >= 2 and np.all((gaps > .69*pitch) & (gaps < 1.15*pitch)):
            links = [(0, entrance, y) for y in peaks]
        elif not peaks:
            first = np.flatnonzero(purple[:, 1] > .70)
            if len(first) >= 2 and (np.diff(first) % 2 == 0).all():
                links = [(1, centers[1], ys[i]) for i in first]
    geometry = dict(step=float(pitch/540), center=round(float(mid / small.shape[1]), 5))
    if not links:
        return dict(**geometry, column=None, origin=None, nodes=[], future=[], edges=[])

    def point(x, y):
        return [round(float(x / small.shape[1]), 4), round(float(y / 540), 4)]

    def connected(x0, y0, x1, y1):
        # Future branches are dark ochre. Across the gap look for a continuous
        # yellow line with dark edging, compared with the paper on either side.
        dx, dy = x1-x0, y1-y0
        t = np.linspace(.34, .66, 25)[:, None]
        normal = np.array([-5, -4, -2, -1, 0, 1, 2, 4, 5]) / np.hypot(dx, dy)
        ix = np.rint(x0 + dx*t - dy*normal).astype(int)
        iy = np.rint(y0 + dy*t + dx*normal).astype(int)
        line = small[iy, ix].astype(np.int16)
        flank = line[:, [0, 1, 7, 8]].mean(1)
        yellow = (line[:, 3:6, 1] - line[:, 3:6, 0]).max(1)
        ink = flank[:, 0] - line[:, 2:7, 0].min(1)
        stripe = (yellow >= 13) & (yellow > flank[:, 1] - flank[:, 0] + 3)
        return stripe.mean() > .55 and (ink > 12).mean() > .46

    # Only expand from known choices. A violet rim alone could be on a
    # disconnected branch. Empty black disks show no reward, even when linked.
    current_col = links[0][0] - 1
    current = np.flatnonzero(gold[:, current_col] > .64) if current_col >= 0 else []
    if len(current) == 1:
        source = (centers[current_col], entrance_y if current_col == 0 and entrance_y is not None else ys[current[0]])
    location = point(*source) if source is not None else None
    result = dict(**geometry, column=links[0][0]-1, origin=location,
                  nodes=[point(x, y) for _, x, y in links], future=[], edges=[])
    if len(links) == 1 and len(current) == 1:
        # A partial arc may belong to another choice behind a tooltip.
        # Only a complete rim with no other candidate can stand on its own.
        col, _, dest = links[0]
        rivals = (abs(ys-dest) > .55*pitch) & (abs(ys-source[1]) < 4.5*spacing)
        if (gold[np.argmin(abs(ys-dest)), col] > .78 and not
                ((gold[rivals, col] > .28) | (purple[rivals, col] > .38)).any()):
            result["survey"] = True
    previous = [(x, y) for _, x, y in links]
    for col in range(links[0][0]+1, len(centers)):
        if not previous:
            break
        following = []
        x = xs[0, col]
        if not .3*pitch < x < small.shape[1] - .3*pitch:
            break
        for i, y in enumerate(ys):
            if purple[i, col] < .66:
                if not (np.hypot(aligned[:, 0]-x, aligned[:, 1]-y) < .09*pitch).any():
                    continue
                d = .145 * pitch
                if not _has_reward(small[round(y-d):round(y+d), round(x-d):round(x+d)]):
                    continue
            sources = [point(a, b) for a, b in previous if abs(b-y) <= 4.1*spacing and connected(a, b, x, y)]
            if sources:
                dest = point(x, y)
                result["future"].append(dest)
                result["edges"].extend([src, dest] for src in sources)
                following.append((x, y))
        previous = following
    return result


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
    nodes, step = grid["nodes"], grid["step"]
    cards = parse(lines, ww, hh, allow_title=bool(cursor and nodes))
    for card in cards:
        if not card.get("typeOnly") or card["_end"] != card["_center"][1]:
            continue
        cx, cy = card["_center"]
        card["pos"] = next((p for p in nodes + grid.get("future", []) if abs(p[0]-cx)*w/h < .34*step
                            and .23*step < abs(p[1]-cy) < 1.6*step
                            and np.hypot((cursor[0]-p[0])*w/h, cursor[1]-p[1]) < .36*step), None)
    cards = [c for c in cards if "pos" not in c or (c["pos"] and len(cards) == 1)]
    rooms, preview, boxes = [], [], []
    for card in cards:
        x, y = card.pop("_center")
        end = card.pop("_end")
        boxes.append([round(v, 4) for v in card.pop("_box")])
        if card.get("pos"):
            (rooms if card["pos"] in nodes else preview).append(card)
            continue
        if len(cards) > 1:
            card["pos"] = [round(x, 4), round(max(.04, y-.045), 4)]
        if len(cards) == 1 and card["room"].endswith(" Trial"):
            # A single tooltip sits over (or under) the node. Never send
            # the player to a grey/purple future column when looking ahead.
            # A pointer can be near the edge of a ring. Only use it to
            # disambiguate a tooltip placed below its room. Never draw at it.
            if nodes and (nodes[0][0]-x)*w/h > step*.5:
                # A tooltip for a completed room is not a new exit or a
                # lookahead candidate. Still mask its rectangle on the map.
                continue
            yy = end + step * .47
            if cursor and abs(cursor[0]-x)*w/h < step*.48 and y-1.1*step < cursor[1] < y-.18*step:
                yy = y - step * .61
            p = next((p for p in nodes if abs(p[0]-x)*w/h < step*.32 and abs(p[1]-yy) < step*.35), None)
            if p:
                card["pos"] = p
            else:
                card["pos"] = [round(x, 4), round(yy, 4)]
                preview.append(card)
                continue
        rooms.append(card)
    if boxes and grid.get("future"):
        # Never add a branch from text drawn across a hidden room. Old
        # confirmed connections are retained by the map accumulator. A
        # downstream node still counts if another unobscured path reaches it.
        dx, dy = .14*step*h/w, .14*step
        visible = {tuple(p) for p in nodes}
        edges = []
        for a, b in grid["edges"]:  # board() expands left to right
            if tuple(a) not in visible or any(
                    x-dx <= b[0] <= x+width+dx and y-dy <= b[1] <= y+height+dy
                    for x, y, width, height in boxes):
                continue
            visible.add(tuple(b))
            edges.append([a, b])
        grid = dict(grid, edges=edges, future=[p for p in grid["future"] if tuple(p) in visible])
    hud = read_hud(im, ocr, grid)
    if grid.get("survey"):
        # A card above the current exit can cover a second exit. Keep a
        # clean survey only if the popup misses the whole decision area.
        left, top = grid["origin"]
        right = nodes[0][0] + .4*step*h/w
        if any(x < right and x+width > left and abs(y+height/2-top) < 2*step + height/2
               for x, y, width, height in boxes):
            grid = dict(grid, survey=False)
    water = hud.get("water")
    if water is None:
        water = _map_water(im, ocr, grid["step"])
    return dict(kind="rooms", options=rooms, **grid, preview=preview,
                cards=boxes, cursor=cursor, aspect=w/h,
                water=water, hud=hud, **read_effects(lines, ww, hh),
                pinned=len(cards)>1, partial=any(r["affliction"] == "?" for r in rooms))


def inspect(im, ocr, cursor=None):
    pledge = read_pledge(im, ocr)
    if pledge:
        return pledge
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
    from .sekhemas_chests import read_chests, is_paused
    chests = read_chests(im, ocr, hud or {})
    if chests:
        chests["paused"] = is_paused(im, ocr)
        return chests
    return dict(kind="hud", hud=hud) if hud else None
