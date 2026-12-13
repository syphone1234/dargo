/* ==========================================================================
   ui.js — интерфейс dargo (общий для ВСЕХ страниц сайта)
   1. Утилиты и форматирование цен
   2. Рендер контента из data.js: шапка и подвал (одинаковые на всех страницах),
      тексты, меню, шаги, маркиза, направления, разделы, FAQ, карточки товаров.
      Страница со своим контентом (pages.js, quiz.js) регистрирует
      window.DargoPage(U) — он вызывается здесь, до подстановки текстов.
   3. Появление страницы: прелоадер (первый визит) или шторка (повторный/переход)
   4. Переходы между страницами: «свет из коробки» заливает экран
   5. Коробка на главной: наведение и РАСПАКОВКА (связь с scene.js)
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

  // Ссылка из меню с учётом страницы: не на главной якоря «#…» ведут на главную
  function navHref(href) {
    if (page !== 'home' && href.charAt(0) === '#') return 'index.html' + href;
    return href;
  }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  // Адрес страницы направления и анкеты с выбранным направлением
  function collHref(id) { return 'collection.html?c=' + encodeURIComponent(id); }
  function quizHref(id) { return 'quiz.html' + (id ? '?c=' + encodeURIComponent(id) : ''); }

  /* Шапка и подвал одинаковые на всех страницах — вставляем их из одного места.
     В разметке страницы: <header class="header" id="header" data-shell="header"></header>
     и <footer class="footer" data-shell="footer"></footer>. */
  function renderShell() {
    var home = page === 'home' ? '#hero' : 'index.html';
    var header = $('[data-shell="header"]');
    if (header) {
      header.innerHTML =
        '<div class="header__bar container">' +
          '<a class="logo" href="' + home + '" aria-label="dargo — на главную">' +
            '<span class="logo__mark" aria-hidden="true"></span><span class="logo__text" data-text="brand.logo"></span></a>' +
          '<nav class="nav" id="mainNav" aria-label="Основное меню">' +
            '<ul class="nav__list" data-nav="header"></ul>' +
            '<a class="btn btn--dark nav__cta" href="quiz.html" data-text="ui.cta"></a>' +
          '</nav>' +
          '<a class="btn btn--dark header__cta" href="quiz.html" data-magnetic="0.4"><span class="btn__label" data-text="ui.cta"></span></a>' +
          '<button class="burger" type="button" aria-expanded="false" aria-controls="mainNav">' +
            '<span class="burger__lines" aria-hidden="true"><span></span><span></span></span>' +
            '<span class="visually-hidden">Открыть меню</span></button>' +
        '</div>';
    }
    var footer = $('[data-shell="footer"]');
    if (footer) {
      footer.innerHTML =
        '<div class="container footer__inner">' +
          '<div class="footer__about">' +
            '<a class="logo logo--light" href="' + home + '" aria-label="dargo — на главную"><span class="logo__mark" aria-hidden="true"></span><span class="logo__text" data-text="brand.logo"></span></a>' +
            '<p data-text="footer.about"></p>' +
            '<p class="footer__muted" data-text="footer.contacts"></p>' +
          '</div>' +
          '<nav aria-label="Меню в подвале"><ul class="footer__nav" data-nav></ul></nav>' +
        '</div>' +
        '<p class="footer__word" aria-hidden="true" data-text="brand.logo"></p>' +
        '<div class="container footer__bottom">' +
          '<p>© <span data-year></span> <span data-text="footer.copyright"></span></p>' +
          '<a href="privacy.html" data-text="footer.privacy"></a>' +
        '</div>';
    }
  }

  /* Карточки товаров: «Подборки», страницы направлений, итог анкеты.
     list — товары из data.js → products. Если список пуст — slots пустых мест
     («скоро здесь»), чтобы было видно, как будет выглядеть каталог. */
  function productCards(list, slots) {
    var UI = D.ui || {};
    if (list && list.length) {
      return list.map(function (p) {
        var media = p.image
          ? '<img src="' + escapeHtml(p.image) + '" alt="' + escapeHtml(p.name) + '" loading="lazy" decoding="async" width="600" height="750">'
          : '<span class="product__ph" aria-hidden="true"></span>';
        var tag = p.url ? 'a' : 'div';
        var attrs = p.url
          ? ' href="' + escapeHtml(p.url) + '" target="_blank" rel="noopener" data-cursor="' + escapeHtml(UI.buy || 'Купить') + '"'
          : '';
        return '<li class="product" data-tilt="4"><' + tag + ' class="product__card"' + attrs + '>' +
          '<span class="product__media">' + media + '</span>' +
          '<span class="product__body">' +
            (p.category ? '<span class="product__cat">' + escapeHtml(p.category) + '</span>' : '') +
            '<span class="product__name">' + rich(p.name) + '</span>' +
            (p.note ? '<span class="product__note">' + rich(p.note) + '</span>' : '') +
            (p.price != null ? '<span class="product__price">' + escapeHtml(formatPrice(p.price)) + '</span>' : '') +
          '</span></' + tag + '></li>';
      }).join('');
    }
    var out = '';
    for (var i = 0; i < (slots || 0); i++) {
      out += '<li class="product product--empty" aria-hidden="true"><div class="product__card">' +
        '<span class="product__media"><span class="product__ph"></span>' +
          '<span class="product__soon">' + escapeHtml(UI.soon || 'Скоро здесь') + '</span></span>' +
        '<span class="product__body">' +
          '<span class="product__num">' + pad2(i + 1) + ' · ' + escapeHtml(UI.slot || 'Место для подарка') + '</span>' +
          '<span class="product__line"></span><span class="product__line product__line--short"></span>' +
        '</span></div></li>';
    }
    return out;
  }

  function renderLines(el, lines) {
    if (!el || !lines) return;
    el.innerHTML = lines.map(function (line) { return '<span class="line">' + rich(line) + '</span>'; }).join('');
  }

  function render() {
    renderShell();

    // Контент конкретной страницы (pages.js / quiz.js) — до подстановки текстов
    if (typeof window.DargoPage === 'function') {
      window.DargoPage({ D: D, page: page, get: get, tpl: tpl, rich: rich, plain: plain, escapeHtml: escapeHtml,
        formatPrice: formatPrice, collHref: collHref, quizHref: quizHref, pad2: pad2, $: $, $$: $$, ARROW_SVG: ARROW_SVG,
        products: D.products || [], productCards: productCards });
    }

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

    // Меню (в шапке и в подвале). В шапке нет пунктов footerOnly:
    // анкета там — отдельной кнопкой справа
    $$('[data-nav]').forEach(function (ul) {
      var inHeader = ul.getAttribute('data-nav') === 'header';
      ul.innerHTML = (D.nav || []).filter(function (item) { return !(inHeader && item.footerOnly); }).map(function (item) {
        var current = item.page && item.page === page;
        return '<li><a href="' + escapeHtml(navHref(item.href)) + '"' + (current ? ' aria-current="page"' : '') + '>' +
          escapeHtml(item.label) + '</a></li>';
      }).join('');
    });

    // Заголовки по строкам
    renderLines($('#hero-title'), D.hero && D.hero.title);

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

    var items = (D.directions && D.directions.items) || [];

    // Направления на главной (#catalog)
    var teasers = $('[data-teasers]');
    if (teasers) {
      teasers.innerHTML = items.map(function (it) {
        return '<li class="teaser" data-tilt="6">' +
          '<a class="teaser__link" href="' + escapeHtml(collHref(it.id)) + '" data-cursor="' + escapeHtml(get(D, 'ui.cursorOpen') || 'Открыть') + '">' +
            '<span class="teaser__media"><img src="' + escapeHtml(it.image) + '" alt="' + escapeHtml(it.alt || '') + '" loading="lazy" decoding="async" width="480" height="480"></span>' +
            '<span class="teaser__num">' + escapeHtml(it.num) + '</span>' +
            '<span class="teaser__title">' + rich(it.short || it.title) + '</span>' +
          '</a>' +
        '</li>';
      }).join('');
    }


    // Главная: разделы сайта — карточки-ссылки на страницы
    var dir = $('[data-sections]');
    var SEC = D.sections || {};
    if (dir && SEC.items) {
      dir.innerHTML = SEC.items.map(function (it) {
        return '<li class="dir__item' + (it.dark ? ' dir__item--main' : '') + '">' +
          '<a class="dir__card' + (it.dark ? ' dir__card--dark' : '') + '" href="' + escapeHtml(it.href) + '">' +
            '<span class="dir__num">' + escapeHtml(it.num) + '</span>' +
            '<span class="dir__title">' + rich(it.title) + '</span>' +
            '<span class="dir__text">' + rich(it.text) + '</span>' +
            '<span class="dir__arrow" aria-hidden="true">' + ARROW_SVG + '</span>' +
          '</a></li>';
      }).join('');
    }

    // Распаковка на главной: список отделений слева и ссылки над отделениями 3D-коробки
    var U = D.unbox || {};
    var slots = (U.slots || []).map(function (id) {
      return items.filter(function (it) { return it.id === id; })[0];
    }).filter(Boolean);
    var ulist = $('[data-unbox-list]');
    if (ulist) {
      ulist.innerHTML = slots.map(function (it, i) {
        return '<li><a class="unbox__row" href="' + escapeHtml(collHref(it.id)) + '" data-slot-link="' + i + '">' +
          '<span class="unbox__num">' + escapeHtml(it.num) + '</span>' +
          '<span class="unbox__name"><span class="unbox__full">' + rich(it.title) + '</span>' +
            '<span class="unbox__short">' + rich(it.short || it.title) + '</span>' +
            (it.tags ? '<small>' + it.tags.map(escapeHtml).join(' · ') + '</small>' : '') + '</span>' +
          '<span class="unbox__go" aria-hidden="true">' + ARROW_SVG + '</span>' +
        '</a></li>';
      }).join('');
    }
    var slotWrap = $('[data-slots]');
    if (slotWrap) {
      slotWrap.innerHTML = slots.map(function (it, i) {
        return '<a class="slot-hit" href="' + escapeHtml(collHref(it.id)) + '" data-slot="' + i + '" tabindex="-1" aria-hidden="true"' +
          ' data-cursor="' + escapeHtml(U.open || 'Открыть') + '">' +
          '<span class="slot-hit__label"><b>' + escapeHtml(it.num) + '</b><span class="slot-hit__text">' + rich(it.short || it.title) + '</span></span></a>';
      }).join('');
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

  /* ---------- На шторке «dargo» пишется пером, буква за буквой ----------
     Слово — контуры букв шрифта Pinyon Script (fonts/), вынутые из шрифта
     заранее (fontTools + HarfBuzz, 2048 единиц на кегль). Как «пишется» буква:
     по её контуру идёт толстый штрих, видимый только внутри самой буквы
     (clip-path), — чернила «текут» по линиям, как у пера.
     Письмо начинается, пока свет заливает старую страницу, и дописывается
     на новой: время начала хранится в sessionStorage ('dargo-write').
     Если в data.js сменить brand.logo, на шторке будет обычная надпись. */
  var SCRIPT_WORD = {
    text: 'dargo',
    box: [-149, -1745, 4546, 2682],
    letters: [
      ['M128 2Q65 2 33 -33Q1 -68 1 -129Q1 -196 30 -272Q60 -348 126 -423Q261 -580 382 -632Q503 -685 601 -685Q642 -685 682 -664Q723 -644 723 -603Q723 -599 722 -595Q722 -591 722 -586Q802 -702 911 -860Q1020 -1017 1152 -1204Q1283 -1391 1428 -1595Q1442 -1589 1464 -1584Q1486 -1579 1512 -1579Q1530 -1579 1555 -1582L605 -250Q547 -173 518 -127Q488 -81 488 -55Q488 -28 513 -28Q579 -28 646 -62Q713 -97 774 -150Q835 -202 886 -257Q936 -312 970 -354Q1004 -395 1015 -406L1037 -389Q1024 -376 988 -333Q951 -290 896 -234Q842 -177 776 -123Q711 -69 640 -34Q568 2 497 2Q448 2 427 -17Q406 -36 406 -66Q407 -126 526 -268L518 -272Q382 -121 286 -60Q189 2 128 2Z', 'M135 -28Q175 -28 233 -59Q291 -90 383 -173Q422 -210 465 -253Q508 -296 554 -351Q568 -368 598 -410Q627 -451 670 -513Q693 -561 693 -594Q693 -625 669 -640Q645 -654 617 -654Q568 -654 464 -582Q359 -511 228 -356Q153 -265 119 -196Q85 -128 85 -80Q85 -28 135 -28Z'],   // d
      ['M1007 2Q943 2 914 -33Q884 -68 884 -129Q884 -196 912 -272Q941 -348 1007 -423Q1142 -580 1260 -632Q1377 -685 1480 -685Q1532 -685 1568 -663Q1604 -641 1604 -603Q1604 -574 1592 -544Q1624 -582 1646 -610Q1669 -639 1690 -665Q1716 -657 1750 -657Q1764 -657 1788 -658Q1812 -659 1825 -661L1488 -255Q1424 -179 1396 -132Q1368 -84 1368 -58Q1368 -26 1399 -26Q1453 -26 1511 -58Q1569 -89 1625 -138Q1681 -188 1730 -242Q1779 -295 1816 -340Q1854 -386 1874 -408L1894 -391Q1872 -366 1832 -319Q1792 -272 1740 -217Q1689 -162 1630 -112Q1570 -62 1508 -30Q1445 2 1384 2Q1284 2 1284 -60Q1284 -83 1292 -106Q1301 -130 1327 -168Q1353 -205 1405 -268L1395 -272Q1273 -122 1170 -60Q1066 2 1007 2Z', 'M1011 -28Q1075 -28 1180 -102Q1285 -177 1432 -351Q1456 -380 1476 -405Q1497 -430 1516 -452Q1539 -487 1558 -525Q1576 -563 1576 -594Q1576 -625 1554 -640Q1532 -654 1506 -654Q1457 -654 1348 -584Q1238 -513 1107 -358Q1032 -268 999 -198Q966 -128 966 -80Q966 -28 1011 -28Z'],   // a
      ['M2032 2Q1976 2 1941 -26Q1906 -55 1906 -101Q1906 -181 2023 -294Q2140 -407 2340 -541Q2238 -558 2164 -575Q2091 -592 2047 -612Q2027 -572 1989 -514Q1951 -456 1892 -389Q1852 -342 1832 -323Q1812 -304 1804 -300Q1797 -297 1796 -295Q1793 -294 1792 -301Q1792 -308 1793 -312Q1793 -316 1808 -331Q1823 -346 1871 -406Q1921 -469 1960 -526Q1999 -583 2020 -626Q1984 -649 1978 -677Q1970 -725 1997 -764Q2024 -803 2067 -803Q2120 -803 2120 -757Q2120 -734 2111 -718Q2102 -702 2093 -687Q2075 -666 2075 -634Q2075 -624 2110 -612Q2144 -601 2194 -590Q2245 -580 2294 -572Q2343 -565 2371 -563Q2390 -562 2394 -556Q2399 -551 2399 -548Q2399 -538 2370 -515Q2315 -473 2257 -414Q2199 -354 2149 -290Q2099 -227 2068 -171Q2037 -115 2037 -79Q2037 -32 2075 -32Q2124 -32 2182 -65Q2240 -98 2300 -148Q2359 -198 2412 -252Q2464 -305 2502 -348Q2540 -390 2555 -406L2575 -389Q2553 -368 2512 -322Q2472 -277 2418 -222Q2364 -166 2300 -115Q2237 -64 2169 -31Q2101 2 2032 2Z'],   // r
      ['M1971 787Q1929 787 1900 765Q1872 743 1872 720Q1871 678 1902 630Q1934 583 2013 525Q2092 467 2230 395Q2369 323 2581 233Q2663 133 2762 9Q2862 -115 2984 -268L2976 -272Q2845 -123 2741 -60Q2637 2 2574 2Q2511 2 2481 -33Q2451 -68 2449 -129Q2449 -196 2476 -272Q2504 -348 2568 -423Q2654 -528 2738 -584Q2821 -641 2897 -663Q2973 -685 3036 -685Q3101 -685 3140 -663Q3179 -641 3180 -603Q3180 -574 3168 -544Q3199 -582 3221 -610Q3243 -638 3262 -665Q3273 -662 3290 -660Q3308 -657 3325 -657Q3338 -657 3362 -658Q3386 -659 3399 -661L3077 -246Q2984 -125 2904 -22Q2823 81 2754 168Q2963 61 3140 -78Q3317 -216 3475 -406L3495 -389Q3320 -180 3130 -36Q2940 107 2716 214Q2567 398 2462 512Q2356 625 2276 684Q2195 744 2124 766Q2052 787 1971 787Z', 'M2581 -28Q2637 -28 2747 -100Q2857 -171 3011 -351L3089 -446Q3113 -481 3132 -521Q3152 -561 3152 -594Q3151 -654 3062 -654Q3015 -654 2906 -582Q2797 -511 2673 -356Q2600 -265 2566 -196Q2531 -128 2532 -80Q2535 -28 2581 -28Z', 'M1974 760Q2025 760 2076 740Q2126 719 2188 666Q2251 614 2337 519Q2423 424 2546 276Q2311 378 2170 456Q2030 535 1968 598Q1905 662 1905 720Q1905 731 1924 746Q1943 760 1974 760Z'],   // g
      ['M3532 2Q3448 2 3408 -36Q3368 -75 3363 -131Q3360 -199 3392 -277Q3423 -355 3460 -408Q3509 -477 3579 -540Q3649 -604 3732 -644Q3816 -685 3904 -685Q3957 -685 3996 -658Q4034 -630 4038 -570Q4043 -485 4005 -392Q3967 -298 3902 -218Q3909 -189 3947 -189Q3984 -189 4028 -218Q4072 -248 4114 -288Q4155 -328 4185 -362Q4215 -396 4225 -406L4247 -389Q4228 -371 4193 -334Q4158 -296 4116 -256Q4073 -217 4028 -189Q3984 -161 3945 -161Q3897 -161 3880 -191Q3806 -107 3714 -52Q3621 2 3532 2Z', 'M3558 -28Q3593 -28 3639 -48Q3685 -68 3731 -101Q3808 -156 3870 -230V-234Q3870 -296 3902 -332Q3935 -369 3966 -379Q4015 -481 4010 -562Q4007 -611 3984 -630Q3962 -649 3935 -649Q3877 -649 3792 -580Q3708 -512 3604 -383Q3530 -290 3500 -226Q3471 -162 3475 -115Q3475 -88 3494 -58Q3512 -28 3558 -28Z']   // o
    ]
  };
  var WRITE_KEY = 'dargo-write';
  var writeTl = null;      // анимация письма (GSAP); null — без анимации
  var writeDur = 0;

  function initWord() {
    if (!tWord || get(D, 'brand.logo') !== SCRIPT_WORD.text) return;
    var defs = '', body = '';
    SCRIPT_WORD.letters.forEach(function (contours, i) {
      defs += '<clipPath id="tw-' + i + '"><path d="' + contours.join(' ') + '"/></clipPath>';
      body += '<g clip-path="url(#tw-' + i + ')">' + contours.map(function (c) {
        return '<path class="tw-ink" pathLength="1000" d="' + c + '"/>';
      }).join('') + '</g>';
    });
    tWord.innerHTML = '<svg class="tw" viewBox="' + SCRIPT_WORD.box.join(' ') + '" aria-hidden="true" focusable="false">' +
      '<defs>' + defs + '</defs>' + body + '</svg>';
    tWord.classList.add('transition__word--script');
    if (!hasGsap || reduced) { tWord.classList.add('is-written'); return; }   // без движения — слово сразу целиком
    writeTl = gsap.timeline({ paused: true });
    $$('.tw > g', tWord).forEach(function (g, i) {
      // autoRound: false — иначе GSAP округлит штрих до целых, и буква появится рывком
      writeTl.to($$('.tw-ink', g), { strokeDashoffset: 0, autoRound: false, duration: 0.5, ease: 'power1.inOut' }, i * 0.13);
    });
    writeDur = writeTl.duration();
  }

  // Сколько секунд назад слово начали писать (на прошлой странице); 0 — писать заново
  function writtenSince() {
    var since = 0;
    try {
      var ts = +sessionStorage.getItem(WRITE_KEY);
      sessionStorage.setItem(WRITE_KEY, '');
      if (ts) since = (Date.now() - ts) / 1000;
    } catch (e) { /* хранилище недоступно — пишем с начала */ }
    return since >= 0 && since < 4 ? since : 0;
  }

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
    // Сначала слово дописывается (с того места, где его оставила прошлая
    // страница), короткая пауза — и шторка уходит вверх
    var hold = 0.15;
    if (writeTl) {
      var since = writtenSince();
      writeTl.play(since);
      hold = Math.max(0.15, writeDur - since + 0.2);
    }
    var tl = gsap.timeline({
      onComplete: function () {
        root.classList.remove('is-arriving');
        tEl.classList.remove('is-active');
        gsap.set([tFill, tWord], { clearProps: 'all' });
        if (writeTl) writeTl.pause(0);
      }
    });
    tl.fromTo(tWord, { opacity: 1, y: 0 }, { opacity: 0, y: -20, duration: 0.45, ease: 'power2.in' }, hold)
      .fromTo(tFill, { clipPath: 'inset(0% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 100% 0%)', duration: 1.1, ease: 'power4.inOut' }, hold + 0.15)
      .add(ready, hold + 0.55);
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
    if (writeTl) {
      // Слово начинает писаться, пока свет заливает экран; новая страница его допишет
      gsap.set(tWord, { opacity: 1, y: 0 });
      writeTl.pause(0);
      gsap.delayedCall(delay + 0.25, function () {
        try { sessionStorage.setItem(WRITE_KEY, String(Date.now())); } catch (e) { /* не страшно */ }
        writeTl.play(0);
      });
    } else {
      gsap.fromTo(tWord, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out', delay: delay + 0.55 });
    }
  }

  function initTransitions() {
    doc.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      var href = a.getAttribute('href');
      if (!href || href.charAt(0) === '#' || /^[a-z]+:/i.test(href)) return; // якоря и внешние ссылки — не наши
      if (!/\.html([?#].*)?$/.test(href)) return;

      // Клик по 3D-коробке (или её картинке без 3D) — не переход, а распаковка
      if (a.hasAttribute('data-box-hit') || a.classList.contains('hero__fallback')) {
        if (unboxApi) { e.preventDefault(); unboxApi.open(); return; }
      }
      e.preventDefault();

      // Отделение распакованной коробки: камера «ныряет» в него, свет — из его центра
      var slot = a.getAttribute('data-slot') != null ? a.getAttribute('data-slot') : a.getAttribute('data-slot-link');
      if (slot != null && scene() && scene().isUnboxed && scene().isUnboxed()) {
        var delay = scene().dive(+slot);
        var pt = scene().slotPoint(+slot) || { x: e.clientX, y: e.clientY };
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
        if (writeTl) writeTl.pause(0);
      }
      if (unboxApi) unboxApi.close(true);
      var l = lenis();
      if (l) l.start();
      if (scene() && scene().reset) scene().reset();
      ready();
    });
  }

  /* ------------------------------------------------------------------------
     5. Коробка на главной.
        Наведение — крышка приподнимается. Клик — РАСПАКОВКА: крышка улетает,
        стенки раскладываются, внутри 4 отделения. Слева вместо заголовка —
        список отделений; наведение на строку подсвечивает отделение в 3D и наоборот.
        Закрыть: кнопка «Собрать коробку», Esc или клик мимо коробки.
     ------------------------------------------------------------------------ */
  var unboxApi = null;

  function initBox() {
    var hit = $('[data-box-hit]');
    var panel = $('[data-unbox]');
    if (!hit && !panel) return;
    function on() { if (scene()) scene().setHover(true); }
    function off() { if (scene()) scene().setHover(false); }
    if (hit) {
      hit.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') on(); });
      hit.addEventListener('pointerleave', off);
      hit.addEventListener('focus', on);
      hit.addEventListener('blur', off);
      var unboxLabel = get(D, 'ui.cursorUnbox');
      if (unboxLabel) hit.setAttribute('data-cursor', unboxLabel);
    }
    if (!panel) return;

    var rows = $$('[data-slot-link]');
    var slotsEl = $$('[data-slot]');
    var isOpen = false, readyTimer = 0;

    function highlight(i) {
      rows.forEach(function (r, k) { r.classList.toggle('is-hl', k === i); });
      slotsEl.forEach(function (r, k) { r.classList.toggle('is-hl', k === i); });
      if (scene() && scene().highlight) scene().highlight(i);
    }
    function bind(list) {
      list.forEach(function (el, i) {
        el.addEventListener('pointerenter', function () { highlight(i); });
        el.addEventListener('pointerleave', function () { highlight(-1); });
        el.addEventListener('focus', function () { highlight(i); });
        el.addEventListener('blur', function () { highlight(-1); });
      });
    }
    bind(rows);
    bind(slotsEl);

    function open() {
      if (isOpen) return;
      isOpen = true;
      off();
      var dur = scene() && scene().unbox ? scene().unbox(true) : 0;
      root.classList.add('is-unboxed');
      panel.setAttribute('aria-hidden', 'false');
      // Коробка живёт в первом экране: если страницу чуть прокрутили — возвращаемся наверх
      var l = lenis();
      if (window.scrollY > 0) {
        if (l) l.scrollTo(0, { immediate: true, force: true });
        else window.scrollTo(0, 0);
      }
      if (l) l.stop();
      // Ссылки над отделениями включаем, когда стенки уже разложились
      clearTimeout(readyTimer);
      readyTimer = setTimeout(function () {
        root.classList.add('is-unboxed-ready');
      }, Math.max(0, dur * 1000 - 500));
      setTimeout(function () { if (rows[0] && isOpen) rows[0].focus({ preventScroll: true }); }, 400);
    }
    function close(instant) {
      if (!isOpen) return;
      isOpen = false;
      clearTimeout(readyTimer);
      highlight(-1);
      root.classList.remove('is-unboxed', 'is-unboxed-ready');
      panel.setAttribute('aria-hidden', 'true');
      if (!instant && scene() && scene().unbox) scene().unbox(false);
      var l = lenis();
      if (l) l.start();
      if (!instant && hit) hit.focus({ preventScroll: true });
    }
    unboxApi = { open: open, close: close };

    $$('[data-unbox-close]').forEach(function (b) { b.addEventListener('click', function () { close(); }); });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOpen) close(); });
    // Клик по пустому месту (не по панели, коробке-отделению или шапке) — собрать коробку
    doc.addEventListener('click', function (e) {
      if (!isOpen || !root.classList.contains('is-unboxed-ready')) return;
      if (e.target.closest('[data-unbox], [data-slot], .header, a, button')) return;
      close();
    });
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
  initWord();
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
