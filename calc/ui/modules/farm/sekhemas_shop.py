"""Loja da Trial of the Sekhemas, interface em inglês. Só leitura de pixels."""

import re
from difflib import SequenceMatcher

import cv2
import numpy as np


# Medidas na escala de uma tela de 1125 px de altura. O saldo tem taça azul.
# Uma oferta cara demais mostra a taça cinza e o preço em vermelho.
_HEIGHT = 1125
_PITCH = 128.6
_STRIP = 30
_NAME = 474


def _cups(im):
    if im is None or im.ndim != 3 or im.shape[2] != 3 or im.shape[0] < 200 or im.shape[1] < 300:
        return None
    h, w = im.shape[:2]
    ratio = _HEIGHT / h
    left = round(min(.28 * w, .57 * h))
    scale = ratio / 2
    pic = cv2.resize(im[:round(.92 * h), left:round(.65 * w)], None, fx=scale, fy=scale)
    b, g, r = cv2.split(pic)
    mask = cv2.inRange(pic, (130, 80, 0), (255, 255, 255))
    mask[cv2.subtract(b, r) < 33] = 0

    def centers(binary):
        stats = cv2.connectedComponentsWithStats(binary, connectivity=8, ltype=cv2.CV_16U)[2][1:]
        return [(2 * x + width, 2 * y + height)
                for x, y, width, height, area in stats.tolist()
                if 4 <= width <= 16 and 3 <= height <= 13 and 12 <= area <= 95]

    cups = centers(mask)
    balances = [(x, y) for x, y in cups if 52 <= y <= 350 and x + left * ratio >= 540]
    if not balances:
        return None
    # Texto branco, bordas e ícones também brilham. Só considere a taça
    # neutra junto de dígitos vermelhos na coluna de preços de um saldo azul.
    red = cv2.inRange(cv2.subtract(r, cv2.max(b, g)), 65, 255)
    grey = cv2.inRange(pic, (110, 110, 110), (255, 255, 255))
    disabled = [(x, y) for x, y in centers(grey)
                if any(abs(x - bx) < 22 and y > by + 80 for bx, by in balances)
                and cv2.countNonZero(red[y//2-2:y//2+9, x//2+9:x//2+31]) >= 8]
    # Os intervalos diferentes entre saldo, primeiro preço e preços seguintes
    # distinguem a loja do mapa, que também tem um indicador de água.
    best = None
    for x, y in balances:
        rows = {}
        for locked, markers in ((False, cups), (True, disabled)):
            for cx, cy in markers:
                i = round((cy - y - 89) / _PITCH)
                if 0 <= i < 7 and abs(cx - x) < 22 and abs(cy - y - 89 - i * _PITCH) < 6:
                    rows[i] = (cx, cy, locked)
        if len(rows) >= 2 or (0 in rows and abs(rows[0][0] - x) < 11):
            if best is None or len(rows) + 1 > len(best):
                best = [(x, y, False), *[rows[i] for i in sorted(rows)]]
    return [(x + left * ratio, y, locked) for x, y, locked in best] if best else None


def quick_shop(im):
    """Triagem antes de chamar o OCR do Windows."""
    return _cups(im) is not None


def shop_signature(im):
    """Ignore motion behind the merchant. Even a small price change matters."""
    cups = _cups(im)
    if cups:
        return cv2.cvtColor(_strips(im, cups), cv2.COLOR_BGR2GRAY)
    return None


def _strips(im, cups):
    # Juntar títulos e preços em uma única passada. As descrições das bênçãos
    # contêm números e até a palavra Restore, mas não são ofertas à parte.
    h, w = im.shape[:2]
    scale = h / _HEIGHT
    anchor = cups[0][0]
    sx = w / 2000 if abs(anchor * scale / w - .468) < .003 else scale
    left = anchor * scale
    sheet = np.zeros((len(cups) * _STRIP, _NAME + 120, 3), dtype=np.uint8)
    # Ao reduzir de 4K, a média da área preserva as letras finas dos nomes.
    interpolation = cv2.INTER_AREA if scale > 1 else cv2.INTER_CUBIC

    def copy(row, x, y, width, offset):
        x1, x2 = round(x), round(x + width * sx)
        y1, y2 = round((y - _STRIP / 2) * scale), round((y + _STRIP / 2) * scale)
        if 0 <= x1 < x2 <= w and 0 <= y1 < y2 <= h:
            sheet[row * _STRIP:(row + 1) * _STRIP, offset:offset + width] = cv2.resize(
                im[y1:y2, x1:x2], (width, _STRIP), interpolation=interpolation)

    for i, (x, y, locked) in enumerate(cups):
        if i == 0:
            copy(i, left - 365 * sx, y - 48, 255, _NAME - 255)
            copy(i, left + 15 * sx, y + 6, 99, _NAME)
        else:
            copy(i, left - 520 * sx, y - 26, _NAME, 0)
            copy(i, x * scale + 13 * sx, y + 7, 60, _NAME)
            if locked:
                # Preservar o contraste dos números vermelhos no OCR e na assinatura.
                price = sheet[i * _STRIP:(i + 1) * _STRIP, _NAME:]
                price[:] = price[:, :, 2:3]
    return sheet


def _read(sheet, ocr, zoom=2):
    groups = [[[], []] for _ in range(len(sheet) // _STRIP)]
    big = cv2.resize(sheet, None, fx=zoom, fy=zoom, interpolation=cv2.INTER_CUBIC)
    for label, x, y, w, h in ocr(big):
        row = int((y + h / 2) // (_STRIP * zoom))
        if 0 <= row < len(groups):
            groups[row][int(x + w / 2 >= _NAME * zoom)].append((x, label))

    def join(parts):
        return ' '.join(s for _, s in sorted(parts)).strip()
    return [(join(a), join(b)) for a, b in groups]


def _key(s):
    return re.sub('[^a-z0-9]', '', s.casefold())


def _match(title, names):
    healing = re.fullmatch(r'Restore\s+([0-9., ]+)\s+Honou?r', title, re.I)
    if healing:
        amount = _digits(healing[1])
        return {'name': 'Restore Honour', 'amount': amount} if amount is not None else None
    relic = re.fullmatch(r'Relic\s*[:;]\s*([a-z ]+ Relic)', title, re.I)
    if relic:
        return {'name': relic[1]}
    prefix = re.match(r'^(?:Major\s+)?Boon\b', title, re.I)
    if not prefix:
        return None
    key = _key(title[prefix.end():])
    if not key:
        return None
    scores = sorted(((SequenceMatcher(None, key, _key(n)).ratio(), n)
                     for n in names if n != 'Restore Honour'), reverse=True)
    if scores and (scores[0][0] == 1 or (scores[0][0] >= .90 and
                   (len(scores) < 2 or scores[0][0] - scores[1][0] >= .08))):
        return {'name': scores[0][1]}
    return None


def _digits(s):
    n = s.replace(' ', '')
    # A vírgula de milhar da interface em inglês pode parecer um ponto no OCR.
    if re.fullmatch(r'[0-9]{1,3}[,.][0-9]{3}', n):
        n = n.replace(',', '').replace('.', '')
    return int(n) if re.fullmatch('[0-9]{1,6}', n) else None


def read_shop(im, ocr, names):
    """Recebe BGR e OCR com caixas em pixels. Posições da saída em frações da tela."""
    cups = _cups(im)
    if not cups:
        return None
    sheet = _strips(im, cups)
    rows = _read(sheet, ocr)
    if _key(rows[0][0]) not in ('merchant', 'merciiant'):
        return None
    values = [_digits(price) for _, price in rows]
    conflicts = set()
    if im.shape[0] < 600:
        # Números com poucos pixels por caractere podem produzir leituras
        # diferentes, ambas válidas. Se houver conflito, não decidir o gasto.
        larger = _read(sheet[:, _NAME:], ocr, zoom=4)
        for i, (n, (label, _)) in enumerate(zip(values, larger)):
            other = _digits(label)
            if other is not None:
                if n is None:
                    values[i] = other
                elif n != other:
                    conflicts.add(i)
    if None in values:
        # As letras das descrições às vezes induzem o Windows a ler "SS" em
        # vez de "88". Separe os números antes de tentar de novo, sem adivinhá-los.
        grey = cv2.cvtColor(sheet[:, _NAME:], cv2.COLOR_BGR2GRAY)
        paper = cv2.threshold(grey, 77, 255, cv2.THRESH_BINARY_INV)[1]
        numbers = _read(cv2.cvtColor(paper, cv2.COLOR_GRAY2BGR), ocr)
        values = [n if n is not None else _digits(retry[0]) for n, retry in zip(values, numbers)]
    for i in conflicts:
        values[i] = None
    water = values[0]
    stock = []
    for (title, _), (x, y, locked), price in zip(rows[1:], cups[1:], values[1:]):
        # Se o OCR perder um dígito, nunca oferecer uma compra que o jogo bloqueou.
        if locked and water is not None and price is not None and price <= water:
            price = None
        info = _match(title, names)
        if info:
            info.update(price=price,
                        pos=[round((x - 100) * im.shape[0] / (_HEIGHT * im.shape[1]), 5),
                             round((y + 7) / _HEIGHT, 5)])
            stock.append(info)
    last_slot = round((cups[-1][1] - cups[0][1] - 89) / _PITCH) + 1
    partial = water is None or len(stock) != last_slot or any(row['price'] is None for row in stock)
    return {'water': water, 'stock': stock, 'partial': partial}
