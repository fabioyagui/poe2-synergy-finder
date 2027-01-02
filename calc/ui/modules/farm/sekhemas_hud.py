"""Read only the visible Trial HUD. No capture, input or remembered values."""

import re
from collections import Counter

import cv2
import numpy as np

from .sekhemas_shop import _digits


def _lines(pictures, ocr):
    """Pack separate strips into one OCR call, keeping split words on their own line."""
    width = max(pic.shape[1] for pic in pictures)
    sheet = np.zeros((112 * len(pictures), width + 64), np.uint8)
    rows = [[] for _ in pictures]
    for i, pic in enumerate(pictures):
        top = 112*i + (112 - len(pic))//2
        sheet[top:top+len(pic), 32:32+pic.shape[1]] = pic
    for text, x, y, w, h in ocr(sheet):
        i = (y + h//2)//112
        if 0 <= i < len(rows):
            rows[i].append((x, text))
    return [''.join(t for _, t in sorted(row)).replace(' ', '').lower() for row in rows]


def _consensus(values):
    counts = Counter(values)
    if counts:
        value, votes = counts.most_common(1)[0]
        if votes * 2 > sum(counts.values()):
            return value
    return None


def _honour(lines, same_strip=False):
    # A wide rendering can recover the slash but lose the label. Require
    # "Honour" on one of the renderings of these very same pixels.
    if not any(re.match(r'honou?r(?![a-z])', line) for line in lines):
        return {}
    pairs = []
    label = r'honou?r[:;.]?'
    if same_strip:
        label = f'(?:{label})?'
    for line in lines:
        match = re.fullmatch(label + r'([0-9.,]+)/([0-9.,]+)', line)
        if match:
            current, maximum = map(_digits, match.groups())
            if maximum and current is not None and current <= maximum:
                pairs.append((current, maximum))
    pair = _consensus(pairs)
    return dict(current=pair[0], maximum=pair[1]) if pair else {}


def _cup(im, p, on_map, center=.5):
    h, w = im.shape[:2]
    left, right, top = (1, 2.1, .73) if on_map else (-1.36, -.69, .78)
    x, y = max(0, round(w*center + left*p)), round(top*h)
    panel = im[y:, x:round(w*center + right*p)]
    if not panel.size:
        return None
    b, _, r = cv2.split(panel)
    mask = cv2.inRange(panel, (115, 80, 0), (255, 255, 255))
    mask[cv2.subtract(b, r) < 35] = 0
    _, _, stats, centers = cv2.connectedComponentsWithStats(mask)
    cups = [(cx+x, cy+y) for (_, _, sw, sh, area), (cx, cy) in zip(stats[1:], centers[1:])
            if .05*p < sw < .21*p and .05*p < sh < .22*p and area > .003*p*p]
    return cups[0] if len(cups) == 1 else None


def _resize(pic, size):
    return cv2.resize(pic, size, interpolation=cv2.INTER_CUBIC)


def _separate_slash(bar, ocr):
    # At native resolution Windows sometimes discards the whole fraction
    # when the slash touches a digit. Isolate that tall, narrow stroke and
    # add space on both sides. The second read still needs a literal slash.
    h, w = bar.shape
    stats = cv2.connectedComponentsWithStats((bar > 135).astype(np.uint8))[2][1:]
    strokes = [(x, width) for x, _, width, height, _ in stats.tolist()
               if .52*w < x < .74*w and height > .59*h and width < .42*height]
    if len(strokes) != 1:
        return {}
    x, width = strokes[0]
    pad = np.zeros((h, width), np.uint8)
    spaced = np.hstack([bar[:, :x], pad, bar[:, x:x+width], pad, bar[:, x+width:]])
    return _honour(_lines([_resize(spaced, (size, 64)) for size in (620, 740, 960)], ocr))


def _keys(im, ocr, x, y, p):
    # Windows often ignores isolated digits. Join the three tight crops into
    # one number, then split only if each field can be assigned unambiguously.
    parts = []
    for i in range(3):
        center = x + (1.01 + .515*i)*p
        field = im[round(y-.04*p):round(y+.14*p), round(center-.13*p):round(center+.13*p), 1]
        if not field.size:
            return {}
        cols = np.flatnonzero(field.max(0) > 75)
        if not len(cols) or cols[0] == 0 or cols[-1] == field.shape[1]-1:
            return {}
        parts.append(field[:, cols[0]-1:cols[-1]+2])
    row = np.hstack(parts)
    w = round(68*row.shape[1]/len(row))
    widths = [part.shape[1] for part in parts]
    lengths = [2 if width - 2 > .09*p else 1 for width in widths]
    strings = _lines([_resize(row, (w, 68)), _resize(row, (round(1.2*w), 68))], ocr)
    candidates = {s for line in strings if re.fullmatch('[0-9]+', s := line.replace('o', '0'))
                  and len(s) == sum(lengths)}
    if len(candidates) != 1:
        return {}
    digits = candidates.pop()
    result = {}
    for key, count in zip(('bronze', 'silver', 'gold'), lengths):
        result[key], digits = int(digits[:count]), digits[count:]
    return result


def _counters(im, ocr, cup, p, on_map):
    x, y = cup
    result = _keys(im, ocr, x, y, p)
    water = im[round(y-.13*p):round(y+.15*p), round(x+.125*p):round(x+.62*p)]
    if not water.size:
        return result
    if on_map:
        words = ocr(_resize(water, (165, 86)))
        amount = _digits(words[0][0]) if len(words) == 1 else None
    else:
        # The number in parentheses is the change on room completion.
        tight = im[round(y-.04*p):round(y+.14*p), round(x+.113*p):round(x+.62*p), 1]
        strips = [_resize(water[:, :, 1], (w, 86)) for w in (165, 210, 250)]
        values = []
        for pictures in (strips, strips + [_resize(tight, (245, 86))],
                         [_resize(tight, (w, 86)) for w in (180, 210, 250)]):
            for line in _lines(pictures, ocr):
                match = re.fullmatch(r'([0-9.,]+)\([+.\-]?[0-9o.,]+\)', line)
                if match and (value := _digits(match[1])) is not None:
                    values.append(value)
            amount = _consensus(values)
            if amount is not None:
                break
    if amount is not None:
        result['water'] = amount
    return result


def _floor_name(lines):
    # The ornate ends can obscure the last few letters of Strength/Cunning.
    # Restrict partial readings to titles, especially for short names.
    votes = []
    for line in lines:
        key = re.sub('[^a-z]', '', line.replace('1', 'i').replace('0', 'o'))
        for i, name in enumerate(('strength', 'will', 'cunning', 'time'), 1):
            if key == name or 'testof' + name in key:
                votes.append(i)
                break
            if 'test' in key and re.search(('stren', 'w[il]ll', 'cunn', 't[il]me')[i-1], key):
                votes.append(i)
                break
    return _consensus(votes)


def _floor(im, ocr, p, center=.5):
    # Find the golden title plaque at the top of the detected parchment.
    h, w = im.shape[:2]
    mid = round(w*center)
    left = max(0, mid-round(1.25*p))
    strip = im[:round(.165*h), left:mid+round(1.25*p)]
    b, g, r = cv2.split(strip)
    scores = cv2.boxFilter(r.astype(np.float32) + g - .75*b, -1,
                           (round(1.29*p), round(.21*p)), borderType=cv2.BORDER_CONSTANT)
    _, score, _, (_, y) = cv2.minMaxLoc(scores)
    if score < 190:
        return {}
    x = mid-left
    if abs(p/h-.107) < .005 and abs(y-h*.119) < .04*p:
        y = round(h*.119)
    title = r[max(0, round(y-.077*p)):round(y+.08*p), max(0, round(x-.65*p)):round(x+.65*p)]
    big = _resize(title, (460, 61))
    lines = _lines([255-big, cv2.convertScaleAbs(cv2.subtract(185, big), alpha=2.5),
                    cv2.convertScaleAbs(cv2.subtract(210, _resize(title, (585, 58))), alpha=2)], ocr)
    floor = _floor_name(lines)
    if not floor:
        # The shorter titles leave decorative edges inside the standard crop.
        variants = []
        for width in (.59, .49):
            tight = r[max(0, round(y-.075*p)):round(y+.075*p), max(0, round(x-width*p)):round(x+width*p)]
            variants.append(cv2.convertScaleAbs(cv2.subtract(204, _resize(tight, (round(width*750), 60))), alpha=2))
        floor = _floor_name(lines + _lines(variants, ocr))
    return {'floor': floor} if floor else {}


def _labelled(im, ocr, bottom=.96, center=.5):
    """Fallback for a covered cup or a displaced HUD, including its tooltip."""
    h, w = im.shape[:2]
    panel = im[round(.68*h):round(bottom*h), max(0, round(w*center-.22*h)):round(w*center+.22*h), 1]
    if np.count_nonzero(panel > 125) < 40:
        return {}
    zoom = min(3, 2100 / h)
    panel = cv2.resize(panel, None, fx=zoom, fy=zoom, interpolation=cv2.INTER_CUBIC)
    rows = [text.replace(' ', '').lower() for text, x, y, width, height in ocr(panel)
            if abs(x + width/2 - panel.shape[1]/2) < panel.shape[1]*.28]
    result = _honour(rows) if bottom == .96 else {}
    for row in rows:
        match = re.fullmatch(r'honou?rresistance[:;.]?([0-9]{1,2})%', row)
        if match:
            result['resistance'] = int(match[1])
    return result


def read_hud(im, ocr, grid=None, kind=''):
    """BGR game client → only values visible in this frame. The shop reads its own balance."""
    if im is None or im.ndim != 3 or im.shape[2] != 3 or min(im.shape[:2]) < 300:
        return {}
    h, w = im.shape[:2]
    on_map = bool(grid and grid.get('step'))
    p = grid['step']*h if on_map else h*96/900
    center = grid.get('center') if on_map else None
    if not isinstance(center, (float, int)) or not 0 < center < 1:
        center = .5
    cup = _cup(im, p, on_map, center)
    if on_map:
        result = _floor(im, ocr, p, center)
        if cup:
            result.update(_counters(im, ocr, cup, p, True))
        result.update(_labelled(im, ocr, center=center))
        return result
    if kind == 'shop' or not cup:
        return _labelled(im, ocr)
    y = round(cup[1] - .395*p)
    bar = im[round(y-.10*p):round(y+.075*p), round(w/2-.73*p):round(w/2+.73*p), 1]
    strips = [_resize(bar, (width, 64)) for width in (560, 700, 980)]
    strips.append(cv2.convertScaleAbs(cv2.subtract(_resize(bar, (810, 64)), 50), alpha=2.5))
    lines = _lines(strips, ocr)
    result = _honour(lines, same_strip=True)
    labelled = any(re.fullmatch(r'honou?r[:;.]?', s) for s in lines)
    if not result and labelled:
        result = _separate_slash(bar, ocr)
    if result:
        result.update(_labelled(im, ocr, bottom=.81))
    else:
        result = _labelled(im, ocr)
    if 'current' in result or labelled:
        result.update(_counters(im, ocr, cup, p, False))
    return result
