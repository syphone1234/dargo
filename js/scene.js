/* ==========================================================================
   scene.js — 3D-сцена «Дарго»: люксовая коробка (three.js r152, глобальный THREE)

   Всё строится кодом, без моделей и HDR:
   • дно и 4 стенки «под кожу» (каждая на своём шарнире — раскладываются);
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
    tex: (isMobile || low) ? 256 : 512,    // плитка «кожи»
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

  // Тёплая «студия» для отражений на ленте и золоте (вместо HDR-файла)
  scene.environment = buildEnvironment();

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
  var G = {
    W: 2.5, D: 2.3, H: 0.8,   // корпус: ширина, глубина, высота стенок
    T: 0.07,                  // толщина стенки
    BASE: 0.06,               // толщина дна
    R: 0.05,                  // скругление углов
    LW: 2.6, LD: 2.4,         // крышка чуть больше корпуса
    LH: 0.3,                  // высота крышки
    overlap: 0.2,             // насколько крышка надета на корпус
    PW: 1.16, PD: 0.76,       // табличка на крышке
    RT: 0.02, RW: 0.22,       // лента: толщина и ширина
    RX: 0.86,                 // лента идёт спереди назад, смещена вправо от таблички
    PX: -0.22,                // табличка чуть левее центра — чтобы бант её не закрывал
    DIV: 0.42,                // высота перегородок внутри
    FOLD: 1.3                 // угол, на который раскладываются стенки (≈ 75°, «цветок»)
  };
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

  // «Кожа»: мелкая фактура и рельеф из одной плитки (UV стенок — в единицах сцены)
  var leather = leatherTexture(Q.tex);
  leather.repeat.set(1.6, 1.6);
  var boxMat = new THREE.MeshStandardMaterial({
    color: boxPalette[0].clone(),
    map: leather,
    bumpMap: leather,
    bumpScale: 0.35,
    roughness: 0.56,           // сатиновая кожа: мягкий, но заметный блик
    metalness: 0,
    envMapIntensity: 0.75
  });
  // Верх крышки: 4 скошенные панели, строчка по краю, углубление под табличку
  var topTex = textTexture(Q.top, Math.round(Q.top * (G.LD - 0.07) / (G.LW - 0.07)), drawLidTop);
  var lidTopMat = new THREE.MeshStandardMaterial({
    color: boxPalette[0].clone(),
    map: topTex,
    bumpMap: topTex,
    bumpScale: 0.5,
    roughness: 0.5,
    envMapIntensity: 0.8
  });
  // Табличка цвета шампань с тиснением
  var plateMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(SC.plate || '#D9C3A0'), roughness: 0.4, metalness: 0.3, envMapIntensity: 1
  });
  var plateTex = textTexture(1024, Math.round(1024 * G.PD / G.PW), drawPlate);
  var plateTopMat = new THREE.MeshStandardMaterial({
    map: plateTex, bumpMap: plateTex, bumpScale: 0.6, roughness: 0.38, metalness: 0.3, envMapIntensity: 1.1
  });
  // Атлас: «тканевый» отлив (sheen) + отражения студии
  var ribbonMat = new THREE.MeshPhysicalMaterial({
    color: ribbonPalette[0].clone(),
    roughness: 0.42,
    metalness: 0.05,
    sheen: 0.7,
    sheenRoughness: 0.35,
    sheenColor: new THREE.Color(0xffffff),
    envMapIntensity: 0.55,
    side: THREE.DoubleSide
  });
  // Обивка, перегородки, атласные подушечки, предметы
  // (цвета внутри приглушены: верхний свет яркий, иначе обивка «выгорает» до белого)
  var liningMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(SC.lining || '#9F92B3'), roughness: 0.9, envMapIntensity: 0.4 });
  var trayMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(SC.tray || '#BFA57D'), roughness: 0.55, metalness: 0.12, envMapIntensity: 0.6 });
  var satinMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(SC.satin || '#D9CCB9'), roughness: 0.46, metalness: 0.06, envMapIntensity: 0.55, emissive: 0x000000 });
  var propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, envMapIntensity: 0.7 });
  var glossMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.04, envMapIntensity: 1.2 });
  // Золотое тиснение на передней стенке: металл, форма букв — из альфа-канала
  var foilTex = textTexture(1024, 320, drawFoil);
  var foilMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(SC.foil || '#D8B57A'),
    map: foilTex,
    metalness: 1,
    roughness: 0.3,
    envMapIntensity: 1.6,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2
  });

  /* ------------------------------------------------------------------------
     Геометрия-помощники
     ------------------------------------------------------------------------ */

  // Скруглённый прямоугольник по центру (для Shape или Path)
  function roundedRect(path, w, h, r) {
    var x = -w / 2, y = -h / 2;
    path.moveTo(x + r, y);
    path.lineTo(x + w - r, y);
    path.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
    path.lineTo(x + w, y + h - r);
    path.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
    path.lineTo(x + r, y + h);
    path.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
    path.lineTo(x, y + r);
    path.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
    return path;
  }

  // Блок w×d×h со скруглёнными в плане углами и фаской; низ на y=0
  function roundedBlock(w, d, h, r, bevel) {
    var shape = roundedRect(new THREE.Shape(), w - bevel * 2, d - bevel * 2, Math.max(0.006, r - bevel));
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: h - bevel * 2,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 6
    });
    geo.rotateX(-Math.PI / 2);   // выдавливание по Z → по Y
    geo.translate(0, bevel, 0);
    return geo;
  }

  // U-профиль ленты: охватывает две стороны и дно прямоугольника w×h (открыт сверху)
  function uRibbon(w, h, t, r, width) {
    var s = new THREE.Shape();
    var hw = w / 2;
    s.moveTo(-hw - t, h);
    s.lineTo(-hw - t, r);
    s.absarc(-hw + r, r, r + t, Math.PI, Math.PI * 1.5, false);
    s.lineTo(hw - r, -t);
    s.absarc(hw - r, r, r + t, Math.PI * 1.5, Math.PI * 2, false);
    s.lineTo(hw + t, h);
    s.lineTo(hw, h);
    s.lineTo(hw, r);
    s.absarc(hw - r, r, r, 0, Math.PI * 1.5, true);
    s.lineTo(-hw + r, 0);
    s.absarc(-hw + r, r, r, Math.PI * 1.5, Math.PI, true);
    s.lineTo(-hw, h);
    s.closePath();
    var geo = new THREE.ExtrudeGeometry(s, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 1,
      curveSegments: 6
    });
    geo.translate(0, 0, -width / 2);
    return geo;
  }

  /* Плоская лента вдоль кривой (петли банта, хвостики).
     getDir(u, point, tangent, out) — направление ширины ленты;
     taper(u) — сужение; twist(u) — перекрут; vcut — глубина V-выреза на конце. */
  function ribbonStrip(curve, segs, width, getDir, taper, twist, vcut) {
    var cols = vcut ? 3 : 2;
    var pos = [], uv = [], idx = [];
    var p = new THREE.Vector3(), t = new THREE.Vector3(), w = new THREE.Vector3();
    var q = new THREE.Quaternion();
    for (var i = 0; i <= segs; i++) {
      var u = i / segs;
      curve.getPointAt(u, p);
      curve.getTangentAt(u, t);
      getDir(u, p, t, w);
      w.addScaledVector(t, -w.dot(t)).normalize(); // ширина всегда ⟂ касательной
      if (twist) { q.setFromAxisAngle(t, twist(u)); w.applyQuaternion(q); }
      var hw = width * (taper ? taper(u) : 1);
      for (var j = 0; j < cols; j++) {
        var s = j / (cols - 1) - 0.5;           // −0.5…0.5 поперёк ленты
        var back = (i === segs && vcut) ? vcut * (1 - Math.abs(s) * 2) : 0;
        pos.push(
          p.x + w.x * s * hw - t.x * back,
          p.y + w.y * s * hw - t.y * back,
          p.z + w.z * s * hw - t.z * back
        );
        uv.push(u, s + 0.5);
      }
      if (i < segs) {
        for (var k = 0; k < cols - 1; k++) {
          var a = i * cols + k, b = a + cols;
          idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  // Красим геометрию в один цвет (для склейки разноцветных деталей в один меш)
  function tint(geo, hex) {
    var c = new THREE.Color(hex);
    var n = geo.attributes.position.count, arr = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  }

  // Склейка нескольких геометрий в одну (меньше вызовов отрисовки = выше FPS).
  // Если у деталей есть цвет вершин — он сохраняется.
  function mergeGeometries(list) {
    var pos = [], nor = [], uv = [], col = [];
    var withColor = list.some(function (g) { return !!g.attributes.color; });
    list.forEach(function (g) {
      var ng = g.index ? g.toNonIndexed() : g;
      if (!ng.attributes.normal) ng.computeVertexNormals();
      var pa = ng.attributes.position.array, na = ng.attributes.normal.array;
      var ua = ng.attributes.uv ? ng.attributes.uv.array : null;
      var ca = ng.attributes.color ? ng.attributes.color.array : null;
      for (var i = 0; i < pa.length; i++) { pos.push(pa[i]); nor.push(na[i]); }
      var n = pa.length / 3;
      for (var j = 0; j < n; j++) {
        uv.push(ua ? ua[j * 2] : 0, ua ? ua[j * 2 + 1] : 0);
        if (withColor) col.push(ca ? ca[j * 3] : 1, ca ? ca[j * 3 + 1] : 1, ca ? ca[j * 3 + 2] : 1);
      }
    });
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (withColor) out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return out;
  }

  // Копия геометрии с преобразованием: масштаб → наклон (Euler) → поворот вокруг Y → сдвиг
  var _o = new THREE.Object3D(), _holder = new THREE.Object3D();
  _holder.add(_o);
  function transformed(geo, yaw, euler, scale, pos) {
    _holder.position.copy(pos || new THREE.Vector3());
    _holder.rotation.set(0, yaw || 0, 0);
    _o.rotation.copy(euler || new THREE.Euler());
    _o.scale.setScalar(scale || 1);
    _holder.updateMatrixWorld(true);
    return geo.clone().applyMatrix4(_o.matrixWorld);
  }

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

  var lid = new THREE.Group();
  lid.position.z = G.LD / 2;
  lidPivot.add(lid);

  var lidMesh = new THREE.Mesh(roundedBlock(G.LW, G.LD, G.LH, G.R + 0.02, 0.026), boxMat);
  lid.add(lidMesh);

  var lidTop = new THREE.Mesh(new THREE.PlaneGeometry(G.LW - 0.07, G.LD - 0.07), lidTopMat);
  lidTop.rotation.x = -Math.PI / 2;
  lidTop.position.y = G.LH + 0.0015;
  lid.add(lidTop);

  // Сиреневая обивка крышки изнутри (видна, когда крышка открыта)
  var lidLining = new THREE.Mesh(new THREE.PlaneGeometry(G.LW - 0.12, G.LD - 0.12), liningMat);
  lidLining.rotation.x = Math.PI / 2;
  lidLining.position.y = -0.002;
  lid.add(lidLining);

  var plate = new THREE.Mesh(roundedBlock(G.PW, G.PD, 0.024, 0.03, 0.008), plateMat);
  plate.position.set(G.PX, G.LH, 0);
  lid.add(plate);
  var plateTop = new THREE.Mesh(new THREE.PlaneGeometry(G.PW - 0.022, G.PD - 0.022), plateTopMat);
  plateTop.rotation.x = -Math.PI / 2;
  plateTop.position.set(G.PX, G.LH + 0.0245, 0);
  lid.add(plateTop);

  var BOW_Y = G.LH + G.RT;
  var BOW_Z = -0.08;
  var BOW_YAW = 0.42;   // бант стоит наискосок — как на настоящей коробке

  // Мягкая «тень» от банта на крышке (плоскость с радиальным градиентом)
  var bowShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.1),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      alphaMap: radialTexture('rgba(255,255,255,1)', 'rgba(0,0,0,1)', true),
      transparent: true,
      opacity: 0.42,
      depthWrite: false
    })
  );
  bowShadow.rotation.x = -Math.PI / 2;
  bowShadow.rotation.z = BOW_YAW;
  bowShadow.position.set(G.RX, G.LH + 0.004, BOW_Z);
  lid.add(bowShadow);

  /* ------------------------------------------------------------------------
     Лента + бант: всё склеивается в одну геометрию
     ------------------------------------------------------------------------ */
  var ribbonParts = [];

  // Лента спереди назад через всю крышку (перевёрнутая буква U: верх + бока)
  var band = uRibbon(G.LD, G.LH, G.RT, 0.026, G.RW);
  band.rotateZ(Math.PI);
  band.translate(0, G.LH, 0);
  band.rotateY(Math.PI / 2);
  band.translate(G.RX, 0, 0);
  ribbonParts.push(band);

  // Петля банта: «лепесток» в плоскости XY, ширина ленты — по Z
  var petalCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.2, 0.2, 0),
    new THREE.Vector3(0.55, 0.31, 0),
    new THREE.Vector3(0.86, 0.23, 0),
    new THREE.Vector3(0.93, 0.05, 0),
    new THREE.Vector3(0.7, -0.03, 0),
    new THREE.Vector3(0.3, -0.02, 0)
  ], true, 'centripetal');

  var petalGeo = ribbonStrip(
    petalCurve, Q.segs, G.RW * 1.1,
    function (u, p, t, out) { out.set(0, 0, 1); },
    function (u) { return 0.5 + 0.5 * Math.sin(Math.PI * u); },   // сужение у узелка
    function (u) { return 0.22 * Math.sin(Math.PI * 2 * u); }      // лёгкий перекрут
  );

  var BOW = new THREE.Vector3(G.RX, BOW_Y, BOW_Z);
  // Двойной бант: [поворот вокруг Y, масштаб, подъём, перекат]
  [
    [0, 0.64, 0.22, 0.24],
    [Math.PI, 0.6, 0.24, -0.24],
    [0.32, 0.46, 0.66, 0.42],
    [Math.PI + 0.32, 0.44, 0.68, -0.42]
  ].forEach(function (l) {
    ribbonParts.push(transformed(petalGeo, l[0] + BOW_YAW, new THREE.Euler(l[3], 0, l[2], 'ZYX'), l[1], BOW));
  });

  // Узелок
  var knot = roundedBlock(0.27, 0.23, 0.13, 0.06, 0.03);
  knot.rotateY(BOW_YAW);
  knot.translate(G.RX, BOW_Y - 0.035, BOW_Z);
  ribbonParts.push(knot);

  // Хвостики: лежат на крышке и свисают через передний край, конец с V-вырезом
  [Math.PI / 2 - 0.34, Math.PI / 2 + 0.4].forEach(function (a, n) {
    var dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    var side = new THREE.Vector3(-dir.z, 0, dir.x);
    var ex = dir.x > 0 ? (G.LW / 2 - G.RX) / dir.x : (G.LW / 2 + G.RX) / -dir.x;
    var edge = Math.min(ex, (G.LD / 2 - BOW_Z) / dir.z);
    var w = n ? -1 : 1;
    function pt(r, y, s) {
      return dir.clone().multiplyScalar(r).add(new THREE.Vector3(G.RX, BOW_Y + y, BOW_Z)).addScaledVector(side, s);
    }
    var curve = new THREE.CatmullRomCurve3([
      pt(0.05, 0.01, 0),
      pt(0.32, 0.02, 0.03 * w),
      pt(edge * 0.72, 0.012, -0.02 * w),
      pt(edge + 0.012, -0.03, 0),
      pt(edge + 0.03, -0.15, 0.02 * w),
      pt(edge + 0.035, -0.26, 0)
    ]);
    ribbonParts.push(ribbonStrip(curve, Q.segs, G.RW * 0.92,
      function (u, p, t, out) { out.copy(side); },
      function (u) { return 0.9 + 0.15 * u; },
      function (u) { return 0.18 * Math.sin(u * Math.PI * 1.5) * w; },
      0.065
    ));
  });

  var lidRibbon = new THREE.Mesh(mergeGeometries(ribbonParts), ribbonMat);
  lid.add(lidRibbon);
  ribbonParts.forEach(function (g) { g.dispose(); });
  petalGeo.dispose();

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

    // Блик за курсором: при наведении ярче — кожа «оживает»,
    // атлас ленты и золото переливаются
    sheen.position.set(pointer.x * 7, 2.5 - pointer.y * 4, 7);
    sheen.intensity = 0.24 + hoverPos * 0.3 + Math.min(0.15, Math.abs(springX.v) * 0.03);
    ribbonMat.envMapIntensity = 0.55 + hoverPos * 0.2;
    boxMat.roughness = 0.56 - hoverPos * 0.08;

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
      redraw(foilTex, drawFoil);
      redraw(plateTex, drawPlate);
      redraw(cardTex, drawCard);
    }).catch(noop);
  }

  /* ------------------------------------------------------------------------
     Процедурные текстуры
     ------------------------------------------------------------------------ */

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  function maxAniso() { return Math.min(8, renderer.capabilities.getMaxAnisotropy()); }

  // «Кожа»: бесшовный шум из двух масштабов (крупные «зёрна» + мелкие поры).
  // Светлая (≈ белая) — цвет даёт материал, поэтому палитра коробки работает.
  var leatherCanvas;
  function leatherTexture(size) {
    var c = makeCanvas(size, size), g = c.getContext('2d');
    var img = g.createImageData(size, size), data = img.data;
    function grid(n) {
      var a = new Float32Array(n * n);
      for (var i = 0; i < a.length; i++) a[i] = rand();
      return { n: n, a: a };
    }
    function sample(gr, x, y) {          // билинейная выборка с «заворотом» (бесшовно)
      var n = gr.n, fx = x * n / size, fy = y * n / size;
      var x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      var x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
      x0 %= n; y0 %= n;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      var a = gr.a;
      return (a[y0 * n + x0] * (1 - tx) + a[y0 * n + x1] * tx) * (1 - ty) + (a[y1 * n + x0] * (1 - tx) + a[y1 * n + x1] * tx) * ty;
    }
    var big = grid(Math.round(size / 9)), small = grid(Math.round(size / 3.5));
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var b = sample(big, x, y), s = sample(small, x, y);
        // «Зерно» кожи: светлые бугорки с тёмными бороздками между ними
        var v = 205 + Math.pow(b, 0.6) * 38 + s * 12 + (rand() - 0.5) * 6;
        var o = (y * size + x) * 4;
        data[o] = data[o + 1] = data[o + 2] = v; data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    leatherCanvas = c;
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso();
    return tex;
  }

  // Текстура из canvas с функцией рисования (перерисовывается после загрузки шрифтов)
  function textTexture(w, h, draw) {
    var c = makeCanvas(w, h);
    draw(c.getContext('2d'), w, h);
    var tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso();
    return tex;
  }
  function redraw(tex, draw) {
    var c = tex.image;
    var g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    draw(g, c.width, c.height);
    tex.needsUpdate = true;
  }

  // Текст с разрядкой (letter-spacing) — вручную, чтобы работало во всех браузерах
  function spacedText(g, text, cx, y, spacing) {
    var chars = Array.from(text);
    var widths = chars.map(function (ch) { return g.measureText(ch).width; });
    var total = widths.reduce(function (a, b) { return a + b; }, 0) + spacing * (chars.length - 1);
    var x = cx - total / 2;
    g.textAlign = 'left';
    chars.forEach(function (ch, i) { g.fillText(ch, x, y); x += widths[i] + spacing; });
  }

  // Верх крышки: кожа + 4 скошенных шва от углов к табличке + строчка по краю
  function drawLidTop(g, w, h) {
    var k = w / (G.LW - 0.07);             // пикселей в одной единице сцены
    var s = w / 2048;                      // масштаб толщины линий
    g.fillStyle = leatherCanvas ? g.createPattern(leatherCanvas, 'repeat') : '#e6e6e6';
    g.fillRect(0, 0, w, h);

    var cx = w / 2 + G.PX * k, cy = h / 2;   // центр таблички (смещён влево)
    var pw = (G.PW / 2 + 0.035) * k, pd = (G.PD / 2 + 0.035) * k;   // углубление под табличку
    var m = 0.02 * k;                                               // отступ от края

    // Мягкая тень вокруг таблички (табличка «утоплена» в крышку)
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.55)';
    g.shadowBlur = 16 * s;
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.lineWidth = 5 * s;
    g.strokeRect(cx - pw, cy - pd, pw * 2, pd * 2);
    g.restore();

    // Скошенные швы: тёмная бороздка + светлая кромка рядом
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c) {
      var ox = c[0] < 0 ? m : w - m, oy = c[1] < 0 ? m : h - m;   // угол крышки
      var px = cx + c[0] * pw, py = cy + c[1] * pd;
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(0,0,0,0.6)';
      g.lineWidth = 4.2 * s;
      g.beginPath(); g.moveTo(ox, oy); g.lineTo(px, py); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.32)';
      g.lineWidth = 1.6 * s;
      g.beginPath(); g.moveTo(ox, oy + 3 * s); g.lineTo(px, py + 3 * s); g.stroke();
    });

    // Кромка по краю крышки
    g.strokeStyle = 'rgba(255,255,255,0.2)';
    g.lineWidth = 2.4 * s;
    g.strokeRect(m, m, w - m * 2, h - m * 2);
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 2 * s;
    g.strokeRect(m + 4 * s, m + 4 * s, w - (m + 4 * s) * 2, h - (m + 4 * s) * 2);

    // Строчка: светлые стежки
    var st = 0.07 * k;
    g.setLineDash([11 * s, 8 * s]);
    g.strokeStyle = 'rgba(255,248,235,0.4)';
    g.lineWidth = 2 * s;
    g.strokeRect(st, st, w - st * 2, h - st * 2);
    g.setLineDash([]);
  }

  // Табличка: шампань с фактурой льна, двойная рамка и тиснёная надпись
  function drawPlate(g, w, h) {
    g.fillStyle = '#E2CFAE';
    g.fillRect(0, 0, w, h);
    var i;
    g.globalAlpha = 0.05;
    g.fillStyle = '#5a4020';
    for (i = 0; i < h; i += 3) g.fillRect(0, i, w, 1);
    for (i = 0; i < w; i += 4) g.fillRect(i, 0, 1, h);
    g.globalAlpha = 1;
    // Рамка
    g.strokeStyle = 'rgba(120,88,44,0.75)';
    g.lineWidth = 3;
    g.strokeRect(26, 26, w - 52, h - 52);
    g.lineWidth = 1.2;
    g.strokeRect(38, 38, w - 76, h - 76);
    // Тиснение: сначала светлая кромка, потом тёмная «вдавленная» буква
    function emboss(text, size, y, spacing, weight, font) {
      g.font = weight + ' ' + size + 'px ' + font;
      g.textBaseline = 'alphabetic';
      g.fillStyle = 'rgba(255,250,240,0.55)';
      spacedText(g, text, w / 2 + 1.5, y + 2, spacing);
      g.fillStyle = '#8A6A3F';
      spacedText(g, text, w / 2, y, spacing);
    }
    emboss(SC.foilText || 'ДАРГО', Math.round(h * 0.25), h * 0.55, h * 0.05, 600, 'Unbounded, "Arial Black", sans-serif');
    g.fillStyle = 'rgba(138,106,63,0.8)';
    g.fillRect(w / 2 - w * 0.12, h * 0.64, w * 0.24, 2);
    emboss(SC.foilSubtext || 'ПОДАРКИ С ЗАБОТОЙ', Math.round(h * 0.07), h * 0.76, h * 0.018, 500, 'Onest, Arial, sans-serif');
  }

  // Тиснение на стенке: белые буквы на прозрачном фоне (цвет даёт металл материала)
  function drawFoil(g, w, h) {
    g.fillStyle = '#fff';
    g.textBaseline = 'alphabetic';
    g.font = '600 120px Unbounded, "Arial Black", sans-serif';
    spacedText(g, SC.foilText || 'ДАРГО', w / 2, 168, 26);
    g.fillRect(w / 2 - 150, 206, 300, 3);
    g.font = '500 40px Onest, Arial, sans-serif';
    spacedText(g, SC.foilSubtext || 'ПОДАРКИ С ЗАБОТОЙ', w / 2, 274, 11);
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

  // Вертикальный градиент для «тени от крышки» (alphaMap: верх — непрозрачно)
  function gradientTexture() {
    var c = makeCanvas(4, 64), g = c.getContext('2d');
    var grd = g.createLinearGradient(0, 0, 0, 64);
    grd.addColorStop(0, '#fff');
    grd.addColorStop(0.35, '#888');
    grd.addColorStop(1, '#000');
    g.fillStyle = grd;
    g.fillRect(0, 0, 4, 64);
    return new THREE.CanvasTexture(c);
  }

  // Радиальный градиент (свечение, мягкая тень). asData — для alphaMap (без sRGB)
  function radialTexture(inner, outer, asData) {
    var size = 128;
    var c = makeCanvas(size, size);
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grd.addColorStop(0, inner);
    grd.addColorStop(1, outer);
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    var tex = new THREE.CanvasTexture(c);
    if (!asData) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Процедурное окружение: тёплый купол + «софтбоксы» → PMREM (считается один раз)
  function buildEnvironment() {
    var envScene = new THREE.Scene();
    var geo = new THREE.SphereGeometry(10, 32, 16);
    var colors = [];
    var top = new THREE.Color('#FFF6EA'), mid = new THREE.Color('#E9D2B8'), bottom = new THREE.Color('#5A4032');
    var c = new THREE.Color();
    var pa = geo.attributes.position;
    for (var i = 0; i < pa.count; i++) {
      var t = pa.getY(i) / 10;
      if (t > 0) c.copy(mid).lerp(top, t); else c.copy(mid).lerp(bottom, Math.min(1, -t * 1.4));
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    envScene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));

    // [x, y, z, ширина, высота, яркость]
    [[-5, 5, 5, 5, 3, 3.0], [6, 3, 2, 3, 4, 2.0], [0, 8, -2, 6, 2, 2.4], [0, 1.5, 9, 7, 3, 1.7]].forEach(function (s) {
      var panel = new THREE.Mesh(
        new THREE.PlaneGeometry(s[3], s[4]),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(s[5], s[5] * 0.94, s[5] * 0.84), side: THREE.DoubleSide })
      );
      panel.position.set(s[0], s[1], s[2]);
      panel.lookAt(0, 0, 0);
      envScene.add(panel);
    });

    var pmrem = new THREE.PMREMGenerator(renderer);
    var tex = pmrem.fromScene(envScene, 0.04).texture;
    pmrem.dispose();
    return tex;
  }
})();
