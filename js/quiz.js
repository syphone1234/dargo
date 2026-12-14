/* ==========================================================================
   quiz.js — анкета dargo в отдельном окне (quiz.html)

   Почему отдельная страница: здесь нет 3D, плавного скролла и ScrollTrigger —
   грузится только GSAP (для мягких переходов между вопросами), data.js, ui.js
   и этот файл. Окно открывается мгновенно и не тормозит даже на слабом ноутбуке.

   Вопросы и подписи — в data.js → quiz; вещи — в data.js → products.
   Экраны: вступление → вопросы (по одному) → подборка вещей под ответы.
   Никаких заявок: после последнего вопроса сразу видно, что подарить.
   Пока товаров нет — на их месте пустые слоты.
   • quiz.html?c=story — анкета сразу с выбранным направлением;
   • ответы сохраняются в localStorage (можно закрыть и вернуться);
   • Enter — «Дальше», клавиши 1–9 — выбор варианта.

   Логика вопросов: у варианта может быть условие (третий элемент в data.js),
   например «Алкоголь» — всем, кроме детей и подростков; «Мелкие детали» — только
   малышам. Вариант показываем, только если условие сходится с ответами выше.
   Поменяли ответ — prune() снимает ответы ниже, которые больше не подходят.
   ========================================================================== */
(function () {
  'use strict';

  window.DargoPage = function (U) {
    if (U.page !== 'quiz') return;
    var D = U.D, Q = D.quiz || {}, R = Q.result || {};
    var $ = U.$, $$ = U.$$, esc = U.escapeHtml, rich = U.rich, plain = U.plain, money = U.formatPrice, pad2 = U.pad2;
    var stage = $('[data-quiz-stage]');
    var bar = $('[data-quiz-bar]');
    var count = $('[data-quiz-count]');
    if (!stage) return;

    var questions = Q.questions || [];
    var items = (D.directions && D.directions.items) || [];
    var rangeQ = questions.filter(function (q) { return q.type === 'range'; })[0] || {};
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var KEY = 'dargo-quiz-draft';

    // Направление из адреса: quiz.html?c=story
    var preset = '';
    try { preset = new URLSearchParams(window.location.search).get('c') || ''; } catch (e) { /* старый браузер */ }
    var presetItem = find(preset);
    if (!presetItem) preset = '';

    // Ответы: { who: 'partner', interests: ['books'], avoid: ['sweets'], avoidText: '…', budget: 5000 }
    var answers = load();
    var current = -1;          // −1 — вступление, 0…n−1 — вопросы, n — подборка вещей

    function find(id) { return items.filter(function (it) { return it.id === id; })[0]; }
    function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(answers)); } catch (e) { /* не страшно */ } }
    function question(id) { return questions.filter(function (q) { return q.id === id; })[0]; }

    /* ---------- Условия вариантов ----------
       { who: [...], age: [...] } — ответ должен быть одним из списка;
       { not: { who: [...] } }    — и не быть одним из этих.
       Если на вопрос ещё не ответили, условие по нему не мешает. */
    function fits(c) {
      if (!c) return true;
      var k, v, not = c.not || {};
      for (k in c) {
        v = answers[k];
        if (k !== 'not' && v && c[k].indexOf(v) === -1) return false;
      }
      for (k in not) {
        v = answers[k];
        if (v && not[k].indexOf(v) !== -1) return false;
      }
      return true;
    }

    // Варианты, которые подходят под ответы. Одно значение может иметь несколько
    // подписей для разных получателей — берём первую подходящую.
    function opts(q) {
      var seen = {};
      return ((q && q.options) || []).filter(function (o) {
        if (seen[o[0]] || !fits(o[2])) return false;
        seen[o[0]] = true;
        return true;
      });
    }

    // Снимаем ответы, которых больше нет среди вариантов (по порядку вопросов:
    // сменили «кому» — проверяем возраст, по новому возрасту — повод и так далее)
    function prune() {
      questions.forEach(function (q) {
        var v = answers[q.id];
        if (v == null || (q.type !== 'single' && q.type !== 'multi')) return;
        var ok = opts(q).map(function (o) { return o[0]; });
        if (q.type === 'single') { if (ok.indexOf(v) === -1) delete answers[q.id]; }
        else answers[q.id] = [].concat(v).filter(function (x) { return ok.indexOf(x) !== -1; });
      });
    }

    // Заголовок вопроса под получателя: «Сколько лет ребёнку?»
    function titleOf(q) { return (q.titleBy && q.titleBy[answers.who]) || q.title; }

    function label(q, v) {
      var o = opts(q).concat((q && q.options) || []).filter(function (x) { return x[0] === v; })[0];
      return o ? o[1] : v;
    }
    function budget() { return answers.budget || rangeQ.value || 5000; }

    /* ---------- Можно ли идти дальше ---------- */
    function valid(q) {
      var v = answers[q.id];
      if (q.type === 'single') return !!v;
      if (q.type === 'multi') return q.id === 'avoid' ? true : !!(v && v.length);  // «что не дарить» — по желанию
      return true;
    }

    /* ---------- Направление по ответам ---------- */
    function recommend() {
      if (preset) return preset;
      var a = answers, ints = a.interests || [];
      var avoid = (a.avoid || []).length + ((a.avoidText || '').trim() ? 1 : 0);
      function has(list) { return ints.some(function (x) { return list.indexOf(x) !== -1; }); }
      if (avoid >= 2) return 'care';
      if (['move', 'work', 'school', 'retire', 'wedding', 'baby', 'birth'].indexOf(a.occasion) !== -1) return 'events';
      if (a.occasion === 'anniversary' || a.who === 'partner') return 'story';
      if (has(['craft', 'cooking', 'sport', 'music', 'travel', 'tech', 'games', 'science', 'fashion'])) return 'hobby';
      if (has(['home', 'nature', 'beauty', 'books', 'garden', 'health', 'toys'])) return 'local';
      return 'story';
    }

    /* ---------- Подбор вещей из data.js → products ----------
       Убираем то, что «точно не дарить», не по возрасту (поле ages)
       и то, что заметно дороже бюджета.
       Остальное сортируем по совпадениям: увлечения ×3, кому и повод ×2,
       направление ×1; при равенстве — что ближе к бюджету. */
    function matchProducts() {
      var b = budget();
      var ints = answers.interests || [], avoid = answers.avoid || [], dir = recommend();
      function inList(arr, v) { return (arr || []).indexOf(v) !== -1; }
      return (U.products || []).filter(function (p) {
        var kinds = [].concat(p.kind || []);
        if (p.ages && answers.age && !inList(p.ages, answers.age)) return false;
        return (p.price || 0) <= b * 1.15 && !kinds.some(function (k) { return inList(avoid, k); });
      }).map(function (p) {
        var s = 0;
        ints.forEach(function (x) { if (inList(p.interests, x)) s += 3; });
        if (inList(p.who, answers.who)) s += 2;
        if (inList(p.occasions, answers.occasion)) s += 2;
        if (inList(p.dirs, dir)) s += 1;
        s -= Math.abs(b - (p.price || 0)) / b * 0.5;
        return { p: p, s: s };
      }).sort(function (x, y) { return y.s - x.s; })
        .slice(0, R.maxProducts || 12)
        .map(function (x) { return x.p; });
    }

    /* ======================================================================
       Экраны
       ====================================================================== */
    function screenIntro() {
      return '<section class="qz-screen qz-intro">' +
        '<div class="qz-intro__text">' +
          '<p class="eyebrow">' + rich(Q.eyebrow || 'Анкета') + '</p>' +
          '<h1 class="qz-title">' + rich(Q.title || '') + '</h1>' +
          '<p class="qz-lead">' + rich(Q.lead || '') + '</p>' +
          (presetItem ? '<p class="qz-chip">' + rich(Q.preset || 'Направление') + ': <b>' + rich(presetItem.title) + '</b></p>' : '') +
          '<div class="qz-nav">' +
            '<button class="btn btn--dark btn--lg" type="button" data-go="0"><span class="btn__label">' + rich(Q.start || 'Начать') + '</span><span class="btn__icon" aria-hidden="true">' + U.ARROW_SVG + '</span></button>' +
            '<span class="qz-time">' + rich(Q.time || '') + '</span>' +
          '</div>' +
        '</div>' +
        '<ol class="qz-intro__list" aria-hidden="true">' + questions.map(function (q, i) {
          return '<li><span>' + pad2(i + 1) + '</span>' + rich(q.title) + '</li>';
        }).join('') + '</ol>' +
      '</section>';
    }

    function screenQuestion(i) {
      var q = questions[i];
      var body = '';
      if (q.type === 'single' || q.type === 'multi') {
        var sel = answers[q.id], list = opts(q);
        body = '<div class="qz-opts' + (list.length > 6 ? ' qz-opts--many' : '') + '" role="' + (q.type === 'single' ? 'radiogroup' : 'group') + '" aria-labelledby="qz-q">' +
          list.map(function (o, k) {
            var on = q.type === 'single' ? sel === o[0] : (sel || []).indexOf(o[0]) !== -1;
            return '<button type="button" class="qz-opt" role="' + (q.type === 'single' ? 'radio' : 'checkbox') + '" aria-checked="' + on + '" data-opt="' + esc(o[0]) + '">' +
              '<span class="qz-opt__key" aria-hidden="true">' + (k < 9 ? k + 1 : '') + '</span>' +
              '<span class="qz-opt__label">' + rich(o[1]) + '</span>' +
              '<span class="qz-opt__mark" aria-hidden="true"></span></button>';
          }).join('') + '</div>';
        if (q.textLabel) {
          body += '<div class="field qz-field"><label for="qz-text">' + rich(q.textLabel) + '</label>' +
            '<input id="qz-text" type="text" autocomplete="off" data-text-answer placeholder="' + esc(q.textPlaceholder || '') + '" value="' + esc(answers.avoidText || '') + '"></div>';
        }
      } else if (q.type === 'range') {
        var v = budget();
        body = '<div class="qz-range">' +
          '<output class="qz-range__value" for="qz-range" data-range-out>' + esc(money(v)) + '</output>' +
          '<input id="qz-range" type="range" min="' + q.min + '" max="' + q.max + '" step="' + q.step + '" value="' + v + '" data-range aria-labelledby="qz-q">' +
          '<div class="qz-range__scale"><span>' + esc(money(q.min)) + '</span><span>' + esc(money(q.max)) + '</span></div>' +
        '</div>';
      }
      var last = i === questions.length - 1;
      return '<section class="qz-screen qz-step">' +
        '<div class="qz-q">' +
          '<span class="qz-q__big" aria-hidden="true">' + pad2(i + 1) + '</span>' +
          '<p class="qz-q__num">' + rich(Q.step || 'Вопрос') + ' ' + (i + 1) + ' ' + rich(Q.of || 'из') + ' ' + questions.length + '</p>' +
          '<h1 class="qz-q__title" id="qz-q">' + rich(titleOf(q)) + '</h1>' +
          (q.hint ? '<p class="qz-q__hint">' + rich(q.hint) + '</p>' : '') +
        '</div>' +
        '<div class="qz-a">' + body +
          '<div class="qz-nav">' +
            '<button class="qz-back" type="button" data-go="' + (i - 1) + '"><span aria-hidden="true">←</span> ' + rich(Q.back || 'Назад') + '</button>' +
            '<button class="btn btn--dark btn--lg" type="button" data-next><span class="btn__label">' + rich(last ? (Q.finish || 'Показать') : (Q.next || 'Дальше')) + '</span><span class="btn__icon" aria-hidden="true">' + U.ARROW_SVG + '</span></button>' +
          '</div>' +
        '</div>' +
      '</section>';
    }

    // Итог: ответы чипсами + сетка вещей (пока товаров нет — пустые слоты)
    function screenResult() {
      var found = matchProducts();
      var dirItem = find(recommend());
      var chips = [];
      ['who', 'age', 'occasion'].forEach(function (id) {
        if (answers[id]) chips.push(esc(plain(label(question(id), answers[id]))));
      });
      (answers.interests || []).forEach(function (x) { chips.push(esc(plain(label(question('interests'), x)))); });
      chips.push(rich(R.budget || 'до') + ' ' + esc(money(budget())));
      (answers.avoid || []).forEach(function (x) {
        chips.push('<span class="qz-tags__no">' + rich(R.without || 'без') + '</span> ' + esc(plain(label(question('avoid'), x))).toLowerCase());
      });

      return '<section class="qz-screen qz-result">' +
        '<header class="qz-result__head">' +
          '<div class="qz-result__text">' +
            '<p class="eyebrow">' + rich(R.eyebrow || 'Готово') + '</p>' +
            '<h1 class="qz-title">' + rich(R.title || '') + '</h1>' +
            '<p class="qz-lead">' + rich(found.length ? R.lead : R.emptyLead) + '</p>' +
          '</div>' +
          '<div class="qz-result__actions">' +
            '<button class="qz-pill" type="button" data-go="0">' + rich(R.edit || 'Изменить ответы') + '</button>' +
            '<button class="qz-pill" type="button" data-restart>' + rich(R.restart || 'Пройти заново') + '</button>' +
            '<a class="btn btn--dark" href="collections.html"><span class="btn__label">' + rich(R.catalog || 'Все подборки') + '</span><span class="btn__icon" aria-hidden="true">' + U.ARROW_SVG + '</span></a>' +
          '</div>' +
        '</header>' +
        '<ul class="qz-tags" aria-label="Ваши ответы">' +
          (dirItem ? '<li class="qz-tags__dir"><a href="' + esc(U.collHref(dirItem.id)) + '">' + rich(R.direction || 'Направление') + ': <b>' + rich(dirItem.short || dirItem.title) + '</b></a></li>' : '') +
          chips.map(function (c) { return '<li>' + c + '</li>'; }).join('') +
        '</ul>' +
        '<ul class="products qz-products">' + U.productCards(found, R.emptySlots || 6) + '</ul>' +
      '</section>';
    }

    /* ======================================================================
       Показ экрана и переходы
       ====================================================================== */
    var animating = false;

    function show(i, dir) {
      if (animating) return;
      var n = questions.length;
      i = Math.max(-1, Math.min(n, i));
      var html = i === -1 ? screenIntro() : i < n ? screenQuestion(i) : screenResult();
      var old = stage.firstElementChild;

      function put() {
        stage.innerHTML = html;
        current = i;
        bind();
        progress();
        var el = stage.firstElementChild;
        // Фокус — на заголовок экрана (для скринридеров и клавиатуры)
        var h = $('h1', el);
        if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
        stage.scrollTop = 0;
        window.scrollTo(0, 0);
        if (window.gsap && !reduced) {
          animating = true;
          gsap.fromTo(el.children, { y: 26 * (dir || 1), opacity: 0 }, {
            y: 0, opacity: 1, duration: 0.6, ease: 'power3.out', stagger: 0.06,
            onComplete: function () { animating = false; }
          });
          var opts = $$('.qz-opt, .field, .qz-range, .qz-tags li, .product', el);
          if (opts.length) gsap.from(opts, { y: 14, opacity: 0, duration: 0.5, ease: 'power3.out', stagger: 0.03, delay: 0.12 });
        }
      }

      if (old && window.gsap && !reduced) {
        animating = true;
        gsap.to(old, { y: -18 * (dir || 1), opacity: 0, duration: 0.28, ease: 'power2.in', onComplete: function () { animating = false; put(); } });
      } else {
        put();
      }
    }

    function progress() {
      var n = questions.length;
      var p = current < 0 ? 0 : current >= n ? 1 : current / n;
      if (bar) bar.style.transform = 'scaleX(' + p.toFixed(3) + ')';
      if (count) count.textContent = current >= 0 && current < n ? pad2(current + 1) + ' / ' + pad2(n) : '';
    }

    function updateNext() {
      var q = questions[current];
      var next = $('[data-next]', stage);
      if (!q || !next) return;
      var ok = valid(q);
      next.disabled = !ok;
      next.classList.toggle('is-disabled', !ok);
    }

    function goNext() {
      var q = questions[current];
      if (q && !valid(q)) return;
      show(current + 1, 1);
    }

    function bind() {
      var q = questions[current];

      $$('[data-go]', stage).forEach(function (b) {
        b.addEventListener('click', function () {
          var to = +b.getAttribute('data-go');
          show(to, to < current ? -1 : 1);
        });
      });
      var next = $('[data-next]', stage);
      if (next) next.addEventListener('click', goNext);

      // «Пройти заново» — с чистыми ответами
      var restart = $('[data-restart]', stage);
      if (restart) restart.addEventListener('click', function () {
        answers = {};
        save();
        show(0, -1);
      });

      // Варианты ответа
      $$('[data-opt]', stage).forEach(function (b) {
        b.addEventListener('click', function () { choose(q, b); });
      });
      var txt = $('[data-text-answer]', stage);
      if (txt) txt.addEventListener('input', function () { answers.avoidText = txt.value; save(); });

      // Бюджет: ползунок
      var range = $('[data-range]', stage);
      if (range) {
        var out = $('[data-range-out]', stage);
        var sync = function () {
          answers.budget = +range.value;
          out.textContent = money(answers.budget);
          range.style.setProperty('--p', ((range.value - range.min) / (range.max - range.min) * 100).toFixed(1) + '%');
          save();
        };
        range.addEventListener('input', sync);
        sync();
      }
      updateNext();
    }

    function choose(q, b) {
      var v = b.getAttribute('data-opt');
      if (q.type === 'single') {
        answers[q.id] = v;
        prune();
        $$('[data-opt]', stage).forEach(function (x) { x.setAttribute('aria-checked', String(x === b)); });
        save();
        updateNext();
        // Один ответ — сразу к следующему вопросу (с короткой паузой, чтобы увидеть выбор)
        setTimeout(function () { if (questions[current] === q) show(current + 1, 1); }, reduced ? 0 : 320);
      } else {
        var list = (answers[q.id] || []).slice();
        var at = list.indexOf(v);
        if (at !== -1) list.splice(at, 1);
        else {
          if (q.max && list.length >= q.max) {
            // Достигли предела — мягко «качнём» кнопку
            b.classList.remove('is-shake');
            void b.offsetWidth;
            b.classList.add('is-shake');
            return;
          }
          list.push(v);
        }
        answers[q.id] = list;
        b.setAttribute('aria-checked', String(at === -1));
        save();
        updateNext();
      }
    }

    // Клавиатура: 1–9 — вариант, Enter — дальше
    document.addEventListener('keydown', function (e) {
      if (current < 0 || current >= questions.length || e.metaKey || e.ctrlKey || e.altKey) return;
      var tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') {
        if (e.key === 'Enter' && tag === 'input') { e.preventDefault(); goNext(); }
        return;
      }
      var n = parseInt(e.key, 10);
      if (n >= 1 && n <= 9) {
        var opt = $$('[data-opt]', stage)[n - 1];
        if (opt) { e.preventDefault(); opt.click(); opt.focus(); }
      } else if (e.key === 'Enter' && !(e.target.closest && e.target.closest('button, a'))) {
        e.preventDefault();
        goNext();
      }
    });

    // Черновик мог остаться от прошлой версии анкеты — снимаем то, чего уже нет
    prune();
    save();
    show(-1, 1);
  };
})();
