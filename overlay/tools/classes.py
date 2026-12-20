"""Gera renderer/data/classes.js (classes e ascendências do PoE 2) do RePoE ascendancies.json + characters.json.

O Client.txt diz "Nome (Deadeye) is now level 23": depois de ascender, o que aparece é a ascendência. O overlay
precisa mapear ascendência -> classe. Uma classe entra quando tem ao menos uma ascendência em uso (sem [DNT]):
assim Shadow e Duelist entram sozinhos quando o RePoE do 1.0 publicar as ascendências deles.

Uso (na raiz do overlay):  python -I tools/classes.py [--offline]
"""
import json
import os
import sys
import urllib.request
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CACHE = os.path.join(HERE, "cache")
OUT = os.path.join(ROOT, "renderer", "data", "classes.js")
BASE = "https://repoe-fork.github.io/poe2/"


EXTRA = {"Knight": "Duelist", "Master at Arms": "Duelist", "Assassin": "Shadow", "Infiltrator": "Shadow"}


def fetch(name: str, offline: bool) -> object:
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, name)
    if not offline:
        with urllib.request.urlopen(BASE + name, timeout=60) as r, open(path, "wb") as f:
            f.write(r.read())
    with open(path, encoding="utf8") as f:
        return json.load(f)


def main() -> int:
    offline = "--offline" in sys.argv
    asc = fetch("ascendancies.min.json", offline)
    chars = fetch("characters.min.json", offline)
    order = [c["name"] for c in chars]
    asc_of = {}
    for v in asc.values():
        name = v.get("name") or ""
        if v.get("disabled") or name.startswith("[DNT"):
            continue
        c = v.get("character")
        cls = c[1] if isinstance(c, list) and len(c) > 1 else None
        if cls:
            asc_of[name] = cls
    # 1.0 (2026-12-11): o RePoE ainda não publicou Duelist e Shadow. Vêm das notas da 1.0 até lá; o RePoE vence.
    for name, cls in EXTRA.items():
        asc_of.setdefault(name, cls)
    classes = [c for c in order if c in asc_of.values()]
    classes += [c for c in dict.fromkeys(asc_of.values()) if c not in classes]
    out = {"classes": classes, "ascendancyOf": dict(sorted(asc_of.items()))}
    header = (f"/* Gerado por tools/classes.py em {date.today().isoformat()} do RePoE PoE 2 (ascendancies + characters).\n"
              " * classes = as que têm ascendência em uso; ascendancyOf = ascendência -> classe (o log mostra a ascendência\n"
              " * depois de ascender). Não edite à mão: rode o script de novo. */\n")
    with open(OUT, "w", encoding="utf8", newline="\n") as f:
        f.write(header + "window.CLASSES = " + json.dumps(out, ensure_ascii=False, indent=1) + ";\n")
    print(f"{OUT}: {len(classes)} classes ({', '.join(classes)}), {len(asc_of)} ascendências")
    return 0


if __name__ == "__main__":
    sys.exit(main())
