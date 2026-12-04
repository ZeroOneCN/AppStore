/* 应用仓库 · 设计底稿 v6
   只保留必要的交互：代码切换与复制反馈。
   不做整页滚动淡入 —— 用户对每屏都会看到的进场动画没有耐心。 */

(function () {
  'use strict';

  var tabs = document.querySelectorAll('.code__tabs button');
  var panels = document.querySelectorAll('.code__body');
  var copyBtn = document.querySelector('.code__copy');
  var current = 'curl';

  tabs.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var lang = btn.getAttribute('data-lang');
      if (!lang || lang === current) return;
      current = lang;

      tabs.forEach(function (b) {
        b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
      });
      panels.forEach(function (panel) {
        panel.hidden = panel.getAttribute('data-panel') !== lang;
      });

      if (copyBtn) {
        copyBtn.textContent = '复制';
        copyBtn.setAttribute('data-copy', '#code-' + lang);
      }
    });
  });

  if (!copyBtn) return;

  copyBtn.addEventListener('click', function () {
    var selector = copyBtn.getAttribute('data-copy');
    var panel = document.querySelector(selector);
    if (!panel) return;
    var text = panel.textContent || '';

    var done = function () {
      copyBtn.textContent = '已复制';
      setTimeout(function () {
        copyBtn.textContent = '复制';
      }, 1400);
    };

    var fallback = function () {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try { document.execCommand('copy'); } catch (err) { /* 忽略 */ }
      document.body.removeChild(area);
      done();
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  });
})();
