"""Converte os PNG extraídos por `npx pathofexile-dat` (tools/mappins/files) em renderer/worldmap/act<N>.jpg,
que o painel Mapa do ato usa de fundo. As imagens são arte do jogo: ficam fora do git, cada máquina extrai as suas.
Uso: python tools/mappins/imagens.py   (na raiz do overlay; precisa do Pillow)"""
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "renderer", "worldmap")
os.makedirs(OUT, exist_ok=True)
for n in range(1, 11):
    src = os.path.join(HERE, "files", f"Art@2DArt@UIImages@InGame@WorldPanelMapAct{n}.png")
    if not os.path.exists(src):
        print("faltando:", src)
        continue
    im = Image.open(src).convert("RGBA")
    bg = Image.new("RGB", im.size, (14, 16, 20))
    bg.paste(im, mask=im.split()[3])
    bg.save(os.path.join(OUT, f"act{n}.jpg"), quality=86)
    print("ok", f"act{n}.jpg", im.size)
