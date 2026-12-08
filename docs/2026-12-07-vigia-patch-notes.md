# Vigia das patch notes (2026-12-07)

Motivo: as notas da 1.0 podem sair a qualquer hora e o começo de liga depende de lê-las cedo (lista de starter
congelada antes do lançamento, hipóteses da desbalanceada). O vigia tira a espera do autor.

## Como funciona
- Fonte principal desde 2026-12-08: o site novo `pathofexile2.com/community`. As notas da 1.0 saíram lá (post 683,
  "Content Update 1.0.0 — Path of Exile 2: Full Release", 2026-12-08 01:14 UTC) e não no fórum, que o vigia lia; o
  autor avisou e a fonte foi acrescentada. A página é um app JavaScript, mas há JSON:
  `internal-api/community/posts?tags[]=patch-notes&sort=new&limit=50` (e `announcement`); a lista sem `sort=new` vem
  da mais antiga e `tags=` sem colchetes é rejeitado. Só posts com `author.staff`; o id ganha o prefixo `c` (c683) para
  não colidir com o fórum. O post em `community/posts/<id>` traz `content` como documento ProseMirror (doc, heading,
  paragraph, bulletList, listItem, text com marks, image), convertido em markdown por `doc_para_texto`; o JSON bruto
  fica ao lado do `.md`. Conferido: 1.0.0 com 227 mil caracteres, 65 títulos, 1720 itens.
- Fontes antigas: fórum oficial "Early Access Patch Notes" (`view-forum/2212`) e "Early Access Announcements" (`2211`). O
  fórum não tem RSS (a URL `/rss` devolve a mesma página HTML), então o HTML é lido direto: uma requisição por fórum.
- Tópicos: `div.title > a[href=/forum/view-thread/ID]` e `span.post_date` na mesma linha da tabela.
- Posts da GGG: notas curtas (hotfix, 0.5.5h) vêm em `tr.staff > td.content-container > div.content`; notas grandes
  (0.5.0, 0.5.5) vêm no formato de notícia `tr.newsPost > td > div.content` com `div.lbox-container` por seção e
  `<style>` embutido. Os dois formatos são extraídos com contagem de divs aninhados (`_div_balanceado`); respostas de
  jogadores (`tr` sem classe) ficam fora. Páginas 2 e 3 só enquanto houver post da GGG.
- Texto: HTML para markdown simples (h2/h3 viram `##`/`###`, `li` vira `- `, `strong` vira `**`, imagens viram
  `![imagem](url)`). Conferido: 0.5.5 (tópico 4000864) com 31 mil caracteres e 205 itens; 0.5.0 (3932540) com 140 mil caracteres e 27 seções.
- Alvo da análise: no fórum, título com "Patch Notes" que não seja hotfix nem versão 0.x (`ALVO_PADRAO`, editável em
  `data/patch/vigia.json`); no site, post com `type` patch_notes que não seja hotfix nem 0.x (`ALVO_SITE`, `alvo_site`),
  porque o título do site não traz "Patch Notes" ("Content Update 1.0.0 — ..."). Hotfixes e anúncios só avisam (toast
  do Windows via WinRT no PowerShell 5.1). Fonte nova numa base já existente só registra o que há na primeira passada.
- Análise: `claude -p` nesta pasta com um prompt privado (`private/prompts/analise-patch-notes.md`, fora do git) e o
  caminho das notas; `--add-dir C:/GameBrain` para o método. Saída em `data/patch/analise/<id>-<hora>.log`; se o login
  da CLI expirou, o estado fica `sem_login` e a verificação seguinte repete.
- Agendamento: `schtasks /Create /SC MINUTE /MO 15` com o `pythonw.exe` do mesmo interpretador (sem janela), modo
  interativo (só com o usuário logado, para o toast aparecer). O script faz `chdir` para a pasta do projeto, então a
  tarefa não precisa de "Iniciar em".

## Testes
`tests/test_patch_watch.py`: leitura do fórum, os dois formatos de post, texto, regra do alvo, primeira verificação
(só registra), tópico novo (baixa, avisa, registra uma vez só), lista do site (só posts da equipe, alvo do site),
documento ProseMirror para markdown e post do site disparando com a fonte nova só registrando. Sem rede.

## Resumo colorido de buffs e nerfs (2026-12-08)
`src/patch_notes_html.py` converte o resumo em markdown (uma linha por mudança com etiqueta BUFF, NERF, MUDANÇA, NOVO ou
REMOVIDO e os marcadores do método) num HTML de arquivo único com a paleta do Finder: etiqueta e números na cor do
sinal, valor antigo (antes de `→` ou entre parênteses) riscado em cinza, marcadores em destaque, filtros por etiqueta e
marcador, busca e índice. Teste em `tests/test_patch_notes_html.py`. O resumo da 1.0 (939 linhas, cinco subagentes por
bloco das notas) fica em `private/docs/` e não vai para o git.
