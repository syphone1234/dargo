/* ==========================================================================
   ui.js — интерфейс dargo (общий для ВСЕХ страниц сайта)
   1. Утилиты и форматирование цен
   2. Рендер контента из data.js: шапка и подвал (одинаковые на всех страницах),
      тексты, меню, шаги, маркиза, направления, разделы, FAQ, карточки товаров.
      Страница со своим контентом (pages.js, quiz.js) регистрирует
      window.DargoPage(U) — он вызывается здесь, до подстановки текстов.
   3. Появление страницы: прелоадер (первый визит) или шторка (повторный/переход)
   4. Переходы между страницами: «свет из коробки» заливает экран;
      шаг назад (ссылка на прошлую страницу, «×» анкеты, кнопка браузера) —
      сразу, без шторки, с той же прокруткой и состоянием коробки
   5. Коробка на главной: наведение и РАСПАКОВКА (связь с scene.js):
      тёмная сцена, текст об отделении «пером», касание — подсветить, второе — открыть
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

  // Подстановка шаблонов {packagingPremium}, {commissionPercent} из DARGO.prices
  function tpl(str) {
    return String(str).replace(/\{(\w+)\}/g, function (m, key) {
      var v = D.prices && D.prices[key];
      if (v == null) return m;
      if (/Percent$/.test(key)) return v + ' %';
      // Цена 0 выводится словом (ui.free — «бесплатно»)
      return v === 0 && D.ui && D.ui.free ? D.ui.free : formatPrice(v);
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

  /* ------------------------------------------------------------------------
     История переходов внутри сайта (sessionStorage 'dargo-stack')
     Нужна, чтобы шаг назад был настоящим шагом назад: history.back()
     сразу возвращает прошлую страницу — без шторки dargo, с той же
     прокруткой (scroll.js) и с той же коробкой на главной.
     Класс <html> is-back ставит скрипт в <head>: «пришли назад».
     ------------------------------------------------------------------------ */
  var backArrival = root.classList.contains('is-back');
  var here = pageKey(window.location.href);
  var stack = readStack();

  // «collection.html?c=story» — имя файла и параметры, без #якоря
  function pageKey(href) {
    try {
      var u = new URL(href, window.location.href);
      return (u.pathname.split('/').pop() || 'index.html') + u.search;
    } catch (e) { return ''; }
  }
  function readStack() {
    try { return JSON.parse(sessionStorage.getItem('dargo-stack') || '[]') || []; } catch (e) { return []; }
  }
  function saveStack() {
    try { sessionStorage.setItem('dargo-stack', JSON.stringify(stack.slice(-30))); } catch (e) { /* не страшно */ }
  }
  // Пришли на страницу: назад — обрезаем историю до неё, вперёд — дописываем
  function noteArrival(back) {
    var i = stack.lastIndexOf(here);
    if (back && i >= 0) stack = stack.slice(0, i + 1);
    else if (stack[stack.length - 1] !== here) stack.push(here);
    saveStack();
  }
  noteArrival(backArrival);
  try { sessionStorage.removeItem('dargo-back'); } catch (e) { /* не страшно */ }

  function prevPage() { return stack.length > 1 ? stack[stack.length - 2] : null; }

  // Шаг назад: браузер возвращает прошлую страницу (из памяти — мгновенно).
  // Если вернуться некуда — обычный переход по ссылке
  var backTimer = 0;
  function goBack(fallback) {
    try { sessionStorage.setItem('dargo-back', '1'); } catch (e) { /* не страшно */ }
    history.back();
    clearTimeout(backTimer);
    backTimer = setTimeout(function () {
      try { sessionStorage.removeItem('dargo-back'); } catch (e) { /* не страшно */ }
      go(fallback);
    }, 800);
  }

  // Уходя — запоминаем прокрутку: вернёмся ровно туда же
  window.addEventListener('pagehide', function () {
    clearTimeout(backTimer);
    try { sessionStorage.setItem('dargo-pos:' + here, String(Math.round(window.scrollY))); } catch (e) { /* не страшно */ }
  });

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
          '<p class="footer__links"><a href="' + navHref('#terms') + '" data-text="footer.terms"></a>' +
            '<a href="privacy.html" data-text="footer.privacy"></a></p>' +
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

  /* Фото товара не загрузилось (файла нет или он битый) — вместо «сломанной картинки»
     аккуратная заглушка: звезда dargo и подпись «Фото скоро будет».
     Событие error не всплывает, поэтому слушаем его на фазе перехвата: так ловятся
     все карточки, и те, что появятся позже (полка распаковки, итог анкеты).
     Подпись можно поменять в data.js → ui.noPhoto. */
  function photoFallback(img) {
    var media = img.parentNode;
    if (!media || !media.classList || !media.classList.contains('product__media')) return;
    media.classList.add('product__media--nophoto');
    media.innerHTML = '<span class="product__ph" aria-hidden="true"></span>' +
      '<span class="product__soon" aria-hidden="true">' + escapeHtml(get(D, 'ui.noPhoto') || 'Фото скоро будет') + '</span>';
  }
  doc.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG') photoFallback(t);
  }, true);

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

    // Распаковка на главной: номера над отделениями 3D-коробки и список
    // отделений (виден только без 3D). Это кнопки: клик открывает полку
    // с вещами отделения прямо здесь, без перехода (ui.js → initBox)
    var U = D.unbox || {};
    var slots = (U.slots || []).map(function (id) {
      return items.filter(function (it) { return it.id === id; })[0];
    }).filter(Boolean);
    var ulist = $('[data-unbox-list]');
    if (ulist) {
      ulist.innerHTML = slots.map(function (it, i) {
        return '<li><button class="unbox__row" type="button" data-slot-row="' + i + '" aria-controls="shelf" aria-expanded="false">' +
          '<span class="unbox__num">' + escapeHtml(it.num) + '</span>' +
          '<span class="unbox__name"><span class="unbox__full">' + rich(it.title) + '</span>' +
            '<span class="unbox__short">' + rich(it.short || it.title) + '</span>' +
            (it.tags ? '<small>' + it.tags.map(escapeHtml).join(' · ') + '</small>' : '') + '</span>' +
          '<span class="unbox__go" aria-hidden="true">' + ARROW_SVG + '</span>' +
        '</button></li>';
      }).join('');
    }
    var slotWrap = $('[data-slots]');
    if (slotWrap) {
      slotWrap.innerHTML = slots.map(function (it, i) {
        var name = get(U, 'details.' + it.id + '.title') || it.title;
        return '<button class="slot-hit" type="button" data-slot="' + i + '" aria-controls="shelf" aria-expanded="false"' +
          ' aria-label="' + escapeHtml((U.slotLabel ? U.slotLabel + ' ' : '') + it.num + ': ' + plain(name)) + '"' +
          ' data-cursor="' + escapeHtml(U.open || 'Смотреть') + '">' +
          '<span class="slot-hit__label" aria-hidden="true">' + escapeHtml(it.num) + '</span></button>';
      }).join('');
    }

    // FAQ
    var faq = $('[data-faq]');
    if (faq && D.faq) {
      faq.innerHTML = D.faq.map(function (f) {
        return '<details class="faq__item"><summary>' + rich(f.q) + '</summary><p>' + rich(f.a) + '</p></details>';
      }).join('');
    }

    // Условия: комиссия, упаковка, доставка, личные данные (главная и «Бизнесу»).
    // Отдельный блок, а не строчки в карточках разделов. Цены — из data.js → prices
    var TR = D.terms || {};
    $$('[data-terms]').forEach(function (el) {
      el.innerHTML = (TR.items || []).map(function (t, i) {
        return '<li class="terms__item' + (i === 0 ? ' terms__item--accent' : '') + '">' +
          '<span class="terms__label">' + rich(t.label) + '</span>' +
          '<span class="terms__value">' + rich(t.value) + '</span>' +
          '<p class="terms__text">' + rich(t.text) + '</p>' +
          (t.link ? '<a class="terms__link" href="' + escapeHtml(t.link.href) + '">' + rich(t.link.label) +
            ' <span aria-hidden="true">→</span></a>' : '') +
        '</li>';
      }).join('');
    });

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
     Само письмо — в js/word.js (он подключён раньше всех скриптов, чтобы
     слово дописывалось, пока грузится страница). Здесь только связка:
     если в data.js сменить brand.logo, на шторке будет обычная надпись. */
  var word = null;
  function initWord() {
    word = window.DargoWord || null;
    var logo = get(D, 'brand.logo');
    if (word && logo && logo !== word.text) { word.plain(logo); word = null; }
  }

  function initEntrance() {
    var pre = $('#preloader');
    var arriving = root.classList.contains('is-arriving');

    // Шаг назад: страница сразу на месте (короткое проявление — css, .is-back)
    if (backArrival) {
      if (pre) pre.parentNode.removeChild(pre);
      if (word) word.reset();
      ready();
      return;
    }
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
    // Слово дописывается (word.js продолжает с той буквы, на которой
    // остановилась прошлая страница), короткая пауза — и шторка уходит вверх
    if (word) word.done(lift);
    else lift();
  }
  function lift() {
    var hold = word ? 0.2 : 0.15;
    var tl = gsap.timeline({
      onComplete: function () {
        root.classList.remove('is-arriving');
        tEl.classList.remove('is-active');
        gsap.set([tFill, tWord], { clearProps: 'all' });
        if (word) word.reset();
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
    if (word) {
      // Перо начинает писать, когда свет почти залил экран, — первые буквы
      // видны здесь, остальные допишутся на новой странице, пока она грузится
      // (word.js запоминает, где перо, каждый кадр)
      gsap.set(tWord, { opacity: 1, y: 0 });
      word.reset();
      gsap.delayedCall(delay + 0.75, function () { word.play(0, true); });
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
        if (unboxApi) { e.preventDefault(); unboxApi.open(e.detail === 0); return; }
      }
      e.preventDefault();

      // Ссылка на прошлую страницу или кнопка «назад» (data-back, «×» анкеты) —
      // шаг назад: сразу, без шторки, туда же, где были
      var prev = prevPage();
      if (prev && !leaving && (pageKey(href) === prev || a.hasAttribute('data-back'))) {
        goBack(href);
        return;
      }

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

    // Вернулись назад, и браузер достал страницу из памяти целиком (bfcache):
    // убираем шторку, камера «выныривает» из отделения, коробка остаётся как была
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      leaving = false;
      clearTimeout(backTimer);
      stack = readStack();
      noteArrival(true);
      try { sessionStorage.removeItem('dargo-back'); sessionStorage.removeItem('dargo-write'); } catch (err) { /* не страшно */ }
      root.classList.remove('is-arriving');
      if (tEl) {
        tEl.classList.remove('is-active');
        if (hasGsap) gsap.set([tFill, tWord], { clearProps: 'all' });
        if (word) word.reset();
      }
      if (scene() && scene().undive) scene().undive();
      var l = lenis();
      if (l && !root.classList.contains('is-unboxed')) l.start();
      ready();
    });
  }

  /* ------------------------------------------------------------------------
     5. Коробка на главной.
        Наведение — крышка приподнимается. Клик — РАСПАКОВКА: экран темнеет,
        крышка улетает, стенки раскладываются, коробка выезжает в центр и растёт.
        Наведение на отделение — его подсвечивает снизу цветной свет (scene.js),
        а слева вверху появляется текст о нём: название пишется «пером»
        (penSvg / penPlay), описание проявляется по буквам.
        Клик (касание) по отделению — никуда не уводит: снизу выезжает ПОЛКА
        с вещами этого отделения (data.js → products, поле dirs), коробка
        поднимается над ней. Клик по другому отделению — вещи на полке меняются.
        Закрыть полку: «×» на ней, Esc или клик по тёмному фону;
        коробку: кнопка «Собрать коробку», Esc или клик по фону (когда полка закрыта).
     ------------------------------------------------------------------------ */
  var unboxApi = null;

  // Название «пером» — как «dargo» на шторке, только быстрее. Текст в SVG
  // служит маской, под ней — толстая «чернильная» обводка с пунктиром.
  // У каждой буквы свой сдвиг пунктира: буквы проявляются по очереди,
  // каждая — движением штриха по её контуру.
  var PEN_DASH = 900;   // длина штриха (как stroke-dasharray у .pen__ink в style.css)
  var penN = 0;
  function penSvg(text) {
    var id = 'pen' + (++penN);
    var spans = Array.from(text).map(function (ch) {
      return '<tspan style="stroke-dashoffset:' + PEN_DASH + '">' + escapeHtml(ch) + '</tspan>';
    }).join('');
    return '<svg class="pen" viewBox="0 0 900 156" aria-hidden="true" focusable="false">' +
      '<defs><linearGradient id="' + id + 'g" x1="0" x2="1" y1="0" y2="0">' +
        '<stop offset="0" stop-color="#F7EAD0"/><stop offset=".55" stop-color="#DDBB82"/><stop offset="1" stop-color="#F2DDB6"/>' +
      '</linearGradient>' +
      '<clipPath id="' + id + 'c"><text class="pen__t" x="14" y="108">' + escapeHtml(text) + '</text></clipPath></defs>' +
      '<g clip-path="url(#' + id + 'c)"><text class="pen__t pen__ink" x="14" y="108" stroke="url(#' + id + 'g)">' + spans + '</text></g>' +
    '</svg>';
  }
  // Ширина рисунка — по реальной длине надписи (шрифт к этому моменту загружен)
  function fitPen(svg) {
    var ink = svg && $('.pen__ink', svg);
    var w = 0;
    try { w = ink ? ink.getComputedTextLength() : 0; } catch (e) { w = 0; }
    if (w > 0) svg.setAttribute('viewBox', '0 0 ' + Math.ceil(w + 48) + ' 156');
  }
  function penPlay(svg, delay) {
    var spans = svg ? $$('tspan', svg) : [];
    if (!spans.length) return;
    var per = 0.36, step = 0.05, t0 = 0;    // на букву ≈ 0.36 с, следующая — через 0.05 с
    function frame(now) {
      if (!svg.isConnected) return;
      if (!t0) t0 = now + delay * 1000;
      var t = (now - t0) / 1000, done = true;
      for (var i = 0; i < spans.length; i++) {
        var p = Math.min(1, Math.max(0, (t - i * step) / per));
        p = 1 - (1 - p) * (1 - p);   // перо в конце буквы чуть замедляется
        spans[i].style.strokeDashoffset = (PEN_DASH * (1 - p)).toFixed(1);
        if (p < 1) done = false;
      }
      if (!done) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function penDone(svg) { $$('tspan', svg).forEach(function (s) { s.style.strokeDashoffset = 0; }); }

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

    var U = D.unbox || {};
    var ids = U.slots || [];
    var info = $('[data-unbox-info]', panel);
    var rows = $$('[data-unbox-list] [data-slot-row]');
    var slotsEl = $$('[data-slot]');
    var shelf = $('[data-shelf]', panel);
    var shelfBody = shelf && $('[data-shelf-body]', shelf);
    var meta = $('meta[name="theme-color"]');
    var metaLight = meta ? meta.getAttribute('content') : '';
    var lastPointer = 'mouse';
    var selected = -1, shelfOpen = false;   // отделение, чьи вещи сейчас на полке
    var SH = U.shelf || {};
    var GLOW = get(D, 'scene.underglow') || ['#FF9A66', '#A6E3A0', '#FF8FB6', '#FFC46A'];   // цвет подсветки отделения
    var swapTimer = 0, areaRaf = 0;
    doc.addEventListener('pointerdown', function (e) { lastPointer = e.pointerType || 'mouse'; }, true);

    // Шрифт для «пера» грузим заранее: к первому наведению он уже готов
    var titles = [U.title].concat(ids.map(function (id) { return get(U, 'details.' + id + '.title') || ''; })).join(' ');
    var fontReady = (doc.fonts && doc.fonts.load)
      ? Promise.race([
          doc.fonts.load('100px "Great Vibes"', plain(titles)).catch(function () {}),
          new Promise(function (r) { setTimeout(r, 1500); })
        ])
      : Promise.resolve();
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { $$('.pen', info).forEach(fitPen); });

    /* ---------- Текст слева вверху: слои сменяют друг друга ---------- */
    var shown = null, layerEl = null, showTimer = 0, writeTimer = 0;
    var LEAD_AT = 0.28;   // описание начинает проявляться чуть позже названия

    function layerHtml(i) {
      var touchMode = !finePointer;
      var d = i < 0
        ? { title: U.title, lead: touchMode ? (U.leadTouch || U.lead) : U.lead, words: U.words }
        : (get(U, 'details.' + ids[i]) || {});
      var eyebrow = i < 0 ? U.eyebrow : (U.slotLabel || '') + ' ' + pad2(i + 1);
      var title = plain(d.title || '');
      var n = 0;
      var lead = plain(d.lead || '').split(' ').map(function (w) {
        return '<span class="lw">' + Array.from(w).map(function (ch) {
          return '<span class="lc" style="--d:' + (LEAD_AT + (n++) * 0.011).toFixed(3) + 's">' + escapeHtml(ch) + '</span>';
        }).join('') + '</span>';
      }).join(' ');
      var at = LEAD_AT + n * 0.011 + 0.1;
      var words = (d.words || []).map(function (w, k) {
        return '<span style="--d:' + (at + k * 0.09).toFixed(2) + 's">' + escapeHtml(w) + '</span>';
      }).join('');
      var link = i < 0 ? '' :
        '<button class="unbox__open" type="button" data-shelf-open="' + i + '" aria-controls="shelf" style="--d:' + (at + 0.3).toFixed(2) + 's">' +
          escapeHtml(U.openSlot || '') + '<span class="unbox__open-icon" aria-hidden="true">' + ARROW_SVG + '</span></button>';
      return '<p class="eyebrow unbox__eyebrow">' + escapeHtml(eyebrow) + '</p>' +
        '<h2 class="unbox__title"><span class="visually-hidden">' + escapeHtml(title) + '</span>' + penSvg(title) + '</h2>' +
        '<p class="unbox__lead">' + lead + '</p>' +
        (words ? '<p class="unbox__words" aria-hidden="true">' + words + '</p>' : '') + link;
    }

    function show(i, instant) {
      if (i === shown || !info) return;
      shown = i;
      var old = layerEl;
      layerEl = doc.createElement('div');
      layerEl.className = 'unbox__layer';
      layerEl.innerHTML = layerHtml(i);
      info.appendChild(layerEl);
      var svg = $('.pen', layerEl);
      fitPen(svg);
      if (old) {
        old.classList.add('is-out');
        setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); }, 500);
      }
      if (instant || reduced) {
        layerEl.classList.add('is-in');
        penDone(svg);
        return;
      }
      var el = layerEl;
      requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add('is-in'); }); });
      penPlay(svg, old ? 0.1 : 0);
    }
    // Курсор пересекает отделения — текст меняем, когда он задержался (без мелькания)
    function want(i) {
      clearTimeout(showTimer);
      if (i === shown) return;
      showTimer = setTimeout(function () { fontReady.then(function () { if (isOpen) show(i); }); }, 90);
    }

    // Вернулись назад к распакованной коробке (классы уже стоят из <head>)
    var isOpen = root.classList.contains('is-unboxed'), readyTimer = 0;
    if (isOpen) {
      panel.setAttribute('aria-hidden', 'false');
      if (meta) meta.setAttribute('content', '#080605');
      var saved = null;
      try { saved = JSON.parse(sessionStorage.getItem('dargo-home') || 'null'); } catch (e) { saved = null; }
      var slot = saved && typeof saved.slot === 'number' && saved.slot < ids.length ? saved.slot : -1;
      fontReady.then(function () { if (isOpen && shown === null) show(slot, true); });
      // полка была открыта — открываем сразу, без анимации
      if (saved && typeof saved.shelf === 'number' && saved.shelf >= 0 && saved.shelf < ids.length) openShelf(saved.shelf, true);
    }
    // «Без анимаций» — только на первый кадр после возврата
    requestAnimationFrame(function () { requestAnimationFrame(function () { root.classList.remove('is-static'); }); });
    // Уходя, запоминаем, была ли коробка распакована и о каком отделении шла речь
    window.addEventListener('pagehide', function () {
      try {
        sessionStorage.setItem('dargo-home', JSON.stringify({ unboxed: isOpen, slot: shown, shelf: shelfOpen ? selected : -1 }));
      } catch (e) { /* не страшно */ }
    });

    // Подсветка: под курсором — это отделение; ушли с отделений — подсветка
    // возвращается к тому, чьи вещи на полке (или гаснет, если полка закрыта)
    function highlight(i) {
      var k = i >= 0 ? i : selected;
      rows.forEach(function (r, n) { r.classList.toggle('is-hl', n === k); });
      slotsEl.forEach(function (r, n) { r.classList.toggle('is-hl', n === k); });
      if (scene() && scene().highlight) scene().highlight(k);
      if (k >= 0) want(k); else clearTimeout(showTimer);   // ушли с отделения — текст остаётся
    }
    function bind(list) {
      list.forEach(function (el, i) {
        el.addEventListener('pointerenter', function () { highlight(i); });
        el.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') highlight(-1); });
        el.addEventListener('focus', function () { highlight(i); });
        el.addEventListener('blur', function () { highlight(-1); });
      });
    }
    bind(rows);
    bind(slotsEl);
    // Клик или касание по отделению — полка с его вещами (без перехода)
    slotsEl.concat(rows).forEach(function (el) {
      el.addEventListener('click', function () {
        openShelf(+(el.getAttribute('data-slot') || el.getAttribute('data-slot-row')));
      });
    });
    // Мышью кнопка-отделение фокус не забирает: иначе после Esc вокруг
    // отделения осталась бы рамка фокуса (с клавиатуры рамка, конечно, есть)
    slotsEl.forEach(function (el) {
      el.addEventListener('mousedown', function (e) { e.preventDefault(); });
    });
    if (info) info.addEventListener('click', function (e) {
      var b = e.target.closest('[data-shelf-open]');
      if (b) openShelf(+b.getAttribute('data-shelf-open'));
    });

    /* ---------- Полка с вещами отделения (выезжает снизу) ---------- */

    // 1 вещь, 2 вещи, 5 вещей
    function plural(n, forms) {
      var a = n % 10, b = n % 100;
      return forms[a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? 1 : 2];
    }
    function shelfHtml(i) {
      var id = ids[i];
      var it = (D.directions && D.directions.items || []).filter(function (x) { return x.id === id; })[0] || {};
      var title = get(U, 'details.' + id + '.title') || it.short || it.title || '';
      // вещи направления: у товара в dirs есть его id
      var own = (D.products || []).filter(function (p) { return (p.dirs || []).indexOf(id) >= 0; });
      var count = own.length
        ? own.length + ' ' + plural(own.length, SH.count || ['вещь', 'вещи', 'вещей'])
        : (SH.empty || '');
      return '<div class="shelf__head">' +
          '<div class="shelf__heading">' +
            '<p class="shelf__eyebrow">' + escapeHtml((U.slotLabel || '') + ' ' + pad2(i + 1) + (SH.eyebrow ? ' · ' + SH.eyebrow : '')) + '</p>' +
            '<h2 class="shelf__title" id="shelf-title">' + escapeHtml(plain(title)) + '</h2>' +
          '</div>' +
          '<p class="shelf__count">' + escapeHtml(count) + '</p>' +
          '<a class="shelf__all" href="' + escapeHtml(collHref(id)) + '" data-slot-link="' + i + '">' +
            '<span>' + escapeHtml(SH.all || '') + '</span><span class="shelf__all-icon" aria-hidden="true">' + ARROW_SVG + '</span></a>' +
          '<button class="shelf__close" type="button" data-shelf-close aria-label="' + escapeHtml(SH.close || '') + '">' +
            '<span class="unbox__x" aria-hidden="true"></span></button>' +
        '</div>' +
        // data-lenis-prevent: ряд листается сам, плавная прокрутка страницы его не трогает
        '<ul class="products shelf__list" data-lenis-prevent>' + productCards(own, SH.slots || 4) + '</ul>';
    }
    function fillShelf(i) {
      shelfBody.innerHTML = shelfHtml(i);
      // ячейки выезжают по очереди (задержка — в CSS по --i)
      $$('.shelf__list > li', shelfBody).forEach(function (li, k) { li.style.setProperty('--i', k); });
      shelf.style.setProperty('--glow', GLOW[i % GLOW.length]);
      edgeState();
      shelfHeight();
    }
    // Высота полки — для режима без 3D: список отделений поднимается ровно над ней
    function shelfHeight() { root.style.setProperty('--shelf-h', shelf.offsetHeight + 'px'); }
    // Вещей больше, чем помещается: правый край ряда мягко тает (пока не долистали)
    function edgeState() {
      var list = $('.shelf__list', shelfBody);
      if (!list) return;
      var more = list.scrollWidth > list.clientWidth + 2;
      list.classList.toggle('is-scroll', more);
      list.classList.toggle('is-end', more && list.scrollLeft + list.clientWidth >= list.scrollWidth - 4);
    }
    function markSlots() {
      [slotsEl, rows].forEach(function (list) {
        list.forEach(function (el, n) {
          el.classList.toggle('is-picked', shelfOpen && n === selected);
          el.setAttribute('aria-expanded', String(shelfOpen && n === selected));
        });
      });
    }
    // Свободное место над полкой — туда сцена ставит коробку
    function sendArea(instant) {
      if (!scene() || !scene().shelf) return;
      var header = $('.header');
      var top = header ? header.getBoundingClientRect().bottom : 0;
      scene().shelf({ top: top + 12, bottom: window.innerHeight - shelf.offsetHeight - 14 }, instant);
    }
    // Сцена запускается после ui.js — при восстановлении ждём её
    function whenScene(fn, n) {
      n = n || 0;
      if (scene() && scene().ready) fn();
      else if (n < 90) requestAnimationFrame(function () { whenScene(fn, n + 1); });
    }

    function openShelf(i, instant) {
      if (!shelf || !isOpen || !(i >= 0 && i < ids.length)) return;
      if (shelfOpen && i === selected) { highlight(i); return; }
      var first = !shelfOpen;
      selected = i;
      shelfOpen = true;
      highlight(i);
      markSlots();
      clearTimeout(swapTimer);
      if (first) {
        shelfBody.classList.remove('is-swap');
        fillShelf(i);
        root.classList.add('is-shelf');
        shelf.setAttribute('aria-hidden', 'false');
        // сцена могла ещё не запуститься (возврат назад) — подсветку повторяем ей отдельно
        whenScene(function () {
          if (!shelfOpen) return;
          sendArea(instant);
          if (scene().highlight) scene().highlight(selected);
        });
      } else {
        // другое отделение: старые ячейки тают, новые выезжают
        shelfBody.classList.add('is-swap');
        swapTimer = setTimeout(function () {
          fillShelf(selected);
          shelfBody.classList.remove('is-swap');
        }, reduced ? 0 : 200);
      }
    }
    function closeShelf(instant) {
      if (!shelfOpen) return;
      shelfOpen = false;
      selected = -1;
      clearTimeout(swapTimer);
      root.classList.remove('is-shelf');
      shelf.setAttribute('aria-hidden', 'true');
      markSlots();
      highlight(-1);
      if (scene() && scene().shelf) scene().shelf(null, instant);
    }
    if (shelf) {
      shelf.addEventListener('click', function (e) {
        if (e.target.closest('[data-shelf-close]')) closeShelf();
        // «Вся подборка»: полка уезжает, камера «ныряет» в отделение (переход — в initTransitions)
        else if (e.target.closest('.shelf__all')) closeShelf();
      });
      // Колесо мыши листает ряд вещей вбок (вертикальная прокрутка страницы в распаковке выключена)
      shelfBody.addEventListener('wheel', function (e) {
        var list = e.target.closest && e.target.closest('.shelf__list');
        if (!list || list.scrollWidth <= list.clientWidth + 2 || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
        e.preventDefault();
        list.scrollBy({ left: e.deltaY * (e.deltaMode === 1 ? 40 : 1.4), behavior: reduced ? 'auto' : 'smooth' });
      }, { passive: false });
      shelfBody.addEventListener('scroll', edgeState, true);   // scroll не всплывает — ловим на погружении
      // Поменялся размер окна — коробка заново встаёт над полкой
      window.addEventListener('resize', function () {
        if (!shelfOpen) return;
        cancelAnimationFrame(areaRaf);
        areaRaf = requestAnimationFrame(function () { edgeState(); shelfHeight(); sendArea(true); });
      });
    }

    function open(viaKeyboard) {
      if (isOpen) return;
      isOpen = true;
      off();
      var dur = scene() && scene().unbox ? scene().unbox(true) : 0;
      root.classList.add('is-unboxed');
      panel.setAttribute('aria-hidden', 'false');
      if (meta) meta.setAttribute('content', '#080605');
      // Коробка живёт в первом экране: если страницу чуть прокрутили — возвращаемся наверх
      var l = lenis();
      if (window.scrollY > 0) {
        if (l) l.scrollTo(0, { immediate: true, force: true });
        else window.scrollTo(0, 0);
      }
      if (l) l.stop();
      // Текст: сначала общий («Загляните внутрь»), пока раскрываются стенки
      clearTimeout(writeTimer);
      if (info) info.innerHTML = '';
      shown = null; layerEl = null;
      writeTimer = setTimeout(function () {
        fontReady.then(function () { if (isOpen && shown === null) show(-1); });
      }, reduced ? 0 : 650);
      // Ссылки над отделениями включаем, когда стенки уже разложились
      clearTimeout(readyTimer);
      readyTimer = setTimeout(function () {
        root.classList.add('is-unboxed-ready');
        if (viaKeyboard && slotsEl[0]) slotsEl[0].focus({ preventScroll: true });
      }, Math.max(0, dur * 1000 - 500));
      panel.focus({ preventScroll: true });
    }
    function close(instant) {
      if (!isOpen) return;
      isOpen = false;
      clearTimeout(readyTimer);
      clearTimeout(writeTimer);
      clearTimeout(showTimer);
      closeShelf();
      highlight(-1);
      root.classList.remove('is-unboxed', 'is-unboxed-ready');
      panel.setAttribute('aria-hidden', 'true');
      if (meta) meta.setAttribute('content', metaLight);
      if (!instant && scene() && scene().unbox) scene().unbox(false);
      var l = lenis();
      if (l) l.start();
      if (!instant && hit) hit.focus({ preventScroll: true });
    }
    unboxApi = { open: open, close: close };

    $$('[data-unbox-close]').forEach(function (b) { b.addEventListener('click', function () { close(); }); });
    // Esc: сначала закрывает полку, потом — коробку
    doc.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !isOpen) return;
      if (shelfOpen) closeShelf(); else close();
    });

    // Рамка коробки на экране (по ссылкам над отделениями, с запасом под стенки)
    function overBox(x, y) {
      var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      slotsEl.forEach(function (el) {
        var r = el.getBoundingClientRect();
        x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top);
        x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom);
      });
      if (x1 < x0) return false;
      var px = (x1 - x0) * 0.35, py = (y1 - y0) * 0.35;
      return x > x0 - px && x < x1 + px && y > y0 - py && y < y1 + py;
    }
    // Клик по тёмному фону: открыта полка — закрыть её, иначе собрать коробку.
    // Касание мимо отделений при закрытой полке только снимает подсветку
    doc.addEventListener('click', function (e) {
      if (!isOpen || !root.classList.contains('is-unboxed-ready')) return;
      if (e.target.closest('a, button, .unbox__inner > *, [data-slot], .header, .shelf')) return;
      var mouse = lastPointer === 'mouse';
      if (mouse && overBox(e.clientX, e.clientY)) return;
      if (shelfOpen) { closeShelf(); return; }
      if (!mouse) { highlight(-1); return; }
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
