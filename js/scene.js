/* ==========================================================================
   scene.js — 3D-сцена dargo: люксовая коробка (three.js r152, глобальный THREE)

   Всё строится кодом, без моделей и HDR. Общие детали коробки (размеры,
   гладкая матовая бумага, крышка с табличкой, лента с бантом, «студия» для отражений) —
   в js/boxkit.js: та же коробка живёт в 3D-примерочной на странице упаковки.
   • дно и 4 стенки из гладкой матовой бумаги (каждая на своём шарнире — раскладываются);
   • крышка: 4 скошенные панели со строчкой (canvas-текстура + рельеф),
     в центре табличка цвета шампань с тиснением «ДАРГО»;
   • атласная лента с бантом (материал с «сатиновым» отливом, sheen);
     ВСЕ части ленты склеены в ОДНУ геометрию (один вызов отрисовки);
   • внутри: сиреневая обивка, перегородки и 4 отделения с атласными
     подушечками и предметами (фото и письма, карандаши и скетчбук,
     домик с ключом, керамика и свеча) — у каждого отделения своя подборка;
   • золотая пыль в свете (Points, один вызов отрисовки).

   Распаковка (клик по коробке, ui.js → initUnbox):
   крышка улетает, стенки раскладываются, внутри 4 отделения. Над каждым
   scene.js ставит невидимую ссылку [data-slot] — клик ведёт на страницу подборки.

   Оптимизация:
   • ~25 вызовов отрисовки; нет теней в реальном времени — тени «нарисованы»;
   • начинка рисуется только когда коробка открыта или приоткрыта;
   • холст размером только с область коробки (а не весь экран);
   • шейдеры и текстуры «прогреваются» заранее, пока виден прелоадер,
     поэтому нет рывков при появлении, наведении и открытии коробки;
   • в покое коробка перерисовывается 30 раз в секунду, в движении — 60;
   • автоматическое снижение качества, если FPS проседает;
   • программная графика (без видеокарты) → вместо 3D статичная картинка;
   • рендер на паузе, когда вкладка скрыта или сцену закрыл контент.
   Проверка: index.html?fps — счётчик кадров; index.html?no3d — без 3D.

   Наружу: window.DargoScene
     .params            — числа, которые анимирует scroll.js (spin, lidOpen, boxMix…)
     .setStep(i, dir)   — «начался шаг i» (лёгкий толчок вращения)
     .setHover(bool)    — курсор над коробкой (крышка приподнимается, свет изнутри)
     .unbox(bool)       — распаковать / собрать коробку (возвращает длительность, с)
     .highlight(i)      — подсветить отделение i (−1 — ни одного)
     .dive(i)           — камера «ныряет» в отделение i (переход на страницу подборки)
     .slotPoint(i)      — центр отделения на экране (откуда раскрывается шторка)
     .screenPoint()     — координаты коробки на экране
     .reset()           — сбросить состояние (возврат кнопкой «Назад»)
     .setActive(bool)   — включить/выключить рендер
   ========================================================================== */
(function () {
  'use strict';

  var D = window.DARGO || {};
  var SC = D.scene || {};
  var canvas = document.getElementById('scene');

  function noop() {}

  // Параметры, которые анимирует scroll.js. Сцена плавно догоняет их каждый кадр.
  var params = {
    intro: 0,      // 0→1 появление коробки после прелоадера
    heroSpin: 0,   // поворот при уходе с первого экрана
    spin: 0,       // поворот по шагам «Как это работает» (радианы)
    tiltX: 0,      // наклон вперёд/назад
    boxMix: 0,     // положение в палитре цветов коробки (0…N-1)
    ribbonMix: 0,  // положение в палитре цветов ленты (0…N-1)
    lidOpen: 0,    // 0 закрыто … 1 открыто
    glow: 0,       // свечение внутри
    card: 0,       // 0 открытка внутри … 1 открытка поднялась
    lift: 0,       // подъём коробки («поехала к получателю»)
    scale: 1,      // дополнительный масштаб
    zoom: 0,       // 0…1 камера «влетает» в коробку / в отделение (переход)
    unbox: 0       // 0…1 распаковка: крышка улетает, стенки раскладываются
  };

  // Публичный API (заглушка на случай, если WebGL недоступен)
  var api = window.DargoScene = {
    ready: false,
    params: params,
    setStep: noop,
    setActive: noop,
    setHover: noop,
    refresh: noop,
    reset: noop,
    unbox: function () { return 0; },
    highlight: noop,
    dive: function () { return 0; },
    slotPoint: function () { return null; },
    screenPoint: function () { return null; }
  };

  function fail() { document.documentElement.classList.add('no-webgl'); }

  if (!canvas || !window.THREE || !hasWebGL()) { fail(); return; }

  function hasWebGL() {
    try {
      var c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (e) { return false; }
  }

  var THREE = window.THREE;

  /* ------------------------------------------------------------------------
     Качество: на телефоне и в режиме 'low' — проще
     ------------------------------------------------------------------------ */
  var isMobile = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var quality = SC.quality || 'auto';
  var low = quality === 'low';
  var high = quality === 'high';
  var deviceDpr = window.devicePixelRatio || 1;
  var search = window.location.search;
  var forced = /[?&]force3d\b/.test(search);   // 3D даже на программной графике (для тестов)

  // 3D выключено вручную: data.js → scene.quality: 'off' или адрес index.html?no3d
  if (quality === 'off' || /[?&]no3d\b/.test(search)) { fail(); return; }

  var Q = {
    // Плотность пикселей: родная (до 1.25) — без «мыла» и лесенки;
    // на Retina (2x и выше) — 1.5: пиксели и так мелкие, а кадр вдвое легче.
    dpr: Math.min(deviceDpr, low ? 1 : high ? 2 : deviceDpr >= 2 ? 1.5 : 1.25),
    // Сглаживание краёв (MSAA) на компьютерах — чтобы грани коробки были чистыми
    aa: !low && (high || !isMobile),
    dust: (SC.dust === false || reduced || low) ? 0 : (isMobile ? 16 : 40),
    segs: (isMobile || low) ? 40 : 72,     // сегменты лент банта
    tex: (isMobile || low) ? 256 : 512,    // плитка бумаги
    top: (isMobile || low) ? 1024 : 2048   // текстура крышки (крупная — без пикселей)
  };

  /* ------------------------------------------------------------------------
     Рендерер, сцена, камера
     ------------------------------------------------------------------------ */
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: Q.aa,
      alpha: true,
      stencil: false,
      powerPreference: 'high-performance'
    });
  } catch (e) { fail(); return; }

  // Какая графика? Если программная (без видеокарты) — 3D будет тормозить всегда,
  // поэтому показываем статичную картинку коробки (см. .no-webgl в style.css)
  var gpu = detectGpu(renderer.getContext());
  if (!forced && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu)) {
    renderer.dispose();
    if (renderer.forceContextLoss) renderer.forceContextLoss();
    fail();
    return;
  }

  function detectGpu(gl) {
    try {
      var name = String(gl.getParameter(gl.RENDERER) || '');
      if (!name || /webkit webgl/i.test(name)) {
        var ext = gl.getExtension('WEBGL_debug_renderer_info');
        if (ext) name = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || name);
      }
      return name;
    } catch (e) { return ''; }
  }

  renderer.setPixelRatio(Q.dpr);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // цвета как в макете, без «выбеливания»

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  var CAM = new THREE.Vector3(0, 1.7, 12.6);   // базовое положение камеры
  var LOOK = new THREE.Vector3(0, 0, 0);
  camera.position.copy(CAM);
  camera.lookAt(LOOK);

  // Конструктор коробки (общий с 3D-примерочной, js/boxkit.js): размеры,
  // материалы, текстуры, крышка с лентой и бантом
  var K = window.DargoKit(THREE, renderer, {
    tex: Q.tex, top: Q.top, segs: Q.segs,
    box: (SC.boxPalette || ['#2A211C'])[0],
    ribbon: (SC.ribbonPalette || ['#1F2A55'])[0],
    plate: SC.plate, foil: SC.foil,
    plateText: SC.foilText, plateSub: SC.foilSubtext
  });

  // Тёплая «студия» для отражений на ленте и золоте (вместо HDR-файла)
  scene.environment = K.buildEnvironment();

  /* ------------------------------------------------------------------------
     Свет: мягкий, тёплый, без теней (тени «нарисованы» текстурами)
     ------------------------------------------------------------------------ */
  scene.add(new THREE.HemisphereLight(0xfff2e2, 0x6e5446, 0.72));

  var key = new THREE.DirectionalLight(0xfff1e0, 1.1);
  key.position.set(4, 6, 6);
  scene.add(key);

  var rim = new THREE.DirectionalLight(0xffd6a8, 0.9);
  rim.position.set(-6, 3, -5);
  scene.add(rim);

  // «Блик»: источник ездит за курсором, поэтому по атласу ленты, золоту
  // и сатиновой крышке скользит мягкий отблеск. Заменяет прежний fill-свет —
  // число источников то же, а взаимодействие выглядит «дороже».
  var sheen = new THREE.DirectionalLight(0xfff4e6, 0.3);
  sheen.position.set(-3, 2, 7);
  scene.add(sheen);

  /* ------------------------------------------------------------------------
     Иерархия:
     stage (позиция/масштаб под раскладку экрана)
       ├ blob (мягкая тень), dust (золотая пыль)
       └ giftFloat (парение, наклон за курсором)
           └ giftSpin (вращение)
               └ gift: дно, 4 стенки на шарнирах, начинка (interior),
                       крышка на шарнире (lidPivot → lid) с лентой и табличкой
     ------------------------------------------------------------------------ */
  var stage = new THREE.Group();
  var giftFloat = new THREE.Group();
  var giftSpin = new THREE.Group();
  var gift = new THREE.Group();
  scene.add(stage);
  stage.add(giftFloat);
  giftFloat.add(giftSpin);
  giftSpin.add(gift);


  /* ------------------------------------------------------------------------
     Размеры (в условных единицах)
     ------------------------------------------------------------------------ */
  var G = K.G;                     // общие размеры коробки (boxkit.js → dims)
  G.DIV = 0.42;                    // высота перегородок внутри
  G.FOLD = 1.3;                    // угол, на который раскладываются стенки (≈ 75°, «цветок»)
  var LID_Y = G.H - G.overlap;     // низ крышки
  var LID_TOP = LID_Y + G.LH;      // верх крышки
  gift.position.y = -(LID_TOP + 0.3) / 2;

  var IN_W = G.W - G.T * 2, IN_D = G.D - G.T * 2;   // внутренний размер
  var CUSHION_Y = G.BASE + 0.004;                   // низ атласных подушечек
  var SLOT_Y = G.BASE + 0.1;                        // где лежат предметы
  // Отделения: дальнее левое, дальнее правое, ближнее левое, ближнее правое
  var SLOTS = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(function (s) {
    return { x: s[0] * IN_W / 4, z: s[1] * IN_D / 4, w: IN_W / 2 - 0.05, d: IN_D / 2 - 0.05 };
  });

  /* ------------------------------------------------------------------------
     Палитры и материалы
     ------------------------------------------------------------------------ */
  var boxPalette = (SC.boxPalette || ['#2A211C', '#3F4A3F', '#5A3A40', '#2A211C']).map(function (c) { return new THREE.Color(c); });
  var ribbonPalette = (SC.ribbonPalette || ['#1F2A55', '#D9C3A0', '#A85A43', '#1F2A55']).map(function (c) { return new THREE.Color(c); });
  var WHITE = new THREE.Color(0xffffff);

  // Кожа, верх крышки, табличка, атлас — общие с примерочной (boxkit.js)
  var boxMat = K.mats.box;
  var lidTopMat = K.mats.lidTop;
  var ribbonMat = K.mats.ribbon;
  // Обивка, перегородки, атласные подушечки, предметы
  // (цвета внутри приглушены: верхний свет яркий, иначе обивка «выгорает» до белого)
  var liningMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(SC.lining || '#9F92B3'), roughness: 0.9, envMapIntensity: 0.4 });
  var trayMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(SC.tray || '#BFA57D'), roughness: 0.55, metalness: 0.12, envMapIntensity: 0.6 });
  var satinMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(SC.satin || '#D9CCB9'), roughness: 0.46, metalness: 0.06, envMapIntensity: 0.55, emissive: 0x000000 });
  var propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, envMapIntensity: 0.7 });
  var glossMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.04, envMapIntensity: 1.2 });
  var foilMat = K.mats.foil;   // золотое тиснение на передней стенке

  /* ------------------------------------------------------------------------
     Геометрия-помощники
     ------------------------------------------------------------------------ */

  var roundedBlock = K.roundedBlock;
  var ribbonStrip = K.ribbonStrip;
  var tint = K.tint;
  var mergeGeometries = K.mergeGeometries;
  var textTexture = K.textTexture;
  var redraw = K.redraw;
  var gradientTexture = K.gradientTexture;
  var radialTexture = K.radialTexture;
  var _o = new THREE.Object3D();

  // Деталь предмета: геометрия + цвет + положение {x,y,z, rx,ry,rz}
  function part(geo, hex, p) {
    p = p || {};
    _o.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0, 'YXZ');
    _o.position.set(p.x || 0, p.y || 0, p.z || 0);
    _o.scale.setScalar(1);
    _o.updateMatrix();
    geo.applyMatrix4(_o.matrix);
    _o.position.set(0, 0, 0);
    return tint(geo, hex);
  }

  // Сдвиг/поворот/масштаб уже готовой геометрии {x,y,z, rx,ry,rz, s}
  function moved(geo, p) {
    _o.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0, 'YXZ');
    _o.position.set(p.x || 0, p.y || 0, p.z || 0);
    _o.scale.setScalar(p.s || 1);
    _o.updateMatrix();
    geo.applyMatrix4(_o.matrix);
    _o.position.set(0, 0, 0);
    _o.scale.setScalar(1);
    return geo;
  }

  var seed = 11;
  function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function smooth01(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  /* ------------------------------------------------------------------------
     Дно и 4 стенки. Каждая стенка — на шарнире по нижнему внешнему ребру:
     при распаковке она откидывается наружу, как лепесток.
     ------------------------------------------------------------------------ */
  var base = new THREE.Mesh(roundedBlock(G.W, G.D, G.BASE, G.R, 0.015), boxMat);
  gift.add(base);

  var walls = [];      // шарниры стенок: перед, право, зад, лево
  var linings = [];    // обивка изнутри (видна, только когда коробка открыта)
  [
    [G.W, 0, G.D / 2, 0, true],
    [G.D - G.T * 2, G.W / 2, 0, Math.PI / 2, false],
    [G.W, 0, -G.D / 2, Math.PI, true],
    [G.D - G.T * 2, -G.W / 2, 0, -Math.PI / 2, false]
  ].forEach(function (w) {
    var pivot = new THREE.Group();
    pivot.rotation.order = 'YXZ';          // сначала откидываем (X), потом разворачиваем (Y)
    pivot.position.set(w[1], 0, w[2]);
    pivot.rotation.y = w[3];
    gift.add(pivot);
    // Стенка: наружная грань в z = 0 шарнира, внутренняя — в z = −T
    var mesh = new THREE.Mesh(roundedBlock(w[0], G.T, G.H, 0.024, 0.011), boxMat);
    mesh.position.z = -G.T / 2;
    pivot.add(mesh);
    var lw = w[0] - (w[4] ? G.T * 2 : 0) - 0.004, lh = G.H - G.BASE - 0.012;
    var lining = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), liningMat);
    lining.rotation.y = Math.PI;           // смотрит внутрь коробки
    lining.position.set(0, G.BASE + lh / 2, -G.T - 0.002);
    pivot.add(lining);
    walls.push(pivot);
    linings.push(lining);
  });

  // Золотое тиснение — на передней стенке (откидывается вместе с ней)
  var foil = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.34), foilMat);
  foil.position.set(0, LID_Y * 0.5, 0.004);
  walls[0].add(foil);

  // «Нарисованная» тень от крышки на стенках (уходит вместе с крышкой)
  var lidShade = (function () {
    var hh = 0.17, parts = [];
    [[G.W + 0.012, 0, G.D / 2 + 0.005, 0], [G.W + 0.012, 0, -G.D / 2 - 0.005, Math.PI],
     [G.D + 0.012, G.W / 2 + 0.005, 0, Math.PI / 2], [G.D + 0.012, -G.W / 2 - 0.005, 0, -Math.PI / 2]].forEach(function (s) {
      var g = new THREE.PlaneGeometry(s[0], hh);
      g.rotateY(s[3]);
      g.translate(s[1], LID_Y - hh / 2, s[2]);
      parts.push(g);
    });
    var m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({
      color: 0x000000, alphaMap: gradientTexture(), transparent: true, opacity: 0.55, depthWrite: false
    }));
    parts.forEach(function (g) { g.dispose(); });
    return m;
  })();
  gift.add(lidShade);

  /* ------------------------------------------------------------------------
     Начинка: перегородки, атласные подушечки и предметы в 4 отделениях
     ------------------------------------------------------------------------ */
  var interior = new THREE.Group();
  gift.add(interior);

  var floor = new THREE.Mesh(new THREE.PlaneGeometry(IN_W, IN_D), trayMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = G.BASE + 0.002;
  interior.add(floor);

  var dividers = (function () {
    var a = new THREE.BoxGeometry(IN_W, G.DIV, 0.03);
    var b = new THREE.BoxGeometry(0.03, G.DIV, IN_D);
    var g = mergeGeometries([a, b]);
    a.dispose(); b.dispose();
    g.translate(0, G.BASE + G.DIV / 2, 0);
    return new THREE.Mesh(g, trayMat);
  })();
  interior.add(dividers);

  // Атласные подушечки: мягкая «подушка» с ямкой под предмет и складками к центру
  var cushions = (function () {
    var parts = SLOTS.map(function (sl, k) {
      var geo = new THREE.PlaneGeometry(sl.w, sl.d, 26, 22);
      geo.rotateX(-Math.PI / 2);
      var pa = geo.attributes.position;
      for (var i = 0; i < pa.count; i++) {
        var nx = pa.getX(i) / (sl.w / 2), nz = pa.getZ(i) / (sl.d / 2);
        var edge = (1 - Math.pow(Math.abs(nx), 5)) * (1 - Math.pow(Math.abs(nz), 5));
        var r = Math.sqrt(nx * nx + nz * nz);
        var dip = Math.exp(-r * r * 3.2);
        var folds = 0.016 * Math.sin(Math.atan2(nz, nx) * 7 + r * 5 + k) * Math.min(1, r * 1.6) * edge;
        pa.setY(i, Math.max(0, 0.17 * Math.pow(Math.max(0, edge), 0.3) - 0.075 * dip + folds));
      }
      geo.computeVertexNormals();
      geo.translate(sl.x, CUSHION_Y, sl.z);
      return geo;
    });
    var m = new THREE.Mesh(mergeGeometries(parts), satinMat);
    parts.forEach(function (g) { g.dispose(); });
    return m;
  })();
  interior.add(cushions);

  // Предметы: у каждого отделения свой меш (их можно приподнять отдельно)
  var slotItems = [];
  var B = THREE.BoxGeometry, C = THREE.CylinderGeometry;

  // 0 · Подарки с историей: конверт с сургучом и два снимка
  function itemStory() {
    var flap = new THREE.Shape();
    flap.moveTo(-0.28, 0.19); flap.lineTo(0.28, 0.19); flap.lineTo(0, -0.04); flap.closePath();
    var flapGeo = new THREE.ExtrudeGeometry(flap, { depth: 0.004, bevelEnabled: false });
    flapGeo.rotateX(-Math.PI / 2);
    var env = [
      part(new B(0.56, 0.014, 0.38), '#EFE4D2'),
      part(flapGeo, '#E0CFB4', { y: 0.007 }),
      part(new C(0.048, 0.052, 0.016, 22), '#8E3B2E', { y: 0.018, z: 0.0 })
    ];
    var envelope = moved(mergeGeometries(env), { x: 0.08, y: 0.0, z: 0.1, ry: 0.18 });
    env.forEach(function (g) { g.dispose(); });
    function photo(tone, p) {
      var ps = [part(new B(0.3, 0.01, 0.36), '#F8F4EE'), part(new B(0.25, 0.012, 0.25), tone, { z: -0.03 }),
                part(new B(0.25, 0.013, 0.09), '#D8B57A', { z: -0.11 })];
      var g = moved(mergeGeometries(ps), p);
      ps.forEach(function (x) { x.dispose(); });
      return g;
    }
    var parts = [envelope,
      photo('#9C6F5A', { x: -0.2, y: 0.12, z: -0.2, ry: 0.38, rx: -0.85 }),
      photo('#6E7F78', { x: 0.18, y: 0.13, z: -0.24, ry: -0.3, rx: -0.95 })];
    var g = mergeGeometries(parts);
    parts.forEach(function (x) { x.dispose(); });
    return g;
  }

  // 1 · Новое увлечение: скетчбук и три карандаша
  function itemHobby() {
    function pencil(hex, p) {
      var ps = [
        part(new C(0.028, 0.028, 0.46, 6), hex),
        part(new C(0.006, 0.028, 0.08, 6), '#E6CBA0', { y: 0.27 }),
        part(new C(0.0, 0.008, 0.024, 6), '#2B2B2B', { y: 0.32 })
      ];
      var g = moved(mergeGeometries(ps), p);
      ps.forEach(function (x) { x.dispose(); });
      return g;
    }
    var parts = [
      part(new B(0.52, 0.046, 0.38), '#55604F', { x: -0.06, y: 0.023, z: 0.04, ry: 0.22 }),
      part(new B(0.5, 0.036, 0.36), '#F4EEE4', { x: -0.045, y: 0.024, z: 0.045, ry: 0.22 }),
      part(new B(0.014, 0.05, 0.385), '#2B1E17', { x: 0.12, y: 0.024, z: -0.002, ry: 0.22 }),
      pencil('#33427A', { x: 0.02, y: 0.075, z: -0.02, rz: -Math.PI / 2, ry: 0.55 }),
      pencil('#A85A43', { x: 0.06, y: 0.075, z: 0.08, rz: -Math.PI / 2, ry: 0.4 }),
      pencil('#D8B57A', { x: 0.1, y: 0.075, z: 0.18, rz: -Math.PI / 2, ry: 0.25 })
    ];
    var g = mergeGeometries(parts);
    parts.forEach(function (x) { x.dispose(); });
    return g;
  }

  // 2 · Жизненные события: домик и ключ
  function itemEvents() {
    var roof = new THREE.Shape();
    roof.moveTo(-0.21, 0); roof.lineTo(0.21, 0); roof.lineTo(0, 0.17); roof.closePath();
    var roofGeo = new THREE.ExtrudeGeometry(roof, { depth: 0.34, bevelEnabled: false });
    roofGeo.translate(0, 0, -0.17);
    var house = [
      part(new B(0.34, 0.26, 0.3), '#EDE3D6', { y: 0.13 }),
      part(roofGeo, '#A85A43', { y: 0.26 }),
      part(new B(0.08, 0.13, 0.012), '#5A3A40', { y: 0.065, z: 0.152 }),
      part(new B(0.07, 0.07, 0.012), '#E9C887', { x: 0.095, y: 0.16, z: 0.152 }),
      part(new B(0.05, 0.1, 0.05), '#7A4A3C', { x: 0.1, y: 0.36, z: -0.05 })
    ];
    var h = moved(mergeGeometries(house), { x: -0.12, z: -0.06, ry: 0.42 });
    house.forEach(function (x) { x.dispose(); });
    var ring = new THREE.TorusGeometry(0.05, 0.014, 8, 22);
    ring.rotateX(Math.PI / 2);
    var key = [
      part(ring, '#C9A46A'),
      part(new B(0.17, 0.02, 0.024), '#C9A46A', { x: 0.13 }),
      part(new B(0.022, 0.02, 0.045), '#C9A46A', { x: 0.19, z: 0.03 }),
      part(new B(0.022, 0.02, 0.03), '#C9A46A', { x: 0.15, z: 0.024 })
    ];
    var k = moved(mergeGeometries(key), { x: 0.2, y: 0.012, z: 0.17, ry: -0.5 });
    key.forEach(function (x) { x.dispose(); });
    var g = mergeGeometries([h, k]);
    h.dispose(); k.dispose();
    return g;
  }

  // 3 · Местные мастера: керамическая кружка, свеча в баночке, мыло
  function itemLocal() {
    var prof = [[0, 0], [0.1, 0], [0.114, 0.016], [0.12, 0.2], [0.108, 0.2], [0.104, 0.026], [0, 0.026]]
      .map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    var cup = new THREE.LatheGeometry(prof, 30);
    var handle = new THREE.TorusGeometry(0.055, 0.016, 8, 16, Math.PI);
    handle.rotateZ(-Math.PI / 2);
    var parts = [
      part(cup, '#E9E1D3', { x: -0.17, z: -0.08 }),
      part(handle, '#E9E1D3', { x: -0.05, y: 0.105, z: -0.08 }),
      part(new C(0.085, 0.085, 0.17, 26), '#B9853F', { x: 0.2, y: 0.085, z: 0.1 }),
      part(new C(0.089, 0.089, 0.026, 26), '#6B4E36', { x: 0.2, y: 0.183, z: 0.1 }),
      part(new B(0.18, 0.06, 0.12), '#8D9A84', { x: 0.1, y: 0.03, z: -0.2, ry: 0.35 })
    ];
    var g = mergeGeometries(parts);
    parts.forEach(function (x) { x.dispose(); });
    return g;
  }

  [itemStory, itemHobby, itemEvents, itemLocal].forEach(function (make, i) {
    var mesh = new THREE.Mesh(moved(make(), { s: 1.3 }), i === 3 ? glossMat : propMat);
    mesh.position.set(SLOTS[i].x, SLOT_Y, SLOTS[i].z);
    interior.add(mesh);
    slotItems.push(mesh);
  });

  var cardTex = textTexture(512, 330, drawCard);
  var card = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.61),
    new THREE.MeshStandardMaterial({ map: cardTex, roughness: 0.85, side: THREE.DoubleSide, emissive: 0x000000 })
  );
  card.rotation.x = -0.22;
  card.position.set(0, G.H - 0.42, 0.18);
  card.visible = false;
  gift.add(card);

  var glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTexture('rgba(255,226,170,1)', 'rgba(255,214,150,0)'),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0
  }));
  glowSprite.position.y = G.H + 0.35;
  gift.add(glowSprite);

  // Тёплый свет изнутри — без PointLight (он дорогой для каждого пикселя):
  // атлас и открытка просто «светятся» через emissive
  var GLOW_COLOR = new THREE.Color(0xffc98a);

  /* ------------------------------------------------------------------------
     Крышка: вращается вокруг заднего края (lidPivot)
     ------------------------------------------------------------------------ */
  var lidPivot = new THREE.Group();
  lidPivot.position.set(0, LID_Y, -G.LD / 2);
  gift.add(lidPivot);

  // Корпус крышки, верх со швами, табличка, лента с бантом (boxkit.js → buildLid)
  var lidParts = K.buildLid();
  var lid = lidParts.group;
  var lidMesh = lidParts.mesh;
  var lidRibbon = lidParts.ribbon;
  lid.position.z = G.LD / 2;
  lidPivot.add(lid);

  // Сиреневая обивка крышки изнутри (видна, когда крышка открыта)
  var lidLining = new THREE.Mesh(new THREE.PlaneGeometry(G.LW - 0.12, G.LD - 0.12), liningMat);
  lidLining.rotation.x = Math.PI / 2;
  lidLining.position.y = -0.002;
  lid.add(lidLining);

  // Габариты коробки в покое (для невидимой зоны наведения на странице)
  gift.updateMatrixWorld(true);
  var restBox = new THREE.Box3().setFromObject(base).union(new THREE.Box3().setFromObject(lidMesh)).union(new THREE.Box3().setFromObject(lidRibbon));

  /* ------------------------------------------------------------------------
     Мягкая тень под коробкой (вместо теневых карт — почти бесплатно)
     ------------------------------------------------------------------------ */
  var GROUND_Y = gift.position.y - 0.38;
  var blob = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 3.6),
    new THREE.MeshBasicMaterial({
      map: radialTexture('rgba(40,26,18,0.6)', 'rgba(40,26,18,0)'),
      transparent: true,
      depthWrite: false
    })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = GROUND_Y;
  stage.add(blob);

  /* ------------------------------------------------------------------------
     Золотая пыль в свете (один вызов отрисовки)
     ------------------------------------------------------------------------ */
  var dust = null, dustData = [];
  if (Q.dust) {
    var dustPos = new Float32Array(Q.dust * 3);
    var dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      size: 0.055,
      map: radialTexture('rgba(255,240,210,1)', 'rgba(255,230,190,0)'),
      transparent: true,
      depthWrite: false,
      opacity: 0.8,
      sizeAttenuation: true
    }));
    dust.frustumCulled = false;
    for (var di = 0; di < Q.dust; di++) {
      dustData.push({
        x: (rand() - 0.5) * 5.5, y: -1.2 + rand() * 3.8, z: -1.6 + rand() * 3.2,
        speed: 0.05 + rand() * 0.12, phase: rand() * Math.PI * 2, sway: 0.1 + rand() * 0.2
      });
    }
    stage.add(dust);
  }

  /* ------------------------------------------------------------------------
     Взаимодействие: курсор, гироскоп, тап. Наведение/клик по коробке
     приходят из ui.js через невидимую ссылку [data-box-hit] поверх коробки.
     ------------------------------------------------------------------------ */
  var pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  var hover = 0, hoverTarget = 0;
  var springX = { p: 0, v: 0 }, springY = { p: 0, v: 0 }, springH = { p: 0, v: 0 };
  var springHl = SLOTS.map(function () { return { p: 0, v: 0 }; });
  var highlighted = -1;
  var spinVel = 0, spinExtra = 0;
  var unboxed = false, diving = false;
  var tapTimer = 0;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  window.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse') return;
    pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.ty = -((e.clientY / window.innerHeight) * 2 - 1);
  }, { passive: true });

  // Тап на телефоне: коробка наклоняется к точке касания и возвращается
  window.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse') return;
    requestGyro();
    if (gyroOn) return;
    pointer.tx = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
    pointer.ty = clamp(-((e.clientY / window.innerHeight) * 2 - 1), -1, 1);
    clearTimeout(tapTimer);
    tapTimer = setTimeout(function () { pointer.tx = 0; pointer.ty = 0; }, 1400);
  }, { passive: true });

  // Гироскоп (на iOS разрешение запрашивается по первому касанию)
  var gyroOn = false, gyroAsked = false;
  function onOrient(e) {
    if (e.gamma == null || e.beta == null) return;
    gyroOn = true;
    pointer.tx = clamp(e.gamma / 25, -1, 1);
    pointer.ty = clamp(-(e.beta - 50) / 25, -1, 1);
  }
  function requestGyro() {
    if (gyroAsked || !window.DeviceOrientationEvent) return;
    gyroAsked = true;
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then(function (s) {
        if (s === 'granted') window.addEventListener('deviceorientation', onOrient);
      }).catch(noop);
    }
  }
  if (isMobile && window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission !== 'function') {
    window.addEventListener('deviceorientation', onOrient);
  }

  /* ------------------------------------------------------------------------
     Раскладка под экран
     ------------------------------------------------------------------------ */
  var view = { w: 1, h: 1, baseX: 0, baseY: 0, baseS: 1 };
  // Область экрана, где реально рисуется 3D (в CSS-пикселях).
  // Камера смотрит на весь экран, но холст покрывает только эту часть
  // (camera.setViewOffset) — пикселей на каждый кадр в ~2 раза меньше.
  var region = { x: 0, y: 0, w: 1, h: 1 };
  var hitEl = document.querySelector('[data-box-hit]');
  var slotEls = Array.prototype.slice.call(document.querySelectorAll('[data-slot]'));
  var hitFrame = 0;
  var hitSize = { w: 0, h: 0 };
  var slotSize = slotEls.map(function () { return { w: 0, h: 0 }; });

  function resize() {
    var w = window.innerWidth, h = window.innerHeight;
    if (w / h < 0.9) {
      region.x = 0; region.y = 0; region.w = w; region.h = Math.ceil(h * 0.64);   // телефон: верх экрана
    } else {
      region.x = Math.floor(w * 0.4); region.y = 0; region.w = w - region.x; region.h = h; // справа
    }
    canvas.style.left = region.x + 'px';
    canvas.style.top = region.y + 'px';
    canvas.style.width = region.w + 'px';
    canvas.style.height = region.h + 'px';
    renderer.setSize(region.w, region.h, false);
    camera.setViewOffset(w, h, region.x, region.y, region.w, region.h); // ставит aspect = w / h
    camera.updateProjectionMatrix();

    var dist = CAM.length();
    view.h = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist;
    view.w = view.h * camera.aspect;

    if (camera.aspect < 0.9) {
      // Портрет (телефон): коробка сверху по центру, текст под ней
      view.baseX = 0;
      view.baseY = view.h * 0.2;
      view.baseS = Math.min(0.95, (view.w * 0.84) / 3.1, view.h / 6.4);
    } else {
      // Ландшафт: коробка справа
      view.baseX = view.w * 0.245;
      view.baseY = 0;
      view.baseS = Math.min(1.3, (view.w * 0.36) / 3.1, (view.h * 0.5) / 1.7);
    }
    hitFrame = 0;
    if (!running) { update(0); render(); }
  }

  /* ------------------------------------------------------------------------
     Невидимые ссылки над 3D: [data-box-hit] над коробкой, [data-slot] над отделениями
     ------------------------------------------------------------------------ */
  var corner = new THREE.Vector3();
  var rect = { x0: 0, y0: 0, x1: 0, y1: 0 };

  function resetRect() { rect.x0 = rect.y0 = Infinity; rect.x1 = rect.y1 = -Infinity; }
  function addPoint(m) {
    corner.applyMatrix4(m).project(camera);
    var sx = toScreenX(corner.x), sy = toScreenY(corner.y);
    if (sx < rect.x0) rect.x0 = sx;
    if (sx > rect.x1) rect.x1 = sx;
    if (sy < rect.y0) rect.y0 = sy;
    if (sy > rect.y1) rect.y1 = sy;
  }
  // Сдвиг — через transform (без пересчёта раскладки страницы); размер — только если изменился
  function placeEl(el, size, pad) {
    var bw = Math.round(rect.x1 - rect.x0 + pad * 2), bh = Math.round(rect.y1 - rect.y0 + pad * 2);
    el.style.transform = 'translate3d(' + (rect.x0 - pad).toFixed(1) + 'px,' + (rect.y0 - pad).toFixed(1) + 'px,0)';
    if (Math.abs(bw - size.w) > 2 || Math.abs(bh - size.h) > 2) {
      size.w = bw; size.h = bh;
      el.style.width = bw + 'px';
      el.style.height = bh + 'px';
    }
  }

  function positionHit() {
    if (!hitEl) return;
    var b = restBox;
    giftSpin.updateMatrixWorld(true);
    resetRect();
    for (var i = 0; i < 8; i++) {
      corner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z);
      addPoint(giftSpin.matrixWorld);
    }
    placeEl(hitEl, hitSize, (rect.x1 - rect.x0) * 0.04);
  }

  function positionSlots() {
    if (!slotEls.length) return;
    gift.updateWorldMatrix(true, false);
    slotEls.forEach(function (el, k) {
      var s = SLOTS[k];
      if (!s) return;
      resetRect();
      for (var i = 0; i < 8; i++) {
        corner.set(s.x + (i & 1 ? 0.5 : -0.5) * s.w, i & 2 ? SLOT_Y + 0.4 : CUSHION_Y, s.z + (i & 4 ? 0.5 : -0.5) * s.d);
        addPoint(gift.matrixWorld);
      }
      placeEl(el, slotSize[k], -4);
    });
  }

  // Из координат камеры (−1…1 внутри области холста) — в пиксели окна
  function toScreenX(ndcX) { return region.x + (ndcX + 1) / 2 * region.w; }
  function toScreenY(ndcY) { return region.y + (1 - ndcY) / 2 * region.h; }

  /* ------------------------------------------------------------------------
     Цикл анимации
     ------------------------------------------------------------------------ */
  var clock = new THREE.Clock();
  var time = 0;
  var running = false;
  var active = true;
  var rafId = 0;
  var smooth = {};
  for (var k in params) smooth[k] = params[k];
  var tmpColor = new THREE.Color();
  var boxTop = new THREE.Vector3();
  var zoomLocal = new THREE.Vector3(0, G.H + 0.2, 0);   // куда «влетает» камера
  var camTarget = new THREE.Vector3();
  var lookTarget = new THREE.Vector3();

  /* Контроль FPS. Если кадров стабильно меньше 50, ступенчато упрощаем:
     плотность пикселей ↓ → выключить пыль → рисовать 3D через кадр → ещё ниже плотность.
     Замер начинается через 2.5 с после открытия страницы (загрузка не считается). */
  var perf = { frames: 0, acc: 0, bad: 0, level: 0, armed: false, dpr: Q.dpr, half: false };
  var frameNo = 0;

  function degrade() {
    perf.level++;
    if (perf.dpr > 1.01) {
      perf.dpr = Math.max(1, perf.dpr - 0.25);
      renderer.setPixelRatio(perf.dpr);
    } else if (dust && dust.visible) {
      dust.visible = false;
    } else if (!perf.half) {
      perf.half = true;
    } else if (perf.dpr > 0.8) {
      perf.dpr = 0.8;
      renderer.setPixelRatio(perf.dpr);
    } else {
      perf.level--; // упрощать больше нечего
    }
  }

  function armPerf() { setTimeout(function () { perf.armed = true; perf.frames = 0; perf.acc = 0; }, 2500); }
  if (window.DARGO_READY) armPerf(); else window.addEventListener('dargo:ready', armPerf, { once: true });

  function tick() {
    rafId = requestAnimationFrame(tick);
    var raw = clock.getDelta();
    var dt = Math.min(raw, 1 / 20);
    time += dt;
    frameNo++;
    var busy = update(dt);
    // В покое (ничего не крутится и не листается) рисуем через кадр: 30 к/с
    // для медленного парения незаметно, а видеокарта греется вдвое меньше.
    if ((busy && !perf.half) || (frameNo & 1) === 0) render();

    if (perf.armed && !high && !diving) {
      perf.frames++; perf.acc += raw;
      if (perf.acc >= 1) {
        if (perf.frames / perf.acc < 50) {
          if (++perf.bad >= 2) { degrade(); perf.bad = 0; }
        } else {
          perf.bad = 0;
        }
        perf.frames = 0; perf.acc = 0;
      }
    }
  }

  function mixPalette(pal, m, out) {
    var n = pal.length - 1;
    m = clamp(m, 0, n);
    var i0 = Math.floor(m), i1 = Math.min(n, i0 + 1);
    return out.copy(pal[i0]).lerp(pal[i1], m - i0);
  }

  // Пружина с затуханием: значение догоняет цель со скоростью, чуть
  // «перелетает» и мягко оседает. Несколько эффектов на пружинах (наклон,
  // крышка, блик, свечение) складываются в одно плавное, «жидкое» движение.
  function spring(o, target, stiff, damp, dt) {
    o.v += ((target - o.p) * stiff - o.v * damp) * dt;
    o.p += o.v * dt;
  }

  function update(dt) {
    var kParam = 1 - Math.exp(-dt * 7);
    var motion = reduced ? 0.2 : 1;

    // Шаг пружин дробим, чтобы при редких кадрах (30 к/с) они не «разносило»
    var steps = dt > 0.02 ? 2 : 1, h = dt / steps, i;
    for (var st = 0; st < steps; st++) {
      spring(springX, pointer.tx, 26, 8.5, h);
      spring(springY, pointer.ty, 26, 8.5, h);
      spring(springH, hoverTarget, 38, 9, h);
      for (i = 0; i < springHl.length; i++) spring(springHl[i], i === highlighted ? 1 : 0, 60, 11, h);
    }
    pointer.x = springX.p;
    pointer.y = springY.p;
    hover = clamp(springH.p, -0.05, 1.1);
    var hoverPos = Math.max(0, hover);

    // Мягко догоняем значения из скролла (scrub уже сглажен — это «довесок» инерции)
    var activity = Math.abs(pointer.tx - pointer.x) + Math.abs(pointer.ty - pointer.y) +
      Math.abs(springX.v) + Math.abs(springY.v) + Math.abs(springH.v) +
      Math.abs(hoverTarget - hover) + Math.abs(spinVel) * 0.2 + params.zoom;
    for (i = 0; i < springHl.length; i++) activity += Math.abs(springHl[i].v) * 0.3;
    for (var key in params) {
      activity += Math.abs(params[key] - smooth[key]);
      smooth[key] += (params[key] - smooth[key]) * kParam;
    }
    var S = smooth;
    var intro = params.intro;
    var z = params.zoom;           // без сглаживания: им управляет gsap
    var u = params.unbox;          // и распаковкой тоже
    var calm = 1 - z;              // во время «влёта» гасим покачивания

    // Фазы распаковки: крышка → стенки (перед, бока, зад) → предметы
    var uLid = smooth01(0, 0.5, u);
    var uFront = smooth01(0.28, 0.72, u), uSide = smooth01(0.36, 0.8, u), uBack = smooth01(0.44, 0.88, u);
    var uPose = smooth01(0.08, 0.85, u);
    var uItems = smooth01(0.6, 1, u);
    var follow = 1 - uPose * 0.65;   // в раскрытом виде коробка меньше «гуляет» за курсором

    // Раскладка
    stage.position.set(view.baseX, view.baseY, 0);
    stage.scale.setScalar(view.baseS * S.scale * (1 + hover * 0.035) * (1 - uPose * 0.24));

    // Появление: коробка поднимается и разворачивается
    giftSpin.scale.setScalar(0.55 + intro * 0.45);
    giftSpin.visible = intro > 0.01;

    // Парение, подъём, наклон за курсором; при распаковке — наклон к зрителю
    giftFloat.position.y = Math.sin(time * 0.9) * 0.07 * motion * calm * (1 - uPose * 0.6) +
      S.lift * 1.1 + hover * 0.06 - (1 - intro) * 0.9 - uPose * 0.12;
    // (+0.13 — крышка чуть повёрнута к зрителю: видно швы и табличку)
    giftFloat.rotation.x = (0.13 - pointer.y * 0.16 * follow + S.tiltX) * calm + Math.sin(time * 0.7) * 0.02 * motion + uPose * 0.42;
    giftFloat.rotation.z = -pointer.x * 0.06 * calm * follow + Math.sin(time * 0.5) * 0.02 * motion;

    // Вращение: ракурс 3/4 + курсор + скролл + инерция; при «влёте» — лицом к камере
    spinVel *= Math.exp(-dt * 2.4);
    spinExtra += spinVel * dt;
    var yaw = -0.5 + pointer.x * 0.35 + S.heroSpin + S.spin + spinExtra +
      (1 - intro) * -1.4 + Math.sin(time * 0.3) * 0.06 * motion + hover * 0.22;
    yaw += (-0.16 + pointer.x * 0.1 - yaw) * uPose;
    giftSpin.rotation.y = yaw * calm - 0.12 * z;

    // Крышка: наведение приподнимает её, скролл открывает, распаковка уносит вверх
    var open = S.lidOpen;
    lidPivot.rotation.x = -(open * 1.75 + hover * 0.14 * (1 - open)) - uLid * 0.8;
    lidPivot.position.set(0, LID_Y + open * 0.22 + hover * 0.05 + uLid * uLid * 4.6, -G.LD / 2 - uLid * 1.3);
    lid.visible = uLid < 0.995;
    lidShade.material.opacity = 0.55 * (1 - Math.min(1, open * 3)) * (1 - uLid) * (1 - hoverPos * 0.4);
    lidShade.visible = lidShade.material.opacity > 0.01;

    // Стенки раскладываются (с лёгким «пружинным» доводом)
    var fold = [uFront, uSide, uBack, uSide];
    for (i = 0; i < 4; i++) {
      var f = fold[i];
      walls[i].rotation.x = G.FOLD * (f + Math.sin(f * Math.PI) * 0.06);
    }

    // Начинку рисуем, только когда её видно
    var inside = open > 0.005 || hover > 0.02 || u > 0.001;
    interior.visible = inside;
    lidLining.visible = open > 0.005 || hover > 0.02;
    for (i = 0; i < 4; i++) linings[i].visible = inside;

    // Предметы чуть приподнимаются; подсвеченный — выше и поворачивается
    for (i = 0; i < slotItems.length; i++) {
      var hl = Math.max(0, springHl[i].p);
      var it = slotItems[i];
      it.position.y = SLOT_Y + uItems * 0.04 + hl * 0.16 + Math.sin(time * 1.3 + i * 1.7) * 0.012 * uItems * motion;
      it.rotation.y = springHl[i].p * 0.35;
      it.scale.setScalar(1 + hl * 0.08);
    }

    // Открытка поднимается только при открытой крышке
    var cardV = Math.min(S.card, open * 1.4);
    card.visible = cardV > 0.01;
    card.position.y = G.H - 0.42 + cardV * 0.82;

    // Свет изнутри
    var glow = Math.max(S.glow, hover * 0.42 * (1 - u), uItems * 0.5);
    glowSprite.visible = glow > 0.01;
    glowSprite.material.opacity = Math.min(1, glow) * 0.7 * (1 - uPose * 0.5);
    glowSprite.scale.setScalar(2.4 + glow * 1.3);
    var em = Math.min(1, glow);
    satinMat.emissive.copy(GLOW_COLOR).multiplyScalar(em * 0.08);
    card.material.emissive.copy(GLOW_COLOR).multiplyScalar(em * 0.18);

    // Блик за курсором: при наведении ярче — матовая бумага чуть «оживает»,
    // атлас ленты и золото переливаются
    sheen.position.set(pointer.x * 7, 2.5 - pointer.y * 4, 7);
    sheen.intensity = 0.24 + hoverPos * 0.3 + Math.min(0.15, Math.abs(springX.v) * 0.03);
    ribbonMat.envMapIntensity = 0.55 + hoverPos * 0.2;
    boxMat.roughness = 0.7 - hoverPos * 0.06;

    // Цвета коробки и ленты по палитрам
    mixPalette(boxPalette, S.boxMix, tmpColor);
    boxMat.color.copy(tmpColor);
    lidTopMat.color.copy(tmpColor);
    mixPalette(ribbonPalette, S.ribbonMix, ribbonMat.color);
    ribbonMat.sheenColor.copy(ribbonMat.color).lerp(WHITE, 0.3);

    // Тень реагирует на высоту коробки и на раскрытые стенки
    var height = giftFloat.position.y;
    var bs = (1 + Math.max(0, height) * 0.35) * (1 + uPose * 0.45);
    blob.scale.set(bs, bs, 1);
    blob.material.opacity = clamp(0.9 - height * 0.5, 0.15, 1) * intro * calm;

    // Пыль медленно поднимается в тёплом свете
    if (dust && dust.visible) {
      var pa = dust.geometry.attributes.position.array;
      var boost = 1 + hover * 1.5 + glow * 2;
      for (i = 0; i < dustData.length; i++) {
        var d = dustData[i];
        d.y += d.speed * dt * boost * motion;
        if (d.y > 2.8) { d.y = -1.2; d.x = (rand() - 0.5) * 5.5; }
        pa[i * 3] = d.x + Math.sin(time * 0.6 + d.phase) * d.sway;
        pa[i * 3 + 1] = d.y;
        pa[i * 3 + 2] = d.z;
      }
      dust.geometry.attributes.position.needsUpdate = true;
      dust.material.opacity = 0.55 + Math.min(1, glow) * 0.35;
    }

    // Камера: при переходе «влетает» сверху в коробку или в выбранное отделение
    if (z > 0.0001) {
      gift.updateWorldMatrix(true, false);
      boxTop.copy(zoomLocal);
      gift.localToWorld(boxTop);
      camTarget.set(boxTop.x, boxTop.y + 1.6 * stage.scale.x, boxTop.z + 1.1 * stage.scale.x);
      camera.position.lerpVectors(CAM, camTarget, z);
      lookTarget.lerpVectors(LOOK, boxTop, Math.min(1, z * 1.4));
      camera.lookAt(lookTarget);
    } else if (camera.position.distanceToSquared(CAM) > 1e-8) {
      camera.position.copy(CAM);
      camera.lookAt(LOOK);
    }

    // Невидимые ссылки — раз в несколько кадров (дёшево: по 8 точек)
    if (hitFrame++ % 4 === 0) {
      if (hitEl && u < 0.01) positionHit();
      if (u > 0.5) positionSlots();
    }

    return activity > 0.002;
  }

  function render() { renderer.render(scene, camera); }

  function start() {
    if (running || document.hidden || !active) return;
    running = true;
    clock.getDelta();
    rafId = requestAnimationFrame(tick);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(rafId);
  }

  // Пауза при скрытой вкладке
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop(); else start();
  });

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 80);
  });

  /* ------------------------------------------------------------------------
     Публичный API
     ------------------------------------------------------------------------ */
  var lastStep = -1;
  api.setStep = function (i, dir) {
    if (i === lastStep) return;
    var prev = lastStep;
    lastStep = i;
    if (prev !== -1 && !reduced) spinVel += (dir > 0 ? 1 : -1) * 1.1; // лёгкий «толчок» при смене шага
  };

  api.setHover = function (v) { if (!unboxed && !diving) hoverTarget = v ? 1 : 0; };

  // Распаковать (true) или собрать обратно (false). Возвращает длительность в секундах.
  api.unbox = function (on) {
    on = on !== false;
    if (on === unboxed || diving) return 0;
    unboxed = on;
    hoverTarget = 0;
    highlighted = -1;
    hitFrame = 0;
    if (!window.gsap || reduced) { params.unbox = on ? 1 : 0; start(); return 0; }
    var dur = on ? 2.3 : 1.7;
    gsap.to(params, { unbox: on ? 1 : 0, duration: dur, ease: 'power1.inOut', overwrite: 'auto' });
    return dur;
  };
  api.isUnboxed = function () { return unboxed; };

  api.highlight = function (i) { highlighted = (i == null) ? -1 : i; };

  // Камера «ныряет» в отделение i. Возвращает задержку (с) до начала шторки.
  api.dive = function (i) {
    if (diving || !SLOTS[i]) return 0;
    diving = true;
    highlighted = i;
    zoomLocal.set(SLOTS[i].x, SLOT_Y, SLOTS[i].z);
    if (!window.gsap || reduced) return 0;
    gsap.to(params, { glow: 1.4, duration: 0.6, ease: 'power2.out', overwrite: 'auto' });
    gsap.to(params, { zoom: 1, duration: 1.4, ease: 'power3.in', delay: 0.05 });
    return 0.25;
  };

  function project(local) {
    gift.updateWorldMatrix(true, false);
    var p = local.clone();
    gift.localToWorld(p);
    p.project(camera);
    return { x: toScreenX(p.x), y: toScreenY(p.y) };
  }
  api.slotPoint = function (i) {
    var s = SLOTS[i];
    return s ? project(new THREE.Vector3(s.x, SLOT_Y + 0.1, s.z)) : null;
  };
  // Центр коробки на экране
  api.screenPoint = function () { return project(new THREE.Vector3(0, G.H, 0)); };

  // Сброс (например, вернулись на страницу кнопкой «Назад»)
  api.reset = function () {
    diving = false;
    unboxed = false;
    highlighted = -1;
    hoverTarget = 0;
    zoomLocal.set(0, G.H + 0.2, 0);
    if (window.gsap) gsap.killTweensOf(params);
    params.zoom = 0; params.lidOpen = 0; params.glow = 0; params.intro = 1; params.unbox = 0;
    for (var k in params) smooth[k] = params[k];
    start();
  };

  api.setActive = function (v) {
    active = !!v;
    canvas.classList.toggle('is-paused', !active);
    if (active) start(); else stop();
  };
  api.refresh = resize;
  // Для счётчика ?fps: что и как сейчас рисуется
  api.info = function () {
    return {
      gpu: gpu,
      width: Math.round(region.w * perf.dpr),
      height: Math.round(region.h * perf.dpr),
      dpr: perf.dpr,
      aa: Q.aa,
      level: perf.level,
      half: perf.half,
      running: running
    };
  };
  api.ready = true;

  /* ------------------------------------------------------------------------
     Старт: компилируем шейдеры, рисуем первый кадр, ждём конца прелоадера
     ------------------------------------------------------------------------ */
  resize();
  warmUp();
  start();

  // Прогрев: один кадр со ВСЕМИ объектами видимыми. Видеокарта заранее собирает
  // шейдеры и загружает текстуры — иначе это случилось бы в момент появления
  // коробки, наведения или распаковки (короткие «замирания»).
  // Экран в это время закрыт прелоадером или шторкой.
  function warmUp() {
    var objs = [giftSpin, interior, card, glowSprite, lidLining].concat(linings);
    var was = objs.map(function (o) { return o.visible; });
    objs.forEach(function (o) { o.visible = true; });
    var op = glowSprite.material.opacity;
    glowSprite.material.opacity = 0.001;
    renderer.compile(scene, camera);
    render();
    objs.forEach(function (o, i) { o.visible = was[i]; });
    glowSprite.material.opacity = op;
    render();
  }

  function playIntro() {
    if (window.gsap && !reduced) {
      gsap.to(params, { intro: 1, duration: 2, ease: 'power3.out', delay: 0.1 });
    } else {
      params.intro = 1;
    }
  }
  if (window.DARGO_READY) playIntro();
  else window.addEventListener('dargo:ready', playIntro, { once: true });

  // Текстуры с текстом перерисовываем, когда загрузятся шрифты
  if (document.fonts && document.fonts.load) {
    Promise.all([
      document.fonts.load('600 120px Unbounded', SC.foilText || 'ДАРГО'),
      document.fonts.load('500 40px Onest', SC.foilSubtext || 'ПОДАРКИ')
    ]).then(function () {
      K.refreshText();
      redraw(cardTex, drawCard);
    }).catch(noop);
  }

  /* ------------------------------------------------------------------------
     Процедурные текстуры
     ------------------------------------------------------------------------ */

  // (бумага, крышка, табличка, тиснение, градиенты, «студия» — в boxkit.js)

  // Открытка: кремовая бумага, золотая рамка, надпись
  function drawCard(g, w, h) {
    g.fillStyle = '#F6EEE2';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#C9A46A';
    g.lineWidth = 4;
    g.strokeRect(22, 22, w - 44, h - 44);
    g.fillStyle = '#3A2A22';
    g.textAlign = 'center';
    g.font = '500 54px Unbounded, Arial, sans-serif';
    g.fillText(SC.cardText || 'Для тебя', w / 2, h / 2 + 10);
    g.fillStyle = '#B5654C';
    g.beginPath();
    var hx = w / 2, hy = h / 2 + 60;
    g.moveTo(hx, hy + 14);
    g.bezierCurveTo(hx - 24, hy - 2, hx - 12, hy - 20, hx, hy - 8);
    g.bezierCurveTo(hx + 12, hy - 20, hx + 24, hy - 2, hx, hy + 14);
    g.fill();
  }

})();
