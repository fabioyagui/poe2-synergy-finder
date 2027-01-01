import { h } from '../../js/dom.js';
import { lang } from '../../js/i18n.js';
import { guide } from './ange-flip-math.js';

const tr = (pt, en) => lang === 'en' ? en : pt;

// Keep the last rendered DOM during the picker and the animation on either side.
// State and expiry checks continue independently in the reader and on the page.
export function keepFrame(previous, x) {
  if (!previous || !x.open || x.error || previous.who !== x.who || previous.turn !== x.turn) return false;
  if (JSON.stringify(previous.rect) !== JSON.stringify(x.rect)) return false;
  return ['list', 'hint'].includes(x.mode) || ['pick', 'reading', 'empty', 'blind'].includes(x.state);
}

export function flipFrame(x, icon) {
  const { name, from, to } = x.flipTarget;
  const rows = guide(x.flip, x.flipTarget);
  const matches = row => x.pair?.includes(row.want) && x.pair.includes(row.have);
  const complete = row => row.q?.stock != null && row.reverse?.stock != null;
  const current = rows.find(matches);
  const next = current && !complete(current) && x.state === 'ok' ? current :
    rows.find(row => !row.q) || rows.find(row => !complete(row));
  const done = rows.filter(complete).length;
  const field = (cls, label, n) => h('div', { class: 'xo-field ' + cls + (name === n ? ' is-item' : '') },
    h('b', {}, label), h('span', {}, icon(n), n));
  const text = x.error ? tr('Verifique o leitor do jogo', 'Check reader') :
    x.state === 'none' ? tr('Sem oferta neste sentido', 'No offer this way') :
      next ? tr('Passe o mouse no Market Ratio para ler os dois lados.', 'Hover over Market Ratio to read both sides.') :
        tr('Pares lidos. Confira o lote e o lucro no Hideout.', 'Pairs read. Check the lot and profit in Hideout.');
  return h('section', { class: 'xo xo-hint' + (x.error || x.state === 'none' ? ' is-stop' : next ? '' : ' is-done') },
    h('header', {}, h('div', { class: 'xo-say' }, h('strong', {}, name + ' · ' + from + ' → ' + to),
      h('small', {}, text)), h('em', {}, done + '/' + rows.length)),
    next && h('div', { class: 'xo-pair' }, field('is-want', 'I WANT', next.want), field('is-have', 'I HAVE', next.have)));
}
