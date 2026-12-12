/* ==========================================================================
   scroll.js — скролл и анимации «Дарго»
   1. Lenis (инерционный скролл) + связка с GSAP ScrollTrigger
   2. Якорные ссылки (плавный переход)
   3. Разбиение текста на слова и буквы
   4. Появление hero после прелоадера
   5. Переход hero → «Как это работает»
   6. «Как это работает»: pin + 4 шага + управление 3D-сценой
   7. Пауза 3D, когда сцену закрыл контент
   8. Маркиза со скоростью от скролла
   9. Появление блоков (маски, стаггер), параллакс
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var Scene = window.DargoScene || { params: {}, setStep: function () {}, setActive: function () {} };
  var P = Scene.params;

  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }

  // Без GSAP показываем всё статично
  if (!window.gsap || !window.ScrollTrigger) {
    root.classList.add('no-gsap');
    window.DargoScroll = { lenis: null, scrollTo: function (el) { el && el.scrollIntoView(); } };
    return;
  }

  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
  gsap.defaults({ ease: 'power3.out', duration: 1 });

  // Всегда начинаем сверху: прелоадер и intro рассчитаны на первый экран
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);

  /* ------------------------------------------------------------------------
     1. Lenis + ScrollTrigger
     ------------------------------------------------------------------------ */
  var lenis = null;
  if (window.Lenis && !reduced) {
    lenis = new Lenis({
      lerp: 0.085,           // инерция: меньше = плавнее
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 1.4
    });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(function (time) { lenis.raf(time * 1000); });
    gsap.ticker.lagSmoothing(0);
    if (!window.DARGO_READY) lenis.stop(); // запустим после прелоадера
  }

  // Плавная прокрутка к элементу или к координате
  function scrollTo(target, opts) {
    opts = opts || {};
    if (lenis) {
      lenis.scrollTo(target, {
        offset: opts.offset || 0,
        duration: opts.duration || 1.5,
        easing: function (t) { return 1 - Math.pow(1 - t, 4); } // ≈ power3.out
      });
    } else {
      var y = typeof target === 'number' ? target : target.getBoundingClientRect().top + window.scrollY + (opts.offset || 0);
      window.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' });
    }
  }

  window.DargoScroll = { lenis: lenis, scrollTo: scrollTo };

  /* ------------------------------------------------------------------------
     2. Якорные ссылки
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
    // Доступность: переносим фокус к цели без прыжка
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  });

  /* ------------------------------------------------------------------------
     3. Разбиение текста: слова (.w) → буквы (.c)
        Слово не переносится посередине, вложенные теги (<em>) сохраняются.
     ------------------------------------------------------------------------ */
  function splitText(el, mode) {
    if (el.__split) return el.__split;
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    var chars = [], words = [];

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
            if (mode === 'chars') {
              Array.from(part).forEach(function (ch) {
                var c = doc.createElement('span');
                c.className = 'c';
                c.textContent = ch;
                w.appendChild(c);
                chars.push(c);
              });
            } else {
              var inner = doc.createElement('span');
              inner.className = 'c';
              inner.textContent = part;
              w.appendChild(inner);
              chars.push(inner);
            }
            words.push(w);
            frag.appendChild(w);
          });
          node.replaceChild(frag, child);
        } else if (child.nodeType === 1) {
          walk(child);
        }
      });
    })(el);

    el.__split = { chars: chars, words: words };
    return el.__split;
  }

  /* ------------------------------------------------------------------------
     4. Появление hero (после события dargo:ready)
     ------------------------------------------------------------------------ */
  function initHeroIntro() {
    var title = $('#hero-title');
    var split = title ? splitText(title, 'chars') : { chars: [] };
    var fades = $$('[data-hero-fade]');
    var chips = $$('[data-hero-chips] li');
    var header = $('#header');

    if (reduced) return; // при reduced motion всё видно сразу

    gsap.set(split.chars, { yPercent: 115, rotate: 8 });
    gsap.set(fades, { y: 30, opacity: 0 });
    gsap.set(chips, { y: 20, opacity: 0, scale: 0.9 });
    gsap.set(header, { yPercent: -100, opacity: 0 });

    function play() {
      if (lenis) lenis.start();
      var tl = gsap.timeline({ delay: 0.1 });
      tl.to(split.chars, { yPercent: 0, rotate: 0, duration: 1.1, ease: 'power4.out', stagger: 0.028 })
        .to(fades, { y: 0, opacity: 1, duration: 1, stagger: 0.09 }, 0.35)
        .to(chips, { y: 0, opacity: 1, scale: 1, duration: 0.8, stagger: 0.07 }, 0.75)
        .to(header, { yPercent: 0, opacity: 1, duration: 1, clearProps: 'transform,opacity' }, 0.2);
    }

    if (window.DARGO_READY) play();
    else window.addEventListener('dargo:ready', play, { once: true });
  }

  /* ------------------------------------------------------------------------
     5. Переход hero → «Как это работает»: контент уходит, подарок поворачивается
     ------------------------------------------------------------------------ */
  function initHeroOut() {
    var hero = $('#hero');
    if (!hero) return;

    gsap.to(P, {
      heroSpin: -Math.PI * 0.5,
      tiltX: 0.12,
      ease: 'none',
      scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true }
    });

    if (!reduced) {
      gsap.to('.hero__content', {
        yPercent: -18, opacity: 0, ease: 'none',
        scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom 25%', scrub: true }
      });
      gsap.to('.hero__hint, .hero__gift-hint', {
        opacity: 0, ease: 'none',
        scrollTrigger: { trigger: hero, start: 'top top', end: '20% top', scrub: true }
      });
    }
  }

  /* ------------------------------------------------------------------------
     6. «Как это работает»: секция закрепляется, 4 шага меняют подарок
        Шаг 0 Анкета    — подарок делает оборот
        Шаг 1 Варианты  — лента меняет цвет по палитре
        Шаг 2 Упаковка  — открывается крышка, внутри свечение
        Шаг 3 Доставка  — залп конфетти, крышка закрывается, подарок взлетает
     ------------------------------------------------------------------------ */
  function initHow() {
    var section = $('#how');
    if (!section) return;
    var panels = $$('.step', section);
    var dots = $$('.how__dot', section);
    var bar = $('.how__bar span', section);
    var n = panels.length || 4;
    var current = 0;

    // Анимация смены текста шага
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

    // Стартовое состояние: первый шаг виден, остальные скрыты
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
          var i = Math.min(n - 1, Math.floor(self.progress * n));
          showStep(i, self.direction);
        }
      }
    });

    // Прогресс-бар на всю длину
    tl.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: n }, 0);

    // Состояния 3D-подарка (единица времени = один шаг)
    tl.to(P, { spin: Math.PI * 2, tiltX: 0.05, duration: 1, ease: 'power2.inOut' }, 0)
      .to(P, { ribbonMix: 2, duration: 0.8, ease: 'power1.inOut' }, 1.1)
      .to(P, { spin: Math.PI * 2.5, scale: 1.06, duration: 1, ease: 'power1.inOut' }, 1)
      .to(P, { lidOpen: 1, glow: 1, duration: 0.55, ease: 'power2.out' }, 2.05)
      .to(P, { spin: Math.PI * 2.85, tiltX: 0.22, duration: 0.9, ease: 'power1.inOut' }, 2)
      .to(P, { lidOpen: 0, glow: 0, tiltX: 0, duration: 0.35, ease: 'power2.inOut' }, 3.3)
      .to(P, { lift: 0.55, spin: Math.PI * 4, scale: 0.92, duration: 0.7, ease: 'power2.inOut' }, 3.3);

    // Клик по «01 / 02 …» — прокрутка к середине нужного шага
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
    if (!after) return;
    ScrollTrigger.create({
      trigger: after,
      start: 'top top',
      onEnter: function () { Scene.setActive(false); },
      onLeaveBack: function () { Scene.setActive(true); },
      onRefresh: function (self) { Scene.setActive(self.scroll() < self.start); }
    });
  }

  /* ------------------------------------------------------------------------
     8. Маркиза: базовая скорость + ускорение и смена направления от скролла
     ------------------------------------------------------------------------ */
  function initMarquee() {
    var tracks = $$('[data-marquee]');
    if (!tracks.length) return;

    var rows = tracks.map(function (track) {
      var group = $('.marquee__group', track);
      // Дублируем группу, пока лента не станет вдвое шире экрана (бесшовность)
      var clones = 1;
      while (track.scrollWidth < window.innerWidth * 2.2 && clones < 8) {
        track.appendChild(group.cloneNode(true));
        clones++;
      }
      $$('.marquee__group', track).forEach(function (g, i) { if (i) g.setAttribute('aria-hidden', 'true'); });
      return { track: track, group: group, width: group.offsetWidth, x: 0, dir: parseFloat(track.getAttribute('data-dir')) || 1 };
    });

    var velocity = 0;   // скорость скролла
    var direction = 1;  // направление (1 вниз, −1 вверх)
    var lastY = window.scrollY;

    if (lenis) {
      lenis.on('scroll', function (e) {
        velocity = e.velocity;
        if (e.direction) direction = e.direction;
      });
    }

    window.addEventListener('resize', function () {
      rows.forEach(function (r) { r.width = r.group.offsetWidth; });
    });

    var base = reduced ? 0 : 40; // px/с
    gsap.ticker.add(function (time, deltaMs) {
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
        // Зацикливание по ширине одной группы
        if (r.x <= -r.width) r.x += r.width;
        if (r.x > 0) r.x -= r.width;
        var skew = reduced ? 0 : Math.max(-8, Math.min(8, velocity * -0.25 * r.dir));
        r.track.style.transform = 'translate3d(' + r.x.toFixed(2) + 'px,0,0) skewX(' + skew.toFixed(2) + 'deg)';
      });
      if (!lenis) velocity *= 0.9;
    });
  }

  /* ------------------------------------------------------------------------
     9. Появление блоков при скролле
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
        yPercent: 110, rotate: 4, duration: 1.1, ease: 'power4.out', stagger: 0.06,
        scrollTrigger: { trigger: el, start: 'top 85%', once: true }
      });
    });

    $$('[data-reveal]').forEach(function (el) {
      var type = el.getAttribute('data-reveal');
      var st = { trigger: el, start: 'top 88%', once: true };
      if (type === 'mask') {
        gsap.fromTo(el,
          { clipPath: 'inset(100% 0% 0% 0% round 32px)', y: 60 },
          { clipPath: 'inset(0% 0% 0% 0% round 32px)', y: 0, duration: 1.2, ease: 'power3.out', scrollTrigger: st,
            onComplete: function () { el.style.clipPath = ''; } });
      } else {
        gsap.from(el, { y: 40, opacity: 0, duration: 1, ease: 'power3.out', scrollTrigger: st });
      }
    });

    $$('[data-stagger]').forEach(function (el) {
      gsap.from(el.children, {
        y: 70, opacity: 0, duration: 1.1, ease: 'power3.out', stagger: 0.12,
        scrollTrigger: { trigger: el, start: 'top 85%', once: true }
      });
    });

    $$('[data-speed]').forEach(function (el) {
      var speed = parseFloat(el.getAttribute('data-speed')) || 0;
      gsap.to(el, {
        yPercent: speed * -120, rotate: speed * 40, ease: 'none',
        scrollTrigger: { trigger: el.parentNode, start: 'top bottom', end: 'bottom top', scrub: true }
      });
    });

    // Лента в CTA «рисуется» при скролле
    var ribbon = $('.cta__ribbon path');
    if (ribbon) {
      var len = ribbon.getTotalLength();
      gsap.fromTo(ribbon, { strokeDasharray: len, strokeDashoffset: len }, {
        strokeDashoffset: 0, ease: 'none',
        scrollTrigger: { trigger: '.cta', start: 'top 80%', end: 'center center', scrub: true }
      });
    }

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
     Запуск (порядок важен: pin-секция до триггеров ниже по странице)
     ------------------------------------------------------------------------ */
  initHeroIntro();
  initHeroOut();
  initHow();
  initScenePause();
  initMarquee();
  initReveals();

  // Пересчёт после загрузки шрифтов (меняются размеры текста)
  if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { ScrollTrigger.refresh(); });
  window.addEventListener('load', function () { ScrollTrigger.refresh(); });
})();
