/* ==========================================================================
   pages.js — содержимое отдельных страниц «Дарго» (всё из data.js):
     collection.html?c=story — одна подборка: описание, примеры наборов, шаги
     packaging.html          — упаковка: что входит, «примерочная» цветов, цена
     business.html           — для компаний: цифры, преимущества, форма заявки
     faq.html                — все вопросы и ответы

   Подключается ДО ui.js. Регистрирует window.DargoPage(U): ui.js вызывает его
   при рендере и передаёт утилиты (U.rich, U.escapeHtml, U.formatPrice…).
   Разметка страницы — в <main data-page-root>, тип страницы — в <html data-page="…">.
   Формы — демонстрационные: данные сохраняются только в этом браузере (localStorage).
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
    function pad2(n) { return n < 10 ? '0' + n : String(n); }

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

    var C = D.collections || {};
    var items = C.items || [];

    /* ======================================================================
       ПОДБОРКА: collection.html?c=story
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

      document.title = plain(it.title) + ' — Дарго';
      document.documentElement.style.setProperty('--coll', it.color || '#A85A43');

      main.innerHTML =
        '<section class="p-hero p-hero--coll" aria-labelledby="p-title">' +
          '<div class="container p-coll">' +
            '<div class="p-coll__text">' +
              backLink('collections.html', P.back || 'Все подборки') +
              '<p class="eyebrow" data-hero-fade>' + esc(it.num) + ' / ' + pad2(items.length) + ' · ' + rich(C.eyebrow || 'Подборки') + '</p>' +
              '<h1 class="p-title p-title--coll" id="p-title" data-intro-title>' + rich(it.title) + '</h1>' +
              '<p class="p-lead" data-hero-fade>' + rich(it.text) + '</p>' +
              (it.tags ? '<ul class="coll__tags" data-hero-fade>' + it.tags.map(function (t) { return '<li>' + rich(t) + '</li>'; }).join('') + '</ul>' : '') +
              '<div class="p-actions" data-hero-fade>' +
                button(U.quizHref(it.id), C.cta || 'Собрать такой подарок', 'btn--dark btn--lg', true) +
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

        (it.sets ? '<section class="section section--tinted" aria-labelledby="sets-title">' +
          '<div class="container">' +
            head(P.setsEyebrow, P.setsTitle, null, 'sets-title') +
            '<ul class="sets" data-stagger>' + it.sets.map(function (s, i) {
              return '<li class="set" data-tilt="4">' +
                '<span class="set__num">' + pad2(i + 1) + '</span>' +
                '<h3 class="set__name">' + rich(s.name) + '</h3>' +
                '<ul class="set__items">' + s.items.map(function (x) { return '<li>' + rich(x) + '</li>'; }).join('') + '</ul>' +
                '<p class="set__price"><small>от</small> ' + esc(U.formatPrice(s.price)) + '</p>' +
              '</li>';
            }).join('') + '</ul>' +
            (P.setsNote ? '<p class="sets__note" data-reveal>' + rich(P.setsNote) + '</p>' : '') +
          '</div></section>' : '') +

        '<section class="section" aria-labelledby="how-title">' +
          '<div class="container">' +
            head(P.howEyebrow, P.howTitle, null, 'how-title') +
            '<ol class="p-steps" data-stagger>' + (P.how || []).map(function (t, i) {
              return '<li><span class="p-steps__num">' + pad2(i + 1) + '</span><p>' + rich(t) + '</p></li>';
            }).join('') + '</ol>' +
            '<div class="p-center" data-reveal>' + button(U.quizHref(it.id), C.cta || 'Собрать такой подарок', 'btn--dark btn--lg', true) + '</div>' +
          '</div>' +
        '</section>' +

        '<nav class="coll-nav container" aria-label="Другие подборки">' +
          '<a class="coll-nav__link" href="' + esc(U.collHref(prev.id)) + '">' +
            '<span class="coll-nav__dir">← ' + rich(P.prev || 'Предыдущая') + '</span>' +
            '<span class="coll-nav__title"><b>' + esc(prev.num) + '</b>' + rich(prev.short || prev.title) + '</span></a>' +
          '<a class="coll-nav__link coll-nav__link--next" href="' + esc(U.collHref(next.id)) + '">' +
            '<span class="coll-nav__dir">' + rich(P.next || 'Следующая') + ' →</span>' +
            '<span class="coll-nav__title"><b>' + esc(next.num) + '</b>' + rich(next.short || next.title) + '</span></a>' +
        '</nav>';
      return;
    }

    /* ======================================================================
       УПАКОВКА: packaging.html
       ====================================================================== */
    if (U.page === 'packaging') {
      var K = D.packaging || {};
      var price = D.prices ? U.formatPrice(D.prices.packaging) : '';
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

        '<section class="section section--tinted" aria-labelledby="picker-title">' +
          '<div class="container picker">' +
            '<div class="picker__stage" data-reveal="mask">' + boxSvg() +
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

    /* ---------- Упаковка: «примерочная» цветов ---------- */
    function swatches(kind, label, list) {
      return '<div class="swatches" role="radiogroup" aria-label="' + esc(plain(label || '')) + '">' +
        '<p class="swatches__label">' + rich(label || '') + '</p>' +
        '<div class="swatches__row">' + list.map(function (c, i) {
          return '<button type="button" class="swatch" role="radio" aria-checked="' + (i === 0) + '" data-pick="' + kind + '"' +
            ' data-color="' + esc(c.color) + '" data-name="' + esc(c.name) + '" style="--c:' + esc(c.color) + '">' +
            '<span class="swatch__dot" aria-hidden="true"></span><span class="swatch__name">' + esc(c.name) + '</span></button>';
        }).join('') + '</div></div>';
    }

    function initPicker() {
      var svg = $('.pk-box', main);
      if (!svg) return;
      function set(kind, btn) {
        $$('[data-pick="' + kind + '"]', main).forEach(function (b) { b.setAttribute('aria-checked', String(b === btn)); });
        svg.style.setProperty('--' + kind, btn.getAttribute('data-color'));
        var nameEl = $('[data-pick-name="' + kind + '"]', main);
        if (nameEl) nameEl.textContent = btn.getAttribute('data-name');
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
        if (all[0]) set(kind, all[0]);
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
