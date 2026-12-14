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
     подушечками и подробными предметами: письма с сургучом, снимки, ключ,
     лаванда · скетчбук с наброском, палитра, кисти, клубок · домик, ключи,
     растение, ошейник · ваза, кружка, свеча с огоньком, мыло, ложка;
   • золотая пыль в свете (Points, один вызов отрисовки).

   Распаковка (клик по коробке, ui.js → initBox):
   экран темнеет, крышка улетает, стенки раскладываются, коробка выезжает
   в центр и растёт; свет гаснет — коробка едва различима. Наведение на
   отделение — подсветка снизу, как у машины: отделение проявляется,
   приподнимается и «парит» над неоновым дном, по краям открывается
   светящаяся щель, цветной свет ложится на перегородки и раскрытые стенки.
   Над каждым отделением scene.js ставит кнопку [data-slot] — клик открывает
   снизу полку с вещами (ui.js), а коробка поднимается над ней (api.shelf).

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
     .shelf(area, inst) — снизу открылась полка с вещами: коробка встаёт в свободную
                          область над ней (area = {top, bottom} в пикселях окна; null — закрыть)
     .dive(i)           — камера «ныряет» в отделение i (переход на страницу подборки)
     .slotPoint(i)      — центр отделения на экране (откуда раскрывается шторка)
     .screenPoint()     — координаты коробки на экране
     .undive()          — камера «выныривает» из отделения (возврат кнопкой «Назад»)
     .reset()           — сбросить состояние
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
    unbox: 0,      // 0…1 распаковка: крышка улетает, стенки раскладываются
    shelf: 0       // 0…1 снизу открыта полка с вещами: коробка поднимается и уменьшается
  };

  // Вернулись назад на главную, где коробка была распакована (класс ставит
  // скрипт в <head>) — сразу показываем её распакованной, без анимаций
  var startUnboxed = document.documentElement.classList.contains('is-unboxed');
  var backArrival = document.documentElement.classList.contains('is-back');
  if (startUnboxed) params.unbox = 1;
  if (backArrival) params.intro = 1;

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
    top: Q.top, segs: Q.segs,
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
  var hemi = new THREE.HemisphereLight(0xfff2e2, 0x6e5446, 0.72);
  scene.add(hemi);

  var keyLight = new THREE.DirectionalLight(0xfff1e0, 1.1);
  keyLight.position.set(4, 6, 6);
  scene.add(keyLight);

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

  // Матовая бумага, верх крышки, табличка, атлас — общие с примерочной (boxkit.js)
  var boxMat = K.mats.box;
  var lidTopMat = K.mats.lidTop;
  var ribbonMat = K.mats.ribbon;
  // Обивка и перегородки (материалы подушечек и предметов — у каждого отделения
  // свои, см. «Начинка»). Цвета внутри приглушены: верхний свет яркий, иначе
  // обивка «выгорает» до белого
  var LINING = new THREE.Color(SC.lining || '#9F92B3');
  var liningMat = new THREE.MeshStandardMaterial({ color: LINING.clone(), roughness: 0.9, envMapIntensity: 0.4 });
  var TRAY = new THREE.Color(SC.tray || '#BFA57D');
  var trayMat = new THREE.MeshStandardMaterial({ color: TRAY.clone(), roughness: 0.55, metalness: 0.12, envMapIntensity: 0.6 });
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
     Начинка: перегородки, атласные подушечки и предметы в 4 отделениях.
     У каждого отделения СВОИ материалы — так при наведении одно отделение
     проявляется и подсвечивается снизу, а остальные остаются в темноте.
     Предметы отделения склеены максимум в 3 меша (меньше вызовов отрисовки):
     • matte — бумага, дерево, ткань, воск (цвет в вершинах);
     • gloss — керамика, металл, стекло (цвет в вершинах);
     • pic   — картинки: снимки, набросок, этикетка (общий атлас-текстура).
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

  // Атлас картинок 1024×512 (4×2 клетки): 0–2 снимки, 3 набросок цветка, 4 этикетка свечи
  var atlasTex = textTexture(1024, 512, drawAtlas);
  function atlasUV(geo, cell) {
    var uv = geo.attributes.uv, cx = cell % 4, cy = Math.floor(cell / 4);
    // отступ 3 % от края клетки — соседние картинки не «просачиваются» на мип-уровнях
    for (var i = 0; i < uv.count; i++) {
      uv.setXY(i, (cx + 0.03 + uv.getX(i) * 0.94) / 4, 1 - (cy + 0.03 + (1 - uv.getY(i)) * 0.94) / 2);
    }
    return geo;
  }

  // Подсветка снизу: у подушечки светится только кромка по низу —
  // как светодиодная лента под машиной
  var underTex = textTexture(128, 128, drawUnderglow);

  // Материалы отделений (одни и те же шейдеры — лишних переключений нет)
  var SATIN = new THREE.Color(SC.satin || '#D9CCB9');
  var slotMats = [0, 1, 2, 3].map(function () {
    return {
      matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, envMapIntensity: 0.7, emissive: 0x000000 }),
      gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.06, envMapIntensity: 1.25, emissive: 0x000000 }),
      pic: new THREE.MeshStandardMaterial({ map: atlasTex, roughness: 0.6, envMapIntensity: 0.5, emissive: 0x000000 }),
      satin: new THREE.MeshStandardMaterial({ color: SATIN.clone(), roughness: 0.46, metalness: 0.06, envMapIntensity: 0.55, emissive: 0x000000, emissiveMap: underTex })
    };
  });

  // Атласная подушечка: мягкий валик по краям и ямка в центре.
  // Та же формула ставит предметы точно на её поверхность (on)
  function cushionH(nx, nz) {
    var edge = (1 - Math.pow(Math.min(1, Math.abs(nx)), 5)) * (1 - Math.pow(Math.min(1, Math.abs(nz)), 5));
    var r2 = nx * nx + nz * nz;
    return Math.max(0, 0.17 * Math.pow(Math.max(0, edge), 0.3) - 0.075 * Math.exp(-r2 * 3.2));
  }
  // Каждое отделение (подушка + вещи) — своя группа: при наведении она
  // приподнимается целиком, а под ней загорается подсветка
  var slotGroups = SLOTS.map(function (sl) {
    var g = new THREE.Group();
    g.position.set(sl.x, 0, sl.z);
    interior.add(g);
    return g;
  });
  SLOTS.forEach(function (sl, k) {
    var geo = new THREE.PlaneGeometry(sl.w, sl.d, 26, 22);
    geo.rotateX(-Math.PI / 2);
    var pa = geo.attributes.position;
    for (var i = 0; i < pa.count; i++) {
      var nx = pa.getX(i) / (sl.w / 2), nz = pa.getZ(i) / (sl.d / 2);
      var edge = (1 - Math.pow(Math.abs(nx), 5)) * (1 - Math.pow(Math.abs(nz), 5));
      var r = Math.sqrt(nx * nx + nz * nz);
      var folds = 0.016 * Math.sin(Math.atan2(nz, nx) * 7 + r * 5 + k) * Math.min(1, r * 1.6) * edge;
      pa.setY(i, cushionH(nx, nz) + folds);
    }
    geo.computeVertexNormals();
    geo.translate(0, CUSHION_Y, 0);
    slotGroups[k].add(new THREE.Mesh(geo, slotMats[k].satin));
  });

  // Неоновое дно отделения: спрятано под подушечкой. Когда отделение
  // приподнимается и чуть сжимается, по краям открывается светящаяся щель —
  // как подсветка под днищем машины
  var glowFloorTex = textTexture(128, 128, drawGlowFloor);
  var glowFloors = SLOTS.map(function (sl) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(IN_W / 2 - 0.03, IN_D / 2 - 0.03),
      new THREE.MeshBasicMaterial({ color: 0x000000, map: glowFloorTex, toneMapped: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(sl.x, G.BASE + 0.004, sl.z);
    m.visible = false;
    interior.add(m);
    return m;
  });

  // Предметы строятся в своих единицах и ставятся в отделение с масштабом ITEM_S.
  // on(x, z, dy) — высота поверхности подушки под точкой (x, z) отделения
  var ITEM_S = 1.3;
  var HW = SLOTS[0].w / 2, HD = SLOTS[0].d / 2;
  function on(x, z, dy) {
    return (CUSHION_Y + cushionH(x * ITEM_S / HW, z * ITEM_S / HD) - SLOT_Y) / ITEM_S - 0.004 + (dy || 0);
  }

  /* ---------- Конструктор предметов ---------- */
  var B = THREE.BoxGeometry, C = THREE.CylinderGeometry, Sph = THREE.SphereGeometry, Tor = THREE.TorusGeometry;
  function bag() { return { matte: [], gloss: [], pic: [] }; }
  function add(list, geo, hex, p) { list.push(part(geo, hex, p)); }
  function addPic(list, geo, cell, p) { list.push(moved(atlasUV(geo, cell), p || {})); }
  // Составная вещь: детали собираются в своих координатах, потом вещь ставится целиком
  function sub(dst, p, build) {
    var b = bag();
    build(b);
    ['matte', 'gloss', 'pic'].forEach(function (k) { b[k].forEach(function (g) { dst[k].push(moved(g, p)); }); });
  }
  function lathe(prof, segs) {
    return new THREE.LatheGeometry(prof.map(function (q) { return new THREE.Vector2(q[0], q[1]); }), segs || 32);
  }
  // Цвет вершин по формуле (глазурь с неровным краем, кант кружки)
  var _cc = new THREE.Color();
  function colorBy(geo, fn) {
    var pa = geo.attributes.position, arr = new Float32Array(pa.count * 3);
    for (var i = 0; i < pa.count; i++) {
      fn(pa.getX(i), pa.getY(i), pa.getZ(i), _cc);
      arr[i * 3] = _cc.r; arr[i * 3 + 1] = _cc.g; arr[i * 3 + 2] = _cc.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  }
  // Кольцо, лежащее горизонтально
  function flatRing(r, tube, seg) { var g = new Tor(r, tube, 6, seg || 24); g.rotateX(Math.PI / 2); return g; }

  /* 0 · Подарки с историей: связка писем с сургучом, три снимка,
         старинный ключ и веточки лаванды */
  function itemStory() {
    var b = bag();
    // Связка писем, перевязанная бечёвкой, с сургучной печатью
    sub(b, { x: -0.15, y: on(-0.15, 0.17), z: 0.17, ry: 0.22 }, function (s) {
      ['#EFE4D2', '#E4D3B8', '#F5EEE2'].forEach(function (hex, k) {
        add(s.matte, new B(0.5, 0.012, 0.33), hex, { x: (k - 1) * 0.008, y: 0.006 + k * 0.013, ry: (k - 1) * 0.07 });
      });
      var flap = new THREE.Shape();
      flap.moveTo(-0.25, -0.165); flap.lineTo(0.25, -0.165); flap.lineTo(0, 0.05); flap.closePath();
      var fg = new THREE.ExtrudeGeometry(flap, { depth: 0.003, bevelEnabled: false });
      fg.rotateX(Math.PI / 2);
      add(s.matte, fg, '#E3D1B4', { x: 0.008, y: 0.0415, ry: 0.07 });
      add(s.matte, new B(0.53, 0.006, 0.012), '#B08A5A', { y: 0.043, ry: 0.07 });
      add(s.matte, new B(0.012, 0.006, 0.36), '#B08A5A', { y: 0.0435, ry: 0.07 });
      add(s.matte, flatRing(0.024, 0.0035, 16), '#B08A5A', { x: -0.028, y: 0.047, z: -0.006 });
      add(s.matte, flatRing(0.024, 0.0035, 16), '#B08A5A', { x: 0.028, y: 0.047, z: 0.006 });
      add(s.gloss, new C(0.052, 0.056, 0.014, 28), '#8A2C27', { y: 0.05, z: 0.04 });
      add(s.gloss, new C(0.034, 0.034, 0.006, 24), '#A8453A', { y: 0.058, z: 0.04 });
      add(s.gloss, flatRing(0.054, 0.006, 28), '#7A2622', { y: 0.05, z: 0.04 });
    });
    // Три снимка-«полароида» прислонены к дальней стенке, веером
    [[-0.28, 0, 0.24], [0.0, 1, -0.03], [0.27, 2, -0.26]].forEach(function (q, k) {
      sub(b, { x: q[0], y: on(q[0], -0.3, 0.15 + k * 0.012), z: -0.31 + k * 0.025, ry: q[2], rx: 1.12 }, function (s) {
        add(s.matte, new B(0.27, 0.008, 0.32), '#F7F3EC');
        var pic = new THREE.PlaneGeometry(0.23, 0.23);
        pic.rotateX(-Math.PI / 2);
        addPic(s.pic, pic, q[1], { y: 0.0046, z: -0.028 });
      });
    });
    // Старинный латунный ключ с узорной головкой
    sub(b, { x: 0.17, y: on(0.17, 0.3, 0.012), z: 0.3, ry: -0.3 }, function (s) {
      var brass = '#C9A46A';
      add(s.gloss, flatRing(0.04, 0.009, 28), brass, { x: -0.14 });
      [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(function (d) {
        add(s.gloss, new Sph(0.012, 10, 8), brass, { x: -0.14 + d[0] * 0.05, z: d[1] * 0.05 });
      });
      add(s.gloss, new C(0.009, 0.009, 0.22, 10), brass, { rz: Math.PI / 2 });
      var collar = new Tor(0.013, 0.004, 6, 14); collar.rotateY(Math.PI / 2);
      add(s.gloss, collar, '#B8925A', { x: -0.088 });
      add(s.gloss, new B(0.014, 0.012, 0.055), brass, { x: 0.1, z: 0.028 });
      add(s.gloss, new B(0.014, 0.012, 0.035), brass, { x: 0.074, z: 0.018 });
    });
    // Веточки лаванды, перехваченные красной ленточкой
    sub(b, { x: 0.29, y: on(0.29, 0.05, 0.008), z: 0.05, ry: 2.1 }, function (s) {
      [-0.13, 0, 0.12].forEach(function (a, k) {
        var dx = Math.cos(a), dz = -Math.sin(a);
        add(s.matte, new C(0.0035, 0.0035, 0.34, 5), '#7E8B66', { rz: Math.PI / 2, ry: a });
        for (var j = 0; j < 10; j++) {
          var t = 0.06 + j * 0.012, side = (j % 2 ? 1 : -1) * 0.007;
          add(s.matte, new Sph(0.012 - j * 0.0005, 6, 4), j % 2 ? '#8E7BB4' : '#7563A0',
            { x: dx * t - dz * side, y: 0.006 + k * 0.002, z: dz * t + dx * side });
        }
      });
      add(s.gloss, new B(0.02, 0.014, 0.07), '#B3262E', { x: -0.06 });
    });
    return b;
  }

  /* 1 · Новое увлечение: скетчбук с наброском и карандашами,
         акварельная палитра, кисти, клубок со спицами */
  function itemHobby() {
    var b = bag();
    // Скетчбук на спирали; сверху — лист с наброском цветка и два карандаша
    sub(b, { x: -0.16, y: on(-0.16, -0.12), z: -0.12, ry: 0.12 }, function (s) {
      add(s.matte, new B(0.48, 0.036, 0.38), '#F4EEE4', { y: 0.022 });
      add(s.matte, new B(0.5, 0.008, 0.39), '#55604F', { y: 0.004 });
      add(s.matte, new B(0.5, 0.008, 0.39), '#55604F', { y: 0.042 });
      for (var k = 0; k < 10; k++) {
        var ring = new Tor(0.016, 0.0035, 6, 12); ring.rotateY(Math.PI / 2);
        add(s.gloss, ring, '#BFC1C6', { x: -0.225 + k * 0.05, y: 0.023, z: -0.192 });
      }
      add(s.matte, new B(0.012, 0.05, 0.395), '#2B1E17', { x: 0.19, y: 0.023 });
      var sheet = new THREE.PlaneGeometry(0.34, 0.27);
      sheet.rotateX(-Math.PI / 2);
      addPic(s.pic, sheet, 3, { x: -0.02, y: 0.047, z: -0.01, ry: -0.08 });
      pencil(s, '#A85A43', { x: -0.02, y: 0.06, z: 0.11, ry: -0.18 });
      pencil(s, '#D8B57A', { x: 0.03, y: 0.06, z: 0.15, ry: -0.05 });
    });
    function pencil(s, hex, p) {
      sub(s, p, function (q) {
        add(q.matte, new C(0.013, 0.013, 0.28, 6), hex, { rz: Math.PI / 2 });
        add(q.matte, new C(0.003, 0.013, 0.045, 6), '#E6CBA0', { rz: -Math.PI / 2, x: 0.162 });
        add(q.matte, new C(0.0, 0.004, 0.013, 6), '#2B2B2B', { rz: -Math.PI / 2, x: 0.19 });
      });
    }
    // Акварельная палитра: 8 кюветок
    sub(b, { x: -0.2, y: on(-0.2, 0.28), z: 0.28, ry: -0.1 }, function (s) {
      add(s.gloss, new B(0.4, 0.024, 0.17), '#F5F2EC', { y: 0.012 });
      ['#C23B3B', '#E07B39', '#E8C547', '#5E9E5A', '#2F8F8C', '#3557A3', '#7A4FA0', '#7A4A33'].forEach(function (c, k) {
        add(s.gloss, new B(0.07, 0.006, 0.058), c, { x: -0.135 + (k % 4) * 0.09, y: 0.025, z: k < 4 ? -0.038 : 0.038 });
      });
    });
    // Две кисти
    function brush(wood, tip, p) {
      sub(b, p, function (q) {
        add(q.matte, new C(0.007, 0.011, 0.3, 10), wood, { rz: Math.PI / 2 });
        add(q.gloss, new C(0.0115, 0.0115, 0.045, 10), '#CFCFD4', { rz: Math.PI / 2, x: 0.172 });
        add(q.matte, new C(0.011, 0.002, 0.055, 10), tip, { rz: Math.PI / 2, x: 0.222 });
      });
    }
    brush('#A87A4F', '#3557A3', { x: 0.17, y: on(0.17, 0.32, 0.011), z: 0.32, ry: 0.25 });
    brush('#2B2B2B', '#5B3A26', { x: 0.15, y: on(0.15, 0.19, 0.011), z: 0.19, ry: 0.4 });
    // Клубок пряжи и две спицы
    sub(b, { x: 0.29, y: on(0.29, -0.2, 0.085), z: -0.2 }, function (s) {
      add(s.matte, new Sph(0.1, 24, 16), '#B5654C');
      [[0, 0, 0], [1.2, 0.3, 0], [0.4, 1.1, 0.2], [2.0, 0.6, 0.9], [0.9, 2.2, 1.4], [1.6, 1.4, 2.3], [2.6, 0.2, 1.8]].forEach(function (w, k) {
        add(s.matte, new Tor(0.1, 0.006, 6, 44), k % 2 ? '#A0553F' : '#C2735A', { rx: w[0], ry: w[1], rz: w[2] });
      });
      function needle(q) {
        add(q.gloss, new C(0.005, 0.005, 0.36, 8), '#D9B98C');
        add(q.gloss, new Sph(0.013, 10, 8), '#8E3B2E', { y: 0.18 });
      }
      sub(s, { rz: 1.0, ry: 0.5, y: 0.03 }, needle);
      sub(s, { rz: -0.85, ry: -0.35, y: 0.03, x: 0.02 }, needle);
    });
    return b;
  }

  /* 2 · Жизненные события: домик с окнами и трубой, ключи с брелоком,
         растение в горшке, ошейник с жетоном и косточка */
  function itemEvents() {
    var b = bag();
    // Домик (окна «горят» тёплым светом)
    sub(b, { x: -0.17, y: on(-0.17, -0.12), z: -0.12, ry: 0.42, s: 0.82 }, function (s) {
      add(s.matte, new B(0.34, 0.24, 0.28), '#EDE3D6', { y: 0.12 });
      add(s.matte, new B(0.25, 0.022, 0.36), '#A85A43', { x: -0.094, y: 0.3, rz: 0.6 });
      add(s.matte, new B(0.25, 0.022, 0.36), '#9C5440', { x: 0.094, y: 0.3, rz: -0.6 });
      var ridge = new C(0.016, 0.016, 0.37, 10); ridge.rotateX(Math.PI / 2);
      add(s.matte, ridge, '#8E4A36', { y: 0.372 });
      var gable = new THREE.Shape();
      gable.moveTo(-0.17, 0); gable.lineTo(0.17, 0); gable.lineTo(0, 0.12); gable.closePath();
      [0.13, -0.14].forEach(function (z) {
        add(s.matte, new THREE.ExtrudeGeometry(gable, { depth: 0.01, bevelEnabled: false }), '#E4D7C6', { y: 0.24, z: z });
      });
      add(s.matte, new B(0.075, 0.13, 0.012), '#5A3A40', { x: 0.06, y: 0.065, z: 0.142 });
      add(s.gloss, new Sph(0.008, 8, 6), '#D8B57A', { x: 0.085, y: 0.065, z: 0.15 });
      add(s.matte, new B(0.072, 0.072, 0.01), '#FFE0A3', { x: -0.075, y: 0.14, z: 0.142 });
      add(s.matte, new B(0.076, 0.008, 0.014), '#7A5A44', { x: -0.075, y: 0.14, z: 0.146 });
      add(s.matte, new B(0.008, 0.076, 0.014), '#7A5A44', { x: -0.075, y: 0.14, z: 0.146 });
      var round = new C(0.026, 0.026, 0.012, 18); round.rotateX(Math.PI / 2);
      add(s.matte, round, '#FFE0A3', { y: 0.295, z: 0.142 });
      add(s.matte, new B(0.01, 0.072, 0.072), '#FFE0A3', { x: 0.172, y: 0.14 });
      add(s.matte, new B(0.05, 0.12, 0.05), '#8E5A46', { x: 0.09, y: 0.36, z: -0.06 });
      add(s.matte, new B(0.066, 0.016, 0.066), '#6E4535', { x: 0.09, y: 0.425, z: -0.06 });
      add(s.matte, new B(0.1, 0.012, 0.05), '#C9B8A2', { x: 0.06, y: 0.006, z: 0.17 });
    });
    // Ключи от нового дома на кольце, кожаный брелок
    sub(b, { x: -0.2, y: on(-0.2, 0.27, 0.008), z: 0.27, ry: 0.3 }, function (s) {
      add(s.gloss, flatRing(0.04, 0.005, 28), '#D4B26A');
      function key(q, hex) {
        add(q.gloss, new C(0.03, 0.03, 0.008, 20), hex);
        add(q.gloss, new B(0.11, 0.008, 0.022), hex, { x: 0.08 });
        [0.1, 0.116, 0.132].forEach(function (x, k) { add(q.gloss, new B(0.01, 0.008, 0.012), hex, { x: x, z: -0.015 + (k % 2) * 0.004 }); });
      }
      sub(s, { x: 0.07, z: 0.02, ry: -0.15 }, function (q) { key(q, '#C9A46A'); });
      sub(s, { x: 0.05, z: -0.06, ry: -0.85, y: 0.008 }, function (q) { key(q, '#BFC3C8'); });
      add(s.matte, new B(0.07, 0.01, 0.1), '#9A6A45', { x: -0.07, z: 0.06, ry: 0.4 });
      add(s.gloss, new C(0.014, 0.014, 0.004, 14), '#D4B26A', { x: -0.075, y: 0.007, z: 0.07 });
    });
    // Растение в терракотовом горшке
    sub(b, { x: 0.21, y: on(0.21, -0.18), z: -0.18 }, function (s) {
      add(s.matte, lathe([[0, 0], [0.055, 0], [0.06, 0.006], [0.07, 0.1], [0.082, 0.1], [0.082, 0.126], [0.073, 0.126], [0.07, 0.112], [0, 0.112]], 28), '#B5654C');
      add(s.matte, new C(0.069, 0.069, 0.008, 24), '#4A3628', { y: 0.112 });
      [[0, 0.55, 0.22], [1.25, 0.7, 0.26], [2.5, 0.45, 0.2], [3.8, 0.75, 0.25], [5.05, 0.5, 0.23], [0.6, 0.15, 0.2]].forEach(function (L, k) {
        var tilt = L[1], len = L[2];
        sub(s, { y: 0.112, ry: L[0] }, function (q) {
          add(q.matte, new C(0.004, 0.005, len * 0.7, 5), '#5E7F4E', { rx: tilt, y: Math.cos(tilt) * len * 0.35, z: Math.sin(tilt) * len * 0.35 });
          var leaf = new Sph(1, 14, 8); leaf.scale(0.058, 0.007, 0.09);
          add(q.matte, leaf, k % 2 ? '#4E7A55' : '#5E8F63', { rx: 0.35, y: Math.cos(tilt) * len * 0.7 - 0.01, z: Math.sin(tilt) * len * 0.7 + 0.06 });
        });
      });
    });
    // Ошейник с жетоном и косточка — для нового пушистого друга
    sub(b, { x: 0.2, y: on(0.2, 0.24, 0.008), z: 0.24, ry: -0.3 }, function (s) {
      var collar = flatRing(0.085, 0.014, 40); collar.scale(1, 0.55, 1);
      add(s.matte, collar, '#6B4148');
      add(s.gloss, new B(0.03, 0.014, 0.04), '#D4B26A', { x: 0.085 });
      add(s.gloss, flatRing(0.009, 0.0025, 12), '#D4B26A', { x: -0.01, z: 0.094 });
      add(s.gloss, new C(0.024, 0.024, 0.004, 20), '#D4B26A', { x: -0.025, y: 0.002, z: 0.12 });
      sub(s, { x: -0.19, z: -0.05, ry: 0.5 }, function (q) {
        add(q.matte, new C(0.012, 0.012, 0.09, 10), '#EFE6D8', { rz: Math.PI / 2 });
        [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (d) {
          add(q.matte, new Sph(0.018, 10, 8), '#EFE6D8', { x: d[0] * 0.047, z: d[1] * 0.013 });
        });
      });
    });
    return b;
  }

  /* 3 · Местные мастера: ваза с глазурью, кружка с кантом, свеча в янтарной
         банке с этикеткой, мыло ручной работы, деревянная ложка */
  var flameAt = new THREE.Vector3();
  function itemLocal() {
    var b = bag();
    var clay = new THREE.Color('#C8A385'), glaze = new THREE.Color('#3E5F61'), lip = new THREE.Color('#D9CBB5');
    // Ваза: снизу необожжённая глина, выше глазурь с волнистой границей
    sub(b, { x: -0.22, y: on(-0.22, -0.21), z: -0.21 }, function (s) {
      var vase = lathe([[0, 0], [0.06, 0], [0.075, 0.01], [0.095, 0.06], [0.1, 0.1], [0.09, 0.15], [0.06, 0.2], [0.045, 0.24], [0.05, 0.27], [0.056, 0.28], [0.048, 0.284], [0.04, 0.255], [0, 0.255]], 36);
      s.gloss.push(colorBy(vase, function (x, y, z, out) {
        var t = Math.min(1, Math.max(0, (y - 0.045 - 0.018 * Math.sin(Math.atan2(z, x) * 5)) / 0.03));
        out.copy(clay).lerp(glaze, t * t * (3 - 2 * t));
        if (y > 0.275) out.lerp(lip, 0.6);
      }));
    });
    // Кружка с тёмным кантом
    sub(b, { x: -0.2, y: on(-0.2, 0.2), z: 0.2, ry: 0.6 }, function (s) {
      var cream = new THREE.Color('#E9E1D3'), rim = new THREE.Color('#6B4E36'), foot = new THREE.Color('#B89A7E');
      var mug = lathe([[0, 0], [0.085, 0], [0.095, 0.012], [0.1, 0.16], [0.09, 0.16], [0.087, 0.02], [0, 0.02]], 32);
      s.gloss.push(colorBy(mug, function (x, y, z, out) { out.copy(y > 0.148 ? rim : y < 0.01 ? foot : cream); }));
      var handle = new Tor(0.045, 0.013, 8, 16, Math.PI); handle.rotateZ(-Math.PI / 2);
      add(s.gloss, handle, '#E9E1D3', { x: 0.1, y: 0.085 });
    });
    // Свеча в янтарной банке с этикеткой, рядом деревянная крышка
    var cx = 0.2, cz = -0.19, cy = on(cx, cz);
    sub(b, { x: cx, y: cy, z: cz }, function (s) {
      add(s.gloss, new C(0.078, 0.078, 0.15, 32), '#A8742F', { y: 0.075 });
      add(s.gloss, flatRing(0.076, 0.005, 32), '#C08A45', { y: 0.15 });
      add(s.matte, new C(0.07, 0.07, 0.004, 28), '#F1E6D2', { y: 0.142 });
      add(s.matte, new C(0.0022, 0.0022, 0.024, 5), '#2B2B2B', { y: 0.156 });
      addPic(s.pic, new C(0.0795, 0.0795, 0.07, 24, 1, true, -0.75, 1.5), 4, { y: 0.07 });
      add(s.matte, new C(0.082, 0.082, 0.018, 28), '#8A6340', { x: 0.13, y: 0.02, z: 0.09, rz: 0.12 });
    });
    flameAt.set(cx, cy + 0.205, cz);
    // Мыло ручной работы, перевязанное бечёвкой, с сухоцветом
    sub(b, { x: 0.22, y: on(0.22, 0.19), z: 0.19, ry: -0.35 }, function (s) {
      add(s.matte, roundedBlock(0.2, 0.13, 0.045, 0.028, 0.01), '#9BAA8F');
      add(s.matte, roundedBlock(0.18, 0.12, 0.04, 0.026, 0.01), '#E2C2B2', { y: 0.046, ry: 0.12 });
      add(s.matte, new B(0.19, 0.006, 0.01), '#B08A5A', { y: 0.087, ry: 0.12 });
      add(s.matte, new B(0.01, 0.006, 0.125), '#B08A5A', { y: 0.088, ry: 0.12 });
      add(s.matte, new C(0.003, 0.003, 0.09, 5), '#7E8B66', { rz: Math.PI / 2, ry: 0.9, y: 0.093 });
      [[0.03, 0.01], [0.042, -0.006], [0.036, 0.018], [0.05, 0.008]].forEach(function (f) {
        add(s.matte, new Sph(0.01, 6, 4), '#E8D27A', { x: f[0], y: 0.095, z: f[1] - 0.03 });
      });
    });
    // Деревянная ложка
    sub(b, { x: 0.0, y: on(0.0, 0.35, 0.012), z: 0.35, ry: 0.1 }, function (s) {
      add(s.matte, new C(0.008, 0.011, 0.26, 10), '#B8875A', { rz: Math.PI / 2, x: -0.05 });
      var bowl = new Sph(0.045, 16, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); bowl.scale(1, 0.45, 0.7);
      add(s.matte, bowl, '#B8875A', { x: 0.11, y: 0.012 });
    });
    return b;
  }

  // Каждое отделение — своя группа (наведение её приподнимает)
  var slotItems = [];
  [itemStory, itemHobby, itemEvents, itemLocal].forEach(function (make, i) {
    var parts = make(), grp = new THREE.Group();
    ['matte', 'gloss', 'pic'].forEach(function (k) {
      if (!parts[k].length) return;
      var g = mergeGeometries(parts[k]);
      parts[k].forEach(function (x) { x.dispose(); });
      grp.add(new THREE.Mesh(g, slotMats[i][k]));
    });
    grp.position.set(0, SLOT_Y, 0);
    grp.scale.setScalar(ITEM_S);
    slotGroups[i].add(grp);
    slotItems.push(grp);
  });

  // Огонёк свечи: мерцает, в тёмной сцене распаковки заметнее всего
  var flame = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTexture('rgba(255,240,200,1)', 'rgba(255,170,80,0)'),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  flame.position.copy(flameAt);
  flame.scale.set(0.05, 0.09, 1);
  slotItems[3].add(flame);

  /* ------------------------------------------------------------------------
     Подсветка снизу (как у машины) для распаковки. Отделение под курсором:
     • приподнимается, чуть сжимается и «парит» — по краям открывается
       неоновое дно (glowFloors), как свет под днищем машины;
     • нижняя кромка атласной подушечки ловит этот свет (emissiveMap);
     • цветной свет у дна отделения (PointLight) ложится на перегородки
       и на ближнюю раскрытую стенку — световое «пятно» вокруг.
     Цвет у каждого отделения свой: data.js → scene.underglow.
     Свет перетекает между отделениями плавно. Он есть в сцене всегда
     (с яркостью 0): если добавлять его по наведению, видеокарта
     пересобирала бы шейдеры — это заметный рывок.
     ------------------------------------------------------------------------ */
  var UNDERGLOW = (SC.underglow || ['#FF9A66', '#A6E3A0', '#FF8FB6', '#FFC46A']).map(function (c) { return new THREE.Color(c); });
  var underLight = new THREE.PointLight(UNDERGLOW[0].getHex(), 0, 0, 1.3);
  gift.add(underLight);
  var glowAt = new THREE.Vector3(SLOTS[0].x, G.BASE + 0.06, SLOTS[0].z);
  var glowColor = UNDERGLOW[0].clone();
  var hlAll = 0;                       // 0…1 «подсветка включена»
  var _aimGoal = new THREE.Vector3();

  // В тёмной сцене гасим и отражения «студии» (иначе коробка светится сама по себе):
  // запоминаем исходную силу отражений у всех материалов коробки
  var envMats = [];
  gift.traverse(function (o) {
    var list = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    list.forEach(function (m) {
      if (m.envMapIntensity == null || m === ribbonMat || envMats.some(function (e) { return e.m === m; })) return;
      envMats.push({ m: m, base: m.envMapIntensity });
    });
  });
  var envDark = -1;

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
  var _glowTmp = new THREE.Color();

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
  var unboxed = startUnboxed, diving = false;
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
  // base* — коробка в обычном виде; un* — распакованная, в центре тёмной сцены
  var view = { w: 1, h: 1, baseX: 0, baseY: 0, baseS: 1, unX: 0, unY: 0, unS: 1, shX: 0, shY: 0, shS: 1 };
  // Свободная область над полкой с вещами (пиксели окна) — её присылает ui.js
  var shelfArea = null;
  // Размер раскрытой коробки на экране в единицах масштаба: высота с «лепестками»
  // и насколько её видимый центр ниже точки stage (наклон к зрителю)
  var BOX_H = 3.15, BOX_C = 0.54;
  var TILT_UN = 0.62;   // наклон распакованной коробки к зрителю: отделения видно сверху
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
    if (unboxed || params.unbox > 0.001) {
      // Распаковка: коробка выезжает в центр и растёт — холст на весь экран
      region.x = 0; region.y = 0; region.w = w; region.h = h;
    } else if (w / h < 0.9) {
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
      // распакованная: по центру, чуть ниже середины (сверху — текст об отделении)
      view.unX = 0;
      view.unY = -view.h * 0.035;
      // стенки-лепестки могут уйти за края — зато отделения крупнее
      view.unS = Math.min((view.w * 1.2) / 4.1, (view.h * 0.46) / 3.0);
    } else {
      // Ландшафт: коробка справа
      view.baseX = view.w * 0.245;
      view.baseY = 0;
      view.baseS = Math.min(1.3, (view.w * 0.36) / 3.1, (view.h * 0.5) / 1.7);
      // распакованная: в центре экрана, чуть правее (слева вверху — текст об отделении)
      view.unS = Math.min(1.6, (view.w * 0.5) / 4.1, (view.h * 0.62) / 3.0);
      // левая стенка-лепесток не должна наезжать на текст (он занимает ≈ 36 % ширины)
      view.unX = Math.max(view.w * 0.06, -view.w * 0.14 + view.unS * 2.0);
      view.unY = view.h * 0.05;
    }
    layoutShelf();
    hitFrame = 0;
    if (!running) { update(0); render(); }
  }

  // Полка с вещами снизу: коробка уменьшается ровно настолько, чтобы целиком
  // поместиться между шапкой и полкой, и встаёт посередине этой области
  function layoutShelf() {
    view.shX = view.unX; view.shY = view.unY; view.shS = view.unS;
    if (!shelfArea) return;
    var hp = window.innerHeight;
    var wpp = view.h / hp;                                  // мировых единиц в пикселе
    var top = shelfArea.top, bottom = Math.max(top + 60, shelfArea.bottom);
    view.shS = Math.min(view.unS, (bottom - top) * wpp / BOX_H);
    view.shY = (hp / 2 - (top + bottom) / 2) * wpp + view.shS * BOX_C;
  }

  /* ------------------------------------------------------------------------
     Невидимые ссылки над 3D: [data-box-hit] над коробкой, кнопки [data-slot] над отделениями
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
  var shelfPrev = 0;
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
    // Распакованная коробка — главный герой экрана: её рисуем каждый кадр.
    if (((busy || unboxed) && !perf.half) || (frameNo & 1) === 0) render();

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

    // Раскладка: при распаковке коробка плавно выезжает в центр тёмной сцены и растёт
    // (открыта полка с вещами — коробка поднимается над ней и чуть уменьшается)
    var sh = params.shelf;
    var unX = view.unX + (view.shX - view.unX) * sh;
    var unY = view.unY + (view.shY - view.unY) * sh;
    var unS = view.unS + (view.shS - view.unS) * sh;
    if (sh !== shelfPrev) { activity += 1; shelfPrev = sh; hitFrame = 0; }
    stage.position.set(view.baseX + (unX - view.baseX) * uPose, view.baseY + (unY - view.baseY) * uPose, 0);
    stage.scale.setScalar((view.baseS + (unS - view.baseS) * uPose) * S.scale * (1 + hover * 0.035));

    // Появление: коробка поднимается и разворачивается
    giftSpin.scale.setScalar(0.55 + intro * 0.45);
    giftSpin.visible = intro > 0.01;

    // Парение, подъём, наклон за курсором; при распаковке — наклон к зрителю
    giftFloat.position.y = Math.sin(time * 0.9) * 0.07 * motion * calm * (1 - uPose * 0.6) +
      S.lift * 1.1 + hover * 0.06 - (1 - intro) * 0.9 - uPose * 0.12;
    // (+0.13 — крышка чуть повёрнута к зрителю: видно швы и табличку)
    giftFloat.rotation.x = (0.13 - pointer.y * 0.16 * follow + S.tiltX) * calm + Math.sin(time * 0.7) * 0.02 * motion + uPose * TILT_UN;
    giftFloat.rotation.z = -pointer.x * 0.06 * calm * follow + Math.sin(time * 0.5) * 0.02 * motion;

    // Вращение: ракурс 3/4 + курсор + скролл + инерция; при «влёте» — лицом к камере
    spinVel *= Math.exp(-dt * 2.4);
    spinExtra += spinVel * dt;
    var yaw = -0.5 + pointer.x * 0.35 + S.heroSpin + S.spin + spinExtra +
      (1 - intro) * -1.4 + Math.sin(time * 0.3) * 0.06 * motion + hover * 0.22;
    yaw += (-0.05 + pointer.x * 0.08 - yaw) * uPose;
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

    // Тёмная сцена распаковки: свет почти гаснет, от коробки остаются
    // лишь контуры — видно только то, что подсвечено снизу
    var dark = smooth01(0, 0.55, u);
    hemi.intensity = 0.72 - dark * 0.705;
    keyLight.intensity = 1.1 - dark * 1.08;
    rim.intensity = 0.9 - dark * 0.8;
    liningMat.color.copy(LINING).multiplyScalar(1 - dark * 0.86);
    trayMat.color.copy(TRAY).multiplyScalar(1 - dark * 0.45);
    if (Math.abs(dark - envDark) > 0.002) {
      envDark = dark;
      for (i = 0; i < envMats.length; i++) envMats[i].m.envMapIntensity = envMats[i].base * (1 - dark * 0.96);
    }

    // Предметы чуть «дышат»; подсвеченное отделение приподнимается
    var hlGoal = highlighted >= 0 && u > 0.5 ? 1 : 0;
    activity += Math.abs(hlGoal - hlAll);
    hlAll += (hlGoal - hlAll) * (1 - Math.exp(-dt * 6));
    for (i = 0; i < slotItems.length; i++) {
      var hl = clamp(springHl[i].p, 0, 1.2);
      var it = slotItems[i];
      // подсвеченное отделение приподнимается целиком, чуть сжимается
      // (по краям открывается светящаяся щель) и «парит»
      slotGroups[i].position.y = hl * 0.2 + Math.sin(time * 2.2) * 0.012 * hl * motion;
      slotGroups[i].scale.setScalar(1 - hl * 0.065);
      it.position.y = SLOT_Y + uItems * 0.012 + hl * 0.04 + Math.sin(time * 1.3 + i * 1.7) * 0.006 * uItems * motion;
      it.rotation.y = springHl[i].p * 0.06;
      it.scale.setScalar(ITEM_S * (1 + hl * 0.05));
    }

    // Подсветка снизу: свет плавно «перетекает» к отделению под курсором и меняет цвет
    if (highlighted >= 0 && SLOTS[highlighted]) {
      _aimGoal.set(SLOTS[highlighted].x, G.BASE + 0.06, SLOTS[highlighted].z);
      activity += glowAt.distanceTo(_aimGoal);
      var kAim = 1 - Math.exp(-dt * 9);
      glowAt.lerp(_aimGoal, kAim);
      glowColor.lerp(UNDERGLOW[highlighted % UNDERGLOW.length], kAim);
    }
    var glowOn = hlAll * uItems;
    underLight.position.copy(glowAt);
    underLight.color.copy(glowColor);
    underLight.intensity = glowOn * (5 + Math.sin(time * 2.2) * 0.25);
    underLight.distance = 1.05 * stage.scale.x;   // свет у дна отделения, на перегородках и ближней раскрытой стенке

    // Огонёк свечи мерцает
    var fl = 1 + Math.sin(time * 13) * 0.08 + Math.sin(time * 7.3 + 1) * 0.06;
    flame.scale.set(0.05 * (2 - fl), 0.09 * fl, 1);
    flame.material.opacity = 0.4 + dark * 0.55;

    // Открытка поднимается только при открытой крышке
    var cardV = Math.min(S.card, open * 1.4);
    card.visible = cardV > 0.01;
    card.position.y = G.H - 0.42 + cardV * 0.82;

    // Свет изнутри
    var glow = Math.max(S.glow, hover * 0.42 * (1 - u), uItems * 0.5);
    glowSprite.visible = glow > 0.01;
    glowSprite.material.opacity = Math.min(1, glow) * 0.7 * (1 - uPose);
    glowSprite.scale.setScalar(2.4 + glow * 1.3);
    var em = Math.min(1, glow);
    card.material.emissive.copy(GLOW_COLOR).multiplyScalar(em * 0.18);

    // Отделения: в темноте едва различимы; под курсором отделение проявляется
    // (его материалы «ловят» больше света), остальные уходят в тень ещё глубже
    for (i = 0; i < 4; i++) {
      var hk = clamp(springHl[i].p, 0, 1);
      // dim — едва различимо в темноте, 8 — «проявленное» отделение
      var dim = 1 - dark * (0.75 + 0.12 * hlAll * (1 - hk));
      var f = dim + (8 - dim) * hk * dark;
      var gf = glowFloors[i];
      gf.visible = hk * uItems > 0.003;
      gf.material.color.copy(UNDERGLOW[i % UNDERGLOW.length]).multiplyScalar(hk * uItems * (1 + Math.sin(time * 2.2) * 0.04));
      var m = slotMats[i];
      m.matte.color.setScalar(f);
      m.gloss.color.setScalar(f);
      m.pic.color.setScalar(f);
      m.satin.color.copy(SATIN).multiplyScalar(f);
      m.matte.emissive.copy(UNDERGLOW[i % UNDERGLOW.length]).multiplyScalar(hk * 0.05 * uItems);
      m.gloss.emissive.copy(UNDERGLOW[i % UNDERGLOW.length]).multiplyScalar(hk * 0.04 * uItems);
      m.pic.emissive.setScalar(hk * 0.04 * uItems);
      // кромка подушки горит цветом отделения (форму свечения задаёт emissiveMap)
      m.satin.emissive.copy(UNDERGLOW[i % UNDERGLOW.length]).multiplyScalar(hk * 0.7 * uItems)
        .add(_glowTmp.copy(GLOW_COLOR).multiplyScalar(em * 0.08 * (1 - dark)));
    }

    // Блик за курсором: при наведении ярче — матовая бумага чуть «оживает»,
    // атлас ленты и золото переливаются
    sheen.position.set(pointer.x * 7, 2.5 - pointer.y * 4, 7);
    sheen.intensity = (0.24 + hoverPos * 0.3 + Math.min(0.15, Math.abs(springX.v) * 0.03)) * (1 - dark * 0.75);
    ribbonMat.envMapIntensity = (0.55 + hoverPos * 0.2) * (1 - dark * 0.9);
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
    blob.material.opacity = clamp(0.9 - height * 0.5, 0.15, 1) * intro * calm * (1 - dark);
    blob.visible = blob.material.opacity > 0.005;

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
      dust.material.opacity = (0.55 + Math.min(1, glow) * 0.35) * (1 - dark * 0.45);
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
    if (hitFrame++ % 4 === 0 || (sh > 0 && sh < 1)) {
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
    if (on) resize();   // холст — на весь экран: коробка выезжает в центр
    if (!window.gsap || reduced) { params.unbox = on ? 1 : 0; if (!on) resize(); start(); return 0; }
    var dur = on ? 2.3 : 1.7;
    gsap.to(params, {
      unbox: on ? 1 : 0, duration: dur, ease: 'power1.inOut', overwrite: 'auto',
      // собрали — холст снова только в области коробки (меньше пикселей)
      onComplete: function () { if (!unboxed) resize(); }
    });
    return dur;
  };
  api.isUnboxed = function () { return unboxed; };

  api.highlight = function (i) { highlighted = (i == null) ? -1 : i; };

  // Полка с вещами снизу (ui.js → initBox). area — свободная область над полкой
  // {top, bottom} в пикселях окна; null — полка закрылась, коробка возвращается.
  // instant — без анимации (вернулись назад к открытой полке)
  api.shelf = function (area, instant) {
    if (area) { shelfArea = area; layoutShelf(); }
    var to = area ? 1 : 0;
    if (window.gsap) gsap.killTweensOf(params, 'shelf');
    if (instant || !window.gsap || reduced) {
      params.shelf = smooth.shelf = to;
    } else {
      // открытие — быстрое и мягкое в конце (как выезд полки в CSS), закрытие — ровное
      gsap.to(params, area
        ? { shelf: 1, duration: 1.15, ease: 'power3.out' }
        : { shelf: 0, duration: 0.8, ease: 'power2.inOut' });
    }
    start();
  };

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

  // Вернулись назад из подборки: камера «выныривает», коробка остаётся распакованной
  api.undive = function () {
    diving = false;
    highlighted = -1;
    if (window.gsap) gsap.killTweensOf(params, 'zoom,glow');
    params.zoom = 0; params.glow = 0;
    smooth.zoom = 0; smooth.glow = 0;
    zoomLocal.set(0, G.H + 0.2, 0);
    start();
  };

  // Сброс в исходное состояние
  api.reset = function () {
    diving = false;
    unboxed = false;
    highlighted = -1;
    hoverTarget = 0;
    zoomLocal.set(0, G.H + 0.2, 0);
    if (window.gsap) gsap.killTweensOf(params);
    params.zoom = 0; params.lidOpen = 0; params.glow = 0; params.intro = 1; params.unbox = 0; params.shelf = 0;
    for (var k in params) smooth[k] = params[k];
    resize();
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
      running: running,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles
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
    var objs = [giftSpin, interior, card, glowSprite, lidLining, flame].concat(linings);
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
    if (window.gsap && !reduced && !backArrival) {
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
      document.fonts.load('500 40px Onest', SC.foilSubtext || 'ПОДАРКИ'),
      document.fonts.load('400 80px "Great Vibes"', 'ручная работа')
    ]).then(function () {
      K.refreshText();
      redraw(cardTex, drawCard);
      redraw(atlasTex, drawAtlas);
    }).catch(noop);
  }

  /* ------------------------------------------------------------------------
     Процедурные текстуры
     ------------------------------------------------------------------------ */

  // (бумага, крышка, табличка, тиснение, градиенты, «студия» — в boxkit.js)

  // Атлас картинок для предметов внутри коробки (4×2 клетки по 256 px):
  // 0 — закат над морем, 1 — горы и озеро, 2 — поле с деревом (снимки-«полароиды»),
  // 3 — карандашный набросок цветка (лист в скетчбуке), 4 — этикетка свечи
  function drawAtlas(g, w, h) {
    var s = w / 4;
    g.fillStyle = '#E9DFD0';
    g.fillRect(0, 0, w, h);
    cell(0, 0, photoSea);
    cell(1, 0, photoMountains);
    cell(2, 0, photoField);
    cell(3, 0, sketchFlower);
    cell(0, 1, candleLabel);

    function cell(cx, cy, fn) {
      g.save();
      g.translate(cx * s, cy * s);
      g.beginPath(); g.rect(0, 0, s, s); g.clip();
      fn();
      g.restore();
    }
    function vlinear(y0, y1, stops) {
      var gr = g.createLinearGradient(0, y0, 0, y1);
      stops.forEach(function (st) { gr.addColorStop(st[0], st[1]); });
      return gr;
    }
    function poly(pts, fill) {
      g.beginPath();
      g.moveTo(pts[0][0] * s, pts[0][1] * s);
      for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0] * s, pts[i][1] * s);
      g.closePath();
      g.fillStyle = fill;
      g.fill();
    }
    function dot(x, y, r, fill) { g.beginPath(); g.arc(x * s, y * s, r * s, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); }
    // Плёночная тёплая виньетка — снимки выглядят «живыми»
    function vignette() {
      var gr = g.createRadialGradient(s / 2, s / 2, s * 0.25, s / 2, s / 2, s * 0.75);
      gr.addColorStop(0, 'rgba(255,230,200,0)');
      gr.addColorStop(1, 'rgba(70,40,20,0.38)');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
    }

    function photoSea() {
      g.fillStyle = vlinear(0, s * 0.62, [[0, '#4E5F8C'], [0.5, '#D9907A'], [1, '#F7CB8F']]);
      g.fillRect(0, 0, s, s * 0.62);
      dot(0.62, 0.57, 0.08, 'rgba(255,238,205,0.95)');
      poly([[0, 0.62], [0, 0.55], [0.1, 0.52], [0.22, 0.56], [0.34, 0.6], [0.4, 0.62]], '#3B4566');
      g.fillStyle = vlinear(s * 0.6, s, [[0, '#7083A3'], [1, '#2A3555']]);
      g.fillRect(0, s * 0.6, s, s * 0.4);
      g.fillStyle = 'rgba(255,214,160,0.65)';
      for (var i = 0; i < 8; i++) {
        var ww = s * (0.16 - i * 0.016);
        g.fillRect(s * 0.62 - ww / 2, s * (0.64 + i * 0.045), ww, s * 0.012);
      }
      vignette();
    }

    function photoMountains() {
      g.fillStyle = vlinear(0, s * 0.6, [[0, '#9DB3C7'], [1, '#EEE3D2']]);
      g.fillRect(0, 0, s, s);
      poly([[0, 0.62], [0.18, 0.3], [0.3, 0.42], [0.48, 0.18], [0.7, 0.45], [0.84, 0.34], [1, 0.5], [1, 0.62]], '#8C98AA');
      poly([[0.41, 0.26], [0.48, 0.18], [0.55, 0.27], [0.5, 0.25], [0.46, 0.29]], '#F4F1EC');
      poly([[0.13, 0.38], [0.18, 0.3], [0.23, 0.37], [0.19, 0.35]], '#F4F1EC');
      poly([[0, 0.62], [0.12, 0.48], [0.3, 0.58], [0.55, 0.46], [0.78, 0.6], [1, 0.52], [1, 0.62]], '#5E6E66');
      g.fillStyle = vlinear(s * 0.62, s, [[0, '#7F95A6'], [1, '#3F5560']]);
      g.fillRect(0, s * 0.62, s, s * 0.38);
      g.globalAlpha = 0.35;
      poly([[0, 0.62], [0.12, 0.74], [0.3, 0.66], [0.55, 0.78], [0.78, 0.64], [1, 0.72], [1, 0.62]], '#5E6E66');
      g.globalAlpha = 1;
      poly([[0, 1], [0, 0.86], [0.2, 0.9], [0.4, 1]], '#3D4A3A');
      vignette();
    }

    function photoField() {
      g.fillStyle = vlinear(0, s * 0.62, [[0, '#E8B56E'], [1, '#F7E2B5']]);
      g.fillRect(0, 0, s, s);
      dot(0.24, 0.42, 0.07, 'rgba(255,246,220,0.95)');
      g.fillStyle = vlinear(s * 0.55, s, [[0, '#9AA25C'], [1, '#5E6B3A']]);
      g.beginPath();
      g.moveTo(0, s * 0.62);
      g.bezierCurveTo(s * 0.3, s * 0.54, s * 0.6, s * 0.6, s, s * 0.56);
      g.lineTo(s, s); g.lineTo(0, s); g.closePath();
      g.fill();
      g.fillStyle = '#4A3A2A';
      g.fillRect(s * 0.68, s * 0.42, s * 0.025, s * 0.17);
      dot(0.69, 0.38, 0.09, '#5B6B3A');
      dot(0.63, 0.42, 0.06, '#66773F');
      dot(0.75, 0.43, 0.065, '#53622F');
      g.strokeStyle = 'rgba(70,80,40,0.5)';
      g.lineWidth = s * 0.006;
      for (var i = 0; i < 26; i++) {
        var x = (i * 37 % 100) / 100 * s, y = s * (0.72 + (i * 53 % 28) / 100);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + s * 0.01, y - s * 0.04); g.stroke();
      }
      vignette();
    }

    // Карандашный набросок цветка на кремовой бумаге
    function sketchFlower() {
      g.fillStyle = '#F3ECDF';
      g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(62,56,50,0.85)';
      g.lineCap = 'round';
      g.lineWidth = s * 0.008;
      g.beginPath();
      g.moveTo(s * 0.5, s * 0.92);
      g.bezierCurveTo(s * 0.47, s * 0.75, s * 0.55, s * 0.6, s * 0.5, s * 0.42);
      g.stroke();
      [[-1, 0.72], [1, 0.62]].forEach(function (l) {
        g.beginPath();
        g.moveTo(s * 0.5, s * l[1]);
        g.quadraticCurveTo(s * (0.5 + l[0] * 0.2), s * (l[1] - 0.14), s * (0.5 + l[0] * 0.27), s * (l[1] - 0.04));
        g.quadraticCurveTo(s * (0.5 + l[0] * 0.14), s * (l[1] + 0.03), s * 0.5, s * l[1]);
        g.stroke();
      });
      for (var p = 0; p < 6; p++) {
        var a = p / 6 * Math.PI * 2 + 0.3;
        g.save();
        g.translate(s * 0.5, s * 0.33);
        g.rotate(a);
        g.beginPath();
        g.ellipse(s * 0.11, 0, s * 0.1, s * 0.055, 0, 0, Math.PI * 2);
        g.stroke();
        g.lineWidth = s * 0.004;
        g.beginPath(); g.moveTo(s * 0.04, 0); g.lineTo(s * 0.16, 0); g.stroke();
        g.lineWidth = s * 0.008;
        g.restore();
      }
      g.fillStyle = '#F3ECDF';
      dot(0.5, 0.33, 0.045, '#F3ECDF');
      g.beginPath(); g.arc(s * 0.5, s * 0.33, s * 0.045, 0, Math.PI * 2); g.stroke();
      g.lineWidth = s * 0.004;
      for (var k = 0; k < 7; k++) {
        g.beginPath();
        g.moveTo(s * (0.47 + k * 0.01), s * 0.3);
        g.lineTo(s * (0.465 + k * 0.01), s * 0.36);
        g.stroke();
      }
      g.strokeStyle = 'rgba(62,56,50,0.35)';
      for (var t = 0; t < 9; t++) {
        g.beginPath();
        g.moveTo(s * (0.62 + t * 0.012), s * 0.78);
        g.lineTo(s * (0.58 + t * 0.012), s * 0.86);
        g.stroke();
      }
    }

    // Этикетка свечи: крафт, «ручная работа». На банке клетка растянута
    // по ширине в 1.7 раза, поэтому рисуем сжатым по горизонтали
    function candleLabel() {
      g.fillStyle = '#C9A274';
      g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(74,52,38,0.7)';
      g.lineWidth = s * 0.012;
      g.strokeRect(s * 0.05, s * 0.08, s * 0.9, s * 0.84);
      g.save();
      g.translate(s / 2, 0);
      g.scale(1 / 1.7, 1);
      g.fillStyle = '#4A3426';
      g.textAlign = 'center';
      g.font = '400 ' + Math.round(s * 0.36) + 'px "Great Vibes", cursive';
      g.fillText('ручная', 0, s * 0.43);
      g.fillText('работа', 0, s * 0.72);
      g.font = '600 ' + Math.round(s * 0.09) + 'px Onest, Arial, sans-serif';
      g.fillText('СВЕЧА · №07', 0, s * 0.86);
      g.restore();
    }
  }

  // Подсветка снизу для подушечки: середина тёмная, по краю — яркая
  // «светодиодная лента» (рисуется по пикселям, один раз)
  function drawUnderglow(g, w, h) {
    var img = g.createImageData(w, h), d = img.data;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var nx = (x + 0.5) / w * 2 - 1, ny = (y + 0.5) / h * 2 - 1;
        var r = Math.pow(Math.pow(Math.abs(nx), 6) + Math.pow(Math.abs(ny), 6), 1 / 6);   // скруглённый квадрат
        var t = clamp((r - 0.74) / 0.22, 0, 1);
        var v = t * t * (3 - 2 * t);
        var c = Math.round(255 * v), k = (y * w + x) * 4;
        d[k] = d[k + 1] = d[k + 2] = c;
        d[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }

  // Неоновое дно: ярче всего у кромки подушечки, к перегородкам свет мягко гаснет
  function drawGlowFloor(g, w, h) {
    var img = g.createImageData(w, h), d = img.data;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var nx = (x + 0.5) / w * 2 - 1, ny = (y + 0.5) / h * 2 - 1;
        var r = Math.pow(Math.pow(Math.abs(nx), 6) + Math.pow(Math.abs(ny), 6), 1 / 6);
        var t = clamp((r - 0.86) / 0.14, 0, 1);
        var c = Math.round(255 * (1 - 0.6 * t * t * (3 - 2 * t))), k = (y * w + x) * 4;
        d[k] = d[k + 1] = d[k + 2] = c;
        d[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }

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
