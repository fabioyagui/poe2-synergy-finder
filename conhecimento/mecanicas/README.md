# Fichas das mecânicas de liga (PoE 2)

Uma ficha por mecânica, em Markdown, editável pela página **Mecânicas** do Finder e à mão. Código: `src/conhecimento.py`;
doc: `docs/2026-12-11-mecanicas-de-liga-conhecimento.md`.

Formato de `<slug>.md`:

```
---
nome: Breach
grupo: liga            # liga | mapa | chefes | fora | passadas
farm: breach           # id da mecânica na aba Mecânicas da Farm (src/farm/mecanicas.py), opcional
estado: permanente     # liga (mecânica da liga atual) | permanente | removida | pendente
liga_origem: ...       # liga em que a mecânica nasceu, opcional
atualizado: AAAA-MM-DD
---

## O que é
## Como entrar
## Setup
## Como rodar
## O que cai e como vira moeda
## Dicas e armadilhas
## Fontes
- AAAA-MM-DD · tipo (notas | guia | vídeo | wiki | jogo) · autor, título · URL · confirmado | [VERIFY]
```

Regras: o que não foi confirmado no jogo leva `[VERIFY]` (a página conta as marcas); preço sempre com liga e data;
seções fora da lista são preservadas. `_ligas.json` diz qual é a liga atual e guarda o histórico; a mecânica da liga
atual é a ficha com `estado: liga`. Observações pessoais vão para `private/mecanicas/<slug>.md` (fora do git), nunca aqui.
