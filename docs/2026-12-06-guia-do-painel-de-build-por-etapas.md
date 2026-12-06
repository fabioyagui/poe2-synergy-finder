# Build por etapas do Finder na aba Guia do painel (2026-12-06)

Pedido do autor: seguir a build Smith of Kitava Shield Wall (`builds-teste/starter-warrior-shieldwall-smith/`, aprovada no
juiz em 2026-12-06) no painel do 2º monitor durante a campanha, como os guias do Mobalytics. Até aqui o painel só mostrava
guias importados do site (`overlay/tools/guia.py` → `renderer/data/guides.js`).

## O que entrou

- `src/lab/guide_export.py`: `python -m src.lab.guide_export <pasta> --name "..." [--slug] [--author] [--url] [--sem-guides]`
  lê os `L<nível>.xml` da pasta e escreve `overlay/tools/guia/<slug>.guia.json` no formato do `guides.js`, depois roda o
  `guia.py` (via `guide_import.regenerate_guides`).
  - Variante por ato: a etapa de nível mais próximo do fim do ato. Fins de ato pelos inícios de ato de
    `stages.RESIST_PENALTY` (A1 15, A2 32, A3 45, A4 53) e o interlúdio até `MAPS_LEVEL − 1` (64); empate fica com a etapa
    de nível menor; `L<nível> respec - <motivo>.xml` substitui a etapa do mesmo nível (é o estado depois do respec).
    Na build do Smith: A1 L15, A2 L31, A3 L45, A4 L60, interlúdio L65.
  - Gems: grupos sem `source` (os concedidos por item ou nó ficam de fora), a 1ª gem é a ativa, as outras são supports,
    `lv` = nível da gem, `set: 2` quando o slot é o conjunto trocado.
  - Árvore: ids na ordem do XML (a ordem de alocação que `stages` preserva), `ord` = notáveis e keystones pelo nome (opção
    da classe nos nós trocáveis), `ascIds`/`asc` da ascendência, `pts`/`ascPts`.
  - Gear: bases equipadas por slot (flasks e charms de fora), sem o sufixo "(Weapon 1)" do lab; raro/unique na 3ª linha
    do texto do PoB, mágico/normal na 2ª. Regex: última linha das `Notes` (a regex do vendedor que `stages` grava); ato sem
    regex própria herda a do anterior.
  - Ícones: nós pela arte do `tree.json` (`tree_view.icon_url`), gems pelo `icon_dds_file` e bases pelo `visual_identity`
    do RePoE (`src/assets.py`), convertidos para o CDN do Mobalytics (`tree_view.ICON_PREFIX`, pasta `4k` removida: o CDN
    não a tem). Retratos: `classes/icon/<classe>.jpg` e `ascendancies/icon/poe-2-<ascendência>.jpg` no mesmo CDN
    (conferidos com HTTP 200 para Warrior e Smith of Kitava). Na build do Smith os 99 nomes citados receberam ícone.
  - `fonte: {tipo: "etapas", pasta, etapas}` no guia, para saber de onde veio.
- `overlay/tools/guia.py`: junta `tools/guia/*.guia.json` aos guias do site e `fill_icons` completa, em qualquer guia, os
  nomes sem ícone pelo ícone que outro guia já traz para o mesmo nome. O `.passos.json` (aviso, "como jogar" por ato,
  passos por zona) vale igual para os dois tipos.
- `overlay/renderer/panel.js`: o botão "abrir o guia" só aparece quando o guia tem `url`.
- `overlay/tools/guia/starter-warrior-shieldwall-smith.passos.json`: aviso (PoB 0.5.5, juiz 2026-12-06, ×2 do muro não
  modelado, refazer na 1.0) e "como jogar" por ato, tirados de `ancora.md` e `etapas.md` da pasta. Sem passos por zona.
- Testes: `tests/test_guide_export.py` (fins de ato, escolha da etapa por ato com respec, gems/árvore/gear/regex/ícones de
  uma pasta sintética com árvore de mentira, `fill_icons` do `guia.py`).

## Conferido

Captura de desenvolvimento do painel (`--userdata` próprio, sem `--overlayshot`) com o guia escolhido e a aba Guia de
build aberta: retrato, título "Smith of Kitava · Shield Wall (starter SSF) · Warrior Smith of Kitava · Finder (lab) ·
2026-11-08", aviso, gems do Ato 2 (Shield Wall L9 com Heavy Swing, Efficiency I, Brutality I; Fortifying Cry; Sunder;
Infernal Cry; Shockwave Totem; Herald of Ash; Shield Charge) com ícones, árvore de 38 pontos desenhada, Smith's
Masterwork e Flowing Metal com ícone e texto. O rodapé "GUIA DE BUILD · Ato 2 · etapa L31" e a regex da build
(`regexBuild`) continuam os do plano escolhido em "seguir".

## Limites

- `updated` é a data do arquivo de etapa mais novo (2026-11-08), não a do juiz.
- O painel escolhe a variante pelo ato da zona atual; a etapa mostrada é a do fim do ato, não a do nível do jogador
  (o cartão "seguir" com a build por etapas continua sendo o lugar do nível exato).
- `req` (atributos exigidos) fica vazio: o XML da etapa não traz a soma de requisitos; o painel mostra só o que tem.
- Nenhum ícone é baixado pelo Finder: são URLs do CDN, como nos guias do site; se o CDN mudar, as iniciais voltam.
