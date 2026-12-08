"""Resumo de buffs e nerfs em HTML: etiqueta, cor dos números, valor antigo e marcadores."""
from src import patch_notes_html as ph

MD = """# Resumo

Parágrafo em duas
linhas.

## Skills

- **Twister** — NERF: dano 65-171% (80-232%), 1x por 1 s (0.66) ?
- **Shield Wall** — BUFF [só número]: attack time 1 s → 0.8 s
- **Contagion** — NERF [núcleo saiu]: espalha para um inimigo só
- item simples 10%
"""


def test_converter_colore_etiqueta_numeros_e_valor_antigo():
    h = ph.converter(MD)
    assert "<p>Parágrafo em duas linhas.</p>" in h
    assert '<li class="item nerf" data-mk=""><span class="who"><b>Twister</b></span> <span class="tag nerf">NERF</span>' in h
    assert '<span class="n nerf">65-171%</span> (<span class="n old">80-232%</span>)' in h
    assert '<span class="n old">1 s</span> → <span class="n buff">0.8 s</span>' in h
    assert 'data-mk="nucleo-saiu"' in h and '<i class="mk mk-nucleo-saiu">núcleo saiu</i>' in h
    assert 'data-mk="so-numero"' in h
    assert '<span class="dub"' in h
    assert '<li class="plain"><span class="n neutro">10%</span>' in h.replace('<li class="plain">item simples ', '<li class="plain">')
    assert "NERF <b>2</b>" in h and "BUFF <b>1</b>" in h
