/* 应用仓库 · 后台设计底稿 v6
   交互约定：键盘入口（⌘K）不做动画；按压只给 0.97 的即时反馈。 */

(function () {
  'use strict';

  var body = document.body;

  /* ---------- 角色切换 ---------- */
  var modeButtons = document.querySelectorAll('[data-mode-btn]');
  var consoleLabels = document.querySelectorAll('[data-console-label]');
  var userNames = document.querySelectorAll('[data-user-name]');
  var userRoles = document.querySelectorAll('[data-user-role]');
  var userInitials = document.querySelectorAll('[data-user-initial]');

  function setMode(mode) {
    body.setAttribute('data-mode', mode);
    var isAdmin = mode === 'admin';

    modeButtons.forEach(function (btn) {
      btn.setAttribute('aria-selected', btn.getAttribute('data-mode-btn') === mode ? 'true' : 'false');
    });
    document.querySelectorAll('[data-admin]').forEach(function (el) { el.hidden = !isAdmin; });
    document.querySelectorAll('[data-dev]').forEach(function (el) { el.hidden = isAdmin; });
    consoleLabels.forEach(function (el) { el.textContent = isAdmin ? '管理后台' : '开发者门户'; });
    userNames.forEach(function (el) { el.textContent = isAdmin ? '管理员' : 'zeroonecn'; });
    userRoles.forEach(function (el) { el.textContent = isAdmin ? '管理员' : '开发者'; });
    userInitials.forEach(function (el) { el.textContent = isAdmin ? '管' : 'Z'; });

    // 切换角色后回到概览，避免停留在对方不存在的页面
    openPage('overview');
  }

  modeButtons.forEach(function (btn) {
    btn.addEventListener('click', function () { setMode(btn.getAttribute('data-mode-btn')); });
  });

  /* ---------- 页面切换 ---------- */
  var navItems = document.querySelectorAll('.item[data-page]');
  var pages = document.querySelectorAll('.page');
  var crumb = document.getElementById('crumb');
  var TITLES = {
    overview: '概览',
    apps: '应用管理',
    data: '数据中心',
    accounts: '账号管理',
    logs: '日志中心'
  };

  function openPage(key, scroll) {
    if (!TITLES[key]) return;
    pages.forEach(function (page) { page.classList.toggle('is-on', page.id === 'page-' + key); });
    navItems.forEach(function (item) {
      item.classList.toggle('is-active', item.getAttribute('data-page') === key);
    });

    var label = TITLES[key];
    if (body.getAttribute('data-mode') === 'dev') {
      if (key === 'apps') label = '我的应用';
      if (key === 'data') label = '数据统计';
      if (key === 'logs') label = '操作日志';
    }
    if (crumb) crumb.textContent = label;

    if (scroll !== false) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  navItems.forEach(function (item) {
    item.addEventListener('click', function (event) {
      event.preventDefault();
      openPage(item.getAttribute('data-page'));
    });
  });

  /* ---------- 页内页签（选中态演示） ---------- */
  document.querySelectorAll('.seg').forEach(function (group) {
    group.addEventListener('click', function (event) {
      var btn = event.target.closest('button');
      if (!btn) return;
      group.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-selected', 'false'); });
      btn.setAttribute('aria-selected', 'true');
    });
  });

  /* ---------- 命令面板 ---------- */
  var palette = document.querySelector('[data-palette]');
  var input = palette ? palette.querySelector('.palette__input') : null;
  var list = palette ? palette.querySelector('.palette__list') : null;

  var COMMANDS = [
    { label: '概览', kind: '页面', page: 'overview' },
    { label: '应用管理', kind: '页面', page: 'apps' },
    { label: '数据中心', kind: '页面', page: 'data' },
    { label: '账号管理', kind: '页面', page: 'accounts' },
    { label: '日志中心', kind: '页面', page: 'logs' },
    { label: '新建应用', kind: '操作', action: 'new-app' },
    { label: '创建开发者', kind: '操作', action: 'new-dev' },
    { label: '导出周报', kind: '操作', action: 'export' }
  ];

  var filtered = COMMANDS.slice();
  var active = 0;

  function render() {
    if (!list) return;
    list.innerHTML = '';
    if (!filtered.length) {
      var empty = document.createElement('li');
      empty.innerHTML = '<span class="empty">没有匹配的命令</span>';
      list.appendChild(empty);
      return;
    }
    filtered.forEach(function (cmd, index) {
      var li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.className = index === active ? 'is-active' : '';
      li.innerHTML = '<span>' + cmd.label + '</span><span class="kind">' + cmd.kind + '</span>';
      li.addEventListener('click', function () { run(cmd); });
      list.appendChild(li);
    });
  }

  function filter() {
    var q = (input.value || '').trim().toLowerCase();
    filtered = COMMANDS.filter(function (cmd) {
      return !q || cmd.label.toLowerCase().indexOf(q) !== -1;
    });
    active = 0;
    render();
  }

  function run(cmd) {
    closePalette();
    if (cmd.page) {
      openPage(cmd.page);
      return;
    }
    if (cmd.action === 'new-app' || cmd.action === 'new-dev') {
      openPage('apps');
    }
  }

  function openPalette() {
    if (!palette) return;
    palette.hidden = false;
    input.value = '';
    filter();
    input.focus();
  }

  function closePalette() {
    if (!palette) return;
    palette.hidden = true;
  }

  document.querySelectorAll('[data-open-palette]').forEach(function (btn) {
    btn.addEventListener('click', openPalette);
  });

  if (palette) {
    palette.addEventListener('click', function (event) {
      if (event.target === palette) closePalette();
    });

    input.addEventListener('input', filter);

    input.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        active = Math.min(active + 1, filtered.length - 1);
        render();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        active = Math.max(active - 1, 0);
        render();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        if (filtered[active]) run(filtered[active]);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closePalette();
      }
    });
  }

  document.addEventListener('keydown', function (event) {
    var isOpenKey = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
    if (isOpenKey) {
      event.preventDefault();
      if (palette && palette.hidden) openPalette();
      else closePalette();
      return;
    }
    if (event.key === 'Escape' && palette && !palette.hidden) closePalette();
  });

  /* 初始化 */
  setMode('admin');
})();
