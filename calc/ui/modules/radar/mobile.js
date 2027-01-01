// Preferências do telefone. A lista de alertas e os avisos do Windows continuam independentes.
import { h, fill } from '../../js/dom.js';

export function phonePanel(t, msg, send) {
  const summary = h('summary');
  const topic = h('input', { readOnly: true, 'aria-label': t('Tópico do ntfy'), onclick: e => e.target.select() });
  const note = h('p', { class: 'hint', role: 'status' });
  const outcome = h('p', { class: 'hint' });
  const button = (key, onclick) => h('button', { type: 'button', onclick }, t(key));
  const on = h('input', { type: 'checkbox' });
  const reveal = button('Mostrar tópico', () => {
    if (secret.hidden) send('phone-topic');
    else hide();
  });
  const rotate = button('Trocar tópico', () => {
    if (confirm(t('Parar os envios e gerar outro tópico? Será preciso adicioná-lo no app.'))) send('phone-topic', { rotate: true });
  });
  const secret = h('div', { class: 'rd-row', hidden: true }, topic, rotate);
  const test = button('Testar celular', () => send('phone-test'));
  const save = button('Salvar alertas do celular', () => {
    const exclude = [...options].filter(([, el]) => !el.checked).map(([key]) => key);
    if (on.checked && groups.some(group => !group.querySelector('input:checked'))) {
      note.textContent = t('Marque ao menos uma opção de cada grupo ou desative o envio.');
      return;
    }
    send('phone-save', { enabled: on.checked, exclude });
  });
  save.className = 'primary';
  const options = new Map();
  const groups = [];
  function group(label, choices) {
    const inputs = choices.map(([key, name]) => {
      const box = h('input', { type: 'checkbox' });
      options.set(key, box);
      return h('label', { class: 'rd-option' }, box, name);
    });
    const mark = value => inputs.forEach(row => { row.firstChild.checked = value; });
    const field = h('fieldset', {}, h('legend', {}, label),
      h('div', { class: 'rd-row' }, button('Todos', () => mark(true)), button('Nenhum', () => mark(false))),
      h('div', { class: 'rd-filters' }, inputs));
    groups.push(field);
    return field;
  }
  const choices = h('div');
  const form = h('div', {}, h('label', { class: 'rd-option' }, on, t('Enviar alertas pelo ntfy')),
    choices, h('div', { class: 'rd-row' }, save, test));
  const el = h('details', { class: 'rd-setup rd-phone', hidden: true }, summary,
    h('p', { class: 'hint' }, t('No ntfy do celular, toque em + e adicione o tópico em ntfy.sh. Quem souber o nome pode ler e publicar nele.')),
    h('p', { class: 'hint' }, t('O ntfy recebe o canal, o resumo com mods e preço citado e um link da Twitch. Estes filtros afetam apenas o celular.')),
    h('div', { class: 'rd-row' }, reveal), secret, form, note, outcome);
  let key, configured = false, timer;
  function hide() {
    clearTimeout(timer);
    secret.hidden = true;
    topic.value = '';
    reveal.textContent = t(configured ? 'Mostrar tópico' : 'Gerar tópico');
  }
  el.addEventListener('toggle', () => { if (!el.open) hide(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
  window.addEventListener('pagehide', hide);

  function update(s, op) {
    const p = s.phone;
    el.hidden = !p?.available;
    if (el.hidden) { hide(); return; }
    const names = s.config.channels;
    configured = p.configured;
    form.hidden = !configured;
    if (!configured || op === 'forget') hide();
    else if (secret.hidden) reveal.textContent = t('Mostrar tópico');
    const status = !p.enabled ? t('Desligado') : p.exclude.length ? t('Filtrados') : t('Todos');
    summary.textContent = t('Alertas no celular') + ' · ' + status;
    const stamp = JSON.stringify([names, p.exclude, p.enabled]);
    if (key !== stamp || op === 'phone-save') {
      key = stamp;
      on.checked = p.enabled;
      options.clear();
      groups.length = 0;
      fill(choices,
        group(t('Tipos de alerta'), [['jewel', t('Joias · procura e compras')], ['seeking', t('Procura de outros itens e mods')],
          ['bought', t('Compras de outros itens')], ['build', t('Builds')], ['strategy', t('Estratégias e farm')], ['search', t('Buscas ativas')]]),
        group(t('Fontes'), ['title', 'clip', 'team', 'cc', 'voice', 'chat', 'tip'].map(k => [k, msg(k)])),
        group(t('Canais'), names.map(n => ['@' + n, n])));
      for (const [value, box] of options) box.checked = !p.exclude.includes(value);
      note.textContent = op === 'phone-save' ? t('Preferências salvas.') : '';
    }
    if (s.topic) {
      hide();
      topic.value = s.topic;
      reveal.textContent = t('Ocultar tópico');
      secret.hidden = false;
      timer = setTimeout(hide, 60000);
    }
    const states = { sent: 'Último envio aceito pelo ntfy.', limit: 'Limite do ntfy atingido. Envios em espera.',
      network: 'Falha de conexão com o ntfy.', failed: 'O ntfy recusou o envio.', storage: 'Falha ao ler as preferências do celular.' };
    outcome.textContent = states[p.result] ? t(states[p.result]) + (p.at ? ' ' + new Date(p.at * 1000).toLocaleString() : '') : '';
    if (op === 'phone-test') note.textContent = s.phoneTest === 'sent' ? t('Teste aceito pelo ntfy. Confira o celular.') : '';
  }
  return { el, update, error: message => { note.textContent = message; } };
}
