/* ==========================================================================
   quiz.js — анкета «Дарго» в отдельном окне (quiz.html)

   Почему отдельная страница: здесь нет 3D, плавного скролла и ScrollTrigger —
   грузится только GSAP (для мягких переходов между вопросами), data.js, ui.js
   и этот файл. Окно открывается мгновенно и не тормозит даже на слабом ноутбуке.

   Вопросы, подписи и цены — в data.js → quiz и prices.
   Экраны: вступление → вопросы (по одному) → итог с расчётом → «спасибо».
   • quiz.html?c=story — анкета сразу с выбранным направлением подборки;
   • ответы сохраняются в localStorage (можно закрыть и вернуться);
   • Enter — «Дальше», клавиши 1–9 — выбор варианта.
   Заявка демонстрационная: она остаётся только в этом браузере.
   ========================================================================== */
(function () {
  'use strict';

  window.DargoPage = function (U) {
    if (U.page !== 'quiz') return;
    var D = U.D, Q = D.quiz || {}, R = Q.result || {}, P = D.prices || {};
    var $ = U.$, $$ = U.$$, esc = U.escapeHtml, rich = U.rich, plain = U.plain, money = U.formatPrice;
    var stage = $('[data-quiz-stage]');
    var bar = $('[data-quiz-bar]');
    var count = $('[data-quiz-count]');
    if (!stage) return;

    var questions = Q.questions || [];
    var items = (D.collections && D.collections.items) || [];
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var KEY = 'dargo-quiz-draft';

    // Направление из адреса: quiz.html?c=story
    var preset = '';
    try { preset = new URLSearchParams(window.location.search).get('c') || ''; } catch (e) { /* старый браузер */ }
    var presetItem = find(preset);
    if (!presetItem) preset = '';

    // Ответы: { who: 'partner', interests: ['books'], avoidText: '…', budget: 5000, contact: {…} }
    var answers = load();
    var current = -1;          // −1 — вступление, 0…n−1 — вопросы, n — итог, n+1 — «спасибо»

    function find(id) { return items.filter(function (it) { return it.id === id; })[0]; }
    function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(answers)); } catch (e) { /* не страшно */ } }
    function pad2(n) { return n < 10 ? '0' + n : String(n); }
    function label(q, v) {
      var o = (q.options || []).filter(function (x) { return x[0] === v; })[0];
      return o ? o[1] : v;
    }

    /* ---------- Проверка: можно ли идти дальше ---------- */
    function valid(q) {
      var v = answers[q.id];
      if (q.type === 'single') return !!v;
      if (q.type === 'multi') return q.id === 'avoid' ? true : (v && v.length > 0);  // «что не дарить» — по желанию
      if (q.type === 'range') return true;
      if (q.type === 'form') {
        var c = answers.contact || {};
        return (q.fields || []).every(function (f) { return !f.required || (c[f.id] || '').trim(); });
      }
      return true;
    }

    /* ---------- Подсказка направления по ответам ---------- */
    function recommend() {
      if (preset) return preset;
      var a = answers, ints = a.interests || [];
      var avoid = (a.avoid || []).length + ((a.avoidText || '').trim() ? 1 : 0);
      function has(list) { return ints.some(function (x) { return list.indexOf(x) !== -1; }); }
      if (avoid >= 2) return 'care';
      if (a.occasion === 'move' || a.occasion === 'work') return 'events';
      if (a.occasion === 'anniversary' || a.who === 'partner') return 'story';
      if (has(['craft', 'cooking', 'sport', 'music', 'travel', 'tech'])) return 'hobby';
      if (has(['home', 'nature', 'beauty', 'books'])) return 'local';
      return 'story';
    }

    /* ---------- Расчёт суммы ---------- */
    function estimate() {
      var budget = answers.budget || (questions.filter(function (q) { return q.type === 'range'; })[0] || {}).value || 5000;
      var commission = Math.max(Math.round(budget * (P.commissionPercent || 10) / 100), P.commissionMin || 0);
      var rows = [budget, P.packaging || 0, commission, P.deliveryFrom || 0];
      return { rows: rows, total: rows.reduce(function (a, b) { return a + b; }, 0) };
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
        var sel = answers[q.id];
        body = '<div class="qz-opts' + (q.options.length > 6 ? ' qz-opts--many' : '') + '" role="' + (q.type === 'single' ? 'radiogroup' : 'group') + '" aria-labelledby="qz-q">' +
          q.options.map(function (o, k) {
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
        var v = answers.budget || q.value;
        body = '<div class="qz-range">' +
          '<output class="qz-range__value" for="qz-range" data-range-out>' + esc(money(v)) + '</output>' +
          '<input id="qz-range" type="range" min="' + q.min + '" max="' + q.max + '" step="' + q.step + '" value="' + v + '" data-range aria-labelledby="qz-q">' +
          '<div class="qz-range__scale"><span>' + esc(money(q.min)) + '</span><span>' + esc(money(q.max)) + '</span></div>' +
          '<p class="qz-range__total">' + rich(R.estimate || 'Примерная сумма') + ': <b data-range-total></b></p>' +
        '</div>';
      } else if (q.type === 'form') {
        var c = answers.contact || {};
        body = '<div class="qz-form">' + (q.fields || []).map(function (f) {
          var id = 'qz-f-' + f.id;
          var val = esc(c[f.id] || '');
          return '<div class="field' + (f.textarea ? ' field--wide' : '') + '"><label for="' + id + '">' + rich(f.label) +
            (f.required ? ' <span class="field__req" aria-hidden="true">*</span>' : '') + '</label>' +
            (f.textarea
              ? '<textarea id="' + id + '" rows="3" data-field="' + esc(f.id) + '" placeholder="' + esc(f.placeholder || '') + '">' + val + '</textarea>'
              : '<input id="' + id + '" type="text" autocomplete="off" data-field="' + esc(f.id) + '" placeholder="' + esc(f.placeholder || '') + '" value="' + val + '"' + (f.required ? ' required' : '') + '>') +
            '<span class="field__error" aria-live="polite"></span></div>';
        }).join('') + '</div>';
      }
      var last = i === questions.length - 1;
      return '<section class="qz-screen qz-step">' +
        '<div class="qz-q">' +
          '<span class="qz-q__big" aria-hidden="true">' + pad2(i + 1) + '</span>' +
          '<p class="qz-q__num">' + rich(Q.step || 'Вопрос') + ' ' + (i + 1) + ' ' + rich(Q.of || 'из') + ' ' + questions.length + '</p>' +
          '<h1 class="qz-q__title" id="qz-q">' + rich(q.title) + '</h1>' +
          (q.hint ? '<p class="qz-q__hint">' + rich(q.hint) + '</p>' : '') +
        '</div>' +
        '<div class="qz-a">' + body +
          '<div class="qz-nav">' +
            '<button class="qz-back" type="button" data-go="' + (i - 1) + '"><span aria-hidden="true">←</span> ' + rich(Q.back || 'Назад') + '</button>' +
            '<button class="btn btn--dark btn--lg" type="button" data-next><span class="btn__label">' + rich(last ? (Q.finish || 'Итог') : (Q.next || 'Дальше')) + '</span><span class="btn__icon" aria-hidden="true">' + U.ARROW_SVG + '</span></button>' +
          '</div>' +
        '</div>' +
      '</section>';
    }

    function screenResult() {
      var dirItem = find(recommend()) || items[0];
      var est = estimate();
      var summary = questions.filter(function (q) { return q.type !== 'form'; }).map(function (q) {
        var v = answers[q.id], text;
        if (q.type === 'range') text = money(answers.budget || q.value);
        else if (q.type === 'multi') {
          var list = (v || []).map(function (x) { return label(q, x); });
          if (q.id === 'avoid' && (answers.avoidText || '').trim()) list.push(answers.avoidText.trim());
          text = list.length ? list.join(', ') : '—';
        } else text = v ? label(q, v) : '—';
        return '<div><dt>' + rich(q.title) + '</dt><dd>' + esc(plain(text)) + '</dd></div>';
      }).join('');
      var c = answers.contact || {};
      if (c.name) summary += '<div><dt>Получатель</dt><dd>' + esc(c.name) + '</dd></div>';
      if (c.card) summary += '<div><dt>Открытка</dt><dd>«' + esc(c.card) + '»</dd></div>';

      return '<section class="qz-screen qz-result">' +
        '<div class="qz-result__main">' +
          '<p class="eyebrow">' + rich(R.eyebrow || 'Готово') + '</p>' +
          '<h1 class="qz-title">' + rich(R.title || '') + '</h1>' +
          '<p class="qz-lead">' + rich(R.lead || '') + '</p>' +
          '<dl class="qz-summary">' + summary + '</dl>' +
        '</div>' +
        '<aside class="qz-result__side">' +
          (dirItem ? '<a class="qz-dir" href="' + esc(U.collHref(dirItem.id)) + '" target="_blank" rel="noopener">' +
            '<img src="' + esc(dirItem.image) + '" alt="" width="480" height="480">' +
            '<span class="qz-dir__label">' + rich(R.direction || 'Направление') + '</span>' +
            '<span class="qz-dir__title">' + rich(dirItem.title) + '</span></a>' : '') +
          '<div class="qz-est">' +
            '<p class="qz-est__title">' + rich(R.estimate || 'Сумма') + '</p>' +
            '<dl>' + (R.estimateRows || []).map(function (r, k) {
              return '<div><dt>' + rich(r) + (k === 3 ? ', от' : '') + '</dt><dd>' + esc(money(est.rows[k])) + '</dd></div>';
            }).join('') + '<div class="qz-est__total"><dt>Итого</dt><dd>≈ ' + esc(money(est.total)) + '</dd></div></dl>' +
          '</div>' +
          '<div class="qz-nav qz-nav--stack">' +
            '<button class="btn btn--dark btn--lg" type="button" data-send><span class="btn__label">' + rich(R.send || 'Отправить') + '</span><span class="btn__icon" aria-hidden="true">' + U.ARROW_SVG + '</span></button>' +
            '<button class="qz-back" type="button" data-go="0">' + rich(R.edit || 'Изменить ответы') + '</button>' +
          '</div>' +
        '</aside>' +
      '</section>';
    }

    function screenSent() {
      return '<section class="qz-screen qz-sent">' +
        '<span class="qz-sent__icon" aria-hidden="true"></span>' +
        '<h1 class="qz-title">' + rich(R.sentTitle || 'Спасибо!') + '</h1>' +
        '<p class="qz-lead">' + rich(R.sentText || '') + '</p>' +
        '<div class="qz-nav qz-nav--center">' +
          '<a class="btn btn--dark btn--lg" href="index.html"><span class="btn__label">' + rich(R.home || 'На главную') + '</span></a>' +
          '<a class="btn btn--ghost btn--lg" href="collections.html"><span class="btn__label">' + rich((D.ui && D.ui.toCollections) || 'Подборки') + '</span></a>' +
        '</div>' +
      '</section>';
    }

    /* ======================================================================
       Показ экрана и переходы
       ====================================================================== */
    var animating = false;

    function show(i, dir) {
      if (animating) return;
      var n = questions.length;
      i = Math.max(-1, Math.min(n + 1, i));
      var html = i === -1 ? screenIntro() : i < n ? screenQuestion(i) : i === n ? screenResult() : screenSent();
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
          var opts = $$('.qz-opt, .field, .qz-range, .qz-summary > div', el);
          if (opts.length) gsap.from(opts, { y: 14, opacity: 0, duration: 0.5, ease: 'power3.out', stagger: 0.035, delay: 0.12 });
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
      var p = current < 0 ? 0 : Math.min(1, (current + (current >= n ? 0 : 0)) / n);
      if (current >= n) p = 1;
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
      if (q && !valid(q)) {
        // Подсказываем, какое поле не заполнено
        $$('[data-field]', stage).forEach(function (el) {
          var bad = el.required && !el.value.trim();
          el.classList.toggle('is-invalid', bad);
          el.setAttribute('aria-invalid', String(bad));
          var err = el.parentNode.querySelector('.field__error');
          if (err) err.textContent = bad ? (R.required || 'Заполните это поле') : '';
        });
        var first = $('.is-invalid', stage);
        if (first) first.focus();
        return;
      }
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

      // Варианты ответа
      $$('[data-opt]', stage).forEach(function (b) {
        b.addEventListener('click', function () { choose(q, b); });
      });
      var txt = $('[data-text-answer]', stage);
      if (txt) txt.addEventListener('input', function () { answers.avoidText = txt.value; save(); });

      // Бюджет: ползунок + живой расчёт итоговой суммы
      var range = $('[data-range]', stage);
      if (range) {
        var out = $('[data-range-out]', stage), total = $('[data-range-total]', stage);
        var sync = function () {
          answers.budget = +range.value;
          out.textContent = money(answers.budget);
          total.textContent = '≈ ' + money(estimate().total);
          range.style.setProperty('--p', ((range.value - range.min) / (range.max - range.min) * 100).toFixed(1) + '%');
          save();
        };
        range.addEventListener('input', sync);
        sync();
      }

      // Поля последнего шага
      $$('[data-field]', stage).forEach(function (el) {
        el.addEventListener('input', function () {
          answers.contact = answers.contact || {};
          answers.contact[el.getAttribute('data-field')] = el.value;
          if (el.value.trim()) {
            el.classList.remove('is-invalid');
            var err = el.parentNode.querySelector('.field__error');
            if (err) err.textContent = '';
          }
          save();
          updateNext();
        });
      });

      // Итог: «отправка» (демо — сохраняем в этом браузере)
      var send = $('[data-send]', stage);
      if (send) {
        send.addEventListener('click', function () {
          try {
            var list = JSON.parse(localStorage.getItem('dargo-requests') || '[]');
            list.push({ date: new Date().toISOString(), direction: recommend(), answers: answers, total: estimate().total });
            localStorage.setItem('dargo-requests', JSON.stringify(list));
            localStorage.removeItem(KEY);
          } catch (e) { /* не страшно */ }
          answers = {};
          show(questions.length + 1, 1);
        });
      }
      updateNext();
    }

    function choose(q, b) {
      var v = b.getAttribute('data-opt');
      if (q.type === 'single') {
        answers[q.id] = v;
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

    show(-1, 1);
  };
})();
