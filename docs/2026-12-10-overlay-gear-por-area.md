# Overlay: trocas de gear por área, por build (2026-12-10)

Pedido do autor: a campanha precisa destacar quando trocar arma ou peça e em que nível de área as bases importantes
começam a cair, cruzado com a build (Red Vale vale para umas builds e não para outras).

## O que entrou

- `overlay/tools/items.py` grava em `renderer/data/items.js` o bloco `bases`: bases lançadas do RePoE `base_items`
  por classe de item (24 classes: armas marciais e de caster, aljava, escudo, broquel, peitoral, elmo, luva, bota)
  com `lv` (drop level), requisitos, dano médio e APS, armadura/evasão/ES, defesa (`str`, `dex`, `int`, mistas) e a
  skill concedida. Bases `Runeforged`/`Runemastered` (liga Runes of Aldur, 0.5) ficam fora [VERIFY na 1.0].
- `overlay/renderer/gear-lib.js` (as duas janelas): `kit` (classes de item e defesa da build: gear do guia, senão
  gear da etapa do Finder, senão arma padrão da classe), `timeline` (cadeia de trocas por classe: a base nova entra
  quando rende >= 12% sobre a última recomendada na arma, >= 50% na peça), `newsAt`/`swapsAt` (o que passa a cair no
  passo: a 1ª zona da rota com nível >= drop level), `bestNow` (melhor base por slot no ilvl e a próxima troca com a
  zona da rota), `notesFor` (notas de zona filtradas por `for`), `stepHasGear` (selo ⚔ GEAR), `sectionHtml`.
- `overlay/renderer/data/items-notes.js`: notas por zona com `for` (Red Vale: `martial` e `caster` com textos
  diferentes; Riverbank, Cemetery, Abandoned Shrine, Troubled Camp, vendedores).
- Painel: seção Gearing (TROCA DE GEAR, cai a partir daqui, melhor base por slot → próxima troca, afixo `Arma +skills`
  para varinha/cetro/cajado, linha do kit) e selo ⚔ GEAR no cabeçalho da zona e nos passos. Overlay (app.js): o
  mesmo bloco em Itens e o selo nos passos.
- Teste `tests/test_overlay_gear_lib.py` (roda a biblioteca em node sobre os dados reais; pula sem node).

## Tabela e módulo sobre o jogo (mesmo dia, pedido do autor)

- `GearLib.table(kit, steps, idx, lv, equip)`: uma linha por classe do kit com estado `troca` (vermelho: a peça
  equipada da ficha está atrás da base recomendada por >= 12% na arma / 50% na peça, ou arma de outra classe na mão;
  sem ficha, a troca chega nesta zona), `procurar` (verde: a base recomendada agora + o afixo que já rola, por slot:
  arma = dano físico %, varinha/cetro/cajado = +nível de gems, bota = velocidade, peitoral/elmo = vida, luva =
  velocidade de ataque em build marcial) e `ok` (cinza). `tableHtml` desenha no painel (Gearing) e no overlay (Itens).
- Janela `gear.html` (main.js `createGear`, `gear:state` com o retrato do painel + `ficha.equipamento` + classe):
  cartão na borda da tela, config `gear`, hotkey `Ctrl+Alt+G`, capturado em `<png>-gear.png` na captura de dev.
  É a ideia visual para o autor descrever melhor (posição, tamanho, o que entra e o que sai).

## Limites

- Nível de drop é condição necessária, não garantia de drop; a seção diz "pode cair". Nada mede a build.
- Varinha, cetro e cajado não têm número de base no RePoE: a troca é pelo afixo (+nível de gems), mostrado pelos
  limiares já existentes. Escudo e foco comparam pela defesa da base.
- Requisitos de atributo da base aparecem nos dados (`req`) mas ainda não filtram: a build pode não ter o atributo.
- O guia do mobalytics lista gear misto (peças de armadura de mais de uma defesa); o kit fica com a defesa mais
  frequente e diz isso na linha "kit".

## Flasks e charms (mesmo dia, pedido do autor)

- `overlay/renderer/flask-lib.js` (compartilhado pelo painel, pelo overlay e pelo cartão): `kit` (o que a build pede:
  `variant.flasks` do guia Mobalytics, agora extraído por `tools/guia.py` com base e afixos escritos; ou o gear da etapa
  do Finder com "Life Flask", "Mana Flask", "Charm"), `table` (vida, mana, um charm por slot), `sectionHtml` (linha
  "TROCA DE FLASK" com o tier que passa a cair na zona e o vendedor caster da cidade, tabela com as mesmas classes
  `.gear-tb`, fonte dos afixos), `newsAt`, `tierAt`, `modAt`, `charmSlots`.
- Dados: `ITEMS.flasks` em `renderer/data/items.js` (`tools/items.py`, RePoE): tiers de vida e mana com nível de drop,
  recuperação, duração e cargas; charms com nível de drop; famílias de afixo de frasco e charm com os tiers (nível, nome,
  faixa) e em que tipo nascem. As imunidades de frasco do PoE 1 ficam fora (peso de spawn zero no PoE 2).
- Estados: vermelho = tier equipado abaixo do que já cai aqui (sem ficha: um tier novo chega nesta zona) ou charm do
  guia que falta e já cai; verde = tier certo sem afixo bom, ou sugestão; cinza = em dia, com ✓ nos afixos que batem.
  A família do afixo é reconhecida no texto do item (ficha da GGG e guia) por expressão regular, uma por família.
- Guia genérico (método, [VERIFY]) e charms por chefe/ailment: na lib (`GENERIC`, `CHARM_PLAN`, `BOSS_CHARM`); o
  chefe por ato vem de `route.js` ("Charms por boss"). Slots de charm: o cinto da ficha ("Has N Charm Slot"); sem
  ficha, 1 e 2 depois de Ancient Vows [VERIFY].
- Limites: a tabela não lê o nível do personagem (o tier que o vendedor vende sobe com o nível, não com a zona); flask
  unique só aparece como "fora da lista"; "cura minions" não entra no genérico (a lib não sabe se a build é de minion);
  a qualidade (Gentle Crone's Cauldron, Glassblower's) não é lida.
- Teste: `tests/test_overlay_flask_lib.py`.

## Idioma (decisão do autor, mesmo dia)

O módulo inteiro (cartão Gearing, tabela de gear, flasks e charms, cartão sobre o jogo) fica em inglês: rótulos de slot
(`BASE_CLASSES` em `tools/items.py`: 2H Mace, Body Armour, ...), afixos com o texto do jogo ("Healthy: +20-29 to
maximum Life"), categorias do resumo (`ITEMS.summary`: Boots, Life, Res, +Skills, Weapon, Spirit, Life flask, Charm;
`CAT_TOKEN` do painel segue as mesmas chaves), legendas e explicações. O resto do overlay (rota, guia, painel) segue em
português.
