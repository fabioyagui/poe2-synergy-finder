"""Leitura passiva das descrições em inglês para o catálogo de Sekhemas."""
import base64
import gzip
import os
from pathlib import Path
import queue
import re
import subprocess
import threading
import time

import cv2
import numpy as np

from . import sekhemas_windows as windows


# Mesmo protocolo de linhas e prazos de Sekhemas. O leitor do catálogo
# recebe apenas bytes cinza comprimidos via pipe. Não cria PNGs em disco.
_SCRIPT = r"""
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.SoftwareBitmap,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Globalization.Language,Windows.Foundation,ContentType=WindowsRuntime]
$as = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1'
})[0].MakeGenericMethod([Windows.Media.Ocr.OcrResult])
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('en-US'))
if (-not $engine) { 'no-language'; exit }
'ready'
while ($null -ne ($payload = [Console]::In.ReadLine())) {
    $bitmap = $zip = $source = $out = $null
    try {
        $w,$h,$data = $payload.Split(' ')
        $source = [IO.MemoryStream]::new([Convert]::FromBase64String($data))
        $zip = [IO.Compression.GZipStream]::new($source,[IO.Compression.CompressionMode]::Decompress)
        $out = [IO.MemoryStream]::new()
        $zip.CopyTo($out)
        $buf = [System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::AsBuffer($out.ToArray())
        $bitmap = [Windows.Graphics.Imaging.SoftwareBitmap]::CreateCopyFromBuffer(
            $buf, [Windows.Graphics.Imaging.BitmapPixelFormat]::Gray8, [int]$w, [int]$h)
        $task = $as.Invoke($null, @($engine.RecognizeAsync($bitmap)))
        $task.Wait()
        foreach ($line in $task.Result.Lines) {
            $left = $top = 1e9
            $right = $bottom = 0.0
            foreach ($word in $line.Words) {
                $r = $word.BoundingRect
                $left = [Math]::Min($left, $r.X)
                $top = [Math]::Min($top, $r.Y)
                $right = [Math]::Max($right, $r.X + $r.Width)
                $bottom = [Math]::Max($bottom, $r.Y + $r.Height)
            }
            [Console]::WriteLine((@([int]$left,[int]$top,[int]$right,[int]$bottom,$line.Text) -join [char]9))
        }
    } catch { 'failed' }
    finally {
        foreach ($v in @($bitmap,$zip,$source,$out)) { if ($null -ne $v) { $v.Dispose() } }
    }
    'done'
}
"""


class _MemoryReader(windows._Reader):
    def _start(self):
        exe = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
        self.proc = subprocess.Popen(
            [str(exe), "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", _SCRIPT],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            encoding="utf-8", errors="replace", creationflags=subprocess.CREATE_NO_WINDOW)
        self.lines = queue.Queue()
        threading.Thread(target=self._listen, args=(self.proc.stdout, self.lines), daemon=True).start()
        if self._next(time.monotonic() + 15) != "ready":
            raise RuntimeError("OCR em inglês indisponível.")

    def scan(self, gray):
        h, w = gray.shape
        data = base64.b64encode(gzip.compress(gray.tobytes(), compresslevel=1)).decode("ascii")
        return self.read(f"{w} {h} {data}")


_BASES = {
    "Jewels": [prefix + base for prefix in ("Time-Lost ", "")
               for base in ("Ruby", "Sapphire", "Emerald", "Diamond")],
    "Relics": [f"{s} Relic" for s in ("Seal", "Urn", "Coffer", "Vase", "Incense", "Amphora", "Tapestry")],
    "Baryas": ["Djinn Barya", "Test of Strength Barya", "Test of Time Barya",
               "Test of Will Barya", "Test of Cunning Barya"],
}
_BASES["Jewels"] = [f"Time-Lost {s}" for s in _BASES["Jewels"]] + _BASES["Jewels"]
_LEVEL = re.compile(r"\b(item level|area level|number of trials)\D{0,5}(\d{1,3})\b", re.I)


def _title(text):
    # Aceita prefixo e sufixo de item mágico, mas nunca Ruby Ring ou
    # Sapphire Charm. A base vem no fim, ou logo antes de "of ...".
    text = text.strip(" •—_-:|").replace("’", "'")
    for group, names in _BASES.items():
        for name in names:
            key = name.replace("Relic", "Rel[iI1l]c").replace("Djinn", "Dj[il1]nn").replace("-", "[- ]?")
            found = re.fullmatch(r"([a-z' -]+ )?" + key + r"( of [a-z' -]+)?", text, re.I)
            if found:
                prefix, suffix = found.groups("")
                return group, prefix.title() + name + suffix.title().replace(" Of ", " of "), name


def _colour(image):
    # A classificação usa a tinta predominante das letras, não o fundo da placa.
    px = image.reshape(-1, 3)
    bright = px.max(axis=1)
    if not np.any(bright > 110):
        return "Normal"
    b, g, r = np.median(px[bright >= max(110, np.percentile(bright, 90))], axis=0)
    if b > max(g, r) + 22:
        return "Magic"
    if r > max(b, g) + 110 and g < 55:
        return "Red"
    if r > b + 40:
        return "Unique" if r > g + 56 else "Rare"
    return "Normal"


def _interpret(frame, rows, mouse, height):
    """Seleciona a coluna do título junto ao cursor, sem combinar duas descrições."""
    mx, my = mouse
    lines = []
    for text, x, y, right, bottom in sorted(rows, key=lambda r: r[2]):
        if right <= x or bottom <= y or not re.search(r"[a-z]{2}", text, re.I):
            continue
        text = re.sub(r"\s+", " ", text).strip().replace(" %", "%")
        lines.append((text, (x + right) / 2, y, bottom, _colour(frame[y:bottom, x:right])))
    options = []
    for i, (text, cx, y, bottom, rarity) in enumerate(lines):
        title = _title(text)
        if not title or abs(mx - cx) > .46 * height or abs(my - y) > .65 * height:
            continue
        group, name, base = title
        header = [name]
        if name != base:
            rarity = "Magic"
        elif rarity in ("Rare", "Unique") and i:
            label, x0, top, end, color = lines[i - 1]
            if color == rarity and abs(x0 - cx) < .04 * height and 0 <= y - end < .023 * height:
                header.insert(0, label.title())
                y = top
        if rarity == "Red":
            continue
        props, mods = [], []
        for line, x1, top, end, color in lines[i + 1:]:
            if abs(x1 - cx) > .048 * height:
                continue
            if top - bottom > .064 * height or _title(line):
                break
            if re.search(r"place (?:this |into)|right click|take me to|relic altar|socket into|^note:", line, re.I):
                break
            bottom = end
            if level := _LEVEL.search(line):
                label, n = level.groups()
                props.append(f"{label.title().replace(' Of ', ' of ')}: {n}")
            elif re.fullmatch(r"unidentified|corrupted", line, re.I):
                mods.append(line.title())
            elif color == "Magic" or re.search(r"\d[%+]|radius:|additional merchant", line, re.I):
                # O tradutor só reúne linhas quebradas quando o par casa
                # com um mod do catálogo. Preservar inclusive os desconhecidos.
                mods.append(line)
        if group == "Baryas":
            if not any(p.startswith("Area Level:") for p in props):
                continue
        elif not mods:
            continue
        distance = max(y - my, my - bottom, 0)
        if distance > .17 * height:
            continue
        result = [f"Item Class: {group}", f"Rarity: {rarity}", *header, "--------", *props]
        if props and mods:
            result.append("--------")
        options.append((distance + .35 * abs(mx - cx), "\n".join(result + mods)))
    if options:
        options.sort()
        if len(options) == 1 or options[1][0] - options[0][0] > .035 * height:
            return options[0][1]


# Mantém a cor para a classificação de raridade. O OCR recebe só a letra escura
# sobre fundo claro, com a escala normalizada conforme a altura do jogo.
_PAPER = np.clip(255 - (np.arange(256) - 70) * 1.6, 0, 255).astype(np.uint8)
# Em 720p, uma haste de um único pixel pode estar quase toda suavizada.
_SOFT = np.clip(255 - (np.arange(256) - 35) * 1.27, 0, 255).astype(np.uint8)


def _read(frame, mouse, reader):
    h = frame.shape[0]
    x, y = mouse
    left, top = max(0, x - round(h * .79)), max(0, y - round(h * .67))
    crop = frame[top:y + round(h * .6), left:x + round(h * .79)]
    b, g, r = cv2.split(crop)
    brightness = cv2.max(cv2.max(b, g), r)
    paper = cv2.LUT(brightness, _SOFT if h < 900 else _PAPER)
    # A descrição tem fundo escuro. Ignorar áreas texturizadas nas bordas
    # reduz o trabalho do OCR e evita ler os números das pilhas vizinhas.
    side = max(9, round(h * .032)) | 1
    dark = cv2.blur(cv2.inRange(brightness, 0, 66), (side, side))
    paper[dark < 65] = 255
    if cv2.countNonZero(cv2.inRange(paper, 0, 128)) < h * .3:
        return None
    k = 1500 / h
    large = cv2.resize(paper, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
    rows = [(s, round(a/k), round(b/k), round(c/k), round(d/k))
            for s, a, b, c, d in reader.scan(large)]
    return _interpret(crop, rows, (x - left, y - top), h)


class HoverReader:
    """Uma leitura por parada do ponteiro. A cópia exata é tratada à parte."""

    def __init__(self):
        self.reader = _MemoryReader()
        self.last = None
        self.due = 0
        self.retry = False
        self.track_board = False
        self.next_probe = 0
        self.frame = None

    def poll(self, rect, mouse):
        self.frame = None
        now = time.monotonic()
        if not mouse or not rect:
            self.last = None
            return
        if (not self.last or self.last[0] != rect or
                max(abs(a - b) for a, b in zip(self.last[1], mouse)) > 4):
            self.last = (rect, mouse)
            self.due = now + .20
            self.retry = True
        read = now >= self.due
        if not read and (not self.track_board or now < self.next_probe):
            return
        self.next_probe = now + .85
        if read:
            self.due = now + .50 if self.retry else float("inf")
            self.retry = False
        active = windows.foreground()
        if not active or active[1] != rect or not active[2]:
            self.last = None
            return
        if any(abs(p * d - q) > 5 for p, d, q in zip(active[2], rect[2:], mouse)):
            self.last = None
            return
        try:
            frame = windows.capture(active[0])
        except (TimeoutError, RuntimeError, OSError):
            # Mudança de foco, troca de resolução ou outra leitura do jogo.
            return
        current = windows.foreground()
        if (not current or current[:2] != active[:2] or not current[2] or
                (read and any(abs(p * d - q) > 5 for p, d, q in zip(current[2], rect[2:], mouse))) or
                tuple(frame.shape[:2]) != (rect[3], rect[2])):
            self.last = None
            return
        if self.track_board:
            self.frame = frame
        if not read:
            return
        try:
            item = _read(frame, mouse, self.reader)
        except cv2.error as exc:
            raise RuntimeError("Falha ao preparar a descrição do item.") from exc
        if item:
            self.due = float("inf")
        return item

    def close(self):
        with self.reader.lock:
            self.reader._stop()
