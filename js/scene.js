/* ==========================================================================
   scene.js — 3D-сцена «Дарго»: люксовая коробка (three.js r152, глобальный THREE)

   Всё строится кодом, без моделей и HDR:
   • корпус и крышка: ExtrudeGeometry скруглённого прямоугольника с фаской;
   • атласная лента на крышке + плоский бант + хвостики с V-вырезом;
     ВСЕ части ленты склеены в ОДНУ геометрию (один вызов отрисовки);
   • золотое тиснение «ДАРГО» на передней стенке (canvas-текстура + металл);
   • внутри: бумага тишью, открытка и тёплое свечение;
   • золотая пыль в свете (Points, один вызов отрисовки).

   Оптимизация:
   • ~9 вызовов отрисовки; нет теней в реальном времени — тень «нарисована»;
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
     .open()            — открыть коробку и «влететь» в неё (переход на подборки)
     .screenPoint()     — координаты коробки на экране (для шторки перехода)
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
    zoom: 0        // 0…1 камера «влетает» в коробку (переход на подборки)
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
    open: function () { return 0; },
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
    // На плотных экранах (Retina, 150 %+) хватает 1.5 без сглаживания;
    // на обычных — родная плотность со сглаживанием краёв.
    // 1.25 вместо 1.5: на ноутбуках с масштабом 125–150 % это −30 % пикселей,
    // а на глаз разницы почти нет (коробка матовая, края мягкие)
    dpr: Math.min(deviceDpr, low ? 1 : high ? 2 : 1.25),
    // MSAA — только на обычных экранах 1x, где без него видна «лесенка»
    aa: !low && (high || (!isMobile && deviceDpr < 1.2)),
    dust: (SC.dust === false || reduced || low) ? 0 : (isMobile ? 16 : 40),
    segs: (isMobile || low) ? 36 : 64,     // сегменты лент банта
    tex: (isMobile || low) ? 256 : 512     // размер процедурных текстур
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
               └ gift (корпус, тиснение, начинка, крышка с лентой)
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
    W: 2.5, D: 1.9, H: 1.0,  // корпус: ширина, глубина, высота
    R: 0.08, B: 0.035,       // скругление углов и фаска корпуса
    LW: 2.58, LD: 1.98,      // крышка чуть больше корпуса
    LH: 0.4, LB: 0.04,       // высота и фаска крышки
    overlap: 0.15,           // насколько крышка надета на корпус
    T: 0.022,                // толщина ленты
    BW: 0.24                 // ширина ленты
  };
  var LID_Y = G.H - G.overlap;     // низ крышки
  var LID_TOP = LID_Y + G.LH;      // верх крышки
  gift.position.y = -(LID_TOP + 0.3) / 2;

  /* ------------------------------------------------------------------------
     Палитры и материалы
     ------------------------------------------------------------------------ */
  var boxPalette = (SC.boxPalette || ['#3A2A22', '#55604F', '#6B4148', '#3A2A22']).map(function (c) { return new THREE.Color(c); });
  var ribbonPalette = (SC.ribbonPalette || ['#CDAA74', '#E3D6C0', '#C99280', '#CDAA74']).map(function (c) { return new THREE.Color(c); });

  var bodyMat = new THREE.MeshStandardMaterial({
    color: boxPalette[0].clone(),
    map: paperTexture(true),   // с «нарисованной» тенью от крышки и у дна
    roughness: 0.82,
    metalness: 0,
    envMapIntensity: 0.55
  });
  var lidMat = new THREE.MeshStandardMaterial({
    color: boxPalette[0].clone(),
    map: paperTexture(false),
    roughness: 0.62,           // сатиновая бумага: блик мягкий, но заметный
    metalness: 0,
    envMapIntensity: 0.75
  });
  // Атлас: небольшой металлик + отражения студии дают мягкий блеск
  var ribbonMat = new THREE.MeshStandardMaterial({
    color: ribbonPalette[0].clone(),
    roughness: 0.32,
    metalness: 0.26,
    envMapIntensity: 0.85,
    side: THREE.DoubleSide
  });
  // Золотое тиснение: металл, форма букв — из альфа-канала текстуры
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
    var shape = roundedRect(new THREE.Shape(), w - bevel * 2, d - bevel * 2, Math.max(0.01, r - bevel));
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

  // Склейка нескольких геометрий в одну (меньше вызовов отрисовки = выше FPS)
  function mergeGeometries(list) {
    var pos = [], nor = [], uv = [];
    list.forEach(function (g) {
      var ng = g.index ? g.toNonIndexed() : g;
      if (!ng.attributes.normal) ng.computeVertexNormals();
      var pa = ng.attributes.position.array, na = ng.attributes.normal.array;
      var ua = ng.attributes.uv ? ng.attributes.uv.array : null;
      for (var i = 0; i < pa.length; i++) { pos.push(pa[i]); nor.push(na[i]); }
      var n = pa.length / 3;
      for (var j = 0; j < n; j++) { uv.push(ua ? ua[j * 2] : 0, ua ? ua[j * 2 + 1] : 0); }
    });
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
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

  var seed = 11;
  function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

  /* ------------------------------------------------------------------------
     Корпус и тиснение
     ------------------------------------------------------------------------ */
  var body = new THREE.Mesh(roundedBlock(G.W, G.D, G.H, G.R, G.B), bodyMat);
  gift.add(body);

  var foil = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.36), foilMat);
  foil.position.set(0, LID_Y * 0.48, G.D / 2 + 0.004);
  gift.add(foil);

  /* ------------------------------------------------------------------------
     Начинка: бумага тишью, открытка, тёплый свет (видны при открытой крышке)
     ------------------------------------------------------------------------ */
  var tissue = (function () {
    var geo = new THREE.PlaneGeometry(G.W - 0.22, G.D - 0.22, 20, 16);
    geo.rotateX(-Math.PI / 2);
    var pa = geo.attributes.position;
    for (var i = 0; i < pa.count; i++) {
      var x = pa.getX(i), z = pa.getZ(i);
      var r2 = (x * x) / 1.6 + (z * z) / 0.9;
      // Корпус — сплошной блок, поэтому бумага лежит ПОВЕРХ его верхней грани:
      // у краёв ровно, к центру — мягкие складки и «горка»
      var edge = Math.min(1, Math.max(0, 1 - r2) * 2.2);
      var y = edge * (0.03 * Math.sin(x * 5.2 + z * 2.1) * Math.cos(z * 4.3 - x * 1.7) +
              0.006 * Math.sin(x * 13 + z * 9)) + 0.09 * Math.max(0, 1 - r2);
      pa.setY(i, Math.max(0, y));
    }
    geo.computeVertexNormals();
    var m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#A88F6E', roughness: 1, envMapIntensity: 0.3, emissive: 0x000000 }));
    m.position.y = G.H + 0.008;
    m.visible = false;
    return m;
  })();
  gift.add(tissue);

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
  glowSprite.position.y = G.H + 0.45;
  gift.add(glowSprite);

  // Тёплый свет изнутри — без PointLight (он дорогой для каждого пикселя):
  // бумага и открытка просто «светятся» через emissive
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

  var lidMesh = new THREE.Mesh(roundedBlock(G.LW, G.LD, G.LH, G.R + 0.02, G.LB), lidMat);
  lid.add(lidMesh);

  // Мягкая «тень» от банта на крышке (плоскость с радиальным градиентом)
  var bowShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.3),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      alphaMap: radialTexture('rgba(255,255,255,1)', 'rgba(0,0,0,1)', true),
      transparent: true,
      opacity: 0.32,
      depthWrite: false
    })
  );
  bowShadow.rotation.x = -Math.PI / 2;
  bowShadow.position.y = G.LH + 0.004;
  lid.add(bowShadow);

  /* ------------------------------------------------------------------------
     Лента + бант: всё склеивается в одну геометрию
     ------------------------------------------------------------------------ */
  var ribbonParts = [];

  // Две ленты крест-накрест на крышке (перевёрнутая буква U: верх + бока)
  var bandX = uRibbon(G.LW, G.LH, G.T, G.LB, G.BW);
  bandX.rotateZ(Math.PI);
  bandX.translate(0, G.LH, 0);
  ribbonParts.push(bandX);

  var bandZ = uRibbon(G.LD, G.LH, G.T, G.LB, G.BW);
  bandZ.rotateZ(Math.PI);
  bandZ.translate(0, G.LH, 0);
  bandZ.rotateY(Math.PI / 2);
  ribbonParts.push(bandZ);

  var BOW_Y = G.LH + G.T;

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
    petalCurve, Q.segs, G.BW * 1.05,
    function (u, p, t, out) { out.set(0, 0, 1); },
    function (u) { return 0.5 + 0.5 * Math.sin(Math.PI * u); },   // сужение у узелка
    function (u) { return 0.22 * Math.sin(Math.PI * 2 * u); }      // лёгкий перекрут
  );

  // Классический двойной бант: [поворот вокруг Y, масштаб, подъём, перекат]
  [
    [0, 0.9, 0.2, 0.2],
    [Math.PI, 0.9, 0.2, -0.2],
    [0.3, 0.64, 0.62, 0.4],
    [Math.PI + 0.3, 0.64, 0.62, -0.4]
  ].forEach(function (l) {
    ribbonParts.push(transformed(petalGeo, l[0], new THREE.Euler(l[3], 0, l[2], 'ZYX'), l[1], new THREE.Vector3(0, BOW_Y, 0)));
  });

  // Узелок
  var knot = roundedBlock(0.32, 0.28, 0.16, 0.07, 0.035);
  knot.translate(0, BOW_Y - 0.04, 0);
  ribbonParts.push(knot);

  // Хвостики: лежат на крышке и свисают через передний край, конец с V-вырезом
  [Math.PI / 2 - 0.62, Math.PI / 2 + 0.66].forEach(function (a, n) {
    var dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    var side = new THREE.Vector3(-dir.z, 0, dir.x);
    var edge = Math.min((G.LW / 2) / Math.abs(dir.x), (G.LD / 2) / Math.abs(dir.z));
    var w = n ? -1 : 1;
    function pt(r, y, s) {
      return dir.clone().multiplyScalar(r).add(new THREE.Vector3(0, BOW_Y + y, 0)).addScaledVector(side, s);
    }
    var curve = new THREE.CatmullRomCurve3([
      pt(0.06, 0.01, 0),
      pt(0.36, 0.02, 0.03 * w),
      pt(edge * 0.72, 0.012, -0.02 * w),
      pt(edge + 0.012, -0.03, 0),
      pt(edge + 0.03, -0.17, 0.02 * w),
      pt(edge + 0.035, -0.3, 0)
    ]);
    ribbonParts.push(ribbonStrip(curve, Q.segs, G.BW * 0.95,
      function (u, p, t, out) { out.copy(side); },
      function (u) { return 0.9 + 0.15 * u; },
      function (u) { return 0.18 * Math.sin(u * Math.PI * 1.5) * w; },
      0.07
    ));
  });

  var lidRibbon = new THREE.Mesh(mergeGeometries(ribbonParts), ribbonMat);
  lid.add(lidRibbon);
  ribbonParts.forEach(function (g) { g.dispose(); });
  petalGeo.dispose();

  // Габариты коробки в покое (для невидимой зоны наведения на странице)
  gift.updateMatrixWorld(true);
  var restBox = new THREE.Box3().setFromObject(body).union(new THREE.Box3().setFromObject(lidMesh)).union(new THREE.Box3().setFromObject(lidRibbon));

  /* ------------------------------------------------------------------------
     Мягкая тень под коробкой (вместо теневых карт — почти бесплатно)
     ------------------------------------------------------------------------ */
  var GROUND_Y = gift.position.y - 0.38;
  var blob = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 3.4),
    new THREE.MeshBasicMaterial({
      map: radialTexture('rgba(60,36,24,0.55)', 'rgba(60,36,24,0)'),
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
  var spinVel = 0, spinExtra = 0;
  var opening = false;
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
  var hitFrame = 0;
  var hitSize = { w: 0, h: 0 };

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
     Невидимая зона наведения: ставим ссылку [data-box-hit] ровно над коробкой
     ------------------------------------------------------------------------ */
  var corner = new THREE.Vector3();

  function positionHit() {
    if (!hitEl) return;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    var b = restBox;
    giftSpin.updateMatrixWorld(true);
    for (var i = 0; i < 8; i++) {
      corner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z);
      corner.applyMatrix4(giftSpin.matrixWorld).project(camera);
      var sx = toScreenX(corner.x), sy = toScreenY(corner.y);
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }
    var pad = (maxX - minX) * 0.04;
    var bw = Math.round(maxX - minX + pad * 2), bh = Math.round(maxY - minY + pad * 2);
    // Сдвиг — через transform (без пересчёта раскладки страницы); размер — только если изменился
    hitEl.style.transform = 'translate3d(' + (minX - pad).toFixed(1) + 'px,' + (minY - pad).toFixed(1) + 'px,0)';
    if (Math.abs(bw - hitSize.w) > 2 || Math.abs(bh - hitSize.h) > 2) {
      hitSize.w = bw; hitSize.h = bh;
      hitEl.style.width = bw + 'px';
      hitEl.style.height = bh + 'px';
    }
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

    if (perf.armed && !high && !opening) {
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
    var steps = dt > 0.02 ? 2 : 1, h = dt / steps;
    for (var st = 0; st < steps; st++) {
      spring(springX, pointer.tx, 26, 8.5, h);
      spring(springY, pointer.ty, 26, 8.5, h);
      spring(springH, hoverTarget, 38, 9, h);
    }
    pointer.x = springX.p;
    pointer.y = springY.p;
    hover = clamp(springH.p, -0.05, 1.1);
    var hoverPos = Math.max(0, hover);

    // Мягко догоняем значения из скролла (scrub уже сглажен — это «довесок» инерции)
    var activity = Math.abs(pointer.tx - pointer.x) + Math.abs(pointer.ty - pointer.y) +
      Math.abs(springX.v) + Math.abs(springY.v) + Math.abs(springH.v) +
      Math.abs(hoverTarget - hover) + Math.abs(spinVel) * 0.2 + params.zoom;
    for (var key in params) {
      activity += Math.abs(params[key] - smooth[key]);
      smooth[key] += (params[key] - smooth[key]) * kParam;
    }
    var S = smooth;
    var intro = params.intro;
    var z = params.zoom;           // без сглаживания: им управляет gsap
    var calm = 1 - z;              // во время «влёта» гасим покачивания

    // Раскладка
    stage.position.set(view.baseX, view.baseY, 0);
    stage.scale.setScalar(view.baseS * S.scale * (1 + hover * 0.035));

    // Появление: коробка поднимается и разворачивается
    giftSpin.scale.setScalar(0.55 + intro * 0.45);
    giftSpin.visible = intro > 0.01;

    // Парение, подъём, наклон за курсором
    giftFloat.position.y = Math.sin(time * 0.9) * 0.07 * motion * calm + S.lift * 1.1 + hover * 0.06 - (1 - intro) * 0.9;
    giftFloat.rotation.x = (-pointer.y * 0.16 + S.tiltX) * calm + Math.sin(time * 0.7) * 0.02 * motion;
    giftFloat.rotation.z = -pointer.x * 0.06 * calm + Math.sin(time * 0.5) * 0.02 * motion;

    // Вращение: ракурс 3/4 + курсор + скролл + инерция; при «влёте» — лицом к камере
    spinVel *= Math.exp(-dt * 2.4);
    spinExtra += spinVel * dt;
    var yaw = -0.5 + pointer.x * 0.35 + S.heroSpin + S.spin + spinExtra +
      (1 - intro) * -1.4 + Math.sin(time * 0.3) * 0.06 * motion + hover * 0.22;
    giftSpin.rotation.y = yaw * calm - 0.12 * z;

    // Крышка: наведение приподнимает её, скролл/клик открывает
    var open = S.lidOpen;
    lidPivot.rotation.x = -(open * 1.75 + hover * 0.14 * (1 - open));
    lidPivot.position.y = LID_Y + open * 0.22 + hover * 0.05;
    tissue.visible = open > 0.015 || hover > 0.05;

    // Открытка поднимается только при открытой крышке
    var cardV = Math.min(S.card, open * 1.4);
    card.visible = cardV > 0.01;
    card.position.y = G.H - 0.42 + cardV * 0.82;

    // Свет изнутри
    var glow = Math.max(S.glow, hover * 0.42);
    glowSprite.visible = glow > 0.01;
    glowSprite.material.opacity = Math.min(1, glow) * 0.7;
    glowSprite.scale.setScalar(2.4 + glow * 1.3);
    var em = Math.min(1, glow);
    tissue.material.emissive.copy(GLOW_COLOR).multiplyScalar(em * 0.32);
    card.material.emissive.copy(GLOW_COLOR).multiplyScalar(em * 0.18);

    // Блик за курсором: при наведении ярче — матовая крышка «оживает»,
    // атлас ленты и золото переливаются
    sheen.position.set(pointer.x * 7, 2.5 - pointer.y * 4, 7);
    sheen.intensity = 0.22 + hoverPos * 0.3 + Math.min(0.15, Math.abs(springX.v) * 0.03);
    ribbonMat.envMapIntensity = 0.85 + hoverPos * 0.2;
    lidMat.roughness = 0.62 - hoverPos * 0.08;

    // Цвета коробки и ленты по палитрам
    mixPalette(boxPalette, S.boxMix, tmpColor);
    bodyMat.color.copy(tmpColor);
    lidMat.color.copy(tmpColor);
    mixPalette(ribbonPalette, S.ribbonMix, ribbonMat.color);

    // Тень реагирует на высоту коробки
    var height = giftFloat.position.y;
    var bs = 1 + Math.max(0, height) * 0.35;
    blob.scale.set(bs, bs, 1);
    blob.material.opacity = clamp(0.9 - height * 0.5, 0.15, 1) * intro * calm;

    // Пыль медленно поднимается в тёплом свете
    if (dust && dust.visible) {
      var pa = dust.geometry.attributes.position.array;
      var boost = 1 + hover * 1.5 + glow * 2;
      for (var i = 0; i < dustData.length; i++) {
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

    // Камера: при переходе «влетает» сверху в открытую коробку
    if (z > 0.0001) {
      gift.updateMatrixWorld(true);
      boxTop.set(0, G.H + 0.2, 0);
      gift.localToWorld(boxTop);
      camTarget.set(boxTop.x, boxTop.y + 1.6 * stage.scale.x, boxTop.z + 1.1 * stage.scale.x);
      camera.position.lerpVectors(CAM, camTarget, z);
      lookTarget.lerpVectors(LOOK, boxTop, Math.min(1, z * 1.4));
      camera.lookAt(lookTarget);
    } else if (camera.position.distanceToSquared(CAM) > 1e-8) {
      camera.position.copy(CAM);
      camera.lookAt(LOOK);
    }

    // Зона наведения — раз в несколько кадров (дёшево: 8 точек)
    if (hitEl && (hitFrame++ % 8 === 0)) positionHit();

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

  api.setHover = function (v) { if (!opening) hoverTarget = v ? 1 : 0; };

  // Открыть коробку и «влететь» в неё. Возвращает задержку (с) до начала шторки.
  api.open = function () {
    if (opening) return 0;
    opening = true;
    hoverTarget = 1;
    if (!window.gsap || reduced) { params.lidOpen = 1; params.glow = 1; return 0; }
    gsap.to(params, { lidOpen: 1, glow: 1.8, duration: 0.95, ease: 'power3.inOut', overwrite: 'auto' });
    gsap.to(params, { zoom: 1, duration: 1.5, ease: 'power3.in', delay: 0.1, overwrite: 'auto' });
    return 0.5;
  };

  // Центр коробки на экране (откуда «разливается» свет при переходе)
  api.screenPoint = function () {
    gift.updateMatrixWorld(true);
    boxTop.set(0, G.H, 0);
    gift.localToWorld(boxTop);
    var p = boxTop.clone().project(camera);
    return { x: toScreenX(p.x), y: toScreenY(p.y) };
  };

  // Сброс (например, вернулись на страницу кнопкой «Назад»)
  api.reset = function () {
    opening = false;
    hoverTarget = 0;
    if (window.gsap) gsap.killTweensOf(params);
    params.zoom = 0; params.lidOpen = 0; params.glow = 0; params.intro = 1;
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
  // коробки, наведения или открытия крышки (короткие «замирания»).
  // Экран в это время закрыт прелоадером или шторкой.
  function warmUp() {
    var objs = [giftSpin, tissue, card, glowSprite];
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
      redraw(cardTex, drawCard);
    }).catch(noop);
  }

  /* ------------------------------------------------------------------------
     Процедурные текстуры
     ------------------------------------------------------------------------ */

  // Бумага коробки: мелкое зерно. withShade — «нарисованная» тень от крышки и у дна.
  // (UV боковых стенок ExtrudeGeometry: v = 1 + фаска − высота, поэтому верх стенки
  //  оказывается внизу холста, а низ стенки — вверху.)
  function paperTexture(withShade) {
    var size = Q.tex;
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d');
    var img = g.createImageData(size, size);
    for (var i = 0; i < img.data.length; i += 4) {
      var v = 232 + Math.random() * 23;
      img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    if (withShade) {
      var yLid = (1 - (1 + G.B - LID_Y)) * size;          // нижний край крышки
      var yFade = (1 - (1 + G.B - (LID_Y - 0.17))) * size; // где тень растворяется
      var grd = g.createLinearGradient(0, yFade, 0, yLid);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(1, 'rgba(0,0,0,0.5)');
      g.fillStyle = grd;
      g.fillRect(0, yFade, size, yLid - yFade);
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(0, yLid, size, size - yLid);
      var ao = g.createLinearGradient(0, 0, 0, size * 0.12);
      ao.addColorStop(0, 'rgba(0,0,0,0.3)');
      ao.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = ao;
      g.fillRect(0, 0, size, size * 0.12);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  // Текстура из canvas с функцией рисования (перерисовывается после загрузки шрифтов)
  function textTexture(w, h, draw) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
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

  // Тиснение: белые буквы на прозрачном фоне (цвет даёт металл материала)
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

  // Радиальный градиент (свечение, мягкая тень). asData — для alphaMap (без sRGB)
  function radialTexture(inner, outer, asData) {
    var size = 128;
    var c = document.createElement('canvas');
    c.width = c.height = size;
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
