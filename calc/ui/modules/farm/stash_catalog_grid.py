"""Grade do baú do PoE 2. Entrada em BGR, posições em pixels da área cliente."""

import cv2
import numpy as np


def _projection(green, vertical):
    # As linhas da grade são finas, um pouco mais claras que o fundo. A cor
    # muda entre espaços livres e ocupados. Evite os realces dos próprios itens.
    kernel = np.array([[1, 0, 0, 0, 1]], np.uint8)
    neighbours = cv2.dilate(green, kernel if vertical else kernel.T)
    stripes = cv2.inRange(cv2.subtract(green, neighbours), 5, 68)
    cv2.bitwise_and(stripes, cv2.inRange(green, 0, 80), dst=stripes)
    counts = cv2.reduce(stripes, 0 if vertical else 1, cv2.REDUCE_SUM, dtype=cv2.CV_32F)
    return counts.ravel() / 255


def _fit(signal, size, start, n):
    # A borda externa usa a cor escolhida para a aba. Ajuste pelas divisórias
    # internas. Remover a mediana evita aceitar texturas escuras sem grade.
    signal = signal - np.median(signal)
    threshold = size * .17
    if np.count_nonzero(signal > threshold) < .60 * (n - 1):
        return None
    pitch = size / n
    bound = round(pitch * .65)
    offsets = round(start) + np.arange(-bound, bound + 1)
    widths = np.arange(round(.92 * size), round(1.08 * size) + 1)
    dividers = np.arange(1, n)
    cells = np.rint(widths[:, None] * dividers / n).astype(np.int32)

    # Um pixel de tolerância lida com a escala fracionária da interface.
    # Cada linha tem voto limitado para tolerar uma descrição sobre a grade.
    smooth = cv2.dilate(signal, np.ones((3, 1), np.uint8)).ravel()
    wide = np.clip((smooth / size - .12) / .32, 0, 1)
    exact = np.clip((signal / size - .12) / .4, 0, 1)
    indices = cells[:, None, :] + offsets[None, :, None]
    score = np.take(wide * .75 + exact * .25, indices, mode="clip").mean(2)
    score -= .08 * np.abs(offsets - start)[None, :] / pitch
    k, m = np.unravel_index(score.argmax(), score.shape)

    # Regressão sobre os picos realmente visíveis. A origem e o passo devem
    # permanecer fracionários para não acumular erro até a 24ª célula.
    predicted = cells[k] + offsets[m]
    around = np.clip(predicted[:, None] + np.arange(-2, 3), 0, len(signal) - 1)
    loc = around[np.arange(n - 1), signal[around].argmax(1)]
    keep = signal[loc] > threshold
    if keep.mean() < .60 or np.median(signal[loc]) < size * .20:
        return None
    slope, origin = np.polyfit(dividers[keep], loc[keep], 1)
    if abs(origin - start) > pitch * .65 or np.std((loc - slope * dividers)[keep]) > 1.4:
        return None
    if origin < -2 or origin + n * slope > len(signal) + 2:
        return None
    return float(origin), float(slope)


def detect_grid(frame):
    """Retorna [esquerda, topo, passoX, passoY, 24 ou 12] ou None sem evidência."""
    if (not isinstance(frame, np.ndarray) or frame.ndim != 3 or frame.shape[2] < 3
            or frame.dtype != np.uint8 or min(frame.shape[:2]) < 320):
        return None
    h, w = frame.shape[:2]
    # A altura do cliente define apenas a região de busca aproximada.
    # Um recorte quadrado contendo somente o baú também pode ser usado.
    cropped = .94 < w / h < 1.06
    size = min(h, w) * .98 if cropped else h * .584
    x, y = (.007 * w, .013 * h) if cropped else (.016 * h, .117 * h)
    green = cv2.extractChannel(frame[:round(y + size * 1.13), :round(x + size * 1.13)], 1)
    columns, rows = _projection(green, True), _projection(green, False)
    # Tente primeiro a quad, pois toda segunda divisória também coincide com
    # uma aba comum. Exija uma malha quadrada e evidência nos dois eixos.
    for n in (24, 12):
        cx = _fit(columns, size, x, n)
        if not cx:
            continue
        cy = _fit(rows, size, y, n)
        if cy and abs(cx[1] - cy[1]) <= .015 * cx[1]:
            return [cx[0], cy[0], cx[1], cy[1], n]
    return None
