"""Locate the Kochai exchange, then OCR only its header and six text cells."""
import re

import cv2
import numpy as np

from .sekhemas_pledge import canonical


def _grid(im):
    # The game scales the windows independently of their position. Measure
    # the two columns and the row pitch, not a percentage of screen width.
    h, w = im.shape[:2]
    scale = 420 / h
    sample = cv2.resize(im, (round(w*scale), 420), interpolation=cv2.INTER_AREA)
    dark = cv2.inRange(sample, (0, 0, 0), (14, 14, 14))
    boxes = cv2.connectedComponentsWithStats(dark)[2][1:]
    cells = [(x+a/2, y+b/2, b) for x, y, a, b, area in boxes.tolist()
             if 45 <= b <= 115 and 1.12*b < a < 1.45*b and area > .72*a*b]
    if len(cells) < 4:
        return
    # At least one row must show both boxes. A tooltip may cover one pair.
    best = None
    for x, y, b in cells:
        for xx, yy, bb in cells:
            pitch = (xx-x) * 280/572
            if not (1.03*b < pitch < 1.31*b and abs(y-yy) < .08*b and abs(b-bb) < .15*b):
                continue
            mid = (x+xx)/2
            for i in range(3):
                top = (y+yy)/2 - i*pitch
                if top < .90*pitch or top+2.4*pitch > 420:
                    continue
                if mid < 1.56*pitch or mid+1.56*pitch > sample.shape[1]:
                    continue
                fits = [(abs(v-top-j*pitch), v, j) for u, v, _ in cells for j in range(3)
                        if min(abs(u-x), abs(u-xx)) < .08*pitch and abs(v-top-j*pitch) < .10*pitch]
                if len(fits) < 4 or len({j for _, _, j in fits}) < 2:
                    continue
                score = (len(fits), -sum(d for d, _, _ in fits))
                if best is None or score > best[0]:
                    # Fit vertical pitch separately to avoid compounding rounding errors.
                    js = np.array([j for _, _, j in fits])
                    ys = np.array([v for _, v, _ in fits])
                    step = (js-js.mean()) @ ys / ((js-js.mean())**2).sum()
                    best = score, mid/scale, (ys.mean()-step*js.mean())/scale, step/scale
    return best[1:] if best else None


def _sheet(im, grid):
    x, y, pitch = grid
    h, w = im.shape[:2]
    unit = pitch/280
    def crop(cx, cy, height):
        # Blank margins keep side decorations and neighbouring text out.
        left, right = max(0, round(cx-162*unit)), min(w, round(cx+162*unit))
        top, bottom = max(0, round(cy-height*unit/2)), min(h, round(cy+height*unit/2))
        cell = cv2.resize(im[top:bottom, left:right], (324, height),
                          interpolation=cv2.INTER_CUBIC if unit < 1 else cv2.INTER_AREA)
        return cv2.copyMakeBorder(cell, 0, 0, 18, 18, cv2.BORDER_CONSTANT)
    parts = [crop(x, y-233*unit, 76)]
    for i in range(3):
        parts.extend(crop(x+dx*unit, y+i*pitch, 158) for dx in (-290, 290))
    return np.vstack(parts)


def _labels(sheet, ocr):
    parts = [[] for _ in range(7)]
    for text, x, y, w, h in ocr(sheet):
        mid = y + h/2
        n = 0 if mid < 76 else 1 + int((mid-76)//158)
        if n < len(parts) and 8 <= h <= 45:
            parts[n].append((mid, x, text))
    for block in parts:
        lines = []
        for y, x, text in sorted(block):
            if not lines or y-lines[-1][0] > 11:
                lines.append((y, []))
            lines[-1][1].append((x, text))
        yield " ".join(t for _, line in lines for _, t in sorted(line))


def pledge_signature(im):
    grid = _grid(im)
    if grid:
        return cv2.cvtColor(_sheet(im, grid), cv2.COLOR_BGR2GRAY)


def read_pledge(im, ocr):
    grid = _grid(im)
    if not grid:
        return
    sheet = _sheet(im, grid)
    title, *cells = _labels(sheet, ocr)
    if re.sub("[^a-z]", "", title.lower()) != "pledge":
        return
    sides = ("gain", "cost") * 3
    fields = [canonical(text, side) for text, side in zip(cells, sides)]
    if not all(fields):
        # Monochrome often helps with small text and coloured icons. Keep
        # each result in its original cell, including unreadable blanks.
        mono = 255 - cv2.convertScaleAbs(sheet.max(2), alpha=1.6)
        _, *retry = _labels(mono, ocr)
        fields = [v or canonical(text, side) for v, text, side in zip(fields, retry, sides)]
    x, y, pitch = grid
    h, w = im.shape[:2]
    a, b = max(0., (x-1.81*pitch)/w), max(0., (y-.56*pitch)/h)
    panel = [round(float(v), 5) for v in (a, b, min(1., (x+1.81*pitch)/w)-a,
                                          min(1., (y+2.67*pitch)/h)-b)]
    offers = [dict(index=i, gain=fields[2*i], cost=fields[2*i+1]) for i in range(3)]
    return dict(kind="pledge", panel=panel, offers=offers, partial=not all(fields), cards=[panel])
