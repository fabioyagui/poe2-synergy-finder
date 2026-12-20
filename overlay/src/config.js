'use strict';
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

// O overlay vive em <Finder>/overlay (pacote do PoE2 Synergy Finder): o Finder é a pasta pai, onde ficam as builds
// por etapas (builds-teste/<nome>/etapas.md). Fora do pacote, o caminho antigo do desktop.
const FINDER_ROOT_DEFAULT = (() => {
  const p = path.resolve(__dirname, '..', '..');
  return fs.existsSync(path.join(p, 'app.py')) ? p.split(path.sep).join('/') : 'C:/PoE2/poe2-synergy-finder';
})();

const DEFAULTS = {
  clientTxt: null,
  mode: 'rush',            // rush | pontos | completo
  opacity: 0.92,
  fontScale: 1.0,
  compact: false,
  showSkips: true,
  bounds: null,
  progress: { stepId: null },
  // PoE2 Synergy Finder (etapas da build por loadout): URL local e a build escolhida (caminho do .loadouts.xml)
  finder: { url: 'http://127.0.0.1:8777', build: null, root: FINDER_ROOT_DEFAULT },
  // Build por etapas lida da pasta (aba Regex): caminho do etapas.md escolhido
  regexBuild: null,
  // Guia de build (renderer/data/guides.js): slug do guia escolhido
  buildGuide: null,
  // Checklist 'Antes de começar' (data/tips.js): índices já feitos
  setupDone: {},
  showBuild: true,
  showActMap: true,
  tab: '',
  // Trials de ascendência durante a campanha (Sekhemas no Ato 2, Chaos no Ato 3): ligados por padrão
  asc: true,
  // Janela do guia (📐): posicao/tamanho salvos e se ela acompanha a zona atual do overlay
  guide: { bounds: null },
  guideFollow: true,
  timer: { startedAt: null, splits: {} },
  // Desde 2026-12-05 o painel do 2º monitor é a tela principal: a janela do overlay (por cima do jogo) e a bússola
  // começam desligadas. Ctrl+Alt+H mostra o overlay; Ctrl+Alt+B liga a bússola.
  overlayShown: false,
  compass: { on: false, side: 'left' },
  // HUD mínimo (renderer/hud.html, 2026-12-07): uma linha na borda da tela do jogo, que nunca recebe clique, com
  // ato · área · próximo passo · bônus permanente da área · regex da loja (na cidade) · totais dos bônus. Ligado por
  // padrão (só aparece com a rota posicionada); Ctrl+Alt+U liga/desliga. pos: bottom | top; size e opacity do traço.
  hud: { on: true, pos: 'bottom', size: 1.0, opacity: 0.85, regex: true },
  // módulo de gear sobre o jogo (renderer/gear.js, 2026-12-10): cartão na borda com a tabela da build (vermelho = trocar,
  // verde = procurar). pos: right | left; top em px de 1080; Ctrl+Alt+G liga/desliga.
  gear: { on: true, pos: 'right', top: 260, size: 1.0, opacity: 0.88 },
  // cartão da rotação sobre o jogo (renderer/rot.js, 2026-12-12): a ordem dos botões do guia; só aparece se o guia tem `rot`
  rot: { on: true, pos: 'left', top: 300, size: 1.0, opacity: 0.88 },
  // faixa das cores do filtro sobre o jogo (renderer/filtro.js, 2026-12-20): cola da escala azul -> vermelho no rodapé.
  // bottom e width em px de 1080; center = fração da largura da tela onde fica o meio da faixa; Ctrl+Alt+F liga/desliga.
  // hover: true = modo ativo (passar o mouse na faixa abre a tabela família x cor); false = bloqueado
  filtro: { on: true, hover: true, detalhe: false, bottom: 21, center: 0.5172, width: 820, size: 1.0, opacity: 0.92 },
  // bônus permanentes marcados à mão no painel: id de renderer/data/bonus.js -> true (ganho) | false (por ganhar)
  bonusDone: {},
  // Painel do 2º monitor (renderer/panel.html): ligado, posição/tamanho salvos, aba dos detalhes, tamanho da fonte,
  // bloco de detalhes (abas Zona / Guia / Build / Consertar) aberto ou dobrado
  panel: { on: true, bounds: null, tab: 'zona', fontScale: 1.0, details: false },
  hotkeys: {
    next: 'Ctrl+Alt+Right',
    prev: 'Ctrl+Alt+Left',
    toggleVisible: 'Ctrl+Alt+H',
    // esconder/mostrar tudo o que fica sobre o jogo de uma vez (overlay, guia, bússola, HUD, gear)
    toggleAll: 'Ctrl+Alt+Z',
    toggleClickThrough: 'Ctrl+Alt+L',
    // Ctrl+Alt+C e a copia avancada de item do jogo: o atalho global a roubava do PoE 2.
    toggleCompact: 'Ctrl+Alt+K',
    resetTimer: 'Ctrl+Alt+T',
    settings: 'Ctrl+Alt+O',
    // bússola: "achei o marco", voltar um marco, ligar/desligar
    compassNext: 'F8',
    compassPrev: 'F7',
    toggleCompass: 'Ctrl+Alt+B',
    // painel do 2º monitor: abrir/fechar
    togglePanel: 'Ctrl+Alt+P',
    // HUD mínimo: ligar/desligar
    toggleHud: 'Ctrl+Alt+U',
    // módulo de gear sobre o jogo: ligar/desligar
    toggleGear: 'Ctrl+Alt+G',
    // cartão da rotação sobre o jogo: ligar/desligar
    toggleRot: 'Ctrl+Alt+Y',
    // faixa das cores do filtro sobre o jogo: ligar/desligar
    toggleFiltro: 'Ctrl+Alt+F',
    // faixa do filtro: abrir/fechar a lista completa do que cai em cada cor
    toggleFiltroDetalhe: 'Ctrl+Alt+D',
    // faixa do filtro: modo ativo (o mouse abre a tabela) / bloqueado
    toggleFiltroHover: 'Ctrl+Alt+M',
    // copiar a regex da loja que o HUD e a barra do painel mostram (o HUD não recebe clique)
    copyRegex: 'Ctrl+Alt+R'
  }
};

function configPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function loadConfig() {
  try {
    const raw = fs.readFileSync(configPath(), 'utf8');
    const saved = JSON.parse(raw);
    const hotkeys = { ...DEFAULTS.hotkeys, ...(saved.hotkeys || {}) };
    return { ...DEFAULTS, ...saved, hotkeys, finder: { ...DEFAULTS.finder, ...(saved.finder || {}) }, compass: { ...DEFAULTS.compass, ...(saved.compass || {}) }, panel: { ...DEFAULTS.panel, ...(saved.panel || {}) }, hud: { ...DEFAULTS.hud, ...(saved.hud || {}) }, gear: { ...DEFAULTS.gear, ...(saved.gear || {}) } };
  } catch (e) {
    return JSON.parse(JSON.stringify(DEFAULTS));
  }
}

let saveTimer = null;
function saveConfig(cfg) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(configPath()), { recursive: true });
      fs.writeFileSync(configPath(), JSON.stringify(cfg, null, 2), 'utf8');
    } catch (e) { /* ignore */ }
  }, 150);
}

// Locais candidatos do Client.txt do Path of Exile 2 (standalone, Steam, Epic) nos drives comuns.
function candidateClientPaths() {
  const drives = ['C', 'D', 'E', 'F', 'G'];
  const rel = [
    'Program Files (x86)/Grinding Gear Games/Path of Exile 2/logs/Client.txt',
    'Program Files (x86)/Grinding Gear Games/Path of Exile 2 - poe2_production/logs/Client.txt',
    'Program Files/Grinding Gear Games/Path of Exile 2/logs/Client.txt',
    'Grinding Gear Games/Path of Exile 2/logs/Client.txt',
    'Program Files (x86)/Steam/steamapps/common/Path of Exile 2/logs/Client.txt',
    'Program Files/Steam/steamapps/common/Path of Exile 2/logs/Client.txt',
    'Steam/steamapps/common/Path of Exile 2/logs/Client.txt',
    'SteamLibrary/steamapps/common/Path of Exile 2/logs/Client.txt',
    'Games/Steam/steamapps/common/Path of Exile 2/logs/Client.txt',
    'Games/Path of Exile 2/logs/Client.txt',
    'Program Files/Epic Games/PathOfExile2/logs/Client.txt',
    'Epic Games/PathOfExile2/logs/Client.txt'
  ];
  const out = [];
  for (const d of drives) for (const r of rel) out.push(`${d}:/${r}`);
  return out;
}

// Devolve o Client.txt existente modificado mais recentemente entre os candidatos
// (quem tem Steam e standalone fica com o que jogou por último).
function detectClientTxt() {
  let best = null;
  for (const p of candidateClientPaths()) {
    try {
      const st = fs.statSync(p);
      if (st.isFile() && (!best || st.mtimeMs > best.mtimeMs)) best = { path: p, mtimeMs: st.mtimeMs };
    } catch (e) { /* not there */ }
  }
  return best ? best.path : null;
}

module.exports = { DEFAULTS, FINDER_ROOT_DEFAULT, loadConfig, saveConfig, detectClientTxt, candidateClientPaths };
