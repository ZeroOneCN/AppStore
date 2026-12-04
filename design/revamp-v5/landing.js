/* =========================================================
   glass-landing-kit · landing.js
   零依赖：主题切换 / 滚动揭示 / 高度折叠
   挂载到 window.LandingKit，同时在 DOMContentLoaded 自动初始化。
   ========================================================= */
(function () {
  'use strict';

  var KIT = (window.LandingKit = window.LandingKit || {});
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function reduced() {
    return !!(mqReduce && mqReduce.matches);
  }

  /* ------------------------------------------------------------------
   * 主题：状态源是 html[data-theme]，首帧恢复必须放在 <head> 内联脚本里
   * （见 starter.html 顶部，本文件只负责点击切换与持久化）
   * ------------------------------------------------------------------ */
  var THEME_KEY = 'kit-theme';

  KIT.theme = {
    get: function () {
      return document.documentElement.getAttribute('data-theme') || 'dark';
    },
    set: function (mode) {
      document.documentElement.setAttribute('data-theme', mode === 'light' ? 'light' : 'dark');
      try { localStorage.setItem(THEME_KEY, mode); } catch (e) { /* 隐私模式忽略 */ }
    },
    toggle: function () {
      this.set(this.get() === 'light' ? 'dark' : 'light');
    },
    init: function () {
      var toggle = this.toggle.bind(this);
      document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
        btn.addEventListener('click', function () { toggle(); });
      });
    }
  };

  /* ------------------------------------------------------------------
   * 滚动揭示：IntersectionObserver 只负责「加类」，动画完全交给 CSS
   * ------------------------------------------------------------------ */
  var KIT_REVEAL_OPTS = { rootMargin: '0px 0px -8% 0px', threshold: 0.08 };

  var revealObserver = null;

  function showAll(els) {
    els.forEach(function (el) { el.classList.add('is-visible'); });
  }

  KIT.reveal = {
    init: function (root) {
      var els = Array.prototype.slice.call((root || document).querySelectorAll('[data-reveal]'));
      if (!els.length) return;

      // 减弱动效 / 无 IO 支持：直接全部可见，不播动画
      if (reduced() || !('IntersectionObserver' in window)) {
        showAll(els);
        return;
      }

      if (!revealObserver) {
        revealObserver = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            var el = entry.target;
            var delay = parseInt(el.getAttribute('data-reveal-delay') || '0', 10);
            if (delay > 0) el.style.animationDelay = delay + 'ms';
            el.classList.add('is-visible');
            revealObserver.unobserve(el);
          });
        }, KIT_REVEAL_OPTS);
      }

      els.forEach(function (el) {
        if (el.classList.contains('is-visible')) return;
        revealObserver.observe(el);
      });
    },

    /* 折叠/展开后调用：把此刻已经进入视口的元素直接点亮，避免留白后再淡入 */
    flushInViewport: function () {
      var vh = window.innerHeight || 0;
      document.querySelectorAll('[data-reveal]:not(.is-visible)').forEach(function (el) {
        var rect = el.getBoundingClientRect();
        if (rect.top < vh && rect.bottom > 0) {
          el.style.animationDelay = '0ms';
          el.classList.add('is-visible');
          if (revealObserver) revealObserver.unobserve(el);
        }
      });
    }
  };

  /* ------------------------------------------------------------------
   * 高度折叠：WAAPI 显式给出 from/to
   * 手写 transition 的经典坑是「写目标高度后再读 offsetHeight，读到的还是起点」，
   * 于是 start === end 直接短路，动画永不发生（见 references/pitfalls.md D1）。
   * WAAPI 全程用数值，不依赖回读，且天然支持中途打断。
   * ------------------------------------------------------------------ */
  var COLLAPSE_DUR = 240;
  var COLLAPSE_EASE = 'cubic-bezier(.22,.61,.36,1)';

  function collapse(el, open, opts) {
    opts = opts || {};
    var dur = reduced() ? 0 : (opts.duration || COLLAPSE_DUR);
    var prev = el.__kitHeightAnim;
    var startH = el.getBoundingClientRect().height;   // ① 当前高度（含动画中间值）

    if (prev) {
      el.__kitHeightAnim = null;
      prev.cancel();                                  // ② 撤销 fill
    }
    /* ③ 显式清掉上一次动画写下的内联 height。
       不清也能跑对——点击方向必然交替，残留值恰好等于本次终点——但那是巧合，
       不是不变量；一旦有人从外部调 collapse() 连续同向两次就会量错。 */
    el.style.height = '';
    el.classList.toggle('is-open', !!open);
    var endH = el.getBoundingClientRect().height;     // ④ 自然高度（此时确无内联高度）

    if (!dur || Math.abs(endH - startH) < 1 || typeof el.animate !== 'function') {
      el.classList.remove('is-sizing');
      el.style.height = '';
      return;
    }

    el.classList.add('is-sizing');
    el.style.height = startH + 'px';

    var anim = el.animate(
      [{ height: startH + 'px' }, { height: endH + 'px' }],
      { duration: dur, easing: COLLAPSE_EASE, fill: 'both' }
    );
    el.__kitHeightAnim = anim;

    anim.onfinish = function () {
      if (el.__kitHeightAnim !== anim) return;  // 已被后续点击接管
      el.__kitHeightAnim = null;
      el.classList.remove('is-sizing');
      el.style.height = '';
      anim.cancel();                            // 释放 fill，交还自动高度
    };
  }

  /* 折叠容器补一个稳定的 id，供按钮的 aria-controls 指过去 */
  var idSeq = 0;
  function ensureId(el) {
    if (!el.id) el.id = 'kit-collapse-' + (++idSeq);
    return el.id;
  }

  function bindCollapse(el) {
    if (el.__kitBound) return;   // 重复 init 不重复绑定（否则一次点击触发两次）
    el.__kitBound = true;

    var root = el.closest('[data-collapse-root]') || el.parentElement;
    var btn = root ? root.querySelector('[data-collapse-toggle]') : null;
    // 文案里的 {n} 按实际隐藏条数替换：条目数变了文案也不会说谎
    var itemCount = el.querySelectorAll('[data-collapse-item]').length;
    function fill(txt) { return String(txt || '').replace('{n}', itemCount); }
    var openLabel = fill(el.getAttribute('data-open-label') || '展开全部');
    var closeLabel = fill(el.getAttribute('data-close-label') || '收起');

    if (btn) {
      btn.type = btn.type || 'button';
      btn.setAttribute('aria-expanded', 'false');
      // 屏幕阅读器需要知道按钮控制的是哪一块；只写 aria-expanded 只表达状态，不表达目标
      btn.setAttribute('aria-controls', ensureId(el));
      // 只在按钮还是空的或只有纯文本时接管文案，避免抹掉按钮内的图标
      setLabel(fill(btn.getAttribute('data-open-label') || openLabel));
      // 没有可折叠条目就没必要显示按钮
      btn.hidden = itemCount === 0;
    }

    // 统一的文案写入：优先改 [data-collapse-label] 子元素，其次纯文本按钮，最后（有图标）放弃接管
    function setLabel(text) {
      if (!btn) return;
      var slot = btn.querySelector('[data-collapse-label]');
      if (slot) { slot.textContent = text; return; }
      if (btn.querySelector('svg, img')) return;
      btn.textContent = text;
    }

    function run(open) {
      collapse(el, open);
      document.documentElement.classList.toggle('kit-no-smooth', true);
      // 结束后恢复平滑滚动并点亮视口内元素
      window.clearTimeout(el.__kitRestore);
      el.__kitRestore = window.setTimeout(function () {
        document.documentElement.classList.remove('kit-no-smooth');
        KIT.reveal.flushInViewport();
      }, (reduced() ? 0 : COLLAPSE_DUR) + 60);

      if (btn) {
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        setLabel(open ? closeLabel : fill(btn.getAttribute('data-open-label') || openLabel));
      }
    }

    if (btn) {
      btn.addEventListener('click', function () {
        run(!el.classList.contains('is-open'));
      });
    }

    KIT.collapse.instances.push({ el: el, open: function () { run(true); }, close: function () { run(false); } });
  }

  KIT.collapse = {
    instances: [],
    /* 程序化控制：LandingKit.collapse.set('#log', true) */
    set: function (target, open) {
      var el = typeof target === 'string' ? document.querySelector(target) : target;
      if (!el) return;
      var inst = this.instances.filter(function (i) { return i.el === el; })[0];
      if (inst) { open ? inst.open() : inst.close(); return; }
      collapse(el, open);
    },
    init: function (root) {
      (root || document).querySelectorAll('[data-collapse]').forEach(bindCollapse);
    }
  };

  /* ------------------------------------------------------------------
   * 自动初始化
   * ------------------------------------------------------------------ */
  function boot() {
    KIT.theme.init();
    KIT.reveal.init();
    KIT.collapse.init();

    document.querySelectorAll('[data-year]').forEach(function (el) {
      el.textContent = String(new Date().getFullYear());
    });

    // 打印/导出 PDF 前点亮全部内容：IO 不会为视口外元素触发，否则打印结果整页空白
    window.addEventListener('beforeprint', function () {
      document.querySelectorAll('[data-reveal]').forEach(function (el) {
        el.classList.add('is-visible');
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
