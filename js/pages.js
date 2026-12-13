/* ==========================================================================
   pages.js — содержимое отдельных страниц dargo (всё из data.js):
     collections.html        — «Подборки»: каталог вещей (data.js → products);
                               пока товаров нет — пустые слоты
     collection.html?c=story — направление: идея подарка и вещи под неё
     packaging.html          — упаковка: что входит, 3D-примерочная цветов, цена
     business.html           — для компаний: цифры, преимущества, форма заявки
     faq.html                — все вопросы и ответы

   Подключается ДО ui.js. Регистрирует window.DargoPage(U): ui.js вызывает его
   при рендере и передаёт утилиты (U.rich, U.escapeHtml, U.formatPrice…).
   Разметка страницы — в <main data-page-root>, тип страницы — в <html data-page="…">.
   Заявок сайт не отправляет. Единственная форма — на странице «Бизнесу»
   (демонстрационная: данные остаются только в этом браузере, localStorage).
   ========================================================================== */
(function () {
  'use strict';

  window.DargoPage = function (U) {
    var D = U.D;
    var main = U.$('[data-page-root]');
    if (!main) return;
    var esc = U.escapeHtml, rich = U.rich, plain = U.plain, $ = U.$, $$ = U.$$;
    var ARROW = U.ARROW_SVG;

    /* ---------- Общие кусочки разметки ---------- */
    function lines(arr) {
      return (Array.isArray(arr) ? arr : [arr]).map(function (l) {
        return '<span class="line">' + rich(l) + '</span>';
      }).join('');
    }
    function button(href, label, cls, withIcon) {
      return '<a class="btn ' + (cls || 'btn--dark') + '" href="' + esc(href) + '" data-magnetic="0.3">' +
        '<span class="btn__label">' + rich(label) + '</span>' +
        (withIcon ? '<span class="btn__icon" aria-hidden="true">' + ARROW + '</span>' : '') + '</a>';
    }
    function backLink(href, label) {
      return '<a class="back-link" href="' + esc(href) + '" data-hero-fade><span aria-hidden="true">←</span> ' + rich(label) + '</a>';
    }
    // Первый экран внутренней страницы
    function hero(o) {
      return '<section class="p-hero" aria-labelledby="p-title">' +
        '<div class="container p-hero__inner">' +
          backLink(o.backHref || 'index.html', o.back || (D.ui && D.ui.toHome) || 'На главную') +
          '<p class="eyebrow" data-hero-fade>' + rich(o.eyebrow) + '</p>' +
          '<h1 class="p-title" id="p-title" data-intro-title>' + lines(o.title) + '</h1>' +
          '<div class="p-hero__bottom">' +
            '<p class="p-lead" data-hero-fade>' + rich(o.lead) + '</p>' +
            (o.aside ? '<div class="p-hero__aside" data-hero-fade>' + o.aside + '</div>' : '') +
          '</div>' +
        '</div></section>';
    }
    function head(eyebrow, title, lead, id) {
      return '<header class="section__head">' +
        (eyebrow ? '<p class="eyebrow" data-reveal>' + rich(eyebrow) + '</p>' : '') +
        '<h2 class="section__title"' + (id ? ' id="' + id + '"' : '') + ' data-split-words>' + rich(title) + '</h2>' +
        (lead ? '<p class="section__lead" data-reveal>' + rich(lead) + '</p>' : '') +
      '</header>';
    }
    var pad2 = U.pad2;

    // Простая демо-форма: проверка обязательных полей и «отправка» в localStorage
    function fieldsHtml(fields, prefix) {
      return fields.map(function (f) {
        var id = prefix + '-' + f.id;
        var input = f.textarea
          ? '<textarea id="' + id + '" name="' + esc(f.id) + '" rows="3" placeholder="' + esc(f.placeholder || '') + '"></textarea>'
          : '<input id="' + id + '" name="' + esc(f.id) + '" type="text" autocomplete="off" placeholder="' + esc(f.placeholder || '') + '"' + (f.required ? ' required' : '') + '>';
        return '<div class="field' + (f.textarea ? ' field--wide' : '') + '">' +
          '<label for="' + id + '">' + rich(f.label) + (f.required ? ' <span class="field__req" aria-hidden="true">*</span>' : '') + '</label>' +
          input + '<span class="field__error" aria-live="polite"></span></div>';
      }).join('');
    }
    function bindForm(form, storageKey, requiredMsg, onDone) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var ok = true, data = { date: new Date().toISOString() };
        $$('input, textarea', form).forEach(function (el) {
          var v = el.value.trim();
          data[el.name] = v;
          var err = el.parentNode.querySelector('.field__error');
          var bad = el.required && !v;
          el.classList.toggle('is-invalid', bad);
          el.setAttribute('aria-invalid', bad ? 'true' : 'false');
          if (err) err.textContent = bad ? requiredMsg : '';
          if (bad && ok) { ok = false; el.focus(); }
        });
        if (!ok) return;
        try {
          var list = JSON.parse(localStorage.getItem(storageKey) || '[]');
          list.push(data);
          localStorage.setItem(storageKey, JSON.stringify(list));
        } catch (err2) { /* хранилище недоступно — для демо не страшно */ }
        onDone(data);
      });
    }

    var C = D.directions || {};
    var items = C.items || [];
    var products = U.products;

    // Сетка вещей: карточки товаров или пустые слоты, пока товаров нет
    function productGrid(list, slots, attrs) {
      return '<ul class="products' + (list.length ? '' : ' products--empty') + '"' + (attrs || '') + ' data-stagger>' +
        U.productCards(list, slots) + '</ul>';
    }

    // Тёмная плашка с призывом пройти анкету (вместо заявок — анкета сразу показывает вещи)
    function quizBand(o) {
      return '<section class="cta cta--page" aria-labelledby="' + o.id + '">' +
        '<div class="cta__card">' +
          '<svg class="cta__deco cta__deco--spark" data-speed="-0.6" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 0c1.5 11 7.5 17 20 20-12.5 3-18.5 9-20 20-1.5-11-7.5-17-20-20 12.5-3 18.5-9 20-20z"/></svg>' +
          '<svg class="cta__deco cta__deco--spark2" data-speed="0.5" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 0c1.5 11 7.5 17 20 20-12.5 3-18.5 9-20 20-1.5-11-7.5-17-20-20 12.5-3 18.5-9 20-20z"/></svg>' +
          '<svg class="cta__ribbon" viewBox="0 0 1200 300" preserveAspectRatio="none" aria-hidden="true"><path d="M-20 220 C 200 80, 380 300, 600 160 S 1000 40, 1220 140"/></svg>' +
          (o.eyebrow ? '<p class="eyebrow eyebrow--light" data-reveal>' + rich(o.eyebrow) + '</p>' : '') +
          '<h2 class="cta__title" id="' + o.id + '" data-split-words>' + rich(o.title) + '</h2>' +
          (o.text ? '<p class="cta__text" data-reveal>' + rich(o.text) + '</p>' : '') +
          '<a class="btn btn--light btn--xl" href="' + esc(o.href || 'quiz.html') + '" data-magnetic data-reveal>' +
            '<span class="btn__label">' + rich(o.button) + '</span><span class="btn__icon" aria-hidden="true">' + ARROW + '</span></a>' +
        '</div></section>';
    }

    /* ======================================================================
       ПОДБОРКИ: collections.html — каталог вещей, которые можно купить.
       Товары — в data.js → products. Пока их нет, видны пустые слоты.
       ====================================================================== */
    if (U.page === 'collections') {
      var T = D.catalog || {};
      // «Сначала новые»: вещи, добавленные в конец списка products, идут первыми
      var list = products.slice().reverse();
      var cats = [];
      list.forEach(function (p) { if (p.category && cats.indexOf(p.category) < 0) cats.push(p.category); });

      var toolbar = list.length ?
        '<div class="cat-bar" data-reveal>' +
          (cats.length > 1 ? '<div class="cat-chips" role="group" aria-label="' + esc(plain(T.eyebrow || 'Категории')) + '">' +
            [''].concat(cats).map(function (c, i) {
              return '<button type="button" class="cat-chip" data-cat="' + esc(c) + '" aria-pressed="' + (i === 0) + '">' + esc(c || T.all || 'Все') + '</button>';
            }).join('') + '</div>' : '<span></span>') +
          '<label class="cat-sort"><span>' + rich(T.sort || 'Сортировка') + '</span>' +
            '<select data-sort>' + (T.sortOptions || []).map(function (o) {
              return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>';
            }).join('') + '</select></label>' +
        '</div>' : '';

      main.innerHTML =
        hero({
          eyebrow: T.eyebrow, title: T.title, lead: T.lead,
          // Счётчик вещей — когда каталог уже не пустой
          aside: list.length ? '<p class="cat-count"><b>' + list.length + '</b><span>' + rich(T.count || '') + '</span></p>' : ''
        }) +
        '<section class="section section--first" aria-labelledby="p-title">' +
          '<div class="container">' +
            toolbar +
            productGrid(list, T.emptySlots || 8, ' data-catalog') +
            (list.length ? '' : '<p class="products__note" data-reveal>' + rich(T.empty || '') + '</p>') +
          '</div>' +
        '</section>' +
        quizBand({ id: 'cat-final', eyebrow: T.final && T.final.eyebrow, title: T.final && T.final.title,
          text: T.final && T.final.text, button: (T.final && T.final.button) || 'Пройти анкету' });

      if (list.length) initCatalog(list);
      return;
    }

    /* ======================================================================
       НАПРАВЛЕНИЕ: collection.html?c=story — идея подарка и вещи под неё
       ====================================================================== */
    if (U.page === 'collection') {
      var id = '';
      try { id = new URLSearchParams(window.location.search).get('c') || ''; } catch (e) { /* старый браузер */ }
      if (!id && window.location.hash) id = window.location.hash.slice(1);
      var idx = 0;
      items.forEach(function (it, i) { if (it.id === id) idx = i; });
      var it = items[idx];
      if (!it) return;
      var P = C.page || {};
      var prev = items[(idx - 1 + items.length) % items.length];
      var next = items[(idx + 1) % items.length];
      // Вещи этого направления: у товара в dirs есть id направления
      var own = products.filter(function (p) { return (p.dirs || []).indexOf(it.id) >= 0; });

      document.title = plain(it.title) + ' — dargo';
      document.documentElement.style.setProperty('--coll', it.color || '#A85A43');

      main.innerHTML =
        '<section class="p-hero p-hero--coll" aria-labelledby="p-title">' +
          '<div class="container p-coll">' +
            '<div class="p-coll__text">' +
              backLink(P.backHref || 'index.html#catalog', P.back || 'Все направления') +
              '<p class="eyebrow" data-hero-fade>' + esc(it.num) + ' / ' + pad2(items.length) + ' · ' + rich(C.eyebrow || 'Направление') + '</p>' +
              '<h1 class="p-title p-title--coll" id="p-title" data-intro-title>' + rich(it.title) + '</h1>' +
              '<p class="p-lead" data-hero-fade>' + rich(it.text) + '</p>' +
              (it.tags ? '<ul class="coll__tags" data-hero-fade>' + it.tags.map(function (t) { return '<li>' + rich(t) + '</li>'; }).join('') + '</ul>' : '') +
              '<div class="p-actions" data-hero-fade>' +
                button(U.quizHref(it.id), C.cta || 'Подобрать в анкете', 'btn--dark btn--lg', true) +
              '</div>' +
            '</div>' +
            '<figure class="p-coll__media" data-hero-fade data-tilt="4">' +
              '<img src="' + esc(it.image) + '" alt="' + esc(it.alt || '') + '" width="480" height="480" decoding="async">' +
              '<figcaption><span>' + esc(it.num) + '</span>' + rich(it.short || '') + '</figcaption>' +
            '</figure>' +
          '</div>' +
        '</section>' +

        '<section class="section section--first">' +
          '<div class="container">' +
            '<dl class="p-facts" data-stagger>' +
              '<div class="p-fact"><dt>' + rich(C.forWhoLabel || 'Для кого') + '</dt><dd>' + rich(it.forWho) + '</dd></div>' +
              '<div class="p-fact"><dt>' + rich(C.whyLabel || 'Чем интересно') + '</dt><dd>' + rich(it.why) + '</dd></div>' +
            '</dl>' +
          '</div>' +
        '</section>' +

        '<section class="section section--tinted" aria-labelledby="dir-products">' +
          '<div class="container">' +
            head(P.productsEyebrow, P.productsTitle, null, 'dir-products') +
            productGrid(own, 4) +
            (own.length ? '' : '<p class="products__note" data-reveal>' + rich(P.productsEmpty || '') + '</p>') +
          '</div>' +
        '</section>' +

        quizBand({ id: 'dir-quiz', title: P.quizTitle, text: P.quizText, button: C.cta || 'Подобрать в анкете', href: U.quizHref(it.id) }) +

        '<nav class="coll-nav container" aria-label="Другие направления">' +
          '<a class="coll-nav__link" href="' + esc(U.collHref(prev.id)) + '">' +
            '<span class="coll-nav__dir">← ' + rich(P.prev || 'Предыдущее') + '</span>' +
            '<span class="coll-nav__title"><b>' + esc(prev.num) + '</b>' + rich(prev.short || prev.title) + '</span></a>' +
          '<a class="coll-nav__link coll-nav__link--next" href="' + esc(U.collHref(next.id)) + '">' +
            '<span class="coll-nav__dir">' + rich(P.next || 'Следующее') + ' →</span>' +
            '<span class="coll-nav__title"><b>' + esc(next.num) + '</b>' + rich(next.short || next.title) + '</span></a>' +
        '</nav>';
      return;
    }

    /* ======================================================================
       УПАКОВКА: packaging.html
       Примерочная: 3D-коробка (js/fitting.js) или её рисунок (SVG), если 3D
       недоступно. Цвета — круглые образцы; выбор уходит в 3D событием
       document → «dargo:pack».
       ====================================================================== */
    if (U.page === 'packaging') {
      var K = D.packaging || {};
      var price = D.prices ? U.formatPrice(D.prices.packaging) : '';
      var box0 = (K.boxes || [])[0] || {}, rib0 = (K.ribbons || [])[0] || {};
      main.innerHTML =
        hero({
          eyebrow: K.eyebrow, title: K.title, lead: K.lead,
          aside: '<p class="price-tag"><span>' + esc(price) + '</span><small>' + rich(K.priceNote || '') + '</small></p>'
        }) +

        '<section class="section section--first" aria-labelledby="inc-title">' +
          '<div class="container">' +
            head(null, K.includesTitle, null, 'inc-title') +
            '<ul class="cards4" data-stagger>' + (K.includes || []).map(function (c, i) {
              return '<li class="card4"><span class="card4__num">' + pad2(i + 1) + '</span>' +
                '<h3 class="card4__title">' + rich(c.title) + '</h3><p>' + rich(c.text) + '</p></li>';
            }).join('') + '</ul>' +
          '</div>' +
        '</section>' +

        // Матовая «студия»: мягкие цветные пятна под выбранные цвета + зерно
        '<section class="section studio" id="fitting" aria-labelledby="picker-title"' +
          ' style="--box:' + esc(box0.color || '#1C1613') + ';--ribbon:' + esc(rib0.color || '#2B3A73') + '">' +
          '<div class="studio__bg" aria-hidden="true"><span class="studio__blob studio__blob--box"></span>' +
            '<span class="studio__blob studio__blob--ribbon"></span><span class="studio__blob studio__blob--light"></span></div>' +
          '<div class="container picker">' +
            '<div class="picker__stage" data-reveal>' +
              '<div class="fitting" data-fitting>' + boxSvg() + '</div>' +
              '<p class="fitting__hint" aria-hidden="true"><span class="fitting__hand"></span>' + rich(K.dragHint || '') + '</p>' +
              '<p class="picker__caption" aria-live="polite"><span data-pick-name="box"></span> · <span data-pick-name="ribbon"></span></p>' +
            '</div>' +
            '<div class="picker__controls">' +
              head(K.pickerEyebrow, K.pickerTitle, K.pickerLead, 'picker-title') +
              swatches('box', K.boxLabel, K.boxes || []) +
              swatches('ribbon', K.ribbonLabel, K.ribbons || []) +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="section" aria-labelledby="pk-steps-title">' +
          '<div class="container">' +
            head(null, K.stepsTitle, null, 'pk-steps-title') +
            '<ol class="p-steps p-steps--4" data-stagger>' + (K.steps || []).map(function (t, i) {
              return '<li><span class="p-steps__num">' + pad2(i + 1) + '</span><p>' + rich(t) + '</p></li>';
            }).join('') + '</ol>' +
            '<div class="p-center" data-reveal>' + button('quiz.html', K.cta || 'Подобрать подарок', 'btn--dark btn--lg', true) + '</div>' +
          '</div>' +
        '</section>';

      initPicker();
      return;
    }

    /* ======================================================================
       БИЗНЕСУ: business.html
       ====================================================================== */
    if (U.page === 'business') {
      var Bz = D.business || {};
      main.innerHTML =
        hero({
          eyebrow: Bz.eyebrow, title: Bz.title, lead: Bz.lead,
          aside: '<a class="btn btn--dark btn--lg" href="#request" data-magnetic="0.3"><span class="btn__label">' + rich(Bz.submit || 'Оставить заявку') + '</span><span class="btn__icon" aria-hidden="true">' + ARROW + '</span></a>'
        }) +

        '<section class="section section--first">' +
          '<div class="container">' +
            '<ul class="stats" data-stagger>' + (Bz.stats || []).map(function (s) {
              return '<li><span class="stats__value">' + rich(s.value) + '</span><span class="stats__label">' + rich(s.label) + '</span></li>';
            }).join('') + '</ul>' +
          '</div>' +
        '</section>' +

        '<section class="section" aria-labelledby="ben-title">' +
          '<div class="container">' +
            head(null, Bz.benefitsTitle, null, 'ben-title') +
            '<ul class="cards4" data-stagger>' + (Bz.benefits || []).map(function (c, i) {
              return '<li class="card4"><span class="card4__num">' + pad2(i + 1) + '</span>' +
                '<h3 class="card4__title">' + rich(c.title) + '</h3><p>' + rich(c.text) + '</p></li>';
            }).join('') + '</ul>' +
          '</div>' +
        '</section>' +

        '<section class="section section--tinted" id="request" aria-labelledby="req-title">' +
          '<div class="container split">' +
            head(Bz.formEyebrow, Bz.formTitle, Bz.formLead, 'req-title') +
            '<div class="form-wrap" data-reveal>' +
              '<form class="form" novalidate data-biz-form>' +
                '<div class="form__grid">' + fieldsHtml(Bz.fields || [], 'biz') + '</div>' +
                '<button class="btn btn--dark btn--lg" type="submit"><span class="btn__label">' + rich(Bz.submit || 'Отправить') + '</span><span class="btn__icon" aria-hidden="true">' + ARROW + '</span></button>' +
              '</form>' +
              '<div class="form-done" hidden tabindex="-1">' +
                '<span class="form-done__icon" aria-hidden="true"></span>' +
                '<h3>' + rich(Bz.sentTitle || 'Спасибо!') + '</h3><p>' + rich(Bz.sentText || '') + '</p>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</section>';

      var form = $('[data-biz-form]', main);
      bindForm(form, 'dargo-business', Bz.required || 'Заполните это поле', function () {
        var done = form.nextElementSibling;
        form.hidden = true;
        done.hidden = false;
        done.focus();
      });
      return;
    }

    /* ======================================================================
       ВОПРОСЫ: faq.html
       ====================================================================== */
    if (U.page === 'faq') {
      var F = D.faqPage || {};
      main.innerHTML =
        hero({ eyebrow: F.eyebrow, title: F.title, lead: F.lead }) +
        '<section class="section section--first">' +
          '<div class="container faq-page">' +
            '<div class="faq__list" data-faq data-stagger></div>' +
            '<aside class="faq-contact" data-reveal>' +
              '<h2>' + rich(F.contactTitle || '') + '</h2>' +
              '<p>' + rich(F.contactText || '') + '</p>' +
              button('quiz.html', F.contactButton || 'Пройти анкету', 'btn--light', true) +
            '</aside>' +
          '</div>' +
        '</section>';
      // Сам список вопросов заполнит ui.js (как на главной) — по атрибуту data-faq
    }

    /* ---------- Подборки: фильтр по категориям и сортировка ---------- */
    function initCatalog(list) {
      var grid = $('[data-catalog]', main);
      var cards = $$('.product', grid);
      // Запоминаем у карточки её товар: категорию, цену и место в списке
      cards.forEach(function (li, i) {
        li._p = list[i];
        li._i = i;
      });
      var cat = '';
      $$('[data-cat]', main).forEach(function (b) {
        b.addEventListener('click', function () {
          cat = b.getAttribute('data-cat');
          $$('[data-cat]', main).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          cards.forEach(function (li) { li.hidden = !!cat && li._p.category !== cat; });
          if (window.ScrollTrigger) window.ScrollTrigger.refresh();
        });
      });
      var sel = $('[data-sort]', main);
      if (sel) sel.addEventListener('change', function () {
        var mode = sel.value;
        cards.slice().sort(function (a, b) {
          if (mode === 'cheap') return (a._p.price || 0) - (b._p.price || 0);
          if (mode === 'expensive') return (b._p.price || 0) - (a._p.price || 0);
          return a._i - b._i;
        }).forEach(function (li) { grid.appendChild(li); });
      });
    }

    /* ---------- Упаковка: «примерочная» цветов ---------- */
    function swatches(kind, label, list) {
      return '<div class="swatches" role="radiogroup" aria-label="' + esc(plain(label || '')) + '">' +
        '<p class="swatches__label">' + rich(label || '') + ' <b data-pick-name="' + kind + '"></b></p>' +
        '<div class="swatches__row">' + list.map(function (c, i) {
          return '<button type="button" class="swatch' + (c.metal ? ' swatch--metal' : '') + '" role="radio"' +
            ' aria-checked="' + (i === 0) + '" tabindex="' + (i === 0 ? 0 : -1) + '" aria-label="' + esc(c.name) + '" title="' + esc(c.name) + '"' +
            ' data-pick="' + kind + '" data-color="' + esc(c.color) + '" data-name="' + esc(c.name) + '"' + (c.metal ? ' data-metal="1"' : '') +
            ' style="--c:' + esc(c.color) + '"><span class="swatch__dot" aria-hidden="true"></span></button>';
        }).join('') + '</div></div>';
    }

    function initPicker() {
      var studio = $('.studio', main);
      if (!studio) return;
      // silent — без события для 3D (при первом показе 3D само берёт текущий выбор)
      function set(kind, btn, silent) {
        $$('[data-pick="' + kind + '"]', main).forEach(function (b) {
          var on = b === btn;
          b.setAttribute('aria-checked', String(on));
          b.tabIndex = on ? 0 : -1;
        });
        var color = btn.getAttribute('data-color');
        studio.style.setProperty('--' + kind, color);   // SVG-коробка и цветные пятна фона
        $$('[data-pick-name="' + kind + '"]', main).forEach(function (el) { el.textContent = btn.getAttribute('data-name'); });
        if (!silent) {
          var ev;
          var detail = { kind: kind, color: color, metal: btn.hasAttribute('data-metal') };
          try { ev = new CustomEvent('dargo:pack', { detail: detail }); }
          catch (e) { ev = document.createEvent('CustomEvent'); ev.initCustomEvent('dargo:pack', false, false, detail); }
          document.dispatchEvent(ev);
        }
      }
      ['box', 'ribbon'].forEach(function (kind) {
        var all = $$('[data-pick="' + kind + '"]', main);
        all.forEach(function (b, i) {
          b.addEventListener('click', function () { set(kind, b); });
          // Стрелки переключают цвет, как в обычной группе радиокнопок
          b.addEventListener('keydown', function (e) {
            var d = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? -1 : 0;
            if (!d) return;
            e.preventDefault();
            var n = all[(i + d + all.length) % all.length];
            set(kind, n);
            n.focus();
          });
        });
        if (all[0]) set(kind, all[0], true);
      });
    }

    // Коробка в изометрии (SVG): цвета берутся из CSS-переменных --box и --ribbon
    function boxSvg() {
      return '<svg class="pk-box" viewBox="0 0 400 360" role="img" aria-label="Пример коробки с лентой">' +
        '<ellipse class="pk-shadow" cx="200" cy="318" rx="170" ry="34"/>' +
        // корпус
        '<path class="f-box" d="M60 176 L200 256 L200 330 L60 250 Z"/><path class="f-shade-l" d="M60 176 L200 256 L200 330 L60 250 Z"/>' +
        '<path class="f-box" d="M200 256 L340 176 L340 250 L200 330 Z"/><path class="f-shade-r" d="M200 256 L340 176 L340 250 L200 330 Z"/>' +
        // лента на корпусе (правая грань)
        '<path class="f-rib" d="M317 189 L339 177 L339 251 L317 263 Z"/><path class="f-shade-r" d="M317 189 L339 177 L339 251 L317 263 Z"/>' +
        // крышка: боковые грани
        '<path class="f-box" d="M46 140 L200 228 L200 262 L46 174 Z"/><path class="f-shade-lid-l" d="M46 140 L200 228 L200 262 L46 174 Z"/>' +
        '<path class="f-box" d="M200 228 L354 140 L354 174 L200 262 Z"/><path class="f-shade-lid-r" d="M200 228 L354 140 L354 174 L200 262 Z"/>' +
        '<path class="f-rib" d="M317 161 L339 149 L339 183 L317 195 Z"/><path class="f-shade-lid-r" d="M317 161 L339 149 L339 183 L317 195 Z"/>' +
        // крышка: верх, скошенные швы, табличка
        '<path class="f-box" d="M200 52 L354 140 L200 228 L46 140 Z"/><path class="f-light" d="M200 52 L354 140 L200 228 L46 140 Z"/>' +
        '<path class="f-seam" d="M200 60 L200 104 M346 140 L262 140 M200 220 L200 176 M54 140 L138 140"/>' +
        '<path class="f-plate" d="M200 104 L262 140 L200 176 L138 140 Z"/>' +
        '<path class="f-plate-line" d="M200 112 L248 140 L200 168 L152 140 Z"/>' +
        // лента сверху (спереди назад) и бант
        '<path class="f-rib" d="M163 73 L185 61 L339 149 L317 161 Z"/><path class="f-light" d="M163 73 L185 61 L339 149 L317 161 Z"/>' +
        '<g class="pk-bow" transform="translate(33 -34)">' +
          '<path class="f-rib" d="M214 140 C 236 104, 286 108, 276 132 C 270 148, 236 150, 214 140 Z"/>' +
          '<path class="f-rib" d="M206 140 C 184 104, 134 108, 144 132 C 150 148, 184 150, 206 140 Z"/>' +
          '<path class="f-shade-bow" d="M214 140 C 240 134, 262 132, 276 132 C 270 148, 236 150, 214 140 Z"/>' +
          '<path class="f-shade-bow" d="M206 140 C 180 134, 158 132, 144 132 C 150 148, 184 150, 206 140 Z"/>' +
          '<path class="f-rib" d="M204 146 L186 196 L196 192 L200 204 L212 150 Z"/>' +
          '<path class="f-rib" d="M216 146 L236 192 L226 190 L224 202 L208 150 Z"/>' +
          '<ellipse class="f-rib" cx="210" cy="141" rx="13" ry="9"/><ellipse class="f-light" cx="208" cy="139" rx="7" ry="4"/>' +
        '</g>' +
      '</svg>';
    }
  };
})();
