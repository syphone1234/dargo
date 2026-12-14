/* ==========================================================================
   fitting.js — 3D-примерочная упаковки (packaging.html)

   Та же люксовая коробка, что на главной (детали — из js/boxkit.js), только
   закрытая и «в руках»: её можно крутить мышью или пальцем, а цвета коробки
   и ленты меняются плавно, на лету.
   • потянуть — повернуть (с инерцией); стрелки на клавиатуре — тоже;
   • через пару секунд без касаний коробка сама медленно вращается;
   • цвета и форма приходят из pages.js событием document → «dargo:pack»:
     { kind: 'box' | 'ribbon', color: '#HEX', metal: true|false },
     { kind: 'shape', shape: 'round' } — форма коробки (премиальная упаковка),
     { kind: 'tier', tier: 'basic' | 'premium' } — выбран вариант упаковки;
   • формы (data.js → packaging.shapes) собираются кодом (js/boxkit.js) при
     первом выборе; старая коробка «уходит в пол», новая вырастает на её месте,
     камера и тень плавно подстраиваются под размер;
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
    // Формы коробки; первая (классика) — основная: её крышка делит текстуру с набором
    var SHAPES = (D.packaging && D.packaging.shapes) || [];
    var K = window.DargoKit(THREE, renderer, {
      dims: SHAPES[0] ? window.DargoKit.formDims(SHAPES[0]) : null,
      top: isMobile ? 1024 : 1536,      // крышка в окне примерочной — до ~700 px, больше не нужно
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
       Коробки разных форм: корпус, тиснение, «тень» под крышкой, крышка с лентой.
       Каждая собирается один раз, при первом выборе формы, и дальше хранится.
       pivot (наклон и поворот) → gift.group (центр по высоте; масштаб — при смене формы)
       ------------------------------------------------------------------------ */
    var pivot = new THREE.Group();
    scene.add(pivot);
    var mats = K.mats;
    // Мягкая тень от крышки на стенках корпуса (общая для всех форм)
    var lidShadeMat = new THREE.MeshBasicMaterial({
      color: 0x000000, alphaMap: K.gradientTexture(), transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide
    });

    function shapeById(id) {
      for (var i = 0; i < SHAPES.length; i++) if (SHAPES[i].id === id) return SHAPES[i];
      return null;
    }
    var gifts = {};

    function buildGift(id) {
      var main = !SHAPES.length || id === SHAPES[0].id;
      var sh = shapeById(id);
      var G = main || !sh ? K.G : window.DargoKit.formDims(sh);
      var form = G.form || 'rect';
      var LID_Y = G.H - G.overlap;                 // низ крышки
      var TOP = LID_Y + G.LH + 0.3;                // примерно верх банта
      var group = new THREE.Group();
      group.position.y = -TOP / 2;

      group.add(new THREE.Mesh(K.formBlock(form, G.W, G.D, G.H, G.R, 0.015), mats.box));

      // Золотое тиснение на передней стенке; у круглой — изогнуто по стенке.
      // На низкой коробке — меньше, чтобы поместилось под крышкой
      var fs = Math.min(1, LID_Y * 0.78 / 0.34);
      var foilGeo = new THREE.PlaneGeometry(1.1 * fs, 0.34 * fs, form === 'round' ? 24 : 1, 1);
      var fp = foilGeo.attributes.position;
      for (var i = 0; i < fp.count; i++) fp.setZ(i, K.halfDepthAt(form, G.W, G.D, fp.getX(i)) + 0.003);
      foilGeo.computeVertexNormals();
      var foil = new THREE.Mesh(foilGeo, mats.foil);
      foil.position.y = LID_Y * 0.5;
      group.add(foil);

      // Тень от крышки: полоса по контуру стенок сразу под крышкой
      var pts = K.formPath(new THREE.Shape(), form, G.W + 0.012, G.D + 0.012, G.R).getPoints(form === 'round' ? 48 : 6);
      var hh = 0.17, pos = [], uv = [], idx = [];
      pts.forEach(function (p, n) {
        pos.push(p.x, LID_Y, -p.y, p.x, LID_Y - hh, -p.y);
        uv.push(n / (pts.length - 1), 1, n / (pts.length - 1), 0);
        if (n) { var a = (n - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      });
      var shadeGeo = new THREE.BufferGeometry();
      shadeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      shadeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      shadeGeo.setIndex(idx);
      group.add(new THREE.Mesh(shadeGeo, lidShadeMat));

      var lid = main ? K.buildLid() : K.buildLid(G);
      lid.group.position.y = LID_Y;
      group.add(lid.group);
      lid.top.color.copy(mats.box.color);
      if (lid.top.map) renderer.initTexture(lid.top.map);   // загрузить текстуру сразу, а не в кадре появления

      // Рамка для камеры: радиус при вращении и высота
      var half = form === 'round' ? G.LW / 2 + 0.25 : form === 'hex' ? G.LW / 2 + 0.15 : Math.hypot(G.LW, G.LD) / 2 + 0.1;
      return { id: id, group: group, top: lid.top, frame: { half: half, top: TOP, lw: G.LW, ld: G.LD }, p: 1, out: 0 };
    }
    function gift(id) { return gifts[id] || (gifts[id] = buildGift(id)); }

    // Мягкая тень на «полу» (не вращается вместе с коробкой). Размер — такой,
    // чтобы тень целиком помещалась в окно 3D и не обрезалась его краями;
    // под коробку другой формы — растягивается
    var blob = new THREE.Mesh(
      new THREE.PlaneGeometry(3.7, 3.1),
      new THREE.MeshBasicMaterial({ map: K.radialTexture('rgba(40,26,18,0.5)', 'rgba(40,26,18,0)'), transparent: true, depthWrite: false })
    );
    blob.rotation.x = -Math.PI / 2;
    scene.add(blob);

    /* Смена формы: старая коробка «уходит в пол» (0,3 с), новая вырастает
       с лёгким перелётом (0,6 с), камера и тень подстраиваются под размер */
    var startId = host.getAttribute('data-shape');
    if (!shapeById(startId)) startId = SHAPES[0] ? SHAPES[0].id : 'classic';
    var shown = gift(startId);
    pivot.add(shown.group);
    var leaving = [];
    var frameNow = { half: shown.frame.half, top: shown.frame.top, lw: shown.frame.lw, ld: shown.frame.ld };
    var frameTo = shown.frame;

    function setShape(id) {
      if (!shapeById(id) || id === shown.id) return;
      var next = gift(id);
      leaving = leaving.filter(function (g) { return g !== next; });
      if (reduced) {
        pivot.remove(shown.group);
        next.p = 1;
        next.group.scale.setScalar(1);
      } else {
        shown.out = 0;
        leaving.push(shown);
        next.p = -0.35;                    // ждёт, пока старая уйдёт наполовину
        next.group.scale.setScalar(0.0001);
        vYaw += 1.3;                       // поворот «на подиуме»
      }
      pivot.add(next.group);
      shown = next;
      frameTo = next.frame;
      wake();
    }

    // Выбрали премиальную — пока человек смотрит, заранее собираем остальные формы
    // (по одной в свободное время), чтобы смена формы была мгновенной
    var prebuilt = false;
    function prebuild() {
      if (prebuilt) return;
      prebuilt = true;
      var queue = SHAPES.map(function (sh) { return sh.id; }).filter(function (id) { return !gifts[id]; });
      function later(fn) {
        if (window.requestIdleCallback) window.requestIdleCallback(fn, { timeout: 1500 });
        else setTimeout(fn, 160);
      }
      (function next() {
        if (!queue.length) return;
        later(function () { gift(queue.shift()); next(); });
      })();
    }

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
    for (var gid in gifts) gifts[gid].top.color.copy(target.box);
    mats.ribbon.color.copy(target.ribbon);
    K.syncSheen();

    function currentBtn(kind) { return document.querySelector('[data-pick="' + kind + '"][aria-checked="true"]'); }
    function currentColor(kind) { var b = currentBtn(kind); return b && b.getAttribute('data-color'); }
    function currentMetal() { var b = currentBtn('ribbon'); return !!(b && b.getAttribute('data-metal')); }

    document.addEventListener('dargo:pack', function (e) {
      var d = e.detail || {};
      if (d.kind === 'shape') { setShape(d.shape); return; }
      if (d.kind === 'tier') { if (d.tier === 'premium') prebuild(); return; }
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
      placeCamera();
      wake();
    }
    // Камера и тень — по рамке текущей коробки (frameNow плавно идёт к frameTo)
    function placeCamera() {
      var f = frameNow;
      var t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      var dist = Math.max(f.half / (t * camera.aspect), (f.top / 2 + 0.9) / t) * 1.04;
      var el = 0.4;                                              // камера чуть сверху
      camera.position.set(0, Math.sin(el) * dist, Math.cos(el) * dist);
      camera.lookAt(0, -0.1, 0);
      camera.updateProjectionMatrix();
      blob.position.y = -f.top / 2 - 0.32;
      blob.scale.set(f.lw / 2.6, f.ld / 2.4, 1);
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

      // Смена формы: уходящие коробки сжимаются в пол, новая вырастает с перелётом
      for (var li = leaving.length - 1; li >= 0; li--) {
        var lg = leaving[li];
        lg.out = Math.min(1, lg.out + dt / 0.3);
        lg.group.scale.setScalar(Math.max(0.0001, 1 - lg.out * lg.out * lg.out));
        if (lg.out >= 1) { pivot.remove(lg.group); lg.group.scale.setScalar(1); leaving.splice(li, 1); }
        busy = true;
      }
      if (shown.p < 1) {
        shown.p = Math.min(1, shown.p + dt / 0.6);
        var q = Math.max(0, shown.p) - 1;
        shown.group.scale.setScalar(Math.max(0.0001, 1 + 2.1 * q * q * q + 1.1 * q * q));
        busy = true;
      }
      // Камера и тень — плавно к размеру новой коробки
      var kc = 1 - Math.exp(-dt * 5), moved = false;
      ['half', 'top', 'lw', 'ld'].forEach(function (key) {
        var dv = frameTo[key] - frameNow[key];
        if (Math.abs(dv) > 0.0005) { frameNow[key] += dv * kc; moved = true; }
        else frameNow[key] = frameTo[key];
      });
      if (moved) { placeCamera(); busy = true; }

      // Цвета — плавно к выбранным
      var k = 1 - Math.exp(-dt * 7);
      if (!mats.box.color.equals(target.box)) {
        mats.box.color.lerp(target.box, k);
        for (var id in gifts) gifts[id].top.color.copy(mats.box.color);   // верх крышки каждой формы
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

    // Для проверки из консоли: DargoFitting.scene, DargoFitting.render(), DargoFitting.shape()
    window.DargoFitting = {
      scene: scene, camera: camera, renderer: renderer,
      render: function () { renderer.render(scene, camera); },
      shape: function () { return shown.id; }
    };
  }
})();
