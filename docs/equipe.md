# Equipe do Synergy Finder

Em **Equipe → O que investigar?**, digite “Veja o que dá pra melhorar na minha build atual” e clique em **Analisar**. Se houver um XML selecionado, ele tem prioridade. Sem arquivo, “minha build”, “build atual” e “meu personagem” consultam o XML ativo no Finder. O painel identifica a fonte usada. A aba do Hideout não é sincronizada automaticamente.

No Finder, abra **Equipe**. Escreva a pergunta, selecione um XML se quiser medir uma build e use **Ver plano**. **Analisar** executa o plano e grava as descobertas. O painel trabalha localmente e não inicia modelos de IA.

No Hideout, use **Calculator → Export → Download XML**. Escolha esse arquivo em **Equipe**. O Finder lê o grupo principal e os conjuntos ativos. Para um teste comparativo, selecione o suporte que quer retirar. O laboratório carrega duas cópias em um motor isolado. O sinal da variação é o resultado sem o suporte menos o original. Uma variação nula não demonstra que o efeito inexiste. A simulação herda as condições e limitações do XML e do PoB instalado.

## Terminal e MCP

Execute na raiz do projeto com Python 3.10 ou superior e o catálogo local já importado.

```powershell
python -m src.team listar
python -m src.team planejar "Intelligence stacking com mana e anéis"
python -m src.team analisar "Power Charge" --agentes skills supports charges --limite 3
python -m src.team analisar "Dano e defesa" --xml build.xml --sem-suporte "Cold Attunement"
python -m src.team analisar "Dano e defesa" --atual
python -m src.team memoria "Power Charge"
```

O MCP do projeto expõe a ação `lab` com `action="equipe"`. O mesmo objeto de parâmetros vai ao POST local `/api/lab/equipe`. Use `op` igual a `listar`, `planejar`, `analisar` ou `memoria`. Envie `objetivo`, `agentes` (IDs opcionais), `limite`, `xml` (conteúdo) e `sem_suporte` conforme necessário. A API não abre caminhos locais enviados pelo cliente. Reinicie o Finder depois de atualizar o código. Instalações MCP que usam uma cópia anterior do servidor precisam atualizar essa cópia.

## Pareceres opcionais por IA

```powershell
python -m src.team analisar "Mana e inteligência" --ia codex --chamadas 3
python -m src.team analisar "Power Charge" --ia claude --chamadas 4
```

Use uma CLI instalada e autenticada. Cada parecer usa uma chamada e pode consumir a cota do provedor escolhido. O limite padrão é seis chamadas em série, independente do teto de especialistas. A CLI de IA recebe o objetivo, contexto do setor, trechos relevantes da memória, evidências e pareceres anteriores. Nunca envie segredos no objetivo. O XML integral fica no processo local. Com Claude, se os perfis locais `poe2-conector`, `poe2-engenheiro` e `poe2-cetico` estiverem disponíveis em `.claude/agents`, suas instruções de método também entram no pedido correspondente. As rotinas existentes de leitura, catalogação e patch continuam independentes. Em caso de falha da CLI, a rodada termina localmente com aviso.

## Ativação e memória

- O orquestrador escolhe até seis especialistas por padrão. O teto configurável vai de um a trinta. O plano mostra a seleção inicial. Na análise automática, um especialista pode chamar outro que ofereça a parte complementar de um recurso. A seleção manual desliga essas expansões por texto. A IA pode pedir um especialista dentro do teto. Cada agente entra uma vez por rodada.
- O conector cruza evidências de setores distintos. O engenheiro propõe o controle e a variante. O validador só inicia o PoB com XML. O cético destaca restrições e falta de prova. A análise local não faz otimização global nem aplica mudanças ao personagem.
- A memória fica em `data/team/memory.sqlite3` (ou sob `POE2_SYNERGY_DATA_DIR`). Só a análise grava. Rodadas idênticas são deduplicadas. O objetivo, o autor, a data, as evidências e as medições ficam separados por versão e impressão digital da build. O histórico sinaliza mudança de catálogo, versão do PoB, camada ou notas locais de patch. Isso depende da atualização dos dados locais.
- Na rodada seguinte entram os registros relevantes gerais e os do mesmo XML, na versão atual. A consulta manual também mostra histórico de outras builds e versões. Pareceres, vínculos de texto e métricas têm estados distintos. O sistema não promove uma sugestão de IA a medição.
