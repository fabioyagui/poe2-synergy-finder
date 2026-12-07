# Vigia das patch notes (2026-12-07)

Motivo: as notas da 1.0 podem sair a qualquer hora e o começo de liga depende de lê-las cedo (lista de starter
congelada antes do lançamento, hipóteses da desbalanceada). O vigia tira a espera do autor.

## Como funciona
- Fonte: fórum oficial "Early Access Patch Notes" (`view-forum/2212`) e "Early Access Announcements" (`2211`). O
  fórum não tem RSS (a URL `/rss` devolve a mesma página HTML), então o HTML é lido direto: uma requisição por fórum.
- Tópicos: `div.title > a[href=/forum/view-thread/ID]` e `span.post_date` na mesma linha da tabela.
- Posts da GGG: notas curtas (hotfix, 0.5.5h) vêm em `tr.staff > td.content-container > div.content`; notas grandes
  (0.5.0, 0.5.5) vêm no formato de notícia `tr.newsPost > td > div.content` com `div.lbox-container` por seção e
  `<style>` embutido. Os dois formatos são extraídos com contagem de divs aninhados (`_div_balanceado`); respostas de
  jogadores (`tr` sem classe) ficam fora. Páginas 2 e 3 só enquanto houver post da GGG.
- Texto: HTML para markdown simples (h2/h3 viram `##`/`###`, `li` vira `- `, `strong` vira `**`, imagens viram
  `![imagem](url)`). Conferido: 0.5.5 (tópico 4000864) com 31 mil caracteres e 205 itens; 0.5.0 (3932540) com 140 mil caracteres e 27 seções.
- Alvo da análise: título com "Patch Notes" que não seja hotfix nem versão 0.x (`ALVO_PADRAO`, editável em
  `data/patch/vigia.json`). Hotfixes e anúncios só avisam (toast do Windows via WinRT no PowerShell 5.1).
- Análise: `claude -p` nesta pasta com um prompt privado (`private/prompts/analise-patch-notes.md`, fora do git) e o
  caminho das notas; `--add-dir C:/GameBrain` para o método. Saída em `data/patch/analise/<id>-<hora>.log`; se o login
  da CLI expirou, o estado fica `sem_login` e a verificação seguinte repete.
- Agendamento: `schtasks /Create /SC MINUTE /MO 15` com o `pythonw.exe` do mesmo interpretador (sem janela), modo
  interativo (só com o usuário logado, para o toast aparecer). O script faz `chdir` para a pasta do projeto, então a
  tarefa não precisa de "Iniciar em".

## Testes
`tests/test_patch_watch.py`: leitura do fórum, os dois formatos de post, texto, regra do alvo, primeira verificação
(só registra) e tópico novo (baixa, avisa, registra uma vez só). Sem rede.
