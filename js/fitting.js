/* ==========================================================================
   fitting.js — 3D-примерочная упаковки (packaging.html)

   Та же люксовая коробка, что на главной (детали — из js/boxkit.js), только
   закрытая и «в руках»: её можно крутить мышью или пальцем, а цвета коробки
   и ленты меняются плавно, на лету.
   • потянуть — повернуть (с инерцией); стрелки на клавиатуре — тоже;
   • через пару секунд без касаний коробка сама медленно вращается;
   • цвета приходят из pages.js событием document → «dargo:pack»
     { kind: 'box' | 'ribbon', color: '#HEX', metal: true|false };
   • рисуем только когда примерочная на экране и вкладка активна;
   • плавность: коробка не «прилипает» к рывкам мыши, а мягко догоняет
     руку; на Retina кадр в 1,5x (а не 2x) — пиксели и так мелкие, а
     видеокарте вдвое легче; если кадров всё же мало — плотность снижается;
   • тяжёлая сборка (WebGL, текстуры, шейдеры) — уже после того, как шторка
     перехода ушла: она не тормозит появление страницы и письмо «dargo».
     До этого на месте 3D — рисунок коробки (SVG);
   • нет WebGL или программная графика (без видеокарты) — остаётся
     рисунок коробки (SVG), примерочная работает и так.
   Проверка 3D на любой графике: packaging.html?force3d
   ========================================================================== */
(function () {
  'use strict';

  var host = document.querySelector('[data-fitting]');
  if (!host || !window.THREE || !window.DargoKit) return;

  var THREE = window.THREE;
  var D = window.DARGO || {};
  var SC = D.scene || {};
  var search = window.location.search;
  if (/[?&]no3d\b/.test(search) || SC.quality === 'off') return;
  var forced = /[?&]force3d\b/.test(search);
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isMobile = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;

  /* ------------------------------------------------------------------------
     Когда собирать 3D: через 0,9 с после «dargo:ready» (шторка к этому времени
     поднялась) или раньше, если примерочную уже прокрутили к экрану
     ------------------------------------------------------------------------ */
  var started = false;
  function start() {
    if (started) return;
    started = true;
    build();
  }
  function schedule() {
    setTimeout(start, 900);
    if (window.IntersectionObserver) {
      var near = new IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting) { near.disconnect(); start(); }
      }, { rootMargin: '200px' });
      near.observe(host);
    }
  }
  if (window.DARGO_READY) schedule();
  else window.addEventListener('dargo:ready', schedule, { once: true });

  function build() {
    /* ------------------------------------------------------------------------
       Рендерер (если не получилось — тихо остаёмся с SVG)
       ------------------------------------------------------------------------ */
    var canvas = document.createElement('canvas');
    canvas.className = 'fitting__canvas';
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, stencil: false, powerPreference: 'high-performance' });
    } catch (e) { return; }
    if (!forced && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpuName(renderer.getContext()))) {
      renderer.dispose();
      return;
    }
    function gpuName(gl) {
      try {
        var ext = gl.getExtension('WEBGL_debug_renderer_info');
        return String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
      } catch (e) { return ''; }
    }
    // Плотность пикселей: на Retina (2x и выше) — 1.5, иначе до 1.25
    var deviceDpr = window.devicePixelRatio || 1;
    var dpr = Math.min(deviceDpr, deviceDpr >= 2 ? 1.5 : 1.25);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;

    host.insertBefore(canvas, host.firstChild);
    // С клавиатуры: Tab до коробки, стрелки — повернуть
    host.tabIndex = 0;
    host.setAttribute('role', 'img');
    host.setAttribute('aria-label', 'Коробка в 3D. Стрелки поворачивают её, двойной клик — вернуть лицом');

    /* ------------------------------------------------------------------------
       Сцена, свет, камера
       ------------------------------------------------------------------------ */
    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
    var K = window.DargoKit(THREE, renderer, {
      top: isMobile ? 1024 : 2048,
      segs: isMobile ? 48 : 72,
      box: currentColor('box') || '#1C1613',
      ribbon: currentColor('ribbon') || '#2B3A73',
      plate: SC.plate, foil: SC.foil,
      plateText: SC.foilText, plateSub: SC.foilSubtext
    });
    var G = K.G;
    scene.environment = K.buildEnvironment();

    scene.add(new THREE.HemisphereLight(0xfff2e2, 0x6e5446, 0.72));
    var key = new THREE.DirectionalLight(0xfff1e0, 1.1);
    key.position.set(4, 6, 6);
    scene.add(key);
    var rim = new THREE.DirectionalLight(0xffd6a8, 0.9);
    rim.position.set(-6, 3, -5);
    scene.add(rim);
    var fill = new THREE.DirectionalLight(0xfff4e6, 0.35);
    fill.position.set(-3, 2, 7);
    scene.add(fill);

    /* ------------------------------------------------------------------------
       Коробка: корпус, тиснение, «тень» под крышкой, крышка с лентой и бантом
       pivot (наклон и поворот) → gift (центрирование по высоте)
       ------------------------------------------------------------------------ */
    var pivot = new THREE.Group();
    var gift = new THREE.Group();
    scene.add(pivot);
    pivot.add(gift);

    var LID_Y = G.H - G.overlap;                 // низ крышки
    var TOP = LID_Y + G.LH + 0.3;                // примерно верх банта
    gift.position.y = -TOP / 2;

    var mats = K.mats;
    gift.add(new THREE.Mesh(K.roundedBlock(G.W, G.D, G.H, G.R, 0.015), mats.box));

    var foil = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.34), mats.foil);
    foil.position.set(0, LID_Y * 0.5, G.D / 2 + 0.003);
    gift.add(foil);

    // Мягкая тень от крышки на стенках корпуса
    (function () {
      var hh = 0.17, parts = [];
      [[G.W + 0.012, 0, G.D / 2 + 0.005, 0], [G.W + 0.012, 0, -G.D / 2 - 0.005, Math.PI],
       [G.D + 0.012, G.W / 2 + 0.005, 0, Math.PI / 2], [G.D + 0.012, -G.W / 2 - 0.005, 0, -Math.PI / 2]].forEach(function (s) {
        var g = new THREE.PlaneGeometry(s[0], hh);
        g.rotateY(s[3]);
        g.translate(s[1], LID_Y - hh / 2, s[2]);
        parts.push(g);
      });
      gift.add(new THREE.Mesh(K.mergeGeometries(parts), new THREE.MeshBasicMaterial({
        color: 0x000000, alphaMap: K.gradientTexture(), transparent: true, opacity: 0.55, depthWrite: false
      })));
      parts.forEach(function (g) { g.dispose(); });
    })();

    var lid = K.buildLid().group;
    lid.position.y = LID_Y;
    gift.add(lid);

    // Мягкая тень на «полу» (не вращается вместе с коробкой). Размер — такой,
    // чтобы тень целиком помещалась в окно 3D и не обрезалась его краями
    var blob = new THREE.Mesh(
      new THREE.PlaneGeometry(3.7, 3.1),
      new THREE.MeshBasicMaterial({ map: K.radialTexture('rgba(40,26,18,0.5)', 'rgba(40,26,18,0)'), transparent: true, depthWrite: false })
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = -TOP / 2 - 0.32;
    scene.add(blob);

    /* ------------------------------------------------------------------------
       Цвета: целевые значения, к которым материалы плавно «подтягиваются».
       Студийный свет высветляет материал примерно вдвое, поэтому цвет образца
       приглушаем (BOX_K, RIB_K) — тогда коробка в 3D выглядит того же тона,
       что и кружок образца. Металлу (золото, серебро) приглушение не нужно.
       ------------------------------------------------------------------------ */
    var BOX_K = 0.62, RIB_K = 0.5;
    var target = { box: new THREE.Color(), ribbon: new THREE.Color(), metal: currentMetal() ? 1 : 0 };
    function boxTarget(hex) { target.box.set(hex).multiplyScalar(BOX_K); }
    function ribbonTarget(hex, isMetal) {
      target.metal = isMetal ? 1 : 0;
      target.ribbon.set(hex).multiplyScalar(isMetal ? 0.9 : RIB_K);
    }
    boxTarget(currentColor('box') || '#1C1613');
    ribbonTarget(currentColor('ribbon') || '#2B3A73', target.metal);
    var metal = target.metal;
    // Первый кадр — сразу в выбранных цветах
    mats.box.color.copy(target.box);
    mats.lidTop.color.copy(target.box);
    mats.ribbon.color.copy(target.ribbon);
    K.syncSheen();

    function currentBtn(kind) { return document.querySelector('[data-pick="' + kind + '"][aria-checked="true"]'); }
    function currentColor(kind) { var b = currentBtn(kind); return b && b.getAttribute('data-color'); }
    function currentMetal() { var b = currentBtn('ribbon'); return !!(b && b.getAttribute('data-metal')); }

    document.addEventListener('dargo:pack', function (e) {
      var d = e.detail || {};
      if (d.kind === 'box') boxTarget(d.color);
      if (d.kind === 'ribbon') ribbonTarget(d.color, d.metal);
      // Лёгкий «кивок» коробки при смене цвета — отклик на выбор
      if (!reduced) vYaw += d.kind === 'box' ? 0.9 : -0.9;
      wake();
    });

    /* ------------------------------------------------------------------------
       Вращение: перетаскивание с инерцией, стрелки, автоповорот в покое
       ------------------------------------------------------------------------ */
    var DEFAULT_PITCH = 0.06;
    var yaw = -0.62, pitch = DEFAULT_PITCH;          // куда повернуть (рука, инерция, автоповорот)
    var shownYaw = yaw, shownPitch = pitch;          // что на экране: мягко догоняет
    var vYaw = 0, vPitch = 0;
    var dragging = false, lastX = 0, lastY = 0, lastT = 0;
    var idle = 0;             // секунд без касаний
    var spinAuto = 0;         // текущая скорость автоповорота (плавно набирается)

    canvas.addEventListener('pointerdown', function (e) {
      dragging = true;
      lastX = e.clientX; lastY = e.clientY; lastT = performance.now();
      vYaw = vPitch = 0;
      host.classList.add('is-dragging');
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* не страшно */ }
      wake();
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var now = performance.now();
      var dt = Math.max(8, now - lastT) / 1000;
      var dx = (e.clientX - lastX) * 0.0085;
      var dy = (e.clientY - lastY) * 0.006;
      yaw += dx;
      pitch = clamp(pitch + dy, -0.3, 0.6);
      // Скорость для инерции (сглаженная, чтобы рывок мыши не «выстреливал»)
      vYaw = vYaw * 0.5 + (dx / dt) * 0.5;
      vPitch = vPitch * 0.5 + (dy / dt) * 0.5;
      lastX = e.clientX; lastY = e.clientY; lastT = now;
      idle = 0;
      wake();
    });
    function release() {
      if (!dragging) return;
      dragging = false;
      host.classList.remove('is-dragging');
      if (performance.now() - lastT > 90) vYaw = vPitch = 0;   // отпустили, остановив руку
    }
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('lostpointercapture', release);

    // Двойной клик — вернуть коробку «лицом» к зрителю
    canvas.addEventListener('dblclick', function () { vYaw = 0; yawTo = nearestFront(); wake(); });
    var yawTo = null;
    function nearestFront() { return -0.62 + Math.round((yaw + 0.62) / (Math.PI * 2)) * Math.PI * 2; }

    // Клавиатура: стрелки поворачивают (элемент с tabindex="0")
    host.addEventListener('keydown', function (e) {
      var map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      var m = map[e.key];
      if (!m) return;
      e.preventDefault();
      vYaw += m[0] * 2.2;
      vPitch += m[1] * 1.2;
      idle = 0;
      wake();
    });

    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

    /* ------------------------------------------------------------------------
       Размер холста и камера (коробка целиком в кадре при любом повороте)
       ------------------------------------------------------------------------ */
    function resize() {
      var w = host.clientWidth || 1, h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      var t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      var half = Math.hypot(G.LW, G.LD) / 2 + 0.1;               // радиус при вращении
      var dist = Math.max(half / (t * camera.aspect), (TOP / 2 + 0.9) / t) * 1.04;
      var el = 0.4;                                              // камера чуть сверху
      camera.position.set(0, Math.sin(el) * dist, Math.cos(el) * dist);
      camera.lookAt(0, -0.1, 0);
      camera.updateProjectionMatrix();
      wake();
    }
    if (window.ResizeObserver) new ResizeObserver(resize).observe(host);
    else window.addEventListener('resize', resize);

    /* ------------------------------------------------------------------------
       Цикл: рисуем каждый кадр, пока примерочная видна и что-то движется.
       Контроль FPS: если 2 секунды подряд кадров меньше 48 — плотность
       пикселей ниже на ступень (до 1x). Скачок «загрузки» не считается.
       ------------------------------------------------------------------------ */
    var visible = true, raf = 0, prev = 0;
    var perf = { frames: 0, acc: 0, bad: 0 };

    function wake() { if (!raf && visible && !document.hidden) { prev = performance.now(); raf = requestAnimationFrame(tick); } }

    function tick(now) {
      raf = 0;
      var raw = (now - prev) / 1000;
      var dt = Math.min(0.05, raw);
      prev = now;
      var busy = update(dt);
      renderer.render(scene, camera);
      watchFps(raw);
      if (visible && !document.hidden && (busy || !reduced)) raf = requestAnimationFrame(tick);
    }

    function watchFps(raw) {
      if (raw <= 0 || raw > 0.25 || dpr <= 1) return;     // пауза/прокрутка вкладки — не в счёт
      perf.frames++; perf.acc += raw;
      if (perf.acc < 1) return;
      if (perf.frames / perf.acc < 48) {
        if (++perf.bad >= 2) {
          dpr = Math.max(1, dpr - 0.25);
          renderer.setPixelRatio(dpr);
          resize();
          perf.bad = 0;
        }
      } else {
        perf.bad = 0;
      }
      perf.frames = 0; perf.acc = 0;
    }

    var _c = new THREE.Color();
    function update(dt) {
      var busy = dragging;
      if (!dragging) {
        idle += dt;
        // Инерция после броска
        yaw += vYaw * dt;
        pitch = clamp(pitch + vPitch * dt, -0.3, 0.6);
        var decay = Math.exp(-dt * 3.4);
        vYaw *= decay; vPitch *= decay;
        if (Math.abs(vYaw) > 0.01 || Math.abs(vPitch) > 0.01) busy = true;
        // Возврат «лицом» по двойному клику
        if (yawTo != null) {
          yaw += (yawTo - yaw) * (1 - Math.exp(-dt * 6));
          if (Math.abs(yawTo - yaw) < 0.002) yawTo = null; else busy = true;
        }
        // В покое наклон плавно возвращается, коробка медленно вращается
        if (idle > 1.6) pitch += (DEFAULT_PITCH - pitch) * (1 - Math.exp(-dt * 1.5));
        var autoTarget = (!reduced && idle > 2.2 && yawTo == null) ? 0.24 : 0;
        spinAuto += (autoTarget - spinAuto) * (1 - Math.exp(-dt * 1.2));
        yaw += spinAuto * dt;
      }
      // Экран мягко догоняет цель: движение без рывков, даже если мышь
    // присылает координаты неровно
    var kf = 1 - Math.exp(-dt * 20);
    shownYaw += (yaw - shownYaw) * kf;
    shownPitch += (pitch - shownPitch) * kf;
    if (Math.abs(yaw - shownYaw) > 0.0004 || Math.abs(pitch - shownPitch) > 0.0004) busy = true;
    pivot.rotation.set(shownPitch, shownYaw, 0);

      // Цвета — плавно к выбранным
      var k = 1 - Math.exp(-dt * 7);
      if (!mats.box.color.equals(target.box)) {
        mats.box.color.lerp(target.box, k);
        mats.lidTop.color.copy(mats.box.color);
        busy = busy || colorDist(mats.box.color, target.box) > 0.001;
      }
      if (!mats.ribbon.color.equals(target.ribbon) || Math.abs(metal - target.metal) > 0.001) {
        mats.ribbon.color.lerp(target.ribbon, k);
        metal += (target.metal - metal) * k;
        mats.ribbon.metalness = 0.05 + metal * 0.55;   // золото и серебро — с металлическим блеском
        mats.ribbon.roughness = 0.42 - metal * 0.14;
        mats.ribbon.sheen = 0.7 * (1 - metal * 0.6);
        K.syncSheen();
        busy = busy || colorDist(mats.ribbon.color, target.ribbon) > 0.001 || Math.abs(metal - target.metal) > 0.001;
      }
      return busy;
    }
    function colorDist(a, b) { return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b); }

    // Видимость: вне экрана и в скрытой вкладке — не рисуем
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) wake();
      }, { rootMargin: '120px' }).observe(host);
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(); });

    // Надписи на табличке и тиснении — после загрузки шрифтов
    if (document.fonts && document.fonts.load) {
      Promise.all([
        document.fonts.load('600 120px Unbounded', SC.foilText || 'ДАРГО'),
        document.fonts.load('500 40px Onest', SC.foilSubtext || 'ПОДАРКИ')
      ]).then(function () { K.refreshText(); wake(); }).catch(function () {});
    }

    // Учтём сохранённый металлический блеск ленты при первом кадре
    mats.ribbon.metalness = 0.05 + metal * 0.55;
    mats.ribbon.roughness = 0.42 - metal * 0.14;
    resize();
    renderer.compile(scene, camera);
    update(0);
    renderer.render(scene, camera);
    // Первый кадр готов — убираем рисунок, 3D проявляется (css/pages.css)
    document.documentElement.classList.add('has-fitting');
    wake();

    // Для проверки из консоли: DargoFitting.scene, DargoFitting.render()
    window.DargoFitting = { scene: scene, camera: camera, renderer: renderer, render: function () { renderer.render(scene, camera); } };
  }
})();
