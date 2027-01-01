"""Entrada silenciosa para o Hideout local. Use com pythonw no Windows."""
import ctypes
from pathlib import Path
import sys
import webbrowser

from session_control import busy, local, start, wait_for


def launch():
    if not busy(8790):
        start("hideout", Path(__file__).with_name("serve.py"), "8790", "--central")
        if not wait_for(lambda: busy(8790), 15):
            return "Não consegui iniciar o Hideout. Abra START_HIDEOUT.bat para ver o erro."
    # A aba também funciona com a versão antiga, com instruções para atualizar o processo.
    if not local(8790, "/local/central/status").get("ok"):
        return ("Já existe um serviço antigo na porta 8790. Se for o Hideout, feche a janela "
                "do servidor antigo e abra este atalho de novo. Suas abas podem ficar abertas.")
    if not webbrowser.open("http://127.0.0.1:8790/#central"):
        return "Abra http://127.0.0.1:8790/#central no Chrome."


if __name__ == "__main__":
    try:
        message = launch()
    except OSError as exc:
        message = str(exc)
    if message:
        if sys.platform == "win32":
            ctypes.windll.user32.MessageBoxW(None, message, "Hideout · PoE 2", 0x30)
        else:
            print(message)
