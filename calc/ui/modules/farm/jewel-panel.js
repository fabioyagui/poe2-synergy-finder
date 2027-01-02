import { h } from '../../js/dom.js';
import { lang, locale } from '../../js/i18n.js';
import { style } from './common.js';
import { jewelGroups, jewelExamples, jewelFilter, pairScreen } from './jewel-regex.js';

style('jewel-panel.css');
const tr = (pt, en) => lang === 'pt' ? pt : en;
const number = new Intl.NumberFormat(locale, {maximumFractionDigits: 2});
export const jewelLabel = tr('Regex de joias', 'Jewel regex');
const shopCount = n => n === 1 ? tr('1 loja', '1 shop') : n + tr(' lojas',' shops');
const itemCount = n => n === 1 ? tr('1 joia', '1 jewel') : n + tr(' joias',' jewels');

function copyRow(text, title) {
  if (!text) return h('small', {class:'jr-warning'}, tr('Use o filtro manual para separar estes mods.', 'Use manual filters to separate these mods.'));
  const status = h('span', {role:'status'});
  const input = h('input', {type:'text', readOnly:true, value:text, title:text, spellcheck:false,
    'aria-label':title, onfocus:e => e.target.select()});
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = tr('Copiado', 'Copied');
    } catch {
      input.focus();
      input.select();
      status.textContent = 'Ctrl+C';
    }
  };
  return h('div', {class:'jr-copy'}, input,
    h('button', {type:'button', onclick:copy, 'aria-label':tr('Copiar ', 'Copy ') + title}, tr('Copiar', 'Copy')),
    h('small', {}, text.length + '/250', status));
}

function combo(group, select) {
  const {base, mods, lines, count, shops, min, max, med} = group;
  const price = count && (min === max ? number.format(min) : number.format(min) + '–' + number.format(max));
  const tone = ['Ruby','Sapphire','Emerald'].includes(base) ? base.toLowerCase() : 'other';
  return h('article', {class:'jr-card jr-' + tone},
    h('div', {class:'jr-heading'}, h('strong', {}, base), count && h('b', {}, price + ' div')),
    count && h('small', {}, itemCount(count), ' · ', shopCount(shops), min !== max && ' · ' + tr('mediana ', 'median ') + number.format(med) + ' div'),
    h('div', {class:'jr-mods'}, (lines || mods).map(line => h('span', {}, line))),
    h('div', {class:'jr-line'},
      h('small', {class:count && shops < 2 ? 'jr-warning' : ''}, count === 1 ? tr('Caso isolado', 'Single example') :
        count && shops === 1 ? tr('Uma loja só', 'One shop only') : mods.length + ' mods'),
      select && h('button', {type:'button', onclick:() => select(mods)}, tr('Marcar juntos', 'Select together'))),
    copyRow(jewelFilter(group), base + ' · ' + mods.length + ' mods'));
}

// A run page has permanent examples. The live shop report always uses its
// own period, price band and exclusions and never invents observations.
export function jewelPanel(pool, select) {
  const report = pool ? jewelGroups(pool) : null;
  const cards = report?.cards ?? jewelExamples;
  const screen = pairScreen(cards);
  const grid = rows => h('div', {class:'jr-grid'}, rows.map(c => combo(c,select)));
  const title = h('div', {class:'jr-heading'}, h('strong', {}, tr('Joias para conferir', 'Jewels worth checking')),
    report && h('span', {}, itemCount(report.count), ' · ', shopCount(report.shops), tr(' · 7 dias',' · 7 days')));
  if (!cards.length) return h('section', {class:'jr-panel'}, title, h('p', {},
    tr('Nenhuma joia com dois mods e preço conhecido nessa amostra.', 'No jewel with two mods and a known price in this sample.')));
  return h('section', {class:'jr-panel'}, title,
    report && h('p', {}, tr('Preços pedidos de anúncios que saíram. Pode ter sido venda ou retirada. As marcas manuais ficam separadas.',
      'Asking prices of listings that disappeared. They may have sold or been withdrawn. Manual selections are separate.')),
    screen && h('div', {class:'jr-screen'},
      h('div', {}, h('strong', {}, tr('Triagem rápida', 'Quick scan')),
        h('small', {}, tr('Um par completo já destaca a joia. Depois confira os outros mods.', 'One complete pair highlights a jewel. Then check the other mods.'))),
      copyRow(screen.text, tr('triagem de pares', 'pair scan')),
      h('details', {}, h('summary', {}, tr('Pares incluídos', 'Included pairs') + ' · ' + screen.pairs.length),
        screen.pairs.map(p => h('div', {}, p.base, ' · ', p.labels.join(' + '))))),
    h('p', {}, tr('Cole no stash em inglês. Cada cartão procura a base e os mods juntos. Confira os valores e mods com textos parecidos.',
      'Paste in the English stash. Each card looks for the base and mods together. Check rolls and similar mod wording.')),
    grid(cards.slice(0,3)),
    cards.length > 3 && h('details', {}, h('summary', {}, tr('Mais combinações', 'More combinations') + ' · ' + (cards.length-3)),
      grid(cards.slice(3))));
}

export function chestJewels() {
  return h('details', {class:'jr-presets'}, h('summary', {}, jewelLabel + tr(' · filtros rápidos', ' · quick filters')), jewelPanel());
}
