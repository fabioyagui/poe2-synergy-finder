// Busca e alertas por menção. Os resultados ficam nesta aba, fora das consultas de status.
import { h, fill } from '../../js/dom.js';

export function searchPanel(t, msg, locale) {
  const summary = h('summary');
  const unavailable = h('p', { class: 'rd-note', hidden: true }, t('Reinicie o servidor do Hideout para ativar as buscas.'));
  const note = h('p', { class: 'hint', role: 'status' });
  const coverage = h('p', { class: 'hint' });
  const warning = h('p', { class: 'rd-note' });
  const saved = h('div', { class: 'rd-saved' });
  const results = h('div', { class: 'rd-feed rd-results' });
  const groupNames = { all: 'Todas as fontes', speech: 'Voz e CC', team: 'Streamer ou moderação',
    chat: 'Chat e moderação', titles: 'Títulos e clipes' };
  const button = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, t(label));
  const query = h('input', { type: 'search', maxLength: 160, required: true, autocomplete: 'off',
    'aria-label': t('Palavras ou frases'), placeholder: t('Ex. joia cast speed, safira dano crítico') });
  const option = (value, text) => h('option', { value }, text);
  const channel = h('select', { 'aria-label': t('Canal') });
  const group = h('select', { 'aria-label': t('Fonte') },
    Object.entries(groupNames).map(([k, label]) => option(k, t(label))));
  const hours = h('select', { 'aria-label': t('Período') },
    option('24', t('Últimas 24 horas')), option('6', t('Últimas 6 horas')), option('1', t('Última hora')));
  const example = button('Templo do Caos · Empyrian', () => show({
    query: 'Trial of Chaos, chaos trials, Trialmaster, Ultimatum, soul core, chaos loot, chaos farm, chaos farming', group: 'all', channel: 'empyriangaming' }), 'ghost');
  const form = h('form', { onsubmit: e => { e.preventDefault(); submit('search'); } },
    h('div', { class: 'rd-search-line' }, query, h('button', { type: 'submit', class: 'primary' }, t('Pesquisar')),
      button('Criar alerta', () => { if (form.reportValidity()) submit('watch'); })),
    h('div', { class: 'rd-row' }, channel, group, hours, example));
  const clear = button('Apagar histórico de menções', () => {
    if (confirm(t('Apagar só o histórico de menções? Suas buscas e cartões de alerta continuam salvos.'))) send('search-clear');
  }, 'ghost');
  const el = h('details', { class: 'rd-setup rd-search' }, summary, unavailable,
    h('div', { class: 'rd-row' }, coverage, clear),
    h('p', { class: 'hint' }, t('Histórico em memória por até 24 h. Voz e CC dependem do player.')),
    form, h('p', { class: 'hint' }, t('O trecho precisa conter todas as palavras. Separe alternativas com vírgula.')),
    note, results, h('h3', {}, t('Buscas salvas')), saved, warning,
    h('p', { class: 'hint' }, t('Uma menção basta. O celular segue os filtros de Buscas ativas, canais e fontes. Repetições aguardam 10 min por canal e fonte.')),
    h('p', { class: 'hint' }, t('O celular recebe o termo salvo e o link, sem a fala ou a mensagem original.')));
  let busy = false, namesKey, rulesKey, since;
  const clock = s => new Date(s * 1000).toLocaleTimeString(locale);
  function show(rule) {
    query.value = rule.query;
    group.value = rule.group;
    channel.value = rule.channel;
    submit('search');
  }
  function submit(op) {
    send(op, { query: query.value, channel: channel.value, group: group.value, hours: Number(hours.value) });
  }
  function ruleRow(rule, names) {
    const missing = rule.channel && !names.includes(rule.channel);
    const preview = button('Ver resultados', () => show(rule));
    preview.disabled = !!missing;
    return h('div', { class: 'rd-row rd-rule' },
      h('div', {}, h('strong', {}, rule.query), h('p', { class: 'hint' },
        [rule.channel || t('Todos os canais'), t(groupNames[rule.group]),
          missing && t('Canal fora da lista'), !rule.enabled && t('Pausada')].filter(Boolean).join(' · '))),
      preview, button(rule.enabled ? 'Pausar' : 'Retomar', () => send('watch-toggle', { id: rule.id, enabled: !rule.enabled })),
      button('Remover busca', () => {
        if (confirm(t('Remover esta busca e seus próximos avisos?'))) send('unwatch', { id: rule.id });
      }, 'ghost'));
  }
  function card(row) {
    const label = row.source === 'chat' ? t('Mensagem no chat') : msg(row.source);
    return h('article', { class: 'rd-alert' },
      h('div', { class: 'rd-row' }, h('time', {}, new Date(row.at * 1000).toLocaleString(locale)), h('strong', {}, row.channel),
        h('span', { class: 'hint' }, label), row.summary && h('span', { class: 'hint' }, t('Resumo anterior')),
        h('a', { href: row.link || 'https://www.twitch.tv/' + row.channel, target: '_blank', rel: 'noopener noreferrer' },
          t(row.link ? 'Ver na Twitch' : 'Live'))),
      row.before && h('p', { class: 'hint' }, row.before), h('p', {}, row.text),
      row.after && h('p', { class: 'hint' }, row.after));
  }
  async function send(op, params = {}) {
    if (busy) return;
    busy = true;
    note.textContent = op === 'search' ? t('Pesquisando…') : '';
    if (op === 'search') results.replaceChildren();
    try {
      const res = await fetch('/local/radar', { method: 'POST', headers: {
        'Content-Type': 'application/json', 'X-Hideout': 'radar' },
        body: JSON.stringify({ op, ...params }), signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error();
      const s = await res.json();
      if (s.problem) { note.textContent = msg(s.problem); return; }
      if (op === 'search') {
        note.textContent = s.total ? t('Mais recentes') + ' · ' + s.results.length + ' / ' + s.total
          : t('Sem resultados nesse período. Tente menos palavras ou outra fonte.');
        fill(results, s.results.map(card));
      } else {
        update(s);
        if (op === 'search-clear') results.replaceChildren();
        note.textContent = t(op === 'watch' ? 'Aviso ativado para as próximas menções.'
          : op === 'search-clear' ? 'Histórico de menções apagado.' : 'Busca atualizada.');
      }
    } catch { note.textContent = msg('server'); }
    finally { busy = false; }
  }
  function update(s) {
    const names = s.config.channels, rules = s.watches || [];
    const supported = Array.isArray(s.watches);
    unavailable.hidden = supported;
    clear.hidden = form.hidden = !supported;
    const currentKey = JSON.stringify(names);
    if (since !== s.searchSince || namesKey !== currentKey) {
      results.replaceChildren();
      since = s.searchSince;
      const value = channel.value;
      fill(channel, option('', t('Todos os canais')), names.map(n => option(n, n)));
      channel.value = names.includes(value) ? value : '';
      example.hidden = !names.includes('empyriangaming');
      namesKey = currentKey;
    }
    const key = JSON.stringify([names, rules]);
    if (rulesKey !== key) {
      rulesKey = key;
      summary.textContent = t('Buscar menções e criar alertas') + ' · ' + rules.filter(r => r.enabled).length;
      fill(saved, rules.length ? rules.map(r => ruleRow(r, names)) : t('Nenhuma busca salva.'));
    }
    coverage.textContent = [t('Trechos') + ' · ' + (s.indexed || 0).toLocaleString(locale),
      since && t('Coleta desde') + ' ' + clock(since), s.voices?.length ? t('Capturando voz') + ' · ' + s.voices.join(', ') :
        t('Sem voz ativa')].filter(Boolean).join('   |   ');
    warning.textContent = s.searchError ? t('Não foi possível carregar as buscas deste PC.') :
      !s.phone?.enabled || s.phone.exclude.includes('search') ? t('Celular desligado ou buscas desmarcadas. Confira Alertas no celular.') : '';
  }
  return { el, update };
}
