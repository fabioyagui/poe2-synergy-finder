"""python -m src.team --help"""
import argparse
import json
from pathlib import Path
import sys

from .service import run


def main():
    parser = argparse.ArgumentParser(description="Equipe sob demanda do Synergy Finder")
    parser.add_argument("op", choices=["listar", "planejar", "analisar", "memoria"])
    parser.add_argument("objetivo", nargs="?", default="")
    parser.add_argument("--agentes", nargs="+", default=[])
    parser.add_argument("--limite", type=int, default=6)
    parser.add_argument("--xml", type=Path, help="XML exportado pelo Hideout ou PoB 2")
    parser.add_argument("--atual", action="store_true", help="Usar o XML da build ativa no Finder")
    parser.add_argument("--sem-suporte", help="Controle e cópia sem este suporte no grupo principal")
    parser.add_argument("--ia", choices=["codex", "claude"],
                        help="Envia o objetivo, trechos da análise e memória relevante à CLI escolhida")
    parser.add_argument("--chamadas", type=int, default=6, help="Teto de chamadas de IA por análise")
    args = vars(parser.parse_args())
    try:
        if args["xml"]:
            args["xml"] = args["xml"].read_text(encoding="utf-8-sig")
        result = run(args, provider=args.pop("ia"), budget=args.pop("chamadas"))
    except (ValueError, OSError, RuntimeError) as exc:
        parser.error(str(exc))
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
