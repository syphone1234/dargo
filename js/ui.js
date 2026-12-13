/* ==========================================================================
   ui.js — интерфейс «Дарго» (общий для index.html и collections.html)
   1. Утилиты и форматирование цен
   2. Рендер контента из data.js (тексты, меню, шаги, маркиза, подборки, FAQ)
   3. Появление страницы: прелоадер (первый визит) или шторка (повторный/переход)
   4. Переходы между страницами: «свет из коробки» заливает экран
   5. Коробка на главной: наведение и клик (связь с scene.js)
   6. Кастомный курсор
   7. Магнитные кнопки
   8. Tilt-эффект карточек
   9. Шапка (прячется/появляется) и мобильное меню
   10. Счётчик FPS (добавьте ?fps к адресу: index.html?fps)

   Событие window «dargo:ready» — «страница открылась, можно анимировать».
   Его слушают scene.js и scroll.js.
   ========================================================================== */
(function () {
  'use strict';

  var D = window.DARGO || {};
  var doc = document;
  var root = doc.documentElement;
  var page = root.getAttribute('data-page') || 'home';
  var hasGsap = !!window.gsap;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* ------------------------------------------------------------------------
     1. Утилиты
     ------------------------------------------------------------------------ */

  // Безопасно достаёт значение по пути «a.b.c»
  function get(obj, path) {
    return path.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj);
  }

  // 1200 → «1 200 ₽» (неразрывные пробелы)
  function formatPrice(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₽';
  }

  // Подстановка шаблонов {packaging}, {commissionPercent} из DARGO.prices
  function tpl(str) {
    return String(str).replace(/\{(\w+)\}/g, function (m, key) {
      var v = D.prices && D.prices[key];
      if (v == null) return m;
      return /Percent$/.test(key) ? v + ' %' : formatPrice(v);
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Текст из data.js → безопасный HTML: шаблоны цен + *акцент*
  function rich(str) {
    return escapeHtml(tpl(str)).replace(/\*(.+?)\*/g, '<em class="accent">$1</em>');
  }
  function plain(str) { return tpl(str).replace(/\*/g, ''); }

  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }

  function scene() { return window.DargoScene; }
  function lenis() { return window.DargoScroll && window.DargoScroll.lenis; }

  // Делимся утилитами с другими скриптами
  window.DargoUI = { formatPrice: formatPrice, tpl: tpl, rich: rich };

  /* ------------------------------------------------------------------------
     2. Рендер контента из data.js
     ------------------------------------------------------------------------ */

  var SPARK_SVG = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 0c1.5 11 7.5 17 20 20-12.5 3-18.5 9-20 20-1.5-11-7.5-17-20-20 12.5-3 18.5-9 20-20z"/></svg>';
  var ARROW_SVG = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // Ссылка из меню с учётом страницы: на подборках якоря ведут на главную
  function navHref(href) {
    if (page !== 'home' && href.charAt(0) === '#') return 'index.html' + href;
    if (page === 'collections' && href === 'collections.html') return '#top';
    return href;
  }

  function renderLines(el, lines) {
    if (!el || !lines) return;
    el.innerHTML = lines.map(function (line) { return '<span class="line">' + rich(line) + '</span>'; }).join('');
  }

  function render() {
    // Тексты по data-text и подписи для скринридеров по data-aria
    $$('[data-text]').forEach(function (el) {
      var v = get(D, el.getAttribute('data-text'));
      if (v != null && typeof v !== 'object') el.innerHTML = rich(v);
    });
    $$('[data-aria]').forEach(function (el) {
      var v = get(D, el.getAttribute('data-aria'));
      if (v != null) el.setAttribute('aria-label', plain(v));
    });

    // Цены по data-price
    $$('[data-price]').forEach(function (el) {
      var v = D.prices && D.prices[el.getAttribute('data-price')];
      if (v != null) el.textContent = formatPrice(v);
    });

    // Меню (в шапке и в подвале)
    $$('[data-nav]').forEach(function (ul) {
      ul.innerHTML = (D.nav || []).map(function (item) {
        var current = page === 'collections' && item.href === 'collections.html';
        return '<li><a href="' + escapeHtml(navHref(item.href)) + '"' + (current ? ' aria-current="page"' : '') + '>' +
          escapeHtml(item.label) + '</a></li>';
      }).join('');
    });

    // Заголовки по строкам
    renderLines($('#hero-title'), D.hero && D.hero.title);
    renderLines($('#c-title'), D.collections && D.collections.title);

    // Чипсы под кнопками
    var chips = $('[data-hero-chips]');
    if (chips && D.hero && D.hero.chips) {
      chips.innerHTML = D.hero.chips.map(function (c) { return '<li>' + rich(c) + '</li>'; }).join('');
    }

    // Шаги «Как это работает»
    var stepsEl = $('[data-steps]');
    var navEl = $('[data-steps-nav]');
    if (stepsEl && D.steps) {
      stepsEl.innerHTML = D.steps.map(function (s, i) {
        return '<li class="step' + (i === 0 ? ' is-active' : '') + '" data-step="' + i + '">' +
          '<div class="step__head">' +
            '<span class="step__mask"><span class="step__anim step__num" aria-hidden="true">' + escapeHtml(s.num) + '</span></span>' +
            '<h3 class="step__mask"><span class="step__anim step__title">' + rich(s.title) + '</span></h3>' +
          '</div>' +
          '<p class="step__mask"><span class="step__anim step__text">' + rich(s.text) + '</span></p>' +
          (s.note ? '<span class="step__anim step__note">' + rich(s.note) + '</span>' : '') +
        '</li>';
      }).join('');
    }
    if (navEl && D.steps) {
      navEl.innerHTML = D.steps.map(function (s, i) {
        return '<button type="button" class="how__dot' + (i === 0 ? ' is-active' : '') + '" data-goto-step="' + i + '"' +
          ' aria-label="Шаг ' + (i + 1) + ': ' + escapeHtml(s.title) + '">' +
          escapeHtml(s.num) + ' <span>' + escapeHtml(s.title) + '</span></button>';
      }).join('');
    }

    // Маркиза: одна группа (scroll.js продублирует её для бесшовности)
    $$('[data-marquee]').forEach(function (track, idx) {
      var items = (D.marquee || []).slice();
      if (idx % 2) items.reverse();
      track.innerHTML = '<div class="marquee__group">' + items.map(function (t) {
        return '<span class="marquee__item">' + escapeHtml(t) + SPARK_SVG + '</span>';
      }).join('') + '</div>';
    });

    var C = D.collections || {};
    var items = C.items || [];

    // Превью подборок на главной
    var teasers = $('[data-teasers]');
    if (teasers) {
      teasers.innerHTML = items.map(function (it) {
        return '<li class="teaser" data-tilt="6">' +
          '<a class="teaser__link" href="collections.html#' + escapeHtml(it.id) + '" data-cursor="' + escapeHtml(get(D, 'ui.cursorOpen') || 'Открыть') + '">' +
            '<span class="teaser__media"><img src="' + escapeHtml(it.image) + '" alt="' + escapeHtml(it.alt || '') + '" loading="lazy" decoding="async" width="480" height="480"></span>' +
            '<span class="teaser__num">' + escapeHtml(it.num) + '</span>' +
            '<span class="teaser__title">' + rich(it.short || it.title) + '</span>' +
          '</a>' +
        '</li>';
      }).join('');
    }

    // Оглавление на странице подборок
    var index = $('[data-c-index]');
    if (index) {
      index.innerHTML = items.map(function (it) {
        return '<li><a href="#' + escapeHtml(it.id) + '"><span>' + escapeHtml(it.num) + '</span>' + rich(it.title) + '</a></li>';
      }).join('');
    }

    // Галерея подборок
    var gallery = $('[data-gallery]');
    if (gallery) {
      gallery.innerHTML = items.map(function (it) {
        return '<li class="coll" id="' + escapeHtml(it.id) + '" data-coll>' +
          '<div class="coll__media"><img class="coll__img" src="' + escapeHtml(it.image) + '" alt="' + escapeHtml(it.alt || '') + '" decoding="async" width="480" height="480"></div>' +
          '<div class="coll__body">' +
            '<span class="coll__num" aria-hidden="true">' + escapeHtml(it.num) + '</span>' +
            '<h2 class="coll__title">' + rich(it.title) + '</h2>' +
            '<p class="coll__text">' + rich(it.text) + '</p>' +
            '<dl class="coll__facts">' +
              '<div><dt>' + rich(C.forWhoLabel || 'Для кого') + '</dt><dd>' + rich(it.forWho) + '</dd></div>' +
              '<div><dt>' + rich(C.whyLabel || 'Чем интересно') + '</dt><dd>' + rich(it.why) + '</dd></div>' +
            '</dl>' +
            (it.tags ? '<ul class="coll__tags">' + it.tags.map(function (t) { return '<li>' + rich(t) + '</li>'; }).join('') + '</ul>' : '') +
            '<a class="btn btn--dark coll__cta" href="index.html#quiz" data-magnetic="0.3"><span class="btn__label">' + rich(C.cta || 'Собрать такой подарок') + '</span><span class="btn__icon" aria-hidden="true">' + ARROW_SVG + '</span></a>' +
          '</div>' +
        '</li>';
      }).join('');
      var total = $('[data-gallery-total]');
      if (total) total.textContent = String(items.length).padStart(2, '0');
    }

    // FAQ
    var faq = $('[data-faq]');
    if (faq && D.faq) {
      faq.innerHTML = D.faq.map(function (f) {
        return '<details class="faq__item"><summary>' + rich(f.q) + '</summary><p>' + rich(f.a) + '</p></details>';
      }).join('');
    }

    $$('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
  }

  /* ------------------------------------------------------------------------
     3. Появление страницы
        • первый визит на главную — прелоадер с лентой;
        • повторный визит / переход со страницы на страницу — шторка «из света».
     ------------------------------------------------------------------------ */
  var finished = false;
  function ready() {
    if (finished) return;
    finished = true;
    window.DARGO_READY = true;
    doc.body.classList.remove('is-loading');
    try { sessionStorage.setItem('dargo-visited', '1'); } catch (e) {}
    window.dispatchEvent(new CustomEvent('dargo:ready'));
  }

  var tEl = $('.transition');
  var tFill = tEl && $('.transition__fill', tEl);
  var tWord = tEl && $('.transition__word', tEl);

  function initEntrance() {
    var pre = $('#preloader');
    var arriving = root.classList.contains('is-arriving');

    if (arriving || !pre) {
      if (pre) pre.parentNode.removeChild(pre);
      arrive();
    } else {
      preloader(pre);
    }
  }

  // Шторка открывается снизу вверх
  function arrive() {
    if (!tEl || !hasGsap || reduced) {
      root.classList.remove('is-arriving');
      ready();
      return;
    }
    tEl.classList.add('is-active');
    var tl = gsap.timeline({
      onComplete: function () {
        root.classList.remove('is-arriving');
        tEl.classList.remove('is-active');
        gsap.set([tFill, tWord], { clearProps: 'all' });
      }
    });
    tl.fromTo(tWord, { opacity: 1, y: 0 }, { opacity: 0, y: -20, duration: 0.45, ease: 'power2.in' }, 0.15)
      .fromTo(tFill, { clipPath: 'inset(0% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 100% 0%)', duration: 1.1, ease: 'power4.inOut' }, 0.3)
      .add(ready, 0.7);
  }

  function preloader(el) {
    if (!hasGsap) {
      el.parentNode.removeChild(el);
      ready();
      return;
    }
    doc.body.classList.add('is-loading');
    var countEl = $('#preloaderCount');
    var counter = { v: 0 };
    var paths = $$('.pl-draw', el);

    paths.forEach(function (p) {
      var len = p.getTotalLength();
      p.style.strokeDasharray = len;
      p.style.strokeDashoffset = len;
    });

    gsap.timeline()
      .from('.preloader__text, .preloader__count', { y: 20, opacity: 0, duration: 0.6, ease: 'power3.out', stagger: 0.08 })
      .to(paths[0], { strokeDashoffset: 0, duration: 1.2, ease: 'power2.inOut' }, 0)
      .to(paths.slice(1), { strokeDashoffset: 0, duration: 0.8, ease: 'power3.out', stagger: 0.1 }, 0.55)
      .to('.pl-knot', { scale: 1, duration: 0.6, ease: 'back.out(3)' }, 1.1);

    var countTween = gsap.to(counter, {
      v: 90, duration: 1.6, ease: 'power2.out',
      onUpdate: function () { countEl.textContent = Math.round(counter.v); }
    });

    var minTime = new Promise(function (r) { setTimeout(r, reduced ? 150 : 1650); });
    var loaded = new Promise(function (r) {
      if (doc.readyState === 'complete') r();
      else window.addEventListener('load', r, { once: true });
    });
    var fonts = (doc.fonts && doc.fonts.ready) ? doc.fonts.ready.catch(function () {}) : Promise.resolve();

    var exited = false;
    function exit() {
      if (exited) return;
      exited = true;
      countTween.kill();
      gsap.to(counter, {
        v: 100, duration: 0.35, ease: 'power1.out',
        onUpdate: function () { countEl.textContent = Math.round(counter.v); }
      });
      gsap.timeline({ delay: 0.3, onComplete: function () { if (el.parentNode) el.parentNode.removeChild(el); } })
        .to('.preloader__inner', { y: -40, opacity: 0, duration: 0.55, ease: 'power3.in' })
        .to('.preloader__layer--main', { clipPath: 'inset(0% 0% 100% 0%)', duration: 1.05, ease: 'power4.inOut' }, '-=.15')
        .to('.preloader__layer--under', { clipPath: 'inset(0% 0% 100% 0%)', duration: 1.05, ease: 'power4.inOut' }, '-=.9')
        .add(ready, '-=.75');
    }

    Promise.all([minTime, loaded, fonts]).then(exit);
    setTimeout(exit, 6000); // страховка
  }

  /* ------------------------------------------------------------------------
     4. Переходы между страницами
        Любая ссылка на другую .html-страницу сайта уходит через шторку:
        круг тёплого света раскрывается из точки клика (или из коробки).
     ------------------------------------------------------------------------ */
  var leaving = false;

  function go(href, opts) {
    opts = opts || {};
    if (leaving) return;
    leaving = true;
    try { sessionStorage.setItem('dargo-visited', '1'); } catch (e) {}
    if (!tEl || !hasGsap || reduced) { window.location.href = href; return; }

    var w = window.innerWidth, h = window.innerHeight;
    var x = opts.x != null ? opts.x : w / 2;
    var y = opts.y != null ? opts.y : h / 2;
    var r = Math.ceil(Math.hypot(Math.max(x, w - x), Math.max(y, h - y))) + 20;
    var delay = opts.delay || 0;

    var l = lenis();
    if (l) l.stop();
    tEl.classList.add('is-active');
    tFill.style.setProperty('--tx', x + 'px');
    tFill.style.setProperty('--ty', y + 'px');

    gsap.fromTo(tFill,
      { clipPath: 'circle(0px at ' + x + 'px ' + y + 'px)' },
      { clipPath: 'circle(' + r + 'px at ' + x + 'px ' + y + 'px)', duration: 1.05, ease: 'power3.inOut', delay: delay,
        onComplete: function () { window.location.href = href; } });
    gsap.fromTo(tWord, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out', delay: delay + 0.55 });
  }

  function initTransitions() {
    doc.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      var href = a.getAttribute('href');
      if (!href || href.charAt(0) === '#' || /^[a-z]+:/i.test(href)) return; // якоря и внешние ссылки — не наши
      if (!/\.html(#.*)?$/.test(href)) return;
      e.preventDefault();

      // Клик по 3D-коробке: сначала коробка открывается, камера «влетает» внутрь
      if (a.hasAttribute('data-box-hit') && scene()) {
        var delay = scene().open();
        var pt = scene().screenPoint() || { x: e.clientX, y: e.clientY };
        go(href, { x: pt.x, y: pt.y, delay: delay });
        return;
      }
      var rect = a.getBoundingClientRect();
      go(href, {
        x: e.clientX || rect.left + rect.width / 2,
        y: e.clientY || rect.top + rect.height / 2
      });
    });

    // Вернулись кнопкой «Назад» (страница восстановлена из кэша) — убираем шторку
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      leaving = false;
      root.classList.remove('is-arriving');
      if (tEl) {
        tEl.classList.remove('is-active');
        if (hasGsap) gsap.set([tFill, tWord], { clearProps: 'all' });
      }
      var l = lenis();
      if (l) l.start();
      if (scene() && scene().reset) scene().reset();
      ready();
    });
  }

  /* ------------------------------------------------------------------------
     5. Коробка на главной: невидимая ссылка [data-box-hit] поверх 3D
     ------------------------------------------------------------------------ */
  function initBox() {
    var hit = $('[data-box-hit]');
    if (!hit) return;
    function on() { if (scene()) scene().setHover(true); }
    function off() { if (scene()) scene().setHover(false); }
    hit.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') on(); });
    hit.addEventListener('pointerleave', off);
    hit.addEventListener('focus', on);
    hit.addEventListener('blur', off);
  }

  /* ------------------------------------------------------------------------
     6. Кастомный курсор
     • растёт на ссылках и кнопках (.is-hover)
     • на элементах с data-cursor="Текст" показывает подпись (.is-label)
     ------------------------------------------------------------------------ */
  function initCursor() {
    var cursor = $('.cursor');
    if (!cursor || !finePointer || !hasGsap) return;
    root.classList.add('has-cursor');

    var ring = $('.cursor__ring', cursor);
    var dot = $('.cursor__dot', cursor);
    var label = $('.cursor__label', cursor);
    var defaultLabel = get(D, 'ui.cursorOpen') || 'Открыть';

    // Точка — мгновенно (без твина), кольцо — короткий «хвост».
    // Раньше кольцо догоняло ~0.5 с, и курсор ощущался «ватным».
    var ringX = gsap.quickTo(ring, 'x', { duration: 0.16, ease: 'power2.out' });
    var ringY = gsap.quickTo(ring, 'y', { duration: 0.16, ease: 'power2.out' });

    window.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      dot.style.transform = 'translate3d(' + e.clientX + 'px,' + e.clientY + 'px,0)';
      ringX(e.clientX); ringY(e.clientY);
      cursor.classList.add('is-visible');
    }, { passive: true });

    doc.addEventListener('mouseleave', function () { cursor.classList.remove('is-visible'); });
    window.addEventListener('pointerdown', function () { cursor.classList.add('is-down'); });
    window.addEventListener('pointerup', function () { cursor.classList.remove('is-down'); });

    doc.addEventListener('pointerover', function (e) {
      var t = e.target.closest ? e.target.closest('[data-cursor], a, button, summary, label, [role="button"]') : null;
      cursor.classList.remove('is-hover', 'is-label');
      if (t && t.hasAttribute('data-cursor')) {
        label.textContent = t.getAttribute('data-cursor') || defaultLabel;
        cursor.classList.add('is-label');
      } else if (t) {
        cursor.classList.add('is-hover');
      }
    });
  }

  /* ------------------------------------------------------------------------
     7. Магнитные кнопки: [data-magnetic] или [data-magnetic="0.4"] (сила)
     ------------------------------------------------------------------------ */
  function initMagnetic() {
    if (!finePointer || !hasGsap || reduced) return;

    $$('[data-magnetic]').forEach(function (el) {
      var strength = parseFloat(el.getAttribute('data-magnetic')) || 0.35;
      var inner = $('.btn__label', el);
      var icon = $('.btn__icon', el);
      var opts = { duration: 0.8, ease: 'power3.out' };
      var x = gsap.quickTo(el, 'x', opts), y = gsap.quickTo(el, 'y', opts);
      var ix = inner && gsap.quickTo(inner, 'x', opts), iy = inner && gsap.quickTo(inner, 'y', opts);
      var cx = icon && gsap.quickTo(icon, 'x', opts), cy = icon && gsap.quickTo(icon, 'y', opts);

      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        var dx = e.clientX - (r.left + r.width / 2);
        var dy = e.clientY - (r.top + r.height / 2);
        x(dx * strength); y(dy * strength);
        if (ix) { ix(dx * strength * 0.35); iy(dy * strength * 0.35); }
        if (cx) { cx(dx * strength * 0.6); cy(dy * strength * 0.6); }
      });
      el.addEventListener('pointerleave', function () {
        x(0); y(0);
        if (ix) { ix(0); iy(0); }
        if (cx) { cx(0); cy(0); }
      });
    });
  }

  /* ------------------------------------------------------------------------
     8. Tilt-эффект: [data-tilt] или [data-tilt="6"] (градусы).
        CSS-переменные --mx/--my двигают блик.
     ------------------------------------------------------------------------ */
  function initTilt() {
    if (!finePointer || !hasGsap || reduced) return;

    $$('[data-tilt]').forEach(function (el) {
      gsap.set(el, { transformPerspective: 900 });
      var rx = gsap.quickTo(el, 'rotationX', { duration: 0.9, ease: 'power3.out' });
      var ry = gsap.quickTo(el, 'rotationY', { duration: 0.9, ease: 'power3.out' });
      var max = parseFloat(el.getAttribute('data-tilt')) || 8;

      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width;
        var py = (e.clientY - r.top) / r.height;
        ry((px - 0.5) * max * 2);
        rx(-(py - 0.5) * max * 2);
        el.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
        el.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      });
      el.addEventListener('pointerleave', function () { rx(0); ry(0); });
    });
  }

  /* ------------------------------------------------------------------------
     9. Шапка и мобильное меню
     ------------------------------------------------------------------------ */
  var menuOpen = false;

  function initHeader() {
    var header = $('#header');
    if (!header) return;
    var lastY = window.scrollY;
    var ticking = false;

    function update() {
      var y = window.scrollY;
      var dy = y - lastY;
      if (Math.abs(dy) > 6) {
        if (dy > 0 && y > 160 && !menuOpen) header.classList.add('is-hidden');
        else if (dy < 0) header.classList.remove('is-hidden');
        lastY = y;
      }
      header.classList.toggle('is-scrolled', y > 24);
      ticking = false;
    }

    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });

    header.addEventListener('focusin', function () { header.classList.remove('is-hidden'); });
    update();
  }

  function initMenu() {
    var header = $('#header');
    var burger = $('.burger');
    var nav = $('#mainNav');
    if (!header || !burger || !nav) return;
    var srLabel = $('.visually-hidden', burger);

    function setOpen(open) {
      menuOpen = open;
      header.classList.toggle('is-menu-open', open);
      burger.setAttribute('aria-expanded', String(open));
      if (srLabel) srLabel.textContent = open ? 'Закрыть меню' : 'Открыть меню';
      var l = lenis();
      if (l) { if (open) l.stop(); else l.start(); }
      doc.body.style.overflow = open ? 'hidden' : '';
      if (open) header.classList.remove('is-hidden');
    }

    burger.addEventListener('click', function () { setOpen(!menuOpen); });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menuOpen) { setOpen(false); burger.focus(); }
    });
    var mq = window.matchMedia('(min-width: 900px)');
    var onChange = function (m) { if (m.matches && menuOpen) setOpen(false); };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
  }

  /* ------------------------------------------------------------------------
     10. Счётчик FPS для проверки плавности: откройте index.html?fps
     ------------------------------------------------------------------------ */
  function initFps() {
    if (!/[?&]fps\b/.test(window.location.search)) return;
    var el = doc.createElement('div');
    el.className = 'fps';
    el.innerHTML = '<b>— FPS</b><span></span><span></span>';
    doc.body.appendChild(el);
    var lines = el.children;
    var frames = 0, last = performance.now();
    var history = []; // последние 5 секунд (10 замеров по 0.5 с)

    function shortGpu(name) {
      // «ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)» → «Intel(R) UHD Graphics 620»
      var m = /ANGLE \([^,]*,\s*([^,]+?)(?:\s+\(0x[0-9a-f]+\))?(?:\s+Direct3D[^,]*)?,/i.exec(name);
      return (m ? m[1] : name).slice(0, 46);
    }

    (function loop(now) {
      frames++;
      if (now - last >= 500) {
        var fps = Math.round(frames * 1000 / (now - last));
        history.push(fps);
        if (history.length > 10) history.shift();
        lines[0].textContent = fps + ' FPS · мин. за 5 с: ' + Math.min.apply(null, history);
        var sc = window.DargoScene;
        var info = sc && sc.info ? sc.info() : null;
        if (info) {
          lines[1].textContent = '3D: ' + info.width + '×' + info.height + ' px · ' +
            (info.aa ? 'сглаживание · ' : '') + 'уровень ' + info.level + (info.half ? ' (30 к/с)' : '') +
            (info.running ? '' : ' · пауза');
          lines[2].textContent = 'GPU: ' + (shortGpu(info.gpu) || 'неизвестно');
        } else {
          lines[1].textContent = sc ? '3D выключено → статичная картинка коробки' : 'На этой странице нет 3D';
          lines[2].textContent = '';
        }
        frames = 0; last = now;
      }
      requestAnimationFrame(loop);
    })(last);
  }

  /* ------------------------------------------------------------------------
     Запуск (скрипт стоит в конце <body>, DOM уже готов)
     ------------------------------------------------------------------------ */
  render();
  initEntrance();
  initTransitions();
  initBox();
  initCursor();
  initMagnetic();
  initTilt();
  initHeader();
  initMenu();
  initFps();
})();
