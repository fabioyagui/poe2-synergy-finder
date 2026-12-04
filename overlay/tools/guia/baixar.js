'use strict';
// Baixa um guia de build do Mobalytics (PoE 2) e grava o documento bruto em JSON.
// Uso: npx electron tools/guia/baixar.js mobalytics.gg/poe-2/builds/<slug> <saida.json>
// O site recusa curl/requests (403); uma janela de navegador escondida carrega a página e lê o estado embutido.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
// o Electron sai sem rodar o script se um argumento começar com https://: a URL vai sem o esquema
const [arg, out] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const url = arg && !/^https?:/.test(arg) ? 'https://' + arg : arg;
const say = (m) => { try { fs.appendFileSync(out + '.log', m + String.fromCharCode(10)); } catch (e) {} console.log(m); };
process.on('uncaughtException', (e) => { say('erro: ' + e.stack); app.exit(1); });
if (!url || !out) { console.error('uso: electron tools/guia/baixar.js <url> <saida.json>'); process.exit(2); }
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: { partition: 'guia' } });
  const JS = `(() => { try { const q = window.__PRELOADED_STATE__.poe2State.apollo.graphqlV2.queries;
    for (const k of Object.keys(q)) { const d = q[k].state && q[k].state.data; const a = Array.isArray(d) ? d : [d];
      for (const x of a) { const doc = x && x.game && x.game.documents && x.game.documents.userGeneratedDocumentBySlug; if (doc && doc.data) return JSON.stringify(doc.data); } }
    return null; } catch (e) { return null; } })()`;
  let ok = false;
  try {
    await win.loadURL(url);
    for (let i = 0; i < 20 && !ok; i++) {
      const s = await win.webContents.executeJavaScript(JS).catch(() => null);
      if (s) { fs.writeFileSync(out, s); say('ok ' + s.length); ok = true; break; }
      await new Promise((r) => setTimeout(r, 1500));
    }
    if (!ok) say('nao achei o guia na pagina: ' + (await win.webContents.executeJavaScript('document.title').catch(() => '?')));
  } catch (e) { say('falhou: ' + e.message); }
  app.exit(ok ? 0 : 1);
});
