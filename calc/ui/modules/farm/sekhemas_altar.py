"""Relic Altar em inglês. Apenas a grade e a descrição que o jogador abriu."""

import re

import cv2
import numpy as np


if __package__:
    from .sekhemas_relic_goal import SIZES, relic_quantity
else:
    from sekhemas_relic_goal import SIZES, relic_quantity

_SLOTS = [(x, y) for y in range(4) for x in range(5) if (x, y) not in ((4, 0), (0, 3))]


def _crop(im, x, y, w, h):
    return im[max(0, round(y)):round(y + h), max(0, round(x)):round(x + w)]


def _layout(im):
    """Centro de CONFIRM e passo da grade, em pixels da captura original.

    O painel se desloca ao abrir o inventário ou o Relic Locker. A própria
    descrição pode cobrir o título, mas deixa o botão e o rodapé à vista.
    """
    if im is None or im.ndim != 3 or im.shape[2] != 3 or min(im.shape[:2]) < 280:
        return None
    h, w = im.shape[:2]
    scale = h / 720
    small = cv2.resize(im, (round(w / scale), 720), interpolation=cv2.INTER_LINEAR)
    # O texto dourado fica numa faixa estreita e escura entre duas colunas
    # vermelhas. Ignorar o HUD no topo e o chat junto à margem.
    panel = small[280:]
    b, g, r = cv2.split(panel)
    mask = cv2.inRange(panel, (0, 77, 103), (200, 255, 255))
    mask[(cv2.subtract(g, b) < 21) | (cv2.subtract(r, g) < 8)] = 0
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((1, 7), np.uint8))
    stats = cv2.connectedComponentsWithStats(mask)[2][1:]
    for x, y, width, height, area in stats.tolist():
        if not (40 <= width <= 132 and 5 <= width / height <= 9 and area > .37 * width * height):
            continue
        cx, cy = x + width / 2, y + 280 + height / 2
        step = width / 1.46
        if cx < 3.8 * step or cx + 3.8 * step > small.shape[1] or cy < 5 * step:
            continue
        # A faixa clara do título, quando visível, refina a escala em
        # capturas redimensionadas.
        band = _crop(small, cx - step, cy - 7.1 * step, 2 * step, 1.1 * step)
        if band.size:
            bright = np.where((band[:, :, 1] > 120).mean(axis=1) > .43)[0]
            if len(bright) > .14 * step:
                step = (cy - max(0, round(cy - 7.1 * step)) - np.median(bright)) / 6.56
        sides = [_crop(small, cx + dx * step, cy - 2.7 * step, .72 * step, 1.95 * step)
                 for dx in (-3.8, 3.08)]
        if all(p.size and (cv2.subtract(p[:, :, 2], p[:, :, 1]) >= 9).mean() > .47
               and p[:, :, 2].mean() < 98 for p in sides):
            return cx * scale, cy * scale, float(step * scale)
    return None


def quick_altar(im):
    return _layout(im) is not None


def _tooltip(im, cx, cy, step, green):
    left, top = min(x for x, _ in green), min(y for _, y in green)
    right = max(x for x, _ in green)
    mid = cx + ((left + right) / 2 - 2) * step
    bottom = cy + (top - 4.85) * step
    return _crop(im, mid - 6.4 * step, bottom - 6.2 * step, 12.8 * step, 6.2 * step)


def altar_signature(im):
    """A descrição pode aparecer um quadro depois do destaque verde."""
    layout = _layout(im)
    if not layout:
        return None
    cx, cy, step = layout
    grid = _crop(im, cx - 2.5 * step, cy - 4.85 * step, 5 * step, 4 * step)
    thumb = cv2.resize(grid, (200, 160), interpolation=cv2.INTER_AREA)
    _, green, _ = _tiles(im, cx, cy, step)
    if green:
        tip = _tooltip(im, cx, cy, step, green)
        if tip.size:
            return np.vstack((thumb, cv2.resize(tip, (200, 100), interpolation=cv2.INTER_AREA)))
    return thumb


def _tiles(im, cx, cy, step):
    cells, green, clear = [], [], True
    for x, y in _SLOTS:
        tile = _crop(im, cx + (x - 2.45) * step, cy + (y - 4.80) * step, .9 * step, .9 * step)
        b, g, r = cv2.split(tile.astype(np.int16))
        # O fundo é azul-marinho em itens mágicos e verde escuro em foco.
        # O brilho dos ícones e o cadeado cinza não caracterizam o fundo.
        hover = ((g > 16) & (g < 46) & (g > b + 10) & (g > r + 10) & (r < 25) & (b < 25))
        # Desconsidere a faixa fina que às vezes invade uma casa vizinha
        # quando a descrição oculta o título usado para aferir a escala.
        if hover.mean() > .08:
            green.append((x, y))
        blue = (b > 16) & (b < 52) & (b > g + 10) & (b > r + 10)
        if (x, y) in green or blue.mean() > .065:
            cells.append([x, y])
            continue
        # Em versões recentes o fundo vazio tem relevos em tons de marrom.
        # Nas anteriores ele é quase preto ou exibe um cadeado cinza. Quando
        # o fundo não é reconhecível, não autorizar remoções por ausência.
        carved = (r > g + 4).mean() > .60 and 14 < g.mean() < 37
        grey = (np.abs(b - r) <= 4).mean() > .90 and 6 < g.mean() < 31
        margin = max(1, round(.065 * step))
        if not (carved or grey) or (r[margin:-margin, margin:-margin] > 72).mean() > .012:
            clear = False
    return cells, green, clear and not green


def _lines(rows):
    """O OCR do Windows pode devolver partes da mesma linha separadamente."""
    groups = []
    for text, x, y, w, h in sorted(rows, key=lambda r: r[2] + r[4] / 2):
        mid = y + h / 2
        if not groups or mid - groups[-1][0] > max(8, .5 * h):
            groups.append((mid, []))
        groups[-1][1].append((x, text.strip()))
    return [" ".join(t for _, t in sorted(parts)).strip() for _, parts in groups]


def _mod_lines(lines):
    # O percentual pode ficar sozinho, seguido de duas linhas de descrição.
    i = 0
    while i < len(lines):
        for end in range(i + 1, min(i + 3, len(lines)) + 1):
            quantity = relic_quantity(" ".join(lines[i:end]))
            if quantity:
                yield quantity
                i = end
                break
        else:
            yield lines[i]
            i += 1


def _description(lines):
    for i, title in enumerate(lines):
        key = re.sub("[^a-z]", "", title.casefold())
        base = next((name for name in SIZES if name.lower().replace(" ", "") in key), None)
        if not base:
            continue
        mods = []
        for line in _mod_lines(lines[i + 1:]):
            if re.search(r"relic\s*altar|trial of the sekhemas|item on the|inspect|corrupted", line, re.I):
                break
            if re.fullmatch(r"\W*(?:relic|item level\D*\d+)\W*", line, re.I):
                continue
            # O sublinhado de Honour pode confundir a última letra no OCR.
            line = re.sub(r"\bHONOU[ßBg8]\b", "HONOUR", line)
            if ((re.search(r"\d", line) and re.search(r"[a-z]{2}", line, re.I))
                    or re.search(r"merchant has an additional|an additional room", line, re.I)):
                mods.append(line)
            elif mods and re.search(r"[a-z]{3}", line, re.I):
                mods[-1] += " " + line
        return dict(base=base, name=title.strip(" •—"), mods=mods)
    return None


def _anchor(base, green, pointer):
    # A casa sobre a qual o jogador parou pode ser a última da peça. Use o
    # retângulo completo. Se a arte ocultar o fundo, exija uma única solução.
    w, h = SIZES[base]
    points = green + ([pointer] if pointer is not None else [])
    possible = [(x, y) for x, y in _SLOTS
                if x + w <= 5 and y + h <= 4 and (x + w, y) != (5, 0) and (x, y + h) != (0, 4)
                and all(x <= u < x + w and y <= v < y + h for u, v in points)]
    return possible[0] if len(possible) == 1 else None


def read_altar(im, ocr, cursor=None):
    """BGR e cursor proporcional → células visíveis e, se legível, a peça em foco.

    x e y são coluna e linha da origem da peça, a partir de zero. Uma célula
    ausente pode estar coberta pela descrição e não significa remoção.
    """
    layout = _layout(im)
    if not layout:
        return None
    cx, cy, step = layout
    button = _crop(im, cx - step, cy - .28 * step, 2 * step, .56 * step)
    # Em 720p as letras douradas têm apenas sete pixels de altura. Separe
    # o texto do brilho do botão se a primeira leitura não for conclusiva.
    for patch in (button, cv2.threshold(button[:, :, 1], 80, 255, cv2.THRESH_BINARY)[1]):
        label = "".join(t for t, *_ in ocr(cv2.resize(patch, (360, 100), interpolation=cv2.INTER_CUBIC)))
        if re.sub("[^a-z1]", "", label.lower()).replace("1", "i") == "confirm":
            break
    else:
        return None
    cells, green, clear = _tiles(im, cx, cy, step)
    result = dict(kind="altar", cells=cells, relic=None, clearGrid=clear)
    if not green:
        return result
    pointer = None
    if cursor is not None:
        px, py = cursor[0] * im.shape[1], cursor[1] * im.shape[0]
        pointer = (int((px - cx + 2.5 * step) // step),
                   int((py - cy + 4.85 * step) // step))
        if pointer not in _SLOTS:
            return result
    tip = _tooltip(im, cx, cy, step, green)
    if not tip.size:
        return result
    zoom = 102 / step
    big = cv2.resize(tip, None, fx=zoom, fy=zoom, interpolation=cv2.INTER_CUBIC)
    rows = [row for row in ocr(big) if abs(row[1] + row[3] / 2 - big.shape[1] / 2) < 3.7 * 102]
    relic = _description(_lines(rows))
    if relic and (anchor := _anchor(relic["base"], green, pointer)):
        result["relic"] = dict(relic, x=anchor[0], y=anchor[1])
    return result
