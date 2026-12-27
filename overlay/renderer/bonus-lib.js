'use strict';
// Bônus permanentes da campanha (data/bonus.js, gerado por tools/bonus.py): quais já foram ganhos e os totais.
// Usado pelo painel (cartão "Bônus permanentes") e pelo HUD mínimo (hud.js). Um bônus conta como ganho quando:
//   1. o autor o marcou no painel (cfg.bonusDone[id] = true; false = "por fazer" e vence as regras abaixo), ou
//   2. o passo da rota em que se ganha já ficou para trás (a rota anda sozinha pelo Client.txt e pelos atalhos), ou
//   3. para pontos de passiva, o Client.txt já contou pontos suficientes ("You have received N Passive Skill Points"),
//      distribuídos na ordem da rota.
// Não é leitura do jogo: é a melhor inferência do overlay. O total de pontos mostrado é o maior entre o que o
// Client.txt contou e o que os passos passados somam.
(function () {
  const BONUS = window.BONUS || [];
  const num = (b) => parseInt((String(b.text || '').match(/\+(\d+)/) || [])[1], 10) || 0;
  function progress(all, curId, cfg, pointsGot) {
    const order = new Map(all.map((s, i) => [s.id, i]));
    const curI = order.has(curId) ? order.get(curId) : -1;
    const done = (cfg && cfg.bonusDone) || {};
    let ptsSeen = 0;
    const list = BONUS.map((b) => {
      const i = b.step ? order.get(b.step) : undefined;
      let ok;
      if (done[b.id] === true) ok = true;
      else if (done[b.id] === false) ok = false;
      else {
        ok = i !== undefined && i < curI;
        if (!ok && b.kind === 'pontos') ok = ptsSeen + (b.n || 2) <= (pointsGot || 0);
      }
      if (b.kind === 'pontos') ptsSeen += b.n || 2;
      return { ...b, ok, idx: i };
    });
    const pts = (f) => list.filter((b) => b.kind === 'pontos' && f(b)).reduce((a, b) => a + (b.n || 0), 0);
    const spirit = (f) => list.filter((b) => b.kind === 'spirit' && f(b)).reduce((a, b) => a + num(b), 0);
    return {
      list,
      total: list.length, done: list.filter((b) => b.ok).length,
      points: Math.min(pts(() => true), Math.max(pointsGot || 0, pts((b) => b.ok))), pointsTotal: pts(() => true),
      spirit: spirit((b) => b.ok), spiritTotal: spirit(() => true)
    };
  }
  // os bônus de uma área (a zona real do Client.txt, senão a do passo), os por ganhar primeiro
  function inArea(p, area) { return p.list.filter((b) => b.area === area).sort((a, b) => (a.ok ? 1 : 0) - (b.ok ? 1 : 0)); }
  window.BonusLib = { progress, inArea };
})();
