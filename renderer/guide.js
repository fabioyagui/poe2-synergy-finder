'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  $('close').addEventListener('click', () => window.guide.close());
  $('ext').addEventListener('click', () => window.guide.external());
  $('title').addEventListener('click', () => window.guide.relayout());
  window.guide.onInfo((info) => {
    $('zone').textContent = info.title || 'Layouts';
    $('sub').textContent = info.sub || 'Definitiv Guide (Cyclon)';
    document.title = (info.title ? info.title + ' · ' : '') + 'Layouts · Definitiv Guide';
    $('hint').style.display = 'none';
  });
})();
