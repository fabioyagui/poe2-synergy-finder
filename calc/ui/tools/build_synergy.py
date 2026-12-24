"""Mapa do Synergy Finder para a página. Uso: python build_synergy.py <ui/data/index>

Lê `src/economy.py` do Finder (textos do RePoE e do PoB, com as regras que dizem quem produz, lê, gasta ou amplia cada
recurso) e grava `synergy.json`. A nota de âncora e o eixo são os do Finder; a página só filtra, cruza com a build aberta
e mede no motor. É leitura de texto por regra: pista, não prova.

  res   [[nome, categoria, 1 se genérico]]
  rec   [[nome, tipo, ascendência, base ou dono, [linhas], aviso]]
  edges [[recurso, verbo, registro, linha, nota de âncora, eixo]]   (índices nas listas acima, em `verbs` e em `axes`)
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))

from src import economy  # noqa: E402

VERBS = ["PRODUCES", "CONSUMES", "READS", "REPLICATES", "CONVERTS", "LIMITS", "UNLOCKS", "AMPLIFIES"]


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    out = pathlib.Path(sys.argv[1])
    world = economy.current_map()
    names = sorted(world.resources)
    res_at = {n: i for i, n in enumerate(names)}
    records, rec_at, place = [], {}, []
    for r in world.records:
        # o mesmo nó repetido na árvore (nome e texto iguais) vira um registro só
        key = (r["name"], r["kind"], r["ascendancy"], r["owner"], tuple(r["lines"]))
        if key not in rec_at:
            rec_at[key] = len(records)
            records.append([r["name"], r["kind"], r["ascendancy"], r["owner"], list(r["lines"]), r.get("note") or ""])
        place.append(rec_at[key])
    axes, edges, seen = [], [], set()
    for e in world.edges:
        if e["verb"] not in VERBS or "{" in world.records[e["i"]]["name"]:
            continue  # menção sem verbo reconhecido não diz nada sobre a ligação; nome com {0} é molde, não peça
        rec = place[e["i"]]
        lines = records[rec][4]
        if e["text"] not in lines:
            lines.append(e["text"])
        axis = economy.axis_of(e["text"])
        if axis not in axes:
            axes.append(axis)
        row = (res_at[e["resource"]], VERBS.index(e["verb"]), rec, lines.index(e["text"]), world._anchor_score(e, False), axes.index(axis))
        if row not in seen:
            seen.add(row)
            edges.append(row)
    linked = sorted({e[2] for e in edges})
    new_at = {old: i for i, old in enumerate(linked)}  # registro sem nenhuma ligação não entra
    data = {
        "source": {"repoe": (world.meta.get("import") or {}).get("repoe_version"), "gaps": (world.meta.get("pob_items") or {}).get("lacunas")
                   if isinstance(world.meta.get("pob_items"), dict) else None},
        "verbs": VERBS, "axes": axes,
        "res": [[n, world.resources[n]["category"], 1 if n in economy.UNIVERSAL else 0] for n in names],
        "rec": [records[i] for i in linked],
        "edges": [[a, b, new_at[c], d, s, x] for a, b, c, d, s, x in edges],
    }
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    (out / "synergy.json").write_text(text, encoding="utf-8", newline="\n")
    print(f"synergy: {len(data['rec'])} peças, {len(edges)} ligações, {len(names)} recursos, {len(text.encode()) // 1024} KB")


if __name__ == "__main__":
    main()
