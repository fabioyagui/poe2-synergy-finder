"""Apoio dos exportadores: roda `lua/dump.lua` no LuaJIT do PoB e normaliza o JSON cru.

Os arquivos `Data/*.lua` do PoB são executados, não lidos por regex; aqui só se dá forma ao resultado.
A contagem de registros de cada arquivo é conferida contra uma contagem independente (regex sobre o texto).
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
from pathlib import Path

CALC = Path(__file__).resolve().parents[1]
DUMP_LUA = Path(__file__).resolve().parent / "lua" / "dump.lua"


def engine_config() -> dict:
    return json.loads((CALC.parent / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))


def pob_src(arg: str | None = None) -> Path:
    return Path(arg) if arg else Path(engine_config()["pob_src_path"])


def pob_version(src: Path) -> str:
    """Versão do PoB instalado, do manifest.xml ao lado de src/."""
    for manifest in (src.parent / "manifest.xml", src / "manifest.xml"):
        if manifest.exists():
            m = re.search(r'<Version number="([^"]+)"', manifest.read_text(encoding="utf-8"))
            if m:
                return m.group(1)
    raise SystemExit(f"não achei a versão do PoB (manifest.xml) em {src.parent}")


def dump(src: Path, what: str, *extra: str) -> dict:
    """Executa dump.lua com cwd = src do PoB e devolve o JSON cru."""
    lua = engine_config()["luajit_path"]
    fd, tmp = tempfile.mkstemp(prefix=f"pob-dump-{what}-", suffix=".json")
    os.close(fd)
    try:
        run = subprocess.run([lua, str(DUMP_LUA), what, tmp, *extra], cwd=str(src), capture_output=True, text=True,
                             encoding="utf-8", errors="replace")
        if run.returncode != 0:
            raise SystemExit(f"dump.lua {what} falhou ({run.returncode}):\n{run.stderr or run.stdout}")
        return json.loads(Path(tmp).read_text(encoding="utf-8"))
    finally:
        os.unlink(tmp)


DUPLICATES: dict[str, list[str]] = {}


def count_in_source(path: Path, pattern: str) -> int:
    """Contagem independente: ids distintos nas linhas do .lua que abrem um registro (grupo 1 = id).

    Id repetido no mesmo arquivo vale a última definição, como no PoB; os repetidos ficam em DUPLICATES.
    """
    ids = re.findall(pattern, path.read_text(encoding="utf-8"), flags=re.M)
    repeated = sorted({i for i in ids if ids.count(i) > 1}) if len(set(ids)) != len(ids) else []
    if repeated:
        DUPLICATES[f"Data/{path.relative_to(path.parents[1] if path.parent.name != 'Data' else path.parent).as_posix()}"] = repeated
    return len(set(ids))


def check_counts(label: str, got: dict[str, int], expected: dict[str, int]) -> None:
    bad = {f: (got.get(f), expected[f]) for f in expected if got.get(f) != expected[f]}
    if bad:
        raise SystemExit(f"{label}: contagem do dump difere da contagem no texto (dump, texto): {bad}")


# --- forma -------------------------------------------------------------------------------------------------------


def is_fn(v) -> bool:
    return isinstance(v, dict) and v.get("__fn") is True


def has_fn(v) -> bool:
    if is_fn(v):
        return True
    if isinstance(v, dict):
        return any(has_fn(x) for x in v.values())
    if isinstance(v, list):
        return any(has_fn(x) for x in v)
    return False


def number(v):
    """Desfaz o marcador de número não finito do dump (JSON não tem inf/nan): vira texto."""
    if isinstance(v, dict) and "__num" in v:
        return v["__num"]
    return v


def clean(v):
    """Valor cru sem forma própria: só troca os marcadores de número."""
    if isinstance(v, dict):
        if "__num" in v:
            return v["__num"]
        return {k: clean(x) for k, x in v.items()}
    if isinstance(v, list):
        return [clean(x) for x in v]
    return v


def split(table) -> tuple[list, dict]:
    """Tabela Lua mista -> (parte de lista 1..n, parte nomeada). Buraco na parte de lista é erro."""
    if isinstance(table, list):
        return table, {}
    seq = {int(k): v for k, v in table.items() if k.isdigit()}
    named = {k: v for k, v in table.items() if not k.isdigit()}
    if sorted(seq) != list(range(1, len(seq) + 1)):
        raise ValueError(f"lista com buraco: índices {sorted(seq)}")
    return [seq[i] for i in range(1, len(seq) + 1)], named


def keyed(table) -> dict[int, object]:
    """Tabela Lua indexada por inteiro (com ou sem buracos) -> {índice: valor}."""
    if isinstance(table, list):
        return {i + 1: v for i, v in enumerate(table)}
    return {int(k): v for k, v in table.items()}


def true_keys(table) -> list[str]:
    """`{ a = true, b = true }` -> ["a", "b"]. Valor que não é true é erro (não se perde informação calado)."""
    if isinstance(table, list):
        if table:
            raise ValueError(f"esperava conjunto, veio lista {table}")
        return []
    bad = {k: v for k, v in table.items() if v is not True}
    if bad:
        raise ValueError(f"conjunto com valor que não é true: {bad}")
    return sorted(table)


class Flags:
    """Decodifica flags/keywordFlags do PoB (Data/Global.lua) em nomes."""

    def __init__(self, raw: dict):
        self.tables = {name: [(e["name"], int(e["value"])) for e in entries] for name, entries in raw.items()}

    def names(self, table: str, value) -> list[str]:
        value = int(value or 0)
        out, rest = [], value
        for name, bit in self.tables[table]:
            if bit and value & bit == bit and bin(bit).count("1") == 1:
                out.append(name)
                rest &= ~bit
        if rest:
            raise ValueError(f"{table}: bits sem nome em {value:#x}: {rest:#x}")
        return out


def mod(raw: dict, flags: Flags) -> dict:
    """Modificador do PoB (`mod(...)`, `flag(...)`, `skill(...)`) -> forma do JSON.

    `value` ausente = o valor vem do stat do jogo (é o caso normal num statMap).
    """
    tags, named = split(raw)
    out = {"name": named.pop("name"), "kind": named.pop("type")}
    if "value" in named:
        out["value"] = mod_value(named.pop("value"), flags)
    f = flags.names("ModFlag", named.pop("flags", 0))
    k = flags.names("KeywordFlag", named.pop("keywordFlags", 0))
    if f:
        out["flags"] = f
    if k:
        out["keyword_flags"] = k
    if tags:
        out["tags"] = [clean(t) for t in tags]
    if named:
        out["extra"] = clean(named)
    return out


def mod_value(v, flags: Flags):
    """Valor de um mod: número, booleano ou tabela (LIST), que pode trazer outro mod em `mod`."""
    if isinstance(v, dict) and "__num" not in v:
        return {k: (mod(x, flags) if k == "mod" and isinstance(x, dict) and "name" in x else mod_value(x, flags))
                for k, x in v.items()}
    return clean(v)


# --- escrita -----------------------------------------------------------------------------------------------------


def one_line(v) -> str:
    return json.dumps(v, ensure_ascii=False, separators=(",", ":"))


def write(path: Path, head: dict, tables: dict[str, dict]) -> None:
    """Grava `{head..., tabela: {id: registro}}` com um registro por linha (arquivo grande, diff legível)."""
    parts = [f" {one_line(k)}: {json.dumps(v, ensure_ascii=False, sort_keys=True)}" for k, v in head.items()]
    for name, records in tables.items():
        rows = ",\n".join(f"  {one_line(k)}:{one_line(records[k])}" for k in sorted(records))
        parts.append(f" {one_line(name)}: {{\n{rows}\n }}" if rows else f" {one_line(name)}: {{}}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("{\n" + ",\n".join(parts) + "\n}\n", encoding="utf-8", newline="\n")
    print(f"{path.relative_to(CALC)}: {path.stat().st_size} bytes; " +
          ", ".join(f"{name} {len(records)}" for name, records in tables.items()))
