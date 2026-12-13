/* ==========================================================================
   scroll.js — скролл и анимации «Дарго» (общий для страниц с прокруткой)
   1. Lenis (инерционный скролл, только на главной) + связка с GSAP ScrollTrigger.
      На остальных страницах Lenis не подключён — прокрутка родная, без задержки.
   2. Якорные ссылки и переход к якорю из адреса (index.html#how)
   3. Разбиение текста на слова и буквы
   4. Появление первого экрана после прелоадера/шторки
   5. Главная: уход с первого экрана, зона наведения на коробку
   6. Главная: «Как это работает» — pin + 4 шага + управление коробкой
   7. Главная: пауза 3D, когда сцену закрыл контент
   8. Маркиза со скоростью от скролла (на паузе вне экрана)
   9. Подборки: горизонтальная галерея с параллаксом картинок
   10. Появление блоков при скролле, параллакс
   Каждая функция сама проверяет, есть ли её секция на странице.
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var Scene = window.DargoScene || { params: {}, setStep: function () {}, setActive: function () {}, setHover: function () {} };
  var P = Scene.params || {};

  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  // Без GSAP показываем всё статично
  if (!window.gsap || !window.ScrollTrigger) {
    root.classList.add('no-gsap');
    window.DargoScroll = { lenis: null, scrollTo: function (el) { if (el && el.scrollIntoView) el.scrollIntoView(); } };
    return;
  }

  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
  gsap.defaults({ ease: 'power3.out', duration: 1 });

  // Начинаем сверху; к якорю из адреса перейдём сами, когда всё посчитается
  var startHash = window.location.hash;
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);

  /* ------------------------------------------------------------------------
     1. Lenis + ScrollTrigger
     ------------------------------------------------------------------------ */
  var lenis = null;
  if (window.Lenis && !reduced) {
    lenis = new Lenis({
      lerp: 0.09,            // инерция: меньше = плавнее и «тяжелее»
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 1.4
    });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(function (time) { lenis.raf(time * 1000); });
    gsap.ticker.lagSmoothing(0);
    if (!window.DARGO_READY) lenis.stop(); // запустим, когда страница откроется
  }

  window.addEventListener('dargo:ready', function () { if (lenis) lenis.start(); });

  var galleryST = null; // ScrollTrigger горизонтальной галереи (если активна)

  // Куда скроллить, чтобы увидеть элемент (учитывает горизонтальную галерею)
  function targetFor(el) {
    var card = el.closest ? el.closest('[data-coll]') : null;
    if (card && galleryST) {
      var track = card.parentNode;
      var dist = Math.max(1, track.scrollWidth - window.innerWidth);
      var first = track.firstElementChild;
      var p = clamp((card.offsetLeft - first.offsetLeft) / dist, 0, 1);
      return galleryST.start + (galleryST.end - galleryST.start) * p + 2;
    }
    return el;
  }

  function scrollTo(target, opts) {
    opts = opts || {};
    var t = (typeof target === 'number') ? target : targetFor(target);
    if (lenis) {
      // Lenis помнит высоту страницы; после закрепления секций она меняется — обновляем
      if (lenis.resize) lenis.resize();
      lenis.scrollTo(t, {
        offset: opts.offset || 0,
        duration: opts.duration || 1.5,
        immediate: !!opts.immediate,
        force: true,
        easing: function (x) { return 1 - Math.pow(1 - x, 4); } // ≈ power3.out
      });
    } else {
      var y = typeof t === 'number' ? t : t.getBoundingClientRect().top + window.scrollY + (opts.offset || 0);
      window.scrollTo({ top: y, behavior: (reduced || opts.immediate) ? 'auto' : 'smooth' });
    }
  }

  window.DargoScroll = { lenis: lenis, scrollTo: scrollTo };

  /* ------------------------------------------------------------------------
     2. Якорные ссылки (#…) — плавно; якорь из адреса — сразу
     ------------------------------------------------------------------------ */
  doc.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    var id = a.getAttribute('href');
    if (id.length < 2) return;
    var el = doc.getElementById(id.slice(1));
    if (!el) return;
    e.preventDefault();
    scrollTo(el);
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  });

  function jumpToStartHash() {
    if (!startHash || startHash.length < 2) return;
    var el = doc.getElementById(startHash.slice(1));
    if (el) scrollTo(el, { immediate: true });
  }

  /* ------------------------------------------------------------------------
     3. Разбиение текста: слова (.w) → буквы (.c)
     ------------------------------------------------------------------------ */
  function splitText(el, mode) {
    if (el.__split) return el.__split;
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    var chars = [];

    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (child) {
        if (child.nodeType === 3) {
          var frag = doc.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(doc.createTextNode(' ')); return; }
            var w = doc.createElement('span');
            w.className = 'w';
            w.setAttribute('aria-hidden', 'true');
            var pieces = mode === 'chars' ? Array.from(part) : [part];
            pieces.forEach(function (ch) {
              var c = doc.createElement('span');
              c.className = 'c';
              c.textContent = ch;
              w.appendChild(c);
              chars.push(c);
            });
            frag.appendChild(w);
          });
          node.replaceChild(frag, child);
        } else if (child.nodeType === 1) {
          walk(child);
        }
      });
    })(el);

    el.__split = { chars: chars };
    return el.__split;
  }

  /* ------------------------------------------------------------------------
     4. Появление первого экрана (после события dargo:ready)
     ------------------------------------------------------------------------ */
  function initIntro() {
    var title = $('#hero-title') || $('#c-title') || $('[data-intro-title]');
    var split = title ? splitText(title, 'chars') : { chars: [] };
    var fades = $$('[data-hero-fade]');
    var chips = $$('[data-hero-chips] li');
    var header = $('#header');
    var hit = $('[data-box-hit]');

    function enableBox() { if (hit) hit.classList.add('is-on'); }

    if (reduced) {
      if (window.DARGO_READY) enableBox(); else window.addEventListener('dargo:ready', enableBox, { once: true });
      return;
    }

    // (пустые списки пропускаем — на странице подборок, например, нет чипсов)
    if (split.chars.length) gsap.set(split.chars, { yPercent: 115, rotate: 6 });
    if (fades.length) gsap.set(fades, { y: 30, opacity: 0 });
    if (chips.length) gsap.set(chips, { y: 20, opacity: 0 });
    if (header) gsap.set(header, { yPercent: -100, opacity: 0 });

    function play() {
      var tl = gsap.timeline({ delay: 0.05, onComplete: enableBox });
      if (split.chars.length) tl.to(split.chars, { yPercent: 0, rotate: 0, duration: 1.2, ease: 'power4.out', stagger: 0.025 }, 0);
      if (fades.length) tl.to(fades, { y: 0, opacity: 1, duration: 1.1, stagger: 0.09 }, 0.35);
      if (chips.length) tl.to(chips, { y: 0, opacity: 1, duration: 0.9, stagger: 0.07 }, 0.75);
      if (header) tl.to(header, { yPercent: 0, opacity: 1, duration: 1.1, clearProps: 'transform,opacity' }, 0.2);
    }

    if (window.DARGO_READY) play();
    else window.addEventListener('dargo:ready', play, { once: true });
  }

  /* ------------------------------------------------------------------------
     5. Главная: уход с первого экрана
     ------------------------------------------------------------------------ */
  function initHeroOut() {
    var hero = $('#hero');
    if (!hero) return;
    var hit = $('[data-box-hit]');

    // Коробка поворачивается, пока первый экран уезжает
    gsap.to(P, {
      heroSpin: -Math.PI * 0.45,
      ease: 'none',
      scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true }
    });

    // Зона наведения/клика по коробке работает только на первом экране
    if (hit) {
      ScrollTrigger.create({
        trigger: hero,
        start: 'top top',
        end: '15% top',
        onLeave: function () { hit.classList.add('is-off'); Scene.setHover(false); },
        onEnterBack: function () { hit.classList.remove('is-off'); }
      });
    }

    if (!reduced) {
      gsap.to('#hero .hero__content', {
        yPercent: -16, opacity: 0, ease: 'none',
        scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom 25%', scrub: true }
      });
      gsap.to('#hero .hero__hint, #hero .hero__box-hint', {
        opacity: 0, ease: 'none',
        scrollTrigger: { trigger: hero, start: 'top top', end: '20% top', scrub: true }
      });
    }
  }

  /* ------------------------------------------------------------------------
     6. «Как это работает»: секция закрепляется, 4 шага меняют коробку
        Шаг 0 Анкета    — коробка делает оборот
        Шаг 1 Варианты  — коробка и лента примеряют цвета и возвращаются к фирменным
        Шаг 2 Упаковка  — открывается крышка, поднимается открытка, тёплый свет
        Шаг 3 Доставка  — открытка внутрь, крышка закрывается, коробка «уезжает»
     ------------------------------------------------------------------------ */
  function initHow() {
    var section = $('#how');
    if (!section) return;
    var panels = $$('.step', section);
    var dots = $$('.how__dot', section);
    var bar = $('.how__bar span', section);
    var n = panels.length || 4;
    var current = 0;

    function showStep(i, dir) {
      if (i === current) return;
      var prev = current;
      current = i;
      panels.forEach(function (p, k) { p.classList.toggle('is-active', k === i); });
      dots.forEach(function (d, k) {
        d.classList.toggle('is-active', k === i);
        if (k === i) d.setAttribute('aria-current', 'step'); else d.removeAttribute('aria-current');
      });

      var out = $$('.step__anim', panels[prev]);
      var inn = $$('.step__anim', panels[i]);
      var d = dir >= 0 ? 1 : -1;
      gsap.killTweensOf(out.concat(inn));
      if (reduced) {
        gsap.set(out, { opacity: 0 });
        gsap.set(inn, { opacity: 1, yPercent: 0 });
      } else {
        gsap.to(out, { yPercent: -110 * d, opacity: 0, duration: 0.5, ease: 'power3.in', stagger: 0.03 });
        gsap.fromTo(inn, { yPercent: 110 * d, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.95, ease: 'power3.out', stagger: 0.06, delay: 0.28 });
      }
      Scene.setStep(i, d);
    }

    panels.forEach(function (p, k) {
      gsap.set($$('.step__anim', p), { opacity: k === 0 ? 1 : 0, yPercent: 0 });
    });

    var tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: section,
        start: 'top top',
        end: function () { return '+=' + Math.round(window.innerHeight * n * 0.9); },
        pin: true,
        scrub: reduced ? true : 1,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onUpdate: function (self) {
          showStep(Math.min(n - 1, Math.floor(self.progress * n)), self.direction);
        }
      }
    });

    tl.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: n }, 0);

    // Состояния коробки (единица времени = один шаг)
    tl.to(P, { spin: Math.PI * 2, tiltX: 0.06, duration: 1, ease: 'power2.inOut' }, 0)
      .to(P, { spin: Math.PI * 2.5, duration: 1, ease: 'power1.inOut' }, 1)
      .to(P, { boxMix: 3, ribbonMix: 3, duration: 0.85, ease: 'none' }, 1.05)
      .to(P, { spin: Math.PI * 2.5 + 0.35, tiltX: 0.24, duration: 0.9, ease: 'power1.inOut' }, 2)
      .to(P, { lidOpen: 1, glow: 1, duration: 0.45, ease: 'power2.out' }, 2.05)
      .to(P, { card: 1, duration: 0.4, ease: 'power2.out' }, 2.35)
      .to(P, { card: 0, duration: 0.22, ease: 'power2.in' }, 3.02)
      .to(P, { lidOpen: 0, glow: 0, tiltX: 0, duration: 0.35, ease: 'power2.inOut' }, 3.25)
      .to(P, { lift: 0.5, spin: Math.PI * 4, scale: 0.9, duration: 0.75, ease: 'power2.inOut' }, 3.25);

    dots.forEach(function (dot, i) {
      dot.addEventListener('click', function () {
        var st = tl.scrollTrigger;
        scrollTo(st.start + (st.end - st.start) * ((i + 0.5) / n), { duration: 1.2 });
      });
    });
  }

  /* ------------------------------------------------------------------------
     7. Пауза 3D-рендера, когда непрозрачный контент полностью закрыл сцену
     ------------------------------------------------------------------------ */
  function initScenePause() {
    var after = $('.after-scene');
    if (!after || !Scene.setActive) return;

    // Коробка мягко растворяется, пока снизу наезжает контент (только opacity — дёшево),
    // и как только растворилась — рендер 3D ставится на паузу (видеокарта отдыхает)
    var pauseAt = reduced ? 'top top' : 'top 35%';
    var canvas = $('#scene');
    if (canvas && !reduced) {
      gsap.fromTo(canvas, { opacity: 1 }, {
        opacity: 0, ease: 'none',
        scrollTrigger: { trigger: after, start: 'top 90%', end: pauseAt, scrub: true }
      });
    }

    ScrollTrigger.create({
      trigger: after,
      start: pauseAt,
      onEnter: function () { Scene.setActive(false); },
      onLeaveBack: function () { Scene.setActive(true); },
      onRefresh: function (self) { Scene.setActive(self.scroll() < self.start); }
    });
  }

  /* ------------------------------------------------------------------------
     8. Маркиза: базовая скорость + ускорение и смена направления от скролла.
        Вне экрана не обновляется.
     ------------------------------------------------------------------------ */
  function initMarquee() {
    var section = $('.marquee');
    var tracks = $$('[data-marquee]');
    if (!section || !tracks.length) return;

    var rows = tracks.map(function (track) {
      var group = $('.marquee__group', track);
      var clones = 1;
      // минимум две копии (иначе при прокрутке лента «кончается»), больше — для широких экранов
      while ((clones < 2 || track.scrollWidth < window.innerWidth * 2.2) && clones < 8) {
        track.appendChild(group.cloneNode(true));
        clones++;
      }
      $$('.marquee__group', track).forEach(function (g, i) { if (i) g.setAttribute('aria-hidden', 'true'); });
      return { track: track, group: group, width: group.offsetWidth, x: 0, dir: parseFloat(track.getAttribute('data-dir')) || 1 };
    });

    var visible = false;
    ScrollTrigger.create({
      trigger: section, start: 'top bottom', end: 'bottom top',
      onToggle: function (self) { visible = self.isActive; }
    });

    var velocity = 0, direction = 1, lastY = window.scrollY;
    if (lenis) {
      lenis.on('scroll', function (e) {
        velocity = e.velocity;
        if (e.direction) direction = e.direction;
      });
    }

    window.addEventListener('resize', function () {
      rows.forEach(function (r) { r.width = r.group.offsetWidth; });
    });

    var base = reduced ? 0 : 38; // px/с
    gsap.ticker.add(function (time, deltaMs) {
      if (!visible) return;
      var dt = Math.min(deltaMs, 50) / 1000;
      if (!lenis) {
        var y = window.scrollY;
        velocity = (y - lastY) * 0.5;
        if (y !== lastY) direction = y > lastY ? 1 : -1;
        lastY = y;
      }
      var boost = reduced ? 0 : Math.min(Math.abs(velocity) * 22, 900);
      rows.forEach(function (r) {
        r.x -= (base + boost) * r.dir * direction * dt;
        if (r.x <= -r.width) r.x += r.width;
        if (r.x > 0) r.x -= r.width;
        var skew = reduced ? 0 : clamp(velocity * -0.25 * r.dir, -7, 7);
        r.track.style.transform = 'translate3d(' + r.x.toFixed(2) + 'px,0,0) skewX(' + skew.toFixed(2) + 'deg)';
      });
      if (!lenis) velocity *= 0.9;
    });
  }

  /* ------------------------------------------------------------------------
     9. Подборки: горизонтальная галерея (десктоп) / список (телефон)
     ------------------------------------------------------------------------ */
  function initGallery() {
    var section = $('.gallery');
    if (!section) return;
    var track = $('[data-gallery]', section);
    var cards = $$('[data-coll]', section);
    var bar = $('.gallery__bar span', section);
    var current = $('[data-gallery-current]', section);
    if (!track || !cards.length) return;

    var mm = gsap.matchMedia();
    mm.add({
      desktop: '(min-width: 900px) and (prefers-reduced-motion: no-preference)',
      other: '(max-width: 899px), (prefers-reduced-motion: reduce)'
    }, function (ctx) {
      if (ctx.conditions.desktop) {
        var dist = function () { return Math.max(0, track.scrollWidth - window.innerWidth); };
        var tween = gsap.to(track, {
          x: function () { return -dist(); },
          ease: 'none',
          scrollTrigger: {
            trigger: section,
            start: 'top top',
            end: function () { return '+=' + dist(); },
            pin: true,
            scrub: 1,
            anticipatePin: 1,
            invalidateOnRefresh: true,
            onUpdate: function (self) {
              if (bar) bar.style.transform = 'scaleX(' + self.progress.toFixed(4) + ')';
              if (current) current.textContent = pad2(Math.min(cards.length, Math.round(self.progress * (cards.length - 1)) + 1));
            }
          }
        });
        galleryST = tween.scrollTrigger;

        cards.forEach(function (card, i) {
          // Картинка внутри рамки едет медленнее карточки — эффект глубины
          gsap.fromTo($('.coll__img', card), { xPercent: -7 }, {
            xPercent: 7, ease: 'none',
            scrollTrigger: { trigger: card, containerAnimation: tween, start: 'left right', end: 'right left', scrub: true }
          });
          // Текст карточки появляется, когда она въезжает в кадр
          var parts = $$('.coll__body > *', card);
          gsap.from(parts, {
            y: 40, opacity: 0, duration: 1, stagger: 0.06, ease: 'power3.out',
            scrollTrigger: i === 0
              ? { trigger: section, start: 'top 70%', once: true }
              : { trigger: card, containerAnimation: tween, start: 'left 80%', once: true }
          });
        });

        return function () { galleryST = null; };
      }

      // Телефон: карточки списком, появляются при скролле.
      // Анимируем содержимое, а не саму карточку, — чтобы якоря (#story…) вели точно к ней.
      if (!reduced) {
        cards.forEach(function (card) {
          gsap.from(card.children, { y: 50, opacity: 0, duration: 1, ease: 'power3.out', stagger: 0.08, scrollTrigger: { trigger: card, start: 'top 90%', once: true } });
        });
      }
    });
  }

  /* ------------------------------------------------------------------------
     10. Появление блоков
        [data-reveal]          — подъём + проявление
        [data-reveal="mask"]   — раскрытие маской снизу вверх
        [data-split-words]     — заголовок по словам из-под маски
        [data-stagger]         — дочерние элементы по очереди
        [data-speed="0.5"]     — параллакс
     ------------------------------------------------------------------------ */
  function initReveals() {
    if (reduced) return;

    $$('[data-split-words]').forEach(function (el) {
      var split = splitText(el, 'words');
      gsap.from(split.chars, {
        yPercent: 110, rotate: 3, duration: 1.1, ease: 'power4.out', stagger: 0.06,
        scrollTrigger: { trigger: el, start: 'top 85%', once: true }
      });
    });

    $$('[data-reveal]').forEach(function (el) {
      var type = el.getAttribute('data-reveal');
      var st = { trigger: el, start: 'top 88%', once: true };
      if (type === 'mask') {
        gsap.fromTo(el,
          { clipPath: 'inset(100% 0% 0% 0% round 28px)', y: 60 },
          { clipPath: 'inset(0% 0% 0% 0% round 28px)', y: 0, duration: 1.2, ease: 'power3.out', scrollTrigger: st,
            onComplete: function () { el.style.clipPath = ''; } });
      } else {
        gsap.from(el, { y: 40, opacity: 0, duration: 1, ease: 'power3.out', scrollTrigger: st });
      }
    });

    $$('[data-stagger]').forEach(function (el) {
      gsap.from(el.children, {
        y: 70, opacity: 0, duration: 1.1, ease: 'power3.out', stagger: 0.1,
        scrollTrigger: { trigger: el, start: 'top 85%', once: true }
      });
    });

    $$('[data-speed]').forEach(function (el) {
      var speed = parseFloat(el.getAttribute('data-speed')) || 0;
      gsap.to(el, {
        yPercent: speed * -120, rotate: speed * 60, ease: 'none',
        scrollTrigger: { trigger: el.parentNode, start: 'top bottom', end: 'bottom top', scrub: true }
      });
    });

    // Лента в CTA «рисуется» при скролле
    $$('.cta__ribbon path').forEach(function (ribbon) {
      var len = ribbon.getTotalLength();
      gsap.fromTo(ribbon, { strokeDasharray: len, strokeDashoffset: len }, {
        strokeDashoffset: 0, ease: 'none',
        scrollTrigger: { trigger: ribbon.closest('.cta'), start: 'top 80%', end: 'center center', scrub: true }
      });
    });

    // Большое слово в подвале выезжает снизу
    var word = $('.footer__word');
    if (word) {
      gsap.from(word, {
        yPercent: 40, opacity: 0, ease: 'none',
        scrollTrigger: { trigger: '.footer', start: 'top bottom', end: 'bottom bottom', scrub: true }
      });
    }
  }

  /* ------------------------------------------------------------------------
     Запуск (порядок важен: pin-секции раньше триггеров ниже по странице)
     ------------------------------------------------------------------------ */
  initIntro();
  initHeroOut();
  initHow();
  initScenePause();
  initGallery();
  initMarquee();
  initReveals();

  // Пересчёт после загрузки шрифтов (меняются размеры текста), затем — к якорю из адреса
  var fontsReady = (doc.fonts && doc.fonts.ready) ? doc.fonts.ready : Promise.resolve();
  fontsReady.then(function () {
    ScrollTrigger.refresh();
    jumpToStartHash();
  });
  window.addEventListener('load', function () { ScrollTrigger.refresh(); });
})();
