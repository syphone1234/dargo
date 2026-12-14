/* ==========================================================================
   pages.js — содержимое отдельных страниц dargo (всё из data.js):
     collections.html        — «Подборки»: каталог вещей (data.js → products);
                               пока товаров нет — пустые слоты
     collection.html?c=story — направление: идея подарка и вещи под неё
     packaging.html          — упаковка: базовая и премиальная, 3D-примерочная форм и цветов
     business.html           — для компаний: цифры, преимущества, форма заявки
     faq.html                — все вопросы и ответы
     privacy.html            — политика конфиденциальности (data.js → privacy)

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
       Два варианта: базовая (входит в заказ) и премиальная ручной работы.
       Примерочная: 3D-коробка (js/fitting.js) или её рисунок (SVG), если 3D
       недоступно. Вариант, форма и цвета уходят в 3D событием
       document → «dargo:pack». У базовой — классическая форма и цвета
       с пометкой basic, у премиальной — всё.
       ====================================================================== */
    if (U.page === 'packaging') {
      var K = D.packaging || {};
      var tiers = K.tiers || [];
      var shapes = K.shapes || [];
      var box0 = basicList(K.boxes || [])[0] || {}, rib0 = basicList(K.ribbons || [])[0] || {};
      main.innerHTML =
        hero({
          eyebrow: K.eyebrow, title: K.title, lead: K.lead,
          aside: '<ul class="price-duo">' + tiers.map(function (t) {
            return '<li class="price-duo__item price-duo__item--' + esc(t.id) + '"><span>' + rich(t.name) + '</span><b>' + rich(t.price) + '</b></li>';
          }).join('') + '</ul>'
        }) +

        // Два варианта: базовая и премиальная
        '<section class="section section--first" aria-labelledby="tiers-title">' +
          '<div class="container">' +
            head(null, K.tiersTitle, null, 'tiers-title') +
            '<div class="tiers" data-stagger>' + tiers.map(function (t) {
              var own = t.id === 'premium' ? shapes : shapes.slice(0, 1);
              return '<article class="tier tier--' + esc(t.id) + '"' +
                (t.id === 'premium' ? '' : ' style="--box:' + esc(box0.color || '#1C1613') + ';--ribbon:' + esc(rib0.color || '#2B3A73') + '"') + '>' +
                '<div class="tier__top">' +
                  '<p class="tier__note">' + rich(t.note || '') + '</p>' +
                  '<h3 class="tier__name">' + rich(t.name) + (t.sub ? ' <small>' + rich(t.sub) + '</small>' : '') + '</h3>' +
                  '<p class="tier__price">' + rich(t.price) + '</p>' +
                  '<p class="tier__text">' + rich(t.text || '') + '</p>' +
                '</div>' +
                '<div class="tier__shapes" aria-hidden="true">' + own.map(function (sh) { return isoBox(sh, true); }).join('') + '</div>' +
                '<ul class="tier__list">' + (t.features || []).map(function (f) { return '<li>' + rich(f) + '</li>'; }).join('') + '</ul>' +
                '<a class="btn ' + (t.id === 'premium' ? 'btn--light' : 'btn--dark') + ' tier__btn" href="#fitting" data-tier-try="' + esc(t.id) + '">' +
                  '<span class="btn__label">' + rich(t.cta || '') + '</span></a>' +
              '</article>';
            }).join('') + '</div>' +
          '</div>' +
        '</section>' +

        // Матовая «студия»: мягкие цветные пятна под выбранные цвета + зерно
        '<section class="section studio" id="fitting" data-tier="basic" aria-labelledby="picker-title"' +
          ' style="--box:' + esc(box0.color || '#1C1613') + ';--ribbon:' + esc(rib0.color || '#2B3A73') + '">' +
          '<div class="studio__bg" aria-hidden="true"><span class="studio__blob studio__blob--box"></span>' +
            '<span class="studio__blob studio__blob--ribbon"></span><span class="studio__blob studio__blob--light"></span></div>' +
          '<div class="container picker">' +
            '<div class="picker__stage" data-reveal>' +
              '<div class="fitting" data-fitting data-shape="' + esc(shapes[0] ? shapes[0].id : '') + '">' + (shapes[0] ? isoBox(shapes[0]) : '') + '</div>' +
              '<p class="fitting__hint" aria-hidden="true"><span class="fitting__hand"></span>' + rich(K.dragHint || '') + '</p>' +
              '<p class="picker__caption" aria-live="polite"><span data-pick-name="shape"></span> · <span data-pick-name="box"></span> · <span data-pick-name="ribbon"></span></p>' +
            '</div>' +
            '<div class="picker__controls">' +
              head(K.pickerEyebrow, K.pickerTitle, K.pickerLead, 'picker-title') +
              tierSwitch(K.tierLabel, tiers) +
              // Базовая: подсказка про премиальную; премиальная: выбор формы
              '<div class="picker__fold is-open" data-fold="basic"><div class="picker__fold-in">' +
                '<p class="picker__more">' + rich(K.more || '') + ' <button type="button" class="picker__more-btn" data-tier-set="premium">' + rich(K.moreButton || '') + ' <span aria-hidden="true">→</span></button></p>' +
              '</div></div>' +
              '<div class="picker__fold" data-fold="premium"><div class="picker__fold-in">' + shapePicker(K.shapeLabel, shapes) + '</div></div>' +
              swatches('box', K.boxLabel, K.boxes || []) +
              swatches('ribbon', K.ribbonLabel, K.ribbons || []) +
              '<p class="picker__total">' + rich(K.totalLabel || '') + ': <b data-pick-tier></b> · <b data-pick-price></b></p>' +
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

      initPicker(K, tiers, shapes);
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

        // Условия: комиссия, доставка, данные — те же плитки, что на главной (заполнит ui.js)
        '<section class="section terms" aria-labelledby="terms-title">' +
          '<div class="container">' +
            head((D.terms || {}).eyebrow, (D.terms || {}).title, (D.terms || {}).lead, 'terms-title') +
            '<ul class="terms__grid" data-terms data-reveal></ul>' +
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

    /* ======================================================================
       ПОЛИТИКА КОНФИДЕНЦИАЛЬНОСТИ: privacy.html
       ====================================================================== */
    if (U.page === 'privacy') {
      var Pv = D.privacy || {};
      main.innerHTML =
        hero({ eyebrow: Pv.eyebrow, title: Pv.title, lead: Pv.lead,
          aside: Pv.note ? '<p class="policy-note">' + rich(Pv.note) + '</p>' : '' }) +
        '<section class="section section--first">' +
          '<div class="container faq-page">' +
            '<ol class="policy" data-stagger>' + (Pv.sections || []).map(function (s, i) {
              return '<li class="policy__item">' +
                '<span class="policy__num">' + pad2(i + 1) + '</span>' +
                '<h2 class="policy__title">' + rich(s.title) + '</h2>' +
                '<ul class="policy__list">' + (s.items || []).map(function (t) {
                  return '<li>' + rich(t) + '</li>';
                }).join('') + '</ul>' +
              '</li>';
            }).join('') + '</ol>' +
            '<aside class="faq-contact" data-reveal>' +
              '<h2>' + rich(Pv.contactTitle || '') + '</h2>' +
              '<p>' + rich(Pv.contactText || '') + '</p>' +
              button(U.page === 'home' ? '#terms' : 'index.html#terms', Pv.terms || 'Условия', 'btn--light', true) +
            '</aside>' +
          '</div>' +
        '</section>';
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
        // карточки поменялись местами — пересчитываем, где каждая появляется
        if (window.ScrollTrigger) window.ScrollTrigger.refresh();
      });
    }

    /* ---------- Упаковка: варианты, формы и «примерочная» цветов ---------- */
    // Цвета базовой упаковки (с пометкой basic); если пометок нет — все
    function basicList(list) {
      var b = list.filter(function (c) { return c.basic; });
      return b.length ? b : list;
    }

    // Переключатель «Базовая / Премиальная» (радиогруппа с бегунком)
    function tierSwitch(label, tiers) {
      return '<div class="tier-switch" role="radiogroup" aria-label="' + esc(plain(label || '')) + '">' +
        tiers.map(function (t, i) {
          return '<button type="button" class="tier-switch__btn" role="radio" aria-checked="' + (i === 0) + '" tabindex="' + (i === 0 ? 0 : -1) + '"' +
            ' data-tier="' + esc(t.id) + '"><span>' + rich(t.name) + '</span><small>' + rich(t.price) + '</small></button>';
        }).join('') + '<span class="tier-switch__thumb" aria-hidden="true"></span></div>';
    }

    // Формы коробки: значки в изометрии, имя выбранной — в подписи
    function shapePicker(label, shapes) {
      return '<div class="swatches" role="radiogroup" aria-label="' + esc(plain(label || '')) + '">' +
        '<p class="swatches__label">' + rich(label || '') + ' <b data-pick-name="shape"></b></p>' +
        '<div class="shapes">' + shapes.map(function (sh, i) {
          return '<button type="button" class="shape" role="radio" aria-checked="' + (i === 0) + '" tabindex="' + (i === 0 ? 0 : -1) + '"' +
            ' aria-label="' + esc(plain(sh.name + (sh.note ? ' — ' + sh.note : ''))) + '" title="' + esc(plain(sh.name)) + '"' +
            ' data-pick="shape" data-shape="' + esc(sh.id) + '" data-name="' + esc(plain(sh.name)) + '" data-note="' + esc(plain(sh.note || '')) + '">' +
            isoBox(sh, true) + '</button>';
        }).join('') + '</div>' +
        '<p class="shapes__note" data-shape-note></p></div>';
    }

    // Образцы цвета. Сначала — цвета базовой упаковки, за ними — только премиальные
    // (data-premium: у базовой они скрыты, у премиальной появляются по очереди)
    function swatches(kind, label, list) {
      var basic = basicList(list);
      var hasBasic = basic.length < list.length;
      var ordered = basic.concat(list.filter(function (c) { return basic.indexOf(c) < 0; }));
      var n = 0;
      return '<div class="swatches" role="radiogroup" aria-label="' + esc(plain(label || '')) + '">' +
        '<p class="swatches__label">' + rich(label || '') + ' <b data-pick-name="' + kind + '"></b></p>' +
        '<div class="swatches__row">' + ordered.map(function (c, i) {
          var premium = hasBasic && basic.indexOf(c) < 0;
          return '<button type="button" class="swatch' + (c.metal ? ' swatch--metal' : '') + '" role="radio"' +
            ' aria-checked="' + (i === 0) + '" tabindex="' + (i === 0 ? 0 : -1) + '" aria-label="' + esc(c.name) + '" title="' + esc(c.name) + '"' +
            ' data-pick="' + kind + '" data-color="' + esc(c.color) + '" data-name="' + esc(c.name) + '"' + (c.metal ? ' data-metal="1"' : '') +
            (premium ? ' data-premium' : '') +
            ' style="--c:' + esc(c.color) + (premium ? ';--i:' + (n++) : '') + '"><span class="swatch__dot" aria-hidden="true"></span></button>';
        }).join('') + '</div></div>';
    }

    function initPicker(K, tiers, shapes) {
      var studio = $('.studio', main);
      if (!studio) return;
      var host = $('[data-fitting]', studio);
      var state = {
        tier: tiers[0] ? tiers[0].id : 'basic',
        shape: shapes[0] ? shapes[0].id : '',
        premiumShape: shapes[0] ? shapes[0].id : '',   // последняя форма премиальной
        basicPick: {}                                  // последний цвет базовой: { box, ribbon }
      };

      function send(detail) {
        var ev;
        try { ev = new CustomEvent('dargo:pack', { detail: detail }); }
        catch (e) { ev = document.createEvent('CustomEvent'); ev.initCustomEvent('dargo:pack', false, false, detail); }
        document.dispatchEvent(ev);
      }
      function checked(kind) { return $('[data-pick="' + kind + '"][aria-checked="true"]', studio); }
      function radio(kind, btn) {
        $$('[data-pick="' + kind + '"]', studio).forEach(function (b) {
          var on = b === btn;
          b.setAttribute('aria-checked', String(on));
          b.tabIndex = on ? 0 : -1;
        });
      }
      function names(kind, text) {
        $$('[data-pick-name="' + kind + '"]', main).forEach(function (el) { el.textContent = text; });
      }

      // Цвет коробки или ленты. silent — без события для 3D
      // (при первом показе 3D само берёт текущий выбор)
      function setColor(kind, btn, silent) {
        if (!btn) return;
        radio(kind, btn);
        var color = btn.getAttribute('data-color');
        studio.style.setProperty('--' + kind, color);   // рисунок коробки, значки форм и цветные пятна фона
        names(kind, btn.getAttribute('data-name'));
        if (!btn.hasAttribute('data-premium')) state.basicPick[kind] = btn;
        if (!silent) send({ kind: kind, color: color, metal: btn.hasAttribute('data-metal') });
      }

      // Форма: в 3D и на рисунке, который стоит вместо 3D
      function setShape(id, silent) {
        var btn = $('[data-pick="shape"][data-shape="' + id + '"]', studio);
        if (!btn) return;
        radio('shape', btn);
        names('shape', btn.getAttribute('data-name'));
        var note = $('[data-shape-note]', studio);
        if (note) note.textContent = btn.getAttribute('data-note');
        if (state.tier !== 'basic') state.premiumShape = id;
        if (id === state.shape) return;
        state.shape = id;
        host.setAttribute('data-shape', id);
        var sh = shapes.filter(function (s) { return s.id === id; })[0];
        var svg = $('.pk-box', host);
        if (svg && sh) svg.outerHTML = isoBox(sh);
        if (!silent) send({ kind: 'shape', shape: id });
      }

      // Вариант упаковки: у базовой — классическая форма и свои цвета,
      // у премиальной — последняя выбранная форма и все цвета
      function setTier(id, silent) {
        var t = tiers.filter(function (x) { return x.id === id; })[0];
        if (!t) return;
        state.tier = id;
        studio.setAttribute('data-tier', id);
        $$('.tier-switch__btn', studio).forEach(function (b) {
          var on = b.getAttribute('data-tier') === id;
          b.setAttribute('aria-checked', String(on));
          b.tabIndex = on ? 0 : -1;
        });
        // Закрытый блок — вне фокуса и вне чтения сразу (inert), не дожидаясь конца анимации
        $$('[data-fold]', studio).forEach(function (f) {
          var open = f.getAttribute('data-fold') === id;
          f.classList.toggle('is-open', open);
          f.inert = !open;
        });
        $$('[data-pick-tier]', main).forEach(function (el) { el.textContent = plain(t.name); });
        $$('[data-pick-price]', main).forEach(function (el) { el.textContent = plain(t.price); });
        if (!silent) send({ kind: 'tier', tier: id });
        var basic = id === 'basic';
        if (shapes[0]) setShape(basic ? shapes[0].id : state.premiumShape, silent);
        if (basic) {
          ['box', 'ribbon'].forEach(function (kind) {
            var cur = checked(kind);
            if (cur && cur.hasAttribute('data-premium')) {
              setColor(kind, state.basicPick[kind] || $('[data-pick="' + kind + '"]:not([data-premium])', studio), silent);
            }
          });
        }
      }

      // Стрелки — как в обычной радиогруппе (только по видимым вариантам)
      function arrows(sel, pick) {
        return function (e) {
          var d = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? -1 : 0;
          if (!d) return;
          e.preventDefault();
          var all = $$(sel, studio).filter(function (b) { return b.offsetParent !== null; });
          var n = all[(all.indexOf(e.currentTarget) + d + all.length) % all.length];
          pick(n);
          n.focus();
        };
      }

      ['box', 'ribbon'].forEach(function (kind) {
        var sel = '[data-pick="' + kind + '"]';
        var pick = function (b) { setColor(kind, b); };
        $$(sel, studio).forEach(function (b) {
          b.addEventListener('click', function () { pick(b); });
          b.addEventListener('keydown', arrows(sel, pick));
        });
        setColor(kind, checked(kind), true);
      });
      var pickShape = function (b) { setShape(b.getAttribute('data-shape')); };
      $$('[data-pick="shape"]', studio).forEach(function (b) {
        b.addEventListener('click', function () { pickShape(b); });
        b.addEventListener('keydown', arrows('[data-pick="shape"]', pickShape));
      });
      var pickTier = function (b) { setTier(b.getAttribute('data-tier')); };
      $$('.tier-switch__btn', studio).forEach(function (b) {
        b.addEventListener('click', function () { pickTier(b); });
        b.addEventListener('keydown', arrows('.tier-switch__btn', pickTier));
      });
      // «Открыть премиальную» под цветами базовой — фокус на первую форму
      $$('[data-tier-set]', studio).forEach(function (b) {
        b.addEventListener('click', function () {
          setTier(b.getAttribute('data-tier-set'));
          var first = checked('shape');
          if (first) first.focus({ preventScroll: true });
        });
      });
      // «Примерить …» в карточках вариантов — выбрать вариант и плавно к примерочной
      $$('[data-tier-try]', main).forEach(function (a) {
        a.addEventListener('click', function (e) {
          e.preventDefault();
          setTier(a.getAttribute('data-tier-try'));
          var smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          studio.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
        });
      });
      if (shapes[0]) setShape(shapes[0].id, true);
      setTier(state.tier, true);
    }

    /* Коробка в изометрии (SVG) любой формы: рисунок вместо 3D и значки форм.
       Размеры — те же, что у 3D (DargoKit.formDims из js/boxkit.js), цвета —
       из CSS-переменных --box и --ribbon. icon — значок: без таблички и банта */
    function isoBox(sh, icon) {
      var Kit = window.DargoKit;
      if (!Kit || !Kit.formDims) return '';
      var g = Kit.formDims(sh), form = g.form, hd = Kit.halfDepthAt;
      var SC = 71, CX = Math.cos(Math.PI / 6) * SC, CY = 0.5 * SC;   // пикселей на единицу 3D
      var LY = g.H - g.overlap, TY = LY + g.LH;                        // низ и верх крышки
      var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      function grow(x, y) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
      // Точка 3D → рисунок (камера сверху-спереди-справа)
      function pr(x, y, z) {
        var p = [(x - z) * CX, (x + z) * CY - y * SC];
        grow(p[0], p[1]);
        return p;
      }
      function d(pts) { return 'M' + pts.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L') + 'Z'; }
      function path(cls, pts, extra) { return '<path class="' + cls + '" d="' + d(pts) + '"' + (extra || '') + '/>'; }
      // Контур в плане: точки [x, z]
      function ring(w, dd) {
        if (form === 'round') {
          var out = [];
          for (var i = 0; i < 48; i++) { var a = i / 48 * Math.PI * 2; out.push([Math.cos(a) * w / 2, Math.sin(a) * dd / 2]); }
          return out;
        }
        if (form === 'hex') return [[w / 2, 0], [w / 4, dd / 2], [-w / 4, dd / 2], [-w / 2, 0], [-w / 4, -dd / 2], [w / 4, -dd / 2]];
        return [[w / 2, -dd / 2], [w / 2, dd / 2], [-w / 2, dd / 2], [-w / 2, -dd / 2]];
      }
      // Внешняя нормаль ребра p→q в плане
      function norm(p, q) {
        var nx = q[1] - p[1], nz = p[0] - q[0];
        if (nx * (p[0] + q[0]) + nz * (p[1] + q[1]) < 0) { nx = -nx; nz = -nz; }
        var l = Math.hypot(nx, nz) || 1;
        return [nx / l, nz / l];
      }
      // Тень грани: левые грани светлее, правые темнее (свет слева)
      function shade(n, a, b) { return (a + (b - a) * Math.min(1, Math.max(0, (n[0] - n[1] + 1) / 2))).toFixed(3); }
      // Выпуклая оболочка (силуэт стенок одним куском — без щелей между гранями)
      function hull(pts) {
        pts = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
        function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
        var lo = [], up = [], i;
        for (i = 0; i < pts.length; i++) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) lo.pop(); lo.push(pts[i]); }
        for (i = pts.length - 1; i >= 0; i--) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) up.pop(); up.push(pts[i]); }
        return lo.slice(0, -1).concat(up.slice(0, -1));
      }
      // Стенки от y0 до y1: силуэт цвета коробки + тень каждой видимой грани
      function walls(pl, y0, y1, a, b) {
        var all = [];
        pl.forEach(function (p) { all.push(pr(p[0], y0, p[1]), pr(p[0], y1, p[1])); });
        var out = path('f-box', hull(all));
        pl.forEach(function (p, i) {
          var q = pl[(i + 1) % pl.length], n = norm(p, q);
          if (n[0] + n[1] <= 0.02) return;   // грань смотрит от нас
          out += path('f-shade', [pr(p[0], y0, p[1]), pr(q[0], y0, q[1]), pr(q[0], y1, q[1]), pr(p[0], y1, p[1])], ' fill-opacity="' + shade(n, a, b) + '"');
        });
        return out;
      }

      var out = '';
      // Тень на полу — под корпусом
      if (!icon) {
        var foot = ring(g.W, g.D).map(function (p) { return pr(p[0], 0, p[1]); });
        var fx = foot.map(function (p) { return p[0]; }), fy = foot.map(function (p) { return p[1]; });
        var cx = (Math.min.apply(0, fx) + Math.max.apply(0, fx)) / 2, cy = (Math.min.apply(0, fy) + Math.max.apply(0, fy)) / 2;
        var rx = (Math.max.apply(0, fx) - cx) * 1.1, ry = (Math.max.apply(0, fy) - cy) * 0.62;
        cy += ry * 0.7;
        grow(cx - rx, cy - ry); grow(cx + rx, cy + ry);
        out += '<ellipse class="pk-shadow" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" rx="' + rx.toFixed(1) + '" ry="' + ry.toFixed(1) + '"/>';
      }
      out += walls(ring(g.W, g.D), 0, LY, 0.2, 0.36);       // корпус
      out += walls(ring(g.LW, g.LD), LY, TY, 0.1, 0.26);   // бока крышки

      // Лента на передней стенке крышки
      var x1 = g.RX - g.RW / 2, x2 = g.RX + g.RW / 2;
      var z1 = hd(form, g.LW, g.LD, x1), z2 = hd(form, g.LW, g.LD, x2);
      var band = [pr(x1, LY, z1 + 0.004), pr(x2, LY, z2 + 0.004), pr(x2, TY, z2 + 0.004), pr(x1, TY, z1 + 0.004)];
      out += path('f-rib', band) + path('f-shade', band, ' fill-opacity="' + shade(norm([x1, z1], [x2, z2]), 0.1, 0.26) + '"');

      // Верх крышки
      var top = ring(g.LW, g.LD).map(function (p) { return pr(p[0], TY, p[1]); });
      out += path('f-box', top) + path('f-light', top);
      if (!icon) {
        // Швы от углов к табличке (у прямоугольной) или бороздка по контуру
        if (form === 'rect') {
          var seams = '';
          [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (c) {
            var a = pr(c[0] * (g.LW / 2 - 0.06), TY, c[1] * (g.LD / 2 - 0.06));
            var b = pr(g.PX + c[0] * (g.PW / 2 + 0.035), TY, c[1] * (g.PD / 2 + 0.035));
            seams += 'M' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) + 'L' + b[0].toFixed(1) + ' ' + b[1].toFixed(1);
          });
          out += '<path class="f-seam" d="' + seams + '"/>';
        } else {
          out += '<path class="f-seam" d="' + d(ring(g.LW - 0.3, g.LD - 0.3).map(function (p) { return pr(p[0], TY, p[1]); })) + '"/>';
        }
        // Табличка
        [[0, 'f-plate'], [0.07, 'f-plate-line']].forEach(function (pl) {
          var pw = g.PW / 2 - pl[0], pd = g.PD / 2 - pl[0];
          out += path(pl[1], [pr(g.PX - pw, TY, -pd), pr(g.PX + pw, TY, -pd), pr(g.PX + pw, TY, pd), pr(g.PX - pw, TY, pd)]);
        });
      }
      // Лента сверху и бант (у значка — только узелок)
      var ribTop = [pr(x1, TY, -z1), pr(x2, TY, -z2), pr(x2, TY, z2), pr(x1, TY, z1)];
      out += path('f-rib', ribTop) + path('f-light', ribTop);
      var k = pr(g.RX, TY, -0.08);
      if (icon) {
        out += '<ellipse class="f-rib" cx="' + k[0].toFixed(1) + '" cy="' + (k[1] - 6).toFixed(1) + '" rx="20" ry="13"/>';
      } else {
        grow(k[0] - 78, k[1] - 42); grow(k[0] + 78, k[1] + 66);
        out += '<g class="pk-bow" transform="translate(' + (k[0] - 210).toFixed(1) + ' ' + (k[1] - 141).toFixed(1) + ')">' + bowSvg() + '</g>';
      }

      var pad = icon ? 4 : 8;
      var vb = [minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2].map(function (v) { return v.toFixed(1); }).join(' ');
      return '<svg class="pk-box' + (icon ? ' pk-box--icon' : '') + '" viewBox="' + vb + '"' +
        (icon ? ' aria-hidden="true" focusable="false"' : ' role="img" aria-label="' + esc(plain(sh.name)) + '"') + '>' + out + '</svg>';
    }
    // Бант (тот же рисунок у любой формы): узелок в точке (210, 141).
    // Функция, а не переменная: её вызывают при рендере, раньше этой строки
    function bowSvg() {
      return '<path class="f-rib" d="M214 140 C 236 104, 286 108, 276 132 C 270 148, 236 150, 214 140 Z"/>' +
        '<path class="f-rib" d="M206 140 C 184 104, 134 108, 144 132 C 150 148, 184 150, 206 140 Z"/>' +
        '<path class="f-shade-bow" d="M214 140 C 240 134, 262 132, 276 132 C 270 148, 236 150, 214 140 Z"/>' +
        '<path class="f-shade-bow" d="M206 140 C 180 134, 158 132, 144 132 C 150 148, 184 150, 206 140 Z"/>' +
        '<path class="f-rib" d="M204 146 L186 196 L196 192 L200 204 L212 150 Z"/>' +
        '<path class="f-rib" d="M216 146 L236 192 L226 190 L224 202 L208 150 Z"/>' +
        '<ellipse class="f-rib" cx="210" cy="141" rx="13" ry="9"/><ellipse class="f-light" cx="208" cy="139" rx="7" ry="4"/>';
    }
  };
})();
