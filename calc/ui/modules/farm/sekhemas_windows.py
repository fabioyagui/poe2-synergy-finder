"""Leitura local de Sekhemas. Sem entradas no jogo, rede ou captura da área de trabalho."""
import atexit
import ctypes
import os
import queue
import subprocess
import tempfile
import threading
import time
from concurrent.futures import Future
from contextlib import contextmanager
from ctypes import wintypes as W
from pathlib import Path

import cv2
import numpy as np


# Um processo do Windows PowerShell por leitor. A entrada contém só o caminho
# de um PNG local. O arquivo e o bitmap são liberados antes do fim da resposta.
_SCRIPT = r"""
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics,ContentType=WindowsRuntime]
[void][Windows.Globalization.Language,Windows.Foundation,ContentType=WindowsRuntime]
$as = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function AwaitResult($op, $type) {
    $task = $as.MakeGenericMethod($type).Invoke($null, @($op))
    $task.Wait()
    $task.Result
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('en-US'))
if (-not $engine) { 'no-language'; exit }
'ready'
while ($null -ne ($path = [Console]::In.ReadLine())) {
    $stream = $bitmap = $null
    try {
        $file = AwaitResult ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])
        $stream = AwaitResult ($file.OpenAsync(0)) ([Windows.Storage.Streams.IRandomAccessStream])
        $decoder = AwaitResult ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $bitmap = AwaitResult ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
        $result = AwaitResult ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
        foreach ($line in $result.Lines) {
            $left = $top = 1e9
            $right = $bottom = 0.0
            $words = [Collections.Generic.List[string]]::new()
            foreach ($word in $line.Words) {
                $box = $word.BoundingRect
                # Neighbouring rooms often have text on the same baseline.
                if ($words.Count -and $box.X - $right -gt [Math]::Max(4.0, 0.75 * ($bottom - $top))) {
                    "$([int]$left)`t$([int]$top)`t$([int]$right)`t$([int]$bottom)`t$($words -join ' ')"
                    $words.Clear()
                    $left = $top = 1e9
                    $right = $bottom = 0.0
                }
                $words.Add($word.Text)
                $left = [Math]::Min($left, $box.X)
                $top = [Math]::Min($top, $box.Y)
                $right = [Math]::Max($right, $box.X + $box.Width)
                $bottom = [Math]::Max($bottom, $box.Y + $box.Height)
            }
            if ($right -gt $left) {
                "$([int]$left)`t$([int]$top)`t$([int]$right)`t$([int]$bottom)`t$($words -join ' ')"
            }
        }
    } catch { 'failed' }
    finally {
        if ($bitmap) { $bitmap.Dispose() }
        if ($stream) { $stream.Dispose() }
    }
    'done'
}
"""


class _Reader:
    def __init__(self):
        self.lock = threading.Lock()
        self.proc = None

    @staticmethod
    def _listen(pipe, lines):
        try:
            with pipe:
                for line in pipe:
                    lines.put(line.rstrip("\r\n"))
        finally:
            lines.put(None)

    def _next(self, deadline):
        try:
            line = self.lines.get(timeout=max(0, deadline - time.monotonic()))
        except queue.Empty:
            raise TimeoutError("O leitor de texto do Windows não respondeu.") from None
        if line is None:
            raise RuntimeError("O processo de leitura do Windows terminou.")
        return line

    def _start(self):
        exe = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
        self.proc = subprocess.Popen(
            [str(exe), "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", _SCRIPT],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            encoding="utf-8", errors="replace", creationflags=subprocess.CREATE_NO_WINDOW)
        self.lines = queue.Queue()
        threading.Thread(target=self._listen, args=(self.proc.stdout, self.lines), daemon=True).start()
        if self._next(time.monotonic() + 15) != "ready":
            raise RuntimeError("O leitor de texto do Windows em inglês não está disponível.")

    def _stop(self):
        proc, self.proc = self.proc, None
        if proc is not None:
            try:
                if proc.poll() is None:
                    proc.kill()
                proc.wait(timeout=3)
            finally:
                proc.stdin.close()

    def read(self, path):
        # O prazo vale para a imagem inteira. Uma falha descarta o canal para
        # que uma resposta atrasada nunca seja usada pela próxima leitura.
        with self.lock:
            try:
                if self.proc is None or self.proc.poll() is not None:
                    self._stop()
                    self._start()
                self.proc.stdin.write(str(path) + "\n")
                self.proc.stdin.flush()
                deadline = time.monotonic() + 12
                rows = []
                while (line := self._next(deadline)) != "done":
                    if line == "failed":
                        raise RuntimeError("O Windows não conseguiu ler a imagem.")
                    x, y, right, bottom, text = line.split("\t", 4)
                    rows.append((text.strip(), int(x), int(y), int(right), int(bottom)))
                return rows
            except BaseException:
                self._stop()
                raise


_reader = _Reader()


def shutdown():
    """Fecha o leitor após a leitura atual. A chamada seguinte o inicia novamente."""
    with _reader.lock:
        _reader._stop()


atexit.register(shutdown)


def ocr(im):
    """Imagem BGR ou cinza → [(texto, x, y, largura, altura)] nos pixels originais."""
    if os.name != "nt":
        raise OSError("O leitor de Sekhemas requer Windows.")
    if im is None or not im.size or not (im.ndim == 2 or im.ndim == 3 and im.shape[2] == 3):
        raise ValueError("Esperava uma imagem BGR ou cinza.")
    height, width = im.shape[:2]
    if max(height, width) > 2600:
        scale = 2600 / max(height, width)
        im = cv2.resize(im, (max(1, round(width * scale)), max(1, round(height * scale))), interpolation=cv2.INTER_AREA)
    sx, sy = width / im.shape[1], height / im.shape[0]
    with tempfile.TemporaryDirectory(prefix="sekhemas-") as folder:
        path = Path(folder) / "ocr.png"
        path.write_bytes(cv2.imencode(".png", im, [cv2.IMWRITE_PNG_COMPRESSION, 1])[1].tobytes())
        rows = _reader.read(path)
    return [(t, round(x * sx), round(y * sy), round(r * sx) - round(x * sx), round(b * sy) - round(y * sy))
            for t, x, y, r, b in rows]


_CLIENTS = {"pathofexile.exe", "pathofexile_x64.exe", "pathofexilesteam.exe", "pathofexile_x64steam.exe"}
if os.name == "nt":
    _user, _gdi, _kernel = (ctypes.WinDLL(lib, use_last_error=True) for lib in ("user32", "gdi32", "kernel32"))
    _ptr = ctypes.c_void_p
    for _fn, _args, _ret in (
        (_user.GetForegroundWindow, [], W.HWND),
        (_user.GetWindowTextW, [W.HWND, W.LPWSTR, W.INT], W.INT),
        (_user.GetWindowThreadProcessId, [W.HWND, ctypes.POINTER(W.DWORD)], W.DWORD),
        (_user.IsWindowVisible, [W.HWND], W.BOOL),
        (_user.IsIconic, [W.HWND], W.BOOL),
        (_user.SetThreadDpiAwarenessContext, [_ptr], _ptr),
        (_user.GetClientRect, [W.HWND, ctypes.POINTER(W.RECT)], W.BOOL),
        (_user.ClientToScreen, [W.HWND, ctypes.POINTER(W.POINT)], W.BOOL),
        (_user.GetCursorPos, [ctypes.POINTER(W.POINT)], W.BOOL),
        (_kernel.OpenProcess, [W.DWORD, W.BOOL, W.DWORD], W.HANDLE),
        (_kernel.QueryFullProcessImageNameW, [W.HANDLE, W.DWORD, W.LPWSTR, ctypes.POINTER(W.DWORD)], W.BOOL),
        (_kernel.CloseHandle, [W.HANDLE], W.BOOL),
        (_user.PrintWindow, [W.HWND, W.HDC, W.UINT], W.BOOL),
        (_gdi.CreateCompatibleDC, [W.HDC], W.HDC),
        (_gdi.CreateDIBSection, [W.HDC, _ptr, W.UINT, ctypes.POINTER(_ptr), W.HANDLE, W.DWORD], W.HANDLE),
        (_gdi.SelectObject, [W.HDC, W.HANDLE], W.HANDLE),
        (_gdi.DeleteObject, [W.HANDLE], W.BOOL),
        (_gdi.DeleteDC, [W.HDC], W.BOOL),
    ):
        _fn.argtypes, _fn.restype = _args, _ret


@contextmanager
def _physical_pixels():
    previous = _user.SetThreadDpiAwarenessContext(-4)  # per-monitor v2
    try:
        yield bool(previous)
    finally:
        if previous:
            _user.SetThreadDpiAwarenessContext(previous)


def _is_game(hwnd):
    # Os executáveis do primeiro PoE têm os mesmos nomes. O título é obrigatório.
    if not hwnd or _user.IsIconic(hwnd) or not _user.IsWindowVisible(hwnd):
        return False
    title = ctypes.create_unicode_buffer(256)
    if not _user.GetWindowTextW(hwnd, title, len(title)) or title.value.strip().casefold() != "path of exile 2":
        return False
    pid = W.DWORD()
    if not _user.GetWindowThreadProcessId(hwnd, ctypes.byref(pid)):
        return False
    process = _kernel.OpenProcess(0x1000, False, pid.value)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not process:
        return False
    try:
        name = ctypes.create_unicode_buffer(2048)
        size = W.DWORD(len(name))
        return bool(_kernel.QueryFullProcessImageNameW(process, 0, name, ctypes.byref(size))
                    and Path(name.value).name.casefold() in _CLIENTS)
    finally:
        _kernel.CloseHandle(process)


def _rect(hwnd):
    box, pos = W.RECT(), W.POINT()
    if (_user.GetClientRect(hwnd, ctypes.byref(box)) and box.right > 0 and box.bottom > 0
            and _user.ClientToScreen(hwnd, ctypes.byref(pos))):
        return [pos.x, pos.y, box.right, box.bottom]
    return None


def foreground():
    """(hwnd, [esquerda, topo, largura, altura], cursor proporcional) ou None fora do PoE 2."""
    if os.name != "nt":
        return None
    with _physical_pixels() as physical:
        hwnd = _user.GetForegroundWindow()
        if not physical or not _is_game(hwnd) or not (rect := _rect(hwnd)):
            return None
        left, top, width, height = rect
        point, cursor = W.POINT(), None
        if _user.GetCursorPos(ctypes.byref(point)):
            x, y = point.x - left, point.y - top
            if 0 <= x < width and 0 <= y < height:
                cursor = [x / width, y / height]
        return (hwnd, rect, cursor) if hwnd == _user.GetForegroundWindow() else None


def _print_client(hwnd, width, height):
    # Bitmap de 32 bits de cima para baixo, sem copiar a área de trabalho.
    header = np.array([40, width, -height, 1 | (32 << 16), 0, 0, 0, 0, 0, 0, 0], np.int32)
    dc, bits = _gdi.CreateCompatibleDC(None), _ptr()
    if not dc:
        raise ctypes.WinError(ctypes.get_last_error())
    old = bitmap = None
    try:
        bitmap = _gdi.CreateDIBSection(dc, header.ctypes.data, 0, ctypes.byref(bits), None, 0)
        if not bitmap or not bits:
            raise ctypes.WinError(ctypes.get_last_error())
        old = _gdi.SelectObject(dc, bitmap)
        if not old or not _user.PrintWindow(hwnd, dc, 3):  # PW_CLIENTONLY | PW_RENDERFULLCONTENT
            raise RuntimeError("Não foi possível ler a janela do PoE 2.")
        buf = (ctypes.c_ubyte * (width * height * 4)).from_address(bits.value)
        pixels = np.ctypeslib.as_array(buf).reshape(height, width, 4)
        return cv2.cvtColor(pixels, cv2.COLOR_BGRA2BGR)
    finally:
        if old:
            _gdi.SelectObject(dc, old)
        if bitmap:
            _gdi.DeleteObject(bitmap)
        _gdi.DeleteDC(dc)


def _capture_active(hwnd):
    if os.name != "nt" or not hwnd:
        raise RuntimeError("O PoE 2 não está em primeiro plano.")
    with _physical_pixels() as physical:
        if not physical or hwnd != _user.GetForegroundWindow() or not _is_game(hwnd) or not (rect := _rect(hwnd)):
            raise RuntimeError("O PoE 2 não está em primeiro plano.")
        image = _print_client(hwnd, *rect[2:])
        if hwnd != _user.GetForegroundWindow() or _rect(hwnd) != rect:
            raise RuntimeError("A janela do PoE 2 mudou durante a captura.")
        if image[::8, ::8].std() < 2:
            raise RuntimeError("Imagem vazia. Use o modo janela ou janela sem bordas.")
        return image


_capturing = threading.Lock()


def capture(hwnd):
    """Captura BGR apenas do cliente ativo verificado. Descarta mudanças de foco ou tamanho."""
    # PrintWindow é síncrono e pode ficar bloqueado se o jogo travar. Mantenha
    # no máximo uma chamada pendente e nunca reaproveite uma imagem atrasada.
    if not _capturing.acquire(blocking=False):
        raise TimeoutError("A janela do PoE 2 ainda não respondeu.")
    frame = Future()

    def read():
        try:
            try:
                image = _capture_active(hwnd)
            finally:
                _capturing.release()
        except BaseException as exc:
            frame.set_exception(exc)
        else:
            frame.set_result(image)

    try:
        threading.Thread(target=read, daemon=True, name="Sekhemas PrintWindow").start()
    except BaseException:
        _capturing.release()
        raise
    return frame.result(timeout=2)
