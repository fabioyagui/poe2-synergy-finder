"""Leitor mínimo de tabelas .datc64 do cliente do PoE 2, com o spec.lua do Export do PoB.

Mesmo formato do `Export/Classes/Dat64File.lua`: 4 bytes com o número de linhas, linhas de largura fixa, o marcador
de 8 bytes 0xBB e a área de dados variáveis (strings UTF-16, listas). Só lê; não grava.
"""
from __future__ import annotations

import re
import struct
from functools import lru_cache
from pathlib import Path

SIZES = {"Bool": 1, "Int": 4, "UInt16": 2, "UInt": 4, "Interval": 8, "Float": 4, "String": 8, "Enum": 4,
         "ShortKey": 8, "Key": 16}
NULL_KEY = 0xFEFEFEFEFEFEFEFE
MARK = b"\xbb" * 8


@lru_cache(maxsize=4)
def load_spec(path: str) -> dict[str, list[dict]]:
    """Tabela -> colunas {name, type, list, refTo} do spec.lua."""
    text = Path(path).read_text(encoding="utf-8", errors="replace")
    spec: dict[str, list[dict]] = {}
    for m in re.finditer(r"^\t(\w+)=\{\n(.*?)^\t\},?$", text, re.S | re.M):
        cols = []
        for c in re.finditer(r"\[\d+\]=\{(.*?)\}", m.group(2), re.S):
            body = c.group(1)
            get = lambda k: (re.search(k + r'="([^"]*)"', body) or [None, ""])[1]
            cols.append({"name": get("name"), "type": get("type"), "refTo": get("refTo"),
                         "list": "list=true" in body})
        spec[m.group(1)] = cols
    return spec


def _utf16(raw: bytes, start: int) -> str:
    end = start
    while end + 1 < len(raw) and raw[end:end + 2] != b"\0\0":
        end += 2
    # o terminador UTF-16 é alinhado em 2; procurar par nulo em posição par a partir do início
    out = bytearray()
    i = start
    while i + 1 < len(raw):
        pair = raw[i:i + 2]
        if pair == b"\0\0":
            break
        out += pair
        i += 2
    return out.decode("utf-16-le", errors="replace")


class Dat:
    def __init__(self, raw: bytes, cols: list[dict]):
        self.raw = raw
        self.cols = cols
        self.count = struct.unpack_from("<I", raw, 0)[0]
        mark = raw.find(MARK, 4)
        self.data = mark if mark >= 0 else len(raw)
        self.row_size = (self.data - 4) // self.count if self.count else 0
        self.offsets = []
        off = 0
        for c in cols:
            self.offsets.append(off)
            off += 16 if c["list"] else SIZES[c["type"]]
        self.spec_size = off

    def _value(self, typ: str, pos: int):
        r = self.raw
        if typ == "Bool":
            return r[pos] == 1
        if typ == "Int":
            return struct.unpack_from("<i", r, pos)[0]
        if typ in ("UInt", "Enum"):
            return struct.unpack_from("<I", r, pos)[0]
        if typ == "UInt16":
            return struct.unpack_from("<H", r, pos)[0]
        if typ == "Float":
            return round(struct.unpack_from("<f", r, pos)[0], 4)
        if typ == "Interval":
            return list(struct.unpack_from("<ii", r, pos))
        if typ == "String":
            return _utf16(r, self.data + struct.unpack_from("<Q", r, pos)[0])
        if typ in ("Key", "ShortKey"):
            v = struct.unpack_from("<Q", r, pos)[0]
            return None if v == NULL_KEY else v
        raise ValueError(typ)

    def row(self, i: int) -> dict:
        base = 4 + i * self.row_size
        out = {}
        for c, off in zip(self.cols, self.offsets):
            pos = base + off
            name = c["name"] or f"_{off}"
            if c["list"]:
                n, start = struct.unpack_from("<QQ", self.raw, pos)
                start += self.data
                size = SIZES[c["type"]]
                out[name] = [self._value(c["type"], start + k * size) for k in range(min(n, 1000))]
            else:
                out[name] = self._value(c["type"], pos)
        return out

    def rows(self) -> list[dict]:
        return [self.row(i) for i in range(self.count)]


def read(path: Path, table: str, spec_path: Path) -> Dat:
    return Dat(Path(path).read_bytes(), load_spec(str(spec_path))[table])
