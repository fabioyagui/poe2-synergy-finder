// Exportar para o Path of Building 2: a build atual como código de importação e como XML (Engine.export_pob,
// crate calc-import). Só o que a build do motor guarda vai: um loadout (árvore, itens, skills, config).
import { t, locale } from './i18n.js';
import { h, fill, $ } from './dom.js';
import { engineBuild } from './state.js';
import * as engineHost from './engine.js';

let last = null; // { xml, code, warnings, name }

function fileName(build) {
  const slug = `${build.ascendancy || build.class}-l${build.level}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug || 'build'}.xml`;
}

async function run() {
  const build = engineBuild();
  // O exportador acha o gemId de cada gem nos dados de skills.
  engineHost.need('skills');
  const engine = await engineHost.engineFor(build);
  const r = JSON.parse(engine.export_pob(JSON.stringify(build)));
  last = { ...r, name: fileName(build) };
  return last;
}

function setStatus(text, error = false) {
  const el = $('exportStatus');
  el.textContent = text;
  el.className = error ? 'error-text' : 'hint';
}

function draw(r) {
  $('exportCode').value = r.code;
  const kb = (n) => `${(n / 1024).toLocaleString(locale, { maximumFractionDigits: 1 })} KB`;
  $('exportSize').textContent = t`Código: ${r.code.length.toLocaleString(locale)} caracteres · XML: ${kb(new Blob([r.xml]).size)}`;
  fill($('exportWarnings'),
    r.warnings.length
      ? [h('h3', { class: 'eyebrow' }, t`Não foi para o PoB (${r.warnings.length})`), h('ul', { class: 'plain' }, r.warnings.map((w) => h('li', {}, w)))]
      : h('p', { class: 'hint' }, t('Tudo o que a build guarda coube no arquivo do PoB.')));
}

async function open() {
  setStatus('');
  $('exportCode').value = '';
  fill($('exportWarnings'));
  $('exportSize').textContent = '';
  $('exportDialog').showModal();
  try {
    draw(await run());
    $('exportCode').select();
  } catch (e) {
    last = null;
    setStatus(t`Não exportei: ${e.message || e}`, true);
  }
  for (const id of ['exportCopy', 'exportDownload']) $(id).disabled = !last;
}

async function copy() {
  if (!last) return;
  $('exportCode').select();
  try {
    await navigator.clipboard.writeText(last.code);
    setStatus(t('Código copiado. No PoB: Import/Export Build → Import from website or code → colar → Import.'));
  } catch {
    // Sem permissão de área de transferência: o texto fica selecionado para Ctrl+C.
    setStatus(t('O navegador não deixou copiar sozinho: o código está selecionado, use Ctrl+C.'));
  }
}

function download() {
  if (!last) return;
  const a = h('a', { href: URL.createObjectURL(new Blob([last.xml], { type: 'application/xml' })), download: last.name });
  a.click();
  URL.revokeObjectURL(a.href);
  setStatus(t`${last.name} baixado. No PoB: abra o arquivo na lista de builds (ou copie para a pasta Builds).`);
}

export function wire() {
  $('exportPob').addEventListener('click', open);
  $('exportCopy').addEventListener('click', copy);
  $('exportDownload').addEventListener('click', download);
  $('exportClose').addEventListener('click', () => $('exportDialog').close());
}
