/* ==========================================================================
   ui.js — интерфейс «Дарго»
   1. Утилиты и форматирование цен
   2. Рендер контента из data.js (тексты, меню, шаги, маркиза, карточки, FAQ)
   3. Прелоадер (лента → раскрытие страницы → событие «dargo:ready»)
   4. Кастомный курсор
   5. Магнитные кнопки
   6. Tilt-эффект карточек
   7. Шапка (прячется/появляется) и мобильное меню

   Событие window «dargo:ready» — сигнал «прелоадер ушёл, можно анимировать».
   Его слушают scene.js и scroll.js.
   ========================================================================== */
(function () {
  'use strict';

  var D = window.DARGO || {};
  var doc = document;
  var root = doc.documentElement;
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

  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }

  // Делимся утилитами с другими скриптами
  window.DargoUI = { formatPrice: formatPrice, tpl: tpl, rich: rich };

  /* ------------------------------------------------------------------------
     2. Рендер контента из data.js
     ------------------------------------------------------------------------ */

  // Маленькая SVG-звёздочка-разделитель для маркизы
  var STAR_SVG = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 2l5 12 13 1-10 8 3 13-11-7-11 7 3-13L2 15l13-1z"/></svg>';

  // SVG-иллюстрации для демо-карточек (вместо картинок)
  function giftArt(tone) {
    var c = { coral: ['#FFF4E4', '#D9406B'], apricot: ['#FF6B4A', '#FFF4E4'], berry: ['#FFF4E4', '#FFB84D'] }[tone] || ['#FFF4E4', '#D9406B'];
    return '<svg viewBox="0 0 200 160" aria-hidden="true">' +
      '<ellipse cx="100" cy="150" rx="62" ry="7" fill="rgba(58,36,24,.18)"/>' +
      '<rect x="46" y="66" width="108" height="80" rx="14" fill="' + c[0] + '"/>' +
      '<rect x="38" y="50" width="124" height="28" rx="10" fill="' + c[0] + '" opacity=".9"/>' +
      '<rect x="92" y="50" width="16" height="96" fill="' + c[1] + '"/>' +
      '<path d="M100 50c-14-32-52-22-30 0zM100 50c14-32 52-22 30 0z" fill="' + c[1] + '"/>' +
      '<circle cx="100" cy="50" r="7" fill="' + c[1] + '"/>' +
      '</svg>';
  }

  function render() {
    // Тексты по data-text
    $$('[data-text]').forEach(function (el) {
      var v = get(D, el.getAttribute('data-text'));
      if (v != null && typeof v !== 'object') el.innerHTML = rich(v);
    });

    // Цены по data-price
    $$('[data-price]').forEach(function (el) {
      var v = D.prices && D.prices[el.getAttribute('data-price')];
      if (v != null) el.textContent = formatPrice(v);
    });

    // Меню (в шапке и в подвале)
    $$('[data-nav]').forEach(function (ul) {
      ul.innerHTML = (D.nav || []).map(function (item) {
        return '<li><a href="' + escapeHtml(item.href) + '">' + escapeHtml(item.label) + '</a></li>';
      }).join('');
    });

    // Заголовок hero: каждая строка — отдельная линия
    var title = $('#hero-title');
    if (title && D.hero && D.hero.title) {
      title.innerHTML = D.hero.title.map(function (line) {
        return '<span class="line">' + rich(line) + '</span>';
      }).join('');
    }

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

    // Маркиза: одна группа элементов (scroll.js сам продублирует её для бесшовности)
    $$('[data-marquee]').forEach(function (track, idx) {
      var items = (D.marquee || []).slice();
      if (idx % 2) items.reverse(); // во второй ленте — обратный порядок
      track.innerHTML = '<div class="marquee__group">' + items.map(function (t) {
        return '<span class="marquee__item">' + escapeHtml(t) + STAR_SVG + '</span>';
      }).join('') + '</div>';
    });

    // Демо-карточки каталога
    var catalog = $('[data-catalog]');
    var cards = get(D, 'sections.catalog.cards');
    if (catalog && cards) {
      catalog.innerHTML = cards.map(function (c) {
        return '<li class="card card--' + escapeHtml(c.tone || 'coral') + '" data-tilt data-cursor="' + escapeHtml(get(D, 'ui.cursorOpen') || 'Открыть') + '">' +
          '<div class="card__art">' + giftArt(c.tone) + '</div>' +
          '<h3 class="card__title"><a href="#catalog">' + rich(c.title) + '</a></h3>' +
          '<p class="card__meta">' + rich(c.meta) + '</p>' +
          '<span class="card__price">' + rich(c.price) + '</span>' +
        '</li>';
      }).join('');
    }

    // FAQ
    var faq = $('[data-faq]');
    if (faq && D.faq) {
      faq.innerHTML = D.faq.map(function (f) {
        return '<details class="faq__item"><summary>' + rich(f.q) + '</summary><p>' + rich(f.a) + '</p></details>';
      }).join('');
    }

    // Год в подвале
    $$('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
  }

  /* ------------------------------------------------------------------------
     3. Прелоадер
     ------------------------------------------------------------------------ */
  function initPreloader() {
    var el = $('#preloader');
    var finished = false;

    function ready() {
      if (finished) return;
      finished = true;
      window.DARGO_READY = true;
      doc.body.classList.remove('is-loading');
      window.dispatchEvent(new CustomEvent('dargo:ready'));
    }

    if (!el || !hasGsap) {
      if (el) el.parentNode.removeChild(el);
      ready();
      return;
    }

    var countEl = $('#preloaderCount');
    var counter = { v: 0 };
    var paths = $$('.pl-draw', el);

    // Готовим «рисование» линий через stroke-dashoffset
    paths.forEach(function (p) {
      var len = p.getTotalLength();
      p.style.strokeDasharray = len;
      p.style.strokeDashoffset = len;
    });

    var intro = gsap.timeline();
    intro
      .from('.preloader__text, .preloader__count', { y: 20, opacity: 0, duration: .6, ease: 'power3.out', stagger: .08 })
      .to(paths[0], { strokeDashoffset: 0, duration: 1.2, ease: 'power2.inOut' }, 0)
      .to(paths.slice(1), { strokeDashoffset: 0, duration: .8, ease: 'power3.out', stagger: .1 }, .55)
      .to('.pl-knot', { scale: 1, duration: .6, ease: 'back.out(3)' }, 1.1);

    var countTween = gsap.to(counter, {
      v: 90, duration: 1.6, ease: 'power2.out',
      onUpdate: function () { countEl.textContent = Math.round(counter.v); }
    });

    // Ждём: минимальное время показа + загрузку страницы + шрифты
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
        v: 100, duration: .35, ease: 'power1.out',
        onUpdate: function () { countEl.textContent = Math.round(counter.v); }
      });

      var out = gsap.timeline({
        delay: .3,
        onComplete: function () { if (el.parentNode) el.parentNode.removeChild(el); }
      });
      out
        .to('.preloader__inner', { y: -40, opacity: 0, duration: .55, ease: 'power3.in' })
        .to('.preloader__layer--main', { clipPath: 'inset(0% 0% 100% 0%)', duration: 1.05, ease: 'power4.inOut' }, '-=.15')
        .to('.preloader__layer--berry', { clipPath: 'inset(0% 0% 100% 0%)', duration: 1.05, ease: 'power4.inOut' }, '-=.9')
        .add(ready, '-=.75');
    }

    Promise.all([minTime, loaded, fonts]).then(exit);
    setTimeout(exit, 6000); // страховка: никогда не держим прелоадер дольше 6 с
  }

  /* ------------------------------------------------------------------------
     4. Кастомный курсор
     • Растёт на ссылках и кнопках (.is-hover)
     • На элементах с data-cursor="Текст" показывает подпись (.is-label)
     • Над 3D-подарком подпись «Открыть» (событие dargo:gifthover из scene.js)
     ------------------------------------------------------------------------ */
  function initCursor() {
    var cursor = $('.cursor');
    if (!cursor || !finePointer || !hasGsap) return;
    root.classList.add('has-cursor');

    var ring = $('.cursor__ring', cursor);
    var dot = $('.cursor__dot', cursor);
    var label = $('.cursor__label', cursor);
    var defaultLabel = get(D, 'ui.cursorOpen') || 'Открыть';

    var ringX = gsap.quickTo(ring, 'x', { duration: .55, ease: 'power3.out' });
    var ringY = gsap.quickTo(ring, 'y', { duration: .55, ease: 'power3.out' });
    var dotX = gsap.quickTo(dot, 'x', { duration: .12, ease: 'power2.out' });
    var dotY = gsap.quickTo(dot, 'y', { duration: .12, ease: 'power2.out' });

    var overTarget = null; // элемент под курсором
    var overGift = false;  // курсор над 3D-подарком

    window.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      ringX(e.clientX); ringY(e.clientY);
      dotX(e.clientX); dotY(e.clientY);
      cursor.classList.add('is-visible');
    }, { passive: true });

    doc.addEventListener('mouseleave', function () { cursor.classList.remove('is-visible'); });
    window.addEventListener('pointerdown', function () { cursor.classList.add('is-down'); });
    window.addEventListener('pointerup', function () { cursor.classList.remove('is-down'); });

    function update() {
      var t = overTarget;
      cursor.classList.remove('is-hover', 'is-label');
      if (t && t.hasAttribute('data-cursor')) {
        label.textContent = t.getAttribute('data-cursor') || defaultLabel;
        cursor.classList.add('is-label');
      } else if (t) {
        cursor.classList.add('is-hover');
      } else if (overGift) {
        label.textContent = defaultLabel;
        cursor.classList.add('is-label');
      }
    }

    doc.addEventListener('pointerover', function (e) {
      overTarget = e.target.closest ? e.target.closest('[data-cursor], a, button, summary, label, [role="button"]') : null;
      update();
    });

    window.addEventListener('dargo:gifthover', function (e) {
      overGift = !!e.detail;
      update();
    });
  }

  /* ------------------------------------------------------------------------
     5. Магнитные кнопки: [data-magnetic] или [data-magnetic="0.4"] (сила)
     ------------------------------------------------------------------------ */
  function initMagnetic() {
    if (!finePointer || !hasGsap || reduced) return;

    $$('[data-magnetic]').forEach(function (el) {
      var strength = parseFloat(el.getAttribute('data-magnetic')) || 0.35;
      var inner = $('.btn__label', el);
      var icon = $('.btn__icon', el);
      var opts = { duration: .8, ease: 'power3.out' };
      var x = gsap.quickTo(el, 'x', opts), y = gsap.quickTo(el, 'y', opts);
      var ix = inner && gsap.quickTo(inner, 'x', opts), iy = inner && gsap.quickTo(inner, 'y', opts);
      var cx = icon && gsap.quickTo(icon, 'x', opts), cy = icon && gsap.quickTo(icon, 'y', opts);

      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        var dx = e.clientX - (r.left + r.width / 2);
        var dy = e.clientY - (r.top + r.height / 2);
        x(dx * strength); y(dy * strength);
        if (ix) { ix(dx * strength * .35); iy(dy * strength * .35); }
        if (cx) { cx(dx * strength * .6); cy(dy * strength * .6); }
      });
      el.addEventListener('pointerleave', function () {
        x(0); y(0);
        if (ix) { ix(0); iy(0); }
        if (cx) { cx(0); cy(0); }
      });
    });
  }

  /* ------------------------------------------------------------------------
     6. Tilt-эффект: [data-tilt]. CSS-переменные --mx/--my двигают блик.
     ------------------------------------------------------------------------ */
  function initTilt() {
    if (!finePointer || !hasGsap || reduced) return;

    $$('[data-tilt]').forEach(function (el) {
      gsap.set(el, { transformPerspective: 900 });
      var rx = gsap.quickTo(el, 'rotationX', { duration: .9, ease: 'power3.out' });
      var ry = gsap.quickTo(el, 'rotationY', { duration: .9, ease: 'power3.out' });
      var sc = gsap.quickTo(el, 'scale', { duration: .9, ease: 'power3.out' });
      var max = parseFloat(el.getAttribute('data-tilt')) || 10;

      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width;
        var py = (e.clientY - r.top) / r.height;
        ry((px - .5) * max * 2);
        rx(-(py - .5) * max * 2);
        sc(1.02);
        el.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
        el.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      });
      el.addEventListener('pointerleave', function () { rx(0); ry(0); sc(1); });
    });
  }

  /* ------------------------------------------------------------------------
     7. Шапка: прячется при скролле вниз, появляется при скролле вверх.
        Мобильное меню: бургер, Esc, закрытие по клику на пункт.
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

    // Если фокус с клавиатуры попал в шапку — показываем её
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
      var lenis = window.DargoScroll && window.DargoScroll.lenis;
      if (lenis) { open ? lenis.stop() : lenis.start(); }
      doc.body.style.overflow = open ? 'hidden' : '';
      if (open) header.classList.remove('is-hidden');
    }

    burger.addEventListener('click', function () { setOpen(!menuOpen); });
    nav.addEventListener('click', function (e) {
      if (e.target.closest('a')) setOpen(false);
    });
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menuOpen) { setOpen(false); burger.focus(); }
    });
    // При переходе на десктопную ширину закрываем меню
    window.matchMedia('(min-width: 900px)').addEventListener('change', function (mq) {
      if (mq.matches && menuOpen) setOpen(false);
    });
  }

  /* ------------------------------------------------------------------------
     Запуск. Рендер — сразу (скрипт стоит в конце <body>, DOM уже готов).
     ------------------------------------------------------------------------ */
  render();
  initPreloader();
  initCursor();
  initMagnetic();
  initTilt();
  initHeader();
  initMenu();
})();
