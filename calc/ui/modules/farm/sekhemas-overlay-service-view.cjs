// Preload isolado. Nomes do registro local viram apenas texto.
const { ipcRenderer } = require('electron');
const channel = 'sekhemas-service';
const $ = selector => document.querySelector(selector);
const currency = { divine: 'Divine', chaos: 'Chaos', exalted: 'Exalted' };
let service, pending = false, ending = false;
const t = (pt, en) => service.lang === 'en' ? en : pt;
const set = (selector, text) => { $(selector).textContent = text; };
const fmt = n => Number(n).toLocaleString(t('pt-BR', 'en'), { maximumFractionDigits: 4 });

function button(text, click) {
  const btn = document.createElement('button');
  btn.textContent = text;
  btn.onclick = click;
  return btn;
}

async function send(action, fields = {}) {
  if (pending) return;
  pending = true;
  ending = false;
  let ok = false;
  try {
    ok = await ipcRenderer.invoke(channel, { action, ...fields });
  } catch { /* O Hideout foi fechado. */ }
  finally { pending = false; }
  if (!ok) {
    if ($('main').hidden) set('#launcher', t('Tentar de novo', 'Retry'));
    else set('#note', t('Alteração recusada. Confira os dados e tente de novo.', 'Change rejected. Check the values and retry.'));
  } else if (action === 'add') $('#name').value = '';
}

function playerRow(player, draft) {
  const row = document.createElement('li');
  const name = player.name;
  const label = document.createElement('span');
  label.textContent = name;
  if (player.here) {
    const here = document.createElement('small');
    here.textContent = t('Visto na área', 'Seen in area');
    label.append(here);
  }
  row.append(label);
  if (player.paid) {
    const paid = document.createElement('b');
    paid.textContent = '✓ ' + fmt(player.amount) + ' ' + currency[service.currency];
    row.append(paid, button(t('Desfazer', 'Undo'), () => send('paid', { name, paid: false })));
  } else {
    const amount = draft || document.createElement('input');
    amount.type = 'number';
    amount.min = '0';
    amount.step = 'any';
    amount.required = true;
    if (!draft) amount.value = service.price;
    amount.title = t('Recebido de ', 'Received from ') + name + ' · ' + currency[service.currency];
    amount.setAttribute('aria-label', amount.title);
    row.append(amount, button(t('Recebi', 'Paid'), () => {
      if (amount.reportValidity()) send('paid', { name, paid: true, amount: amount.valueAsNumber });
    }));
    const remove = button('×', () => send('remove', { name }));
    remove.title = t('Remover ', 'Remove ') + name;
    remove.setAttribute('aria-label', remove.title);
    row.append(remove);
  }
  return row;
}

function draw(_, { expanded, service: state }) {
  const old = $('main').hidden ? null : service;
  service = state;
  const { active, players, price, steps, step, suggestions } = service;
  const paid = players.filter(p => p.paid);
  const total = paid.reduce((sum, player) => sum + player.amount, 0);
  document.documentElement.lang = t('pt-BR', 'en');
  $('#launcher').hidden = expanded;
  $('main').hidden = !expanded;
  $('#launcher').classList.toggle('active', active);
  set('#launcher', active ? 'Service · ' + paid.length + '/' + players.length + t(' pagos', ' paid') :
    t('Vender service', 'Sell service'));
  if (!expanded) {
    if (!active && players.length) {
      const last = document.createElement('small');
      last.textContent = t('Último ', 'Last ') + paid.length + '/' + players.length +
        t(' pagos · ', ' paid · ') + fmt(total) + ' ' + currency[service.currency];
      $('#launcher').append(last);
    }
    ending = false;
    $('#name').value = '';
    return;
  }

  set('#hide', t('Recolher', 'Minimize'));
  set('#progress', (step + 1) + '/' + steps.length);
  set('#title', steps[step].title);
  set('#detail', steps[step].detail);
  set('#back', t('Voltar', 'Back'));
  set('#next', t('Próxima etapa', 'Next step'));
  $('#back').disabled = !step;
  $('#next').disabled = step === steps.length - 1;
  set('label', t('Por cliente', 'Per player'));
  $('#currency').setAttribute('aria-label', t('Moeda', 'Currency'));
  const priceChanged = old?.price !== price || old?.currency !== service.currency;
  if (priceChanged || !old?.active) {
    $('#price').value = price;
    $('#currency').value = service.currency;
  }
  $('#currency').disabled = paid.length > 0;
  set('#save', t('Salvar', 'Save'));
  $('#name').placeholder = t('Nome do personagem', 'Character name');
  set('#add', t('Adicionar', 'Add'));
  $('#roster').hidden = players.length >= 5;
  const seen = $('#suggestions');
  seen.replaceChildren();
  if (players.length < 5 && suggestions?.length) {
    seen.append(t('Vistos na área', 'Seen in area'));
    for (const name of suggestions) seen.append(button(name, () => {
      $('#name').value = name;
      $('#name').focus();
    }));
  }
  if (priceChanged || JSON.stringify(old?.players) !== JSON.stringify(players) || old?.lang !== service.lang) {
    // Uma chegada pode mudar a lista durante a digitação de um valor individual.
    const rows = $('#players');
    const drafts = new Map();
    if (!priceChanged) old?.players.forEach((player, i) => {
      const field = rows.children[i]?.querySelector('input');
      if (field) drafts.set(player.name, field);
    });
    const focused = document.activeElement;
    rows.replaceChildren(...players.map(player => playerRow(player, drafts.get(player.name))));
    if (rows.contains(focused)) focused.focus();
  }
  set('#note', t('Visto na área não confirma entrada nem pagamento. Marque “Recebi” após conferir a troca.',
    'Being seen in the area does not verify entry or payment. Mark paid after checking the trade.'));
  set('#count', players.length + t('/5 clientes · ', '/5 players · ') + paid.length + t(' pagos', ' paid'));
  set('#total', t('Recebido ', 'Received ') + fmt(total) + ' ' + currency[service.currency]);
  set('#end', ending ? t('Confirmar fim', 'Confirm end') : t('Encerrar', 'End service'));
}

window.addEventListener('DOMContentLoaded', () => {
  $('#launcher').onclick = () => send(service.active ? 'expand' : 'start');
  $('#hide').onclick = () => send('hide');
  $('#next').onclick = () => send('step', { step: service.step + 1 });
  $('#back').onclick = () => send('step', { step: service.step - 1 });
  $('#rate').onsubmit = event => {
    event.preventDefault();
    send('price', { price: $('#price').valueAsNumber, currency: $('#currency').value });
  };
  $('#roster').onsubmit = event => {
    event.preventDefault();
    const name = $('#name').value.trim();
    if (name) send('add', { name });
  };
  $('#end').onclick = () => {
    if (ending) return send('end');
    ending = true;
    set('#end', t('Confirmar fim', 'Confirm end'));
  };
  $('#end').onblur = () => {
    ending = false;
    set('#end', t('Encerrar', 'End service'));
  };
  ipcRenderer.on(channel, draw);
});
