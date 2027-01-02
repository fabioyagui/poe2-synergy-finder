"""Localiza a relíquia inteira dentro da grade já detectada do baú."""
from functools import lru_cache
from math import floor, isfinite
from pathlib import Path
import re

import cv2
import numpy as np

from .sekhemas_altar import SIZES

_ART = Path(__file__).with_name("art") / "sekhemas"
_BASE = re.compile(r"\b(" + "|".join(SIZES) + r")\b", re.I)


@lru_cache(maxsize=64)
def _templates(base, width, height):
    path = _ART / (base.lower().replace(" ", "-") + ".webp")
    try:
        raw = path.read_bytes()
    except OSError:
        return ()
    art = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_GRAYSCALE) if raw else None
    if art is None:
        return ()
    scale = min(width / art.shape[1], height / art.shape[0])
    return tuple(cv2.resize(art, None, fx=scale*k, fy=scale*k, interpolation=cv2.INTER_AREA)
                 for k in (.85, .92))


def _crosses(image, count):
    # Nas divisórias internas do item, a arte atravessa a linha escura.
    scores = []
    step = image.shape[1] / count
    radius = max(1, round(.06 * step))
    for i in range(1, count):
        x = round(i * step)
        band = image[:, x-radius:x+radius+1]
        scores.append(float(np.mean(np.median(band, axis=1) > 42)))
    return scores


def _jewel_cell(frame, grid, mouse, col, row):
    # Rounding the pointer and fitting the dividers can put a jewel one
    # pixel into a blank neighbour. Never snap between two occupied cells.
    x0, y0, dx, dy, n = grid
    fx, fy = mouse[0] - x0 - col*dx, mouse[1] - y0 - row*dy
    edges = [(fx, -1, 0), (dx-fx, 1, 0), (fy, 0, -1), (dy-fy, 0, 1)]
    near = [(col+i, row+j) for d,i,j in edges if d <= 1.5 and 0 <= col+i < n and 0 <= row+j < n]
    if len(near) != 1:
        return col, row

    def center(x, y):
        left, right = round(x0+(x+.2)*dx), round(x0+(x+.8)*dx)
        top, bottom = round(y0+(y+.2)*dy), round(y0+(y+.8)*dy)
        return frame[top:bottom, left:right, :3]

    here, other = center(col,row), center(*near[0])
    if here.size and other.size and here.max() < 30 and np.mean(other.max(axis=2) > 45) > .25:
        return near[0]
    return col, row


def footprint(frame, grid, mouse, text):
    """Retorna [coluna, linha, largura, altura] com origem zero, ou None fora do baú."""
    if grid is None or mouse is None or len(grid) != 5 or len(mouse) != 2:
        return None
    x0, y0, dx, dy, n = grid
    if (not all(isinstance(v, (float, int)) and isfinite(v) for v in (*grid, *mouse))
            or n not in (12, 24) or not (5 <= dx <= 256 and 5 <= dy <= 256)):
        return None
    col, row = floor((mouse[0] - x0) / dx), floor((mouse[1] - y0) / dy)
    if not (0 <= col < n and 0 <= row < n):
        return None
    header = (text or "").partition("--------")[0]
    if frame is not None and re.search(r"\b(?:Ruby|Sapphire|Emerald|Diamond)\b", header, re.I):
        col, row = _jewel_cell(frame, grid, mouse, col, row)
    cell = [col, row, 1, 1]
    match = _BASE.search(header)
    if not match or frame is None:
        return cell
    base = match.group(1).title()
    w, h = SIZES[base]
    # A unique uses its own artwork. Matching the normal base image would
    # split one Tapestry or Amphora into several single-cell readings.
    unique = "Rarity: Unique" in header
    templates = () if unique else _templates(base, round(w*dx), round(h*dy))
    candidates = []
    for x in range(max(0, col-w+1), min(col, n-w)+1):
        for y in range(max(0, row-h+1), min(row, n-h)+1):
            x1, y1 = round(x0+x*dx), round(y0+y*dy)
            x2, y2 = round(x0+(x+w)*dx), round(y0+(y+h)*dy)
            if x1 < 0 or y1 < 0 or x2 > frame.shape[1] or y2 > frame.shape[0]:
                continue
            crop = cv2.cvtColor(frame[y1:y2, x1:x2], cv2.COLOR_BGR2GRAY)
            crossings = _crosses(crop, w) + _crosses(crop.T, h)
            continuity = min(crossings)
            if templates:
                likeness = max(float(cv2.matchTemplate(crop, art, cv2.TM_CCOEFF_NORMED).max())
                               for art in templates)
                score = likeness + min(.08, .4 * continuity)
            elif unique and continuity >= .05:
                # The neck of an Amphora can cross one line by just two pixels.
                score = sum(crossings) / len(crossings)
            else:
                # O pacote de arte é opcional. Exigir continuidade em todas as divisórias.
                score = continuity
            candidates.append((score, [x, y, w, h]))
    candidates.sort(reverse=True)
    threshold, margin = (.48, .12) if templates else (.17, .10)
    if not candidates or candidates[0][0] < threshold:
        return cell
    if len(candidates) > 1 and candidates[0][0] - candidates[1][0] < margin:
        return cell
    return candidates[0][1]
