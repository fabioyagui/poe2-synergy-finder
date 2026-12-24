// Carrega o motor (WASM) e os dados do jogo. Arquivo grande só é baixado quando a build precisa dele.
import { t } from './i18n.js';
import init, { Engine, reads_data_file } from '../pkg/calc_wasm.js';

const DATA = 'data/';
/** Até este tamanho o arquivo é baixado sempre; acima, só quando a build usa aquela parte. */
const EAGER_BYTES = 512 * 1024;

let manifest = null;
let known = new Set();
const texts = new Map();
let wanted = new Set();
let engine = null;
let engineKey = '';
/** Arquivos de dados que o motor recusou: [{file, error}]. A página mostra; nunca some em silêncio. */
export let problems = [];

export async function start() {
  await init();
  const r = await fetch(`${DATA}manifest.json`);
  if (!r.ok) throw new Error(t('Falta ui/data/manifest.json: rode ui/build.ps1 (ou build.sh).'));
  manifest = await r.json();
  // Arquivo que o motor lê e a página não baixa vira linha sem efeito: quem decide é o motor, não uma lista daqui.
  known = new Set(manifest.files.map((f) => f.name).filter((n) => reads_data_file(n)));
  return manifest;
}

export function hasReport() {
  return Boolean(manifest && manifest.report);
}

export async function fetchReport() {
  const r = await fetch(`${DATA}report.json`);
  if (!r.ok) throw new Error(`report.json: HTTP ${r.status}`);
  return r.json();
}

/** Partes dos dados que um editor pediu (a árvore pede 'passives', o editor de itens pede 'items'...). */
const needs = new Set();

/** Um editor vai precisar destes dados mesmo que a build ainda não os use. Vale no próximo `engineFor`. */
export function need(...kinds) {
  for (const k of kinds) needs.add(k);
}

/** A build precisa deste arquivo grande? Os nomes seguem `gamedata/<versão>/` (CONTRATO.md). */
function uses(file, build) {
  const any = (list) => Array.isArray(list) && list.length > 0;
  if ([...needs].some((k) => file.startsWith(k))) return true;
  if (file.startsWith('passives')) return any(build.passives);
  if (file.startsWith('items')) return any(build.items) || any(build.companions);
  if (file.startsWith('minions')) return any(build.companions) || any(build.skills);
  return any(build.skills) || any(build.items) || any(build.companions);
}

/** Devolve o motor com os dados que esta build pede (baixa o que faltar). O conjunto só cresce. */
export async function engineFor(build) {
  for (const f of manifest.files) {
    if (known.has(f.name) && (f.bytes <= EAGER_BYTES || uses(f.name, build))) wanted.add(f.name);
  }
  const key = [...wanted].sort().join('|');
  if (engine && key === engineKey) return engine;

  await Promise.all(
    [...wanted].filter((n) => !texts.has(n)).map(async (n) => {
      const r = await fetch(`${DATA}${manifest.version}/${n}`);
      if (!r.ok) throw new Error(`${n}: HTTP ${r.status}`);
      texts.set(n, await r.text());
    }),
  );

  // Um arquivo opcional que o motor não consegue ler (outra parte no meio de uma mudança) não derruba a
  // página: sai da lista, o cálculo segue sem ele e o problema fica à vista.
  let names = [...wanted].sort();
  const failed = [];
  for (;;) {
    try {
      const next = new Engine(manifest.version, names, names.map((n) => texts.get(n)));
      if (engine) engine.free();
      engine = next;
      break;
    } catch (e) {
      const message = String(e && e.message ? e.message : e);
      const file = names.find((n) => n !== 'character.json' && message.startsWith(`${n}:`));
      if (!file) throw e;
      failed.push({ file, error: message });
      names = names.filter((n) => n !== file);
    }
  }
  problems = failed;
  engineKey = key;
  return engine;
}

const indexes = new Map();

/** Índice enxuto gerado no build da interface (`ui/tools/build_index.py`): 'skills' ou 'tree'. */
export function fetchIndex(name) {
  if (!indexes.has(name)) {
    indexes.set(name, fetch(`${DATA}index/${name}.json`).then((r) => {
      if (!r.ok) throw new Error(t`Falta ui/data/index/${name}.json: rode ui/build.ps1 (ou build.sh).`);
      return r.json();
    }).catch((e) => { indexes.delete(name); throw e; }));
  }
  return indexes.get(name);
}

export function hasIndex(name) {
  return Boolean(manifest && manifest.index && manifest.index.includes(name));
}

export function info() {
  return engine ? JSON.parse(engine.info()) : null;
}

/** Classes direto de character.json, antes de existir motor (para montar o formulário). */
export async function classes() {
  if (!texts.has('character.json')) {
    const r = await fetch(`${DATA}${manifest.version}/character.json`);
    if (!r.ok) throw new Error(`character.json: HTTP ${r.status}`);
    texts.set('character.json', await r.text());
  }
  return JSON.parse(texts.get('character.json')).classes;
}
