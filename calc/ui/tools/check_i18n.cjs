// Confere se todo texto que passa por t`...` / t('...') tem tradução. Uso: node --expose-internals ui/tools/check_i18n.cjs
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const fs = require('fs');
const path = require('path');

const ui = path.join(__dirname, '..');
const norm = (s) => s.replace(/\s+/g, ' ').trim();
let missing = 0;
for (const lang of fs.readdirSync(path.join(ui, 'i18n'))) {
  const dict = JSON.parse(fs.readFileSync(path.join(ui, 'i18n', lang), 'utf8'));
  const seen = new Set();
  const check = (key, file) => {
    const k = norm(key);
    if (dict[k] !== undefined || seen.has(k) || !/[A-Za-zÀ-ú]{2}/.test(k.replace(/\{\d+\}/g, ''))) return;
    seen.add(k); missing += 1; console.log(`${lang} ${file}: ${k}`);
  };
  for (const file of fs.readdirSync(path.join(ui, 'js'))) {
    const walk = (n) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (n.type === 'CallExpression' && n.callee.name === 't' && n.arguments[0]?.type === 'Literal') check(n.arguments[0].value, file);
      if (n.type === 'TaggedTemplateExpression' && n.tag.name === 't') check(n.quasi.quasis.map((q, i) => (i ? `{${i - 1}}` : '') + q.value.cooked).join(''), file);
      for (const k in n) if (k !== 'type') walk(n[k]);
    };
    walk(acorn.parse(fs.readFileSync(path.join(ui, 'js', file), 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' }));
  }
}
console.log(missing ? `${missing} sem tradução` : 'tudo traduzido');
process.exitCode = missing ? 1 : 0;
