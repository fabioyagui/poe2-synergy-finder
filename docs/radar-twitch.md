# Radar da Twitch no Hideout

Acesse [Radar no PC](http://localhost:8790/#radar). O serviço trabalha enquanto o servidor local do Hideout está aberto e o PC está acordado. Fechar a aba não encerra o monitor. Com a conta vinculada e o radar ligado, ele volta quando o servidor é aberto na porta 8790. **Pausar** desliga essa retomada.

## Primeira conexão

1. Na raiz do projeto, instale a dependência de chat com o Python do servidor. Use `py -3 -m pip install --only-binary=:all: --no-deps --target data/hideout/radar-libs "websockets>=15,<17"`. Sem ela, o painel indica que há apenas títulos. Abra o Hideout atualizado.
2. Confira os canais na aba Radar. Aceita entre 1 e 18 nomes ou links de canais, sem duplicatas. Marque **Mostrar avisos do Windows** e use **Testar aviso**. O Windows pode silenciar banners em jogos ou no modo Não Perturbe.
3. Na [Twitch](https://dev.twitch.tv/console/apps/create), ative a autenticação em duas etapas se solicitado e registre seu aplicativo como **Público**, com nome único. Use `http://localhost` se o formulário pedir redirecionamento. Consulte o [guia de cadastro](https://dev.twitch.tv/docs/authentication/register-app/).
4. Em **Gerir**, copie o **Client ID** público. Cole no Hideout e clique em **Gerar código**. No celular ou no PC, entre em [twitch.tv/activate](https://www.twitch.tv/activate) e use o código temporário da tela. Confira o nome do aplicativo e a permissão antes de aprovar. Não forneça senha ou segredo ao Hideout.
5. A primeira autorização inicia o radar. Para trocar canais ou desativar a leitura de chat, clique em **Aplicar mudanças**. O modo econômico usa só títulos de lives e clipes. Os contadores recomeçam a cada ativação.

Para acrescentar canais ao atualizar o servidor sem encerrar uma sessão em andamento, o próximo início aceita um arquivo local opcional `data/hideout/radar-next.json`. O campo `before` contém a lista atual de canais e `add` contém os nomes a acrescentar. A lista precisa coincidir na mesma ordem. O Radar descarta o pedido se você editar os canais antes de reiniciar. O arquivo dispensa credenciais e é removido depois de aplicado.

## Buscar no histórico e receber novas menções

Em **Buscar menções e criar alertas** (**Search mentions and set alerts**), use **Pesquisar** para consultar o que o servidor já recebeu. Clique em **Criar alerta** com os mesmos filtros para avisar sobre ocorrências futuras. Fazer uma pesquisa simples não cria alertas. O período de 1, 6 ou 24 horas vale só para a consulta ao histórico.

- Escolha todos os canais ou apenas um. **Voz e CC** cobre o áudio reconhecido e as legendas nativas. **Chat e moderação** inclui o público e a equipe. Um comentário do chat não comprova a opinião do streamer. Use a gravação para conferir.
- Digite as palavras que devem aparecer juntas em um trecho, em qualquer ordem. Separe alternativas com vírgulas. A busca ignora maiúsculas e acentos e conhece alguns sinônimos em português e inglês. Por exemplo, `joia cast speed, safira dano crítico` aceita uma joia com velocidade de conjuração ou uma safira com dano crítico. Não interpreta perguntas em linguagem natural.
- O atalho **Templo do Caos · Empyrian** preenche uma pesquisa para o canal. Inclui nomes do desafio e pistas como Trialmaster, Ultimatum e Soul Core. Essas palavras podem aparecer em outros contextos. Os resultados indicam a fonte e o horário local. As falas incluem trechos próximos da mesma transmissão quando disponíveis. O link abre o clipe, a gravação cerca de um minuto antes ou, se indisponível, o canal.
- **Buscas salvas** permite ver resultados, pausar, retomar e remover cada busca. Uma única menção pode gerar um aviso, mesmo sem sinal de compra ou descoberta. Para reduzir repetições, a mesma busca espera dez minutos por canal e fonte. Voz e CC compartilham a espera. Confira **Alertas no celular → Tipos de alerta → Buscas ativas** e os filtros de canais e fontes. Uma mensagem isolada do público usa a fonte **Pista de uma pessoa no chat**. Uma busca pausada não impede os alertas normais.
- O servidor mantém em memória até 50 mil trechos por até 24 horas. A consulta exibe até 50 resultados recentes. O histórico começa quando o novo servidor é ligado e pode incluir resumos da atualização e títulos dos clipes recentes dos canais online. Não recupera conversas que já passaram sem coleta. **Apagar histórico de menções** conserva regras e cartões de alerta. Reiniciar o servidor apaga os trechos.
- As regras, até 24 por perfil, ficam em `data/hideout/radar-search.dpapi` protegidas pelo Windows. **Esquecer conta** também as remove. Use apenas termos de jogo. O ntfy recebe o termo salvo que coincidiu com a menção, a fonte, o canal e um link, podendo incluir um resumo do detector quando as duas regras coincidirem. Nenhuma mensagem original ou fala é enviada.

## Alertas no celular

No Windows, abra **Radar → Alertas no celular** (**Phone alerts** em inglês). O envio é opcional. O PC deve estar acordado, com o servidor local e o Radar ligados. Pode fechar o navegador se dispensar o vídeo e as legendas.

1. Instale o [ntfy](https://docs.ntfy.sh/subscribe/phone/) e permita as notificações. Clique em **Gerar tópico** no Hideout. No celular, use **+**, servidor `ntfy.sh` e copie o nome do tópico. Para ver o nome novamente use **Mostrar tópico**.
2. Use **Testar celular** e confirme a chegada no app. A confirmação no PC significa que o serviço aceitou a mensagem.
3. Marque **Enviar alertas pelo ntfy**. Escolha tipos, fontes e canais e clique em **Salvar alertas do celular**. Para receber só joias, clique em **Nenhum** no grupo de tipos e marque **Joias**. As fontes e canais continuam selecionados. Joias têm uma categoria própria que inclui procura e compra relatada. Novos canais entram selecionados.
4. Para pausar só o celular, desmarque o envio e salve. O histórico local e os avisos do Windows são independentes. **Trocar tópico** interrompe o envio até você cadastrar o novo nome no app e reativar. **Esquecer conta** também remove as preferências locais do telefone.

Quem souber o nome pode ler e publicar no tópico público. O nome aleatório e os filtros ficam protegidos pela DPAPI em `data/hideout/radar-phone.dpapi`. O serviço externo recebe o canal, a origem, o tipo, o resumo reconhecido com mods e preços citados e um link da Twitch. Não recebe o histórico de chat, áudio, texto bruto das legendas ou credenciais da Twitch. O ntfy aplica [limites e retenção próprios](https://docs.ntfy.sh/publish/#limitations). Pode haver perdas se a rede falhar, a fila de 80 avisos encher ou a cota se esgotar. As notificações perdidas não são reenviadas ao reiniciar.

## A que horas começam as lives

A lista mostra a faixa de início no horário local do PC e quantas sessões começaram nela. O radar consulta os [metadados da Twitch](https://dev.twitch.tv/docs/api/reference/#get-videos) ao ligar e diariamente. Examina os 24 arquivos mais recentes de cada canal, de qualquer jogo, nos últimos 30 dias. Agrupa interrupções de até 45 minutos e considera as últimas 12 sessões de pelo menos meia hora.

O cálculo procura uma faixa de meia hora que reúna pelo menos 75% dos inícios. Se não houver, procura a faixa de três horas mais frequente. Arredonda os limites para fora em intervalos de 15 minutos. Mostra **Variável** quando nem metade se concentra em três horas e **Poucos dados** com menos de cinco sessões. Os horários servem de estimativa. O monitor segue ligado fora dessas faixas.

## Quando chega um aviso

- O servidor verifica até 18 canais em conjunto a cada 30 segundos. Só processa lives da categoria Path of Exile 2. Títulos com sinais de teste, descoberta, combinação de habilidades ou rendimento podem gerar um alerta já na primeira leitura.
- Enquanto há lives de PoE 2, um único [WebSocket EventSub](https://dev.twitch.tv/docs/eventsub/reference/chat) recebe o chat. O streamer ou um moderador pode gerar um alerta direto. Para sinais gerais de outros participantes, o filtro exige dois autores distintos no mesmo canal em até 120 segundos e um assunto reconhecido, como a mesma gema ou mecânica.
- **Procura** e **Compra relatada** têm prioridade nos avisos, sobretudo para joias. Uma pessoa que mencione intenção ou compra com um item e mod reconhecidos, ou dois mods juntos, pode gerar uma **pista** imediata. A indicação de canal identifica onde apareceu a mensagem. Qualquer espectador pode estar falando da própria build. Uma pista não confirma que o streamer comprou. O filtro do painel restringe a lista visível sem desativar os demais alertas.
- O detector usa expressões em inglês e português, o catálogo local de bases e únicos quando disponível e até cinco mods por alerta. Exemplo de teste — `WTB sapphire 12% increased critical damage bonus and 5% cast speed for Spark 3.5 div`. O preço é apenas o valor citado. Anúncios de venda explícitos são descartados pela triagem de compra.
- Um link de build recorrente divulgado pela equipe do canal estabelece a referência. Uma mudança de link ou um anúncio explícito pode disparar o alerta. O radar não publica comandos, não abre os links automaticamente e não verifica mudanças no conteúdo de um link que permaneceu igual.
- O radar procura títulos de clipes recentes aproximadamente a cada 90–105 segundos, enquanto o canal está em PoE 2. Para um indício no chat ou nas legendas, procura uma [gravação da mesma live](https://dev.twitch.tv/docs/api/reference/videos) e, quando disponível, inclui um link para cerca de um minuto antes. A Twitch pode restringir, atrasar ou remover gravações.
- Os avisos do Windows agrupam rajadas. O painel mostra até 80 indícios em memória, por até 24 horas. O filtro evita repetir o mesmo assunto na sessão por até 24 horas. **Limpar** remove os cartões e preserva o filtro de repetição. Reiniciar o servidor zera o histórico.
- As regras em português e inglês não são prova de novidade global, eficácia ou lucro. Podem ocorrer falsos positivos e omissões. O Radar pode transcrever a voz com a opção de IA local. Ele não lê a imagem, o inventário, os preços da tela ou o DPS. Quedas de conexão, a fase inicial de uma transmissão e o tempo entre consultas podem deixar lacunas.

## Legendas de uma live

Em **Legendas ao vivo**, marque **Reproduzir uma live automaticamente, sem som** para escolher o primeiro canal em PoE 2 na ordem da lista. O painel aguarda a próxima live se não houver nenhuma. Mantém o canal atual até sair de PoE 2. Deixe o player visível para iniciar a transmissão. Sem a captura de voz ativa, minimizar a janela principal ou mudar de aba do navegador interrompe o vídeo automático. A preferência fica neste navegador. Se a Twitch ou o navegador bloquear o início, será preciso dar play. Para escolher manualmente, desmarque a opção, selecione um canal e clique em **Abrir player**. O [player oficial da Twitch](https://dev.twitch.tv/docs/embed/video-and-clips/) fica separado das permissões do Hideout. Apenas uma live por painel. O vídeo usa banda extra, fora do contador de texto. Um fluxo de 2 Mb/s, por exemplo, representa cerca de 900 MB por hora. Use **Fechar player** para encerrar ou saia da aba Radar do Hideout.

O evento `Twitch.Player.CAPTIONS` só aparece quando a transmissão fornece CC no vídeo. Legendas desenhadas na imagem ou em extensões podem não estar disponíveis. A opção de IA abaixo funciona mesmo sem CC. O radar combina até dez segundos de legendas em memória e procura os mesmos sinais no canal de PoE 2 em exibição. Só a identificação do tema entra no alerta, sem salvar falas. A triagem de CC exige o radar ligado. Reproduzir uma live é opcional e não é necessário para acompanhar os outros canais.

## IA local para até três lives

1. No Chrome do PC, com o Radar ligado, deixe uma transmissão de PoE 2 tocando. Se necessário, aperte **Play**. Clique em **Legendas com IA** (**AI captions**) abaixo do vídeo.
2. Na confirmação do Chrome, escolha **esta aba** com áudio. Em inglês, deixe **Also allow tab audio** ligado e clique em **Allow**. O Hideout verifica a [identificação da aba](https://developer.chrome.com/docs/web-platform/capture-handle) e exige saída local silenciosa. Não selecione outra aba, janela ou a tela inteira.
3. O Radar exibe a fala original, sem tradução. Para lives marcadas como português na Twitch, reconhece português. Para as demais, reconhece inglês. **Ainda sem CC** descreve apenas as legendas nativas da Twitch. Confira o indicador **Voz com IA** e o canal abaixo do player. Se aparecer **Sem sinal de áudio**, confira se a live está tocando e se o player não foi silenciado manualmente.
4. Para outra transmissão de PoE 2, escolha o canal em **Outra live em janela separada** e repita a autorização na nova janela. Cada janela acompanha uma live. O servidor admite até três canais diferentes e exibe os nomes em uso. As outras lives continuam cobertas pelo monitor de texto.
5. Use **Parar IA** para desligar a captura e restaurar o som anterior do player. **Fechar player** também interrompe o vídeo. O vídeo automático segue a ordem da lista. Autorizar o áudio é uma ação separada por aba. Após recarregar, trocar de canal ou encerrar a captura, autorize novamente. Uma pausa de até 12 segundos no mesmo player descarta o áudio e permite retomar sem outra confirmação. Uma pausa longa encerra a sessão.

### Posso minimizar o Chrome?

Sim. Primeiro confirme que o nome de cada canal aparece em **Voz com IA**. Você pode minimizar as janelas ou mudar de aba no Chrome. A captura já autorizada continua enquanto o navegador e o player fornecerem áudio. O vídeo continua consumindo internet. O Radar só pode iniciar outra live automática quando voltar a ficar visível.

Deixe a página do Radar aberta em sua própria aba. Use outra aba se quiser navegar por outras telas do Hideout. Sair do Radar na mesma página, recarregar, fechar a janela ou encerrar o compartilhamento finaliza a captura. Se o navegador suspender a página ou o vídeo parar, confira a reprodução e reative a IA se necessário. O monitor de texto continua independente.

O [compartilhamento do Chrome](https://developer.chrome.com/docs/web-platform/screen-sharing-controls) solicita a aba com vídeo e áudio. O Hideout desativa a faixa de vídeo sem ler os quadros. Recebe o áudio digital daquela aba, inclusive sons do jogo, publicidade e outras vozes presentes na transmissão. O microfone, o volume do Windows e os demais aplicativos ficam fora da captura. Não é preciso deixar caixas de som ligadas. O áudio é processado em memória e não é gravado.

Cada aba entrega ao servidor local blocos de seis segundos, com meio segundo de sobreposição, em mono a 16 kHz. Um único Whisper Base na CPU atende os canais em sequência. Se houver atraso, a aba mantém só o próximo bloco mais recente. O atraso inclui a transmissão, a coleta e a fila de processamento. Três vídeos de 2 Mb/s cada usariam juntos cerca de 2,7 GB por hora. A qualidade escolhida na Twitch muda esse valor.

A triagem de joias, mods, compras, builds e farm usa a fala original em português ou inglês. Confira nomes e valores no original e na live, pois a IA pode confundir termos ou falas de terceiros. O alerta usa a fonte **Voz · IA**. Para escolher o que vai ao ntfy, abra **Alertas no celular → Fontes**. O alerta leva o resumo do indício, sem a gravação ou a transcrição.

### Instalação em outro PC

Na raiz do projeto, use o mesmo Python do servidor. O download inicial requer internet.

```powershell
py -3 -m pip install "faster-whisper==1.2.1"
py -3 -c "from faster_whisper import WhisperModel; WhisperModel('base', device='cpu', compute_type='int8')"
```

Reinicie o servidor para aplicar a instalação. Os modelos e as dependências locais ficam fora do Git.

## Privacidade e consumo

A [autorização por dispositivo](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/#device-code-grant-flow) solicita somente `user:read:chat`. A conta pode aparecer na lista do chat. A configuração fica em `data/hideout/radar.json` e a autorização é protegida pela DPAPI do usuário do Windows em `data/hideout/radar.dpapi`, fora da interface e do Git. Em outros sistemas a autorização dura só até fechar o servidor. **Esquecer conta** apaga os dados locais do radar. Para revogar o acesso também na Twitch, remova o aplicativo em [Conexões](https://www.twitch.tv/settings/connections).

A pesquisa usa um cache local de trechos em memória e omite os identificadores de autores. O filtro mascara endereços, links e menções diretas, mas um texto pode conter dados pessoais. A comparação de autores e os eventos de moderação usam hashes temporários no processo. Quando a Twitch entrega um [evento de remoção](https://dev.twitch.tv/docs/eventsub/reference/chat), o cache descarta as mensagens indicadas. No chat acompanhado, a mensagem `!radar off` remove os trechos do próprio participante e o retira das pesquisas durante o processo atual. `!radar on` volta a incluí-lo. O Radar não escreve no chat. Consulte as [condições da Twitch](https://legal.twitch.com/en/legal/developer-agreement/). Só termos reconhecidos, termos de busca configurados e links permitidos entram nos avisos de chat. O reconhecimento da fala roda no PC. O radar não consulta o Trade. **Texto recebido** soma bytes das respostas JSON e dos eventos antes do processamento. A compressão da conexão, cabeçalhos e requisições fazem o tráfego real variar. Para estimar a taxa, compare a diferença do contador em dois horários.

Testes sem acesso à rede, em `calc/ui` — `py -3 -B -m unittest test_radar test_radar_search test_session_control`. Para testar o player sem reproduzir vídeo, rode `node modules/radar/check.mjs`. A versão estática pública exclui este módulo.
