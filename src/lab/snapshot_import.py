"""Personagem (JSON da API da GGG, `Get Character`) -> snapshot XML do PoB 2, pelo código de importação do próprio PoB.

O motor headless recebe o JSON do personagem (`import_character`, em `engine/pob-api/API/BuildOps.lua`) e roda
`ImportTab:ImportPassiveTreeAndJewels` e `ImportTab:ImportItemsAndSkills`, os mesmos do botão Import do PoB; o XML sai
por `export_build_xml` e vai para a pasta Builds do PoB 2 como `Snapshot <nome>.xml`, onde `diagnose.find_snapshot`
o encontra (overlay: aba Consertar). Sem credencial: o JSON tem de já estar no Finder (biblioteca, colado na interface
em "Minha conta GGG -> Snapshot JSON oficial") ou vir no corpo do pedido. Baixar da API da GGG continua manual
(2026-12-05): o PoB 2 tem um client_id registrado; o Finder não, e não usa o do PoB."""
from __future__ import annotations

import re
from datetime import datetime
from pathlib import Path

from . import pob_api, service

SNAPSHOT_NAME = "Snapshot {nome}.xml"


def character_of(payload) -> dict:
    """O dicionário do personagem, com ou sem o envelope `{character: {...}}`."""
    if not isinstance(payload, dict):
        raise ValueError("o personagem precisa ser um objeto JSON")
    char = payload.get("character") if isinstance(payload.get("character"), dict) else payload
    if not isinstance(char.get("class"), str) or not char.get("level"):
        raise ValueError("JSON sem `class` e `level`: não é o personagem da API da GGG (Get Character)")
    return char


def to_xml(char: dict, lab=None) -> tuple[str, dict]:
    """Importa o personagem numa build nova do motor e devolve (XML, info do motor: name, class, level, items, nodes)."""
    lab = lab or pob_api.judge_lab()
    lab.req("new_build")
    out = lab.req("import_character", {"character": char}, timeout=120)
    if not out.get("ok"):
        raise RuntimeError(out.get("error") or "o motor não importou o personagem")
    return lab.export_xml(), out.get("character") or {}


def safe_name(name: str) -> str:
    return re.sub(r"[^\w\- ]+", "_", str(name or "personagem")).strip() or "personagem"


def save_snapshot(payload, lab=None, folder: Path | None = None) -> dict:
    """Converte e grava `Snapshot <nome>.xml` na pasta Builds do PoB 2 (ou em `folder`). Devolve caminho e resumo."""
    char = character_of(payload)
    folder = Path(folder) if folder else service._pob_builds_dir()
    if folder is None:
        raise FileNotFoundError("pasta Builds do PoB 2 não encontrada (Documents/Path of Building (PoE2)/Builds)")
    xml, info = to_xml(char, lab)
    path = folder / SNAPSHOT_NAME.format(nome=safe_name(char.get("name")))
    path.write_text(xml, encoding="utf-8")
    return {"ok": True, "path": str(path), "nome": char.get("name"), "classe": info.get("class") or char.get("class"),
            "nivel": info.get("level") or char.get("level"), "liga": info.get("league") or char.get("league"),
            "itens": info.get("items"), "nos": info.get("nodes"), "gravado_em": datetime.now().isoformat(timespec="seconds"),
            "fonte": "JSON da API da GGG importado pelo código do PoB 2 (ImportTab) no motor headless"}
