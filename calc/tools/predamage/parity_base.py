"""Roda o `oracle/parity.py` só nos arquivos de caso escolhidos (para medir o efeito de uma mudança enquanto outras
partes ainda escrevem casos novos em outros arquivos).

Uso: python calc/tools/predamage/parity_base.py [--antes AAAA-MM-DD] [prefixo de arquivo ...] [-- opções do parity]
Entram os arquivos de `oracle/cases/` modificados antes da data (padrão: nenhum corte) e os que começam por um dos
prefixos. Ex.: python calc/tools/predamage/parity_base.py --antes 2026-12-24 42-ataque3-predamage 44-infernalist
"""
import datetime, json, sys
from pathlib import Path
CALC = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(CALC / "oracle"))
import parity  # noqa: E402

argv = sys.argv[1:]
rest = argv[argv.index("--") + 1:] if "--" in argv else []
argv = argv[:argv.index("--")] if "--" in argv else argv
before = None
if "--antes" in argv:
    i = argv.index("--antes")
    before = datetime.datetime.fromisoformat(argv[i + 1]).timestamp()
    del argv[i:i + 2]
prefixes = tuple(argv)


def load_cases(only, reais=False):
    cases = []
    for path in sorted((parity.ORACLE / "cases").glob("*.json")):
        if not ((before and path.stat().st_mtime < before) or (prefixes and path.name.startswith(prefixes))):
            continue
        loaded = json.loads(path.read_text(encoding="utf-8"))
        cases.extend(loaded if isinstance(loaded, list) else [loaded])
    cases = [c for c in cases if ("xml" in c) == reais]
    return [c for c in cases if not only or only.lower() in c["name"].lower()]


parity.load_cases = load_cases
sys.argv = [sys.argv[0]] + rest
sys.exit(parity.main())
