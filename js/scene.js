/* ==========================================================================
   scene.js — 3D-сцена «Дарго» (three.js r152, глобальный THREE)

   Всё строится кодом, без моделей и HDR:
   • коробка и крышка: ExtrudeGeometry скруглённого прямоугольника с фаской;
   • ленты: U-образные профили, «обнимающие» коробку и крышку;
   • пышный бант: 15 петель-лент (собственная геометрия ленты) + узелок + хвостики;
   • конфетти: InstancedMesh (один draw call), отдельный «залп» конфетти;
   • фигурки вокруг: звёзды, сердечки, шарики;
   • мягкое окружение для бликов: PMREM из процедурной «студии».

   Наружу: window.DargoScene
     .params        — числа, которые анимирует scroll.js (spin, lidOpen, ribbonMix…)
     .setStep(i,d)  — сообщение «начался шаг i» (d — направление скролла)
     .burst(power)  — залп конфетти из коробки
     .setActive(b)  — включить/выключить рендер (когда сцена закрыта контентом)
   ========================================================================== */
(function () {
  'use strict';

  var D = window.DARGO || {};
  var SC = D.scene || {};
  var canvas = document.getElementById('scene');

  function noop() {}

  // Параметры, которые анимирует scroll.js. Сцена плавно догоняет их каждый кадр.
  var params = {
    intro: 0,      // 0→1 появление подарка после прелоадера
    heroSpin: 0,   // поворот при уходе с первого экрана
    spin: 0,       // поворот по шагам «Как это работает» (радианы)
    tiltX: 0,      // наклон вперёд/назад
    ribbonMix: 0,  // 0…N-1 — положение в палитре цветов ленты
    lidOpen: 0,    // 0 закрыто … 1 открыто
    glow: 0,       // свечение внутри коробки
    lift: 0,       // подъём подарка («улетает к получателю»)
    scale: 1,      // дополнительный масштаб
    offsetX: 0,    // смещение в долях видимой ширины
    offsetY: 0     // смещение в долях видимой высоты
  };

  // Публичный API (заглушка на случай отсутствия WebGL)
  var api = window.DargoScene = {
    ready: false,
    params: params,
    setStep: noop,
    burst: noop,
    setActive: noop,
    refresh: noop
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
     Настройки качества: на телефоне меньше частиц и теней
     ------------------------------------------------------------------------ */
  var isMobile = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var Q = {
    dpr: Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2),
    confetti: isMobile ? 55 : 170,
    shapes: isMobile ? 8 : 16,
    burst: isMobile ? 70 : 150,
    shadow: isMobile ? 1024 : 2048,
    segs: isMobile ? 40 : 72  // сегменты лент банта
  };
  if (reduced) Q.confetti = Math.round(Q.confetti * 0.4);

  var COLORS = {
    box: SC.boxColor || '#FF6B4A',
    pattern: SC.boxPattern || '#FFF4E4',
    ribbons: SC.ribbonPalette || ['#FFB84D', '#FFF4E4', '#D9406B'],
    confetti: SC.confetti || ['#FF6B4A', '#FFB84D', '#D9406B', '#FFF4E4', '#FFD59A'],
    cocoa: '#3A2418'
  };

  /* ------------------------------------------------------------------------
     Рендерер, сцена, камера
     ------------------------------------------------------------------------ */
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: Q.dpr < 2,   // при dpr 2 сглаживание почти не нужно, экономим
      alpha: true,
      powerPreference: 'high-performance'
    });
  } catch (e) { fail(); return; }

  renderer.setPixelRatio(Q.dpr);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Без ACES: он «выбеливает» коралл. Яркость регулируется светом ниже.
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  camera.position.set(0, 1.5, 12);
  camera.lookAt(0, 0, 0);

  // Тёплая «студия» для отражений (вместо HDR-файла)
  scene.environment = buildEnvironment();

  /* ------------------------------------------------------------------------
     Свет
     ------------------------------------------------------------------------ */
  scene.add(new THREE.HemisphereLight(0xfff3e4, 0xffb79a, 0.55));

  var rim = new THREE.DirectionalLight(0xffc9a8, 0.7);
  rim.position.set(-6, 3, -5);
  scene.add(rim);

  /* ------------------------------------------------------------------------
     Иерархия:
     stage (позиция/масштаб под раскладку экрана)
       ├ keyLight, ground
       ├ giftFloat (парение, наклон за курсором)
       │   └ giftSpin (вращение)
       │       └ gift (коробка, крышка, бант)
       ├ burst (залп конфетти)
       └ shapes (звёзды, сердечки, шарики)
     ------------------------------------------------------------------------ */
  var stage = new THREE.Group();
  scene.add(stage);

  // Основной свет с мягкими тенями — живёт в stage, чтобы тень всегда «держала» подарок
  var key = new THREE.DirectionalLight(0xfff6ec, 1.05);
  key.position.set(3, 7, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(Q.shadow, Q.shadow);
  var sc = key.shadow.camera;
  sc.left = -3.2; sc.right = 3.2; sc.top = 3.2; sc.bottom = -3.2; sc.near = 1; sc.far = 20;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  stage.add(key);
  stage.add(key.target);

  var giftFloat = new THREE.Group();
  var giftSpin = new THREE.Group();
  var gift = new THREE.Group();
  stage.add(giftFloat);
  giftFloat.add(giftSpin);
  giftSpin.add(gift);

  /* ------------------------------------------------------------------------
     Размеры подарка
     ------------------------------------------------------------------------ */
  var G = {
    W: 2.0,          // ширина = глубина коробки
    H: 1.45,         // высота коробки
    R: 0.2,          // скругление углов в плане
    B: 0.06,         // фаска коробки
    LW: 2.14,        // ширина крышки
    LH: 0.42,        // высота крышки
    LB: 0.07,        // фаска крышки
    lidOverlap: 0.18,// насколько крышка надета на коробку
    T: 0.028,        // толщина ленты
    BW: 0.34         // ширина ленты
  };
  var LID_Y = G.H - G.lidOverlap;          // низ крышки
  var GIFT_TOP = LID_Y + G.LH;             // верх крышки
  gift.position.y = -(GIFT_TOP + 0.55) / 2; // центрируем подарок вместе с бантом

  /* ------------------------------------------------------------------------
     Материалы
     ------------------------------------------------------------------------ */
  var Mat = isMobile ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial;

  var paperTex = makePaperTexture();
  var boxMat = new Mat({
    color: 0xffffff,
    map: paperTex,
    roughness: 0.55,
    envMapIntensity: 0.7
  });
  if (!isMobile) { boxMat.clearcoat = 0.35; boxMat.clearcoatRoughness = 0.4; }

  var ribbonPalette = COLORS.ribbons.map(function (c) { return new THREE.Color(c); });
  var ribbonMat = new Mat({
    color: ribbonPalette[0].clone(),
    roughness: 0.32,
    metalness: 0.05,
    envMapIntensity: 1.0,
    side: THREE.DoubleSide
  });
  if (!isMobile) {
    // «Атлас»: sheen даёт мягкий тканевый блик
    ribbonMat.sheen = 1;
    ribbonMat.sheenRoughness = 0.35;
    ribbonMat.sheenColor = new THREE.Color('#ffffff');
    ribbonMat.clearcoat = 0.2;
  }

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

  // «Коробочное» тело: скруглённый в плане блок с фаской, низ на y=0, верх на y=h
  function roundedBlock(w, h, r, bevel) {
    var shape = roundedRect(new THREE.Shape(), w - bevel * 2, w - bevel * 2, Math.max(0.01, r - bevel));
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: h - bevel * 2,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 5,
      curveSegments: 10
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
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
      curveSegments: 8
    });
    geo.translate(0, 0, -width / 2);
    return geo;
  }

  // Плоская лента вдоль кривой (для петель банта и хвостиков)
  // getDir(u, point, tangent, out) задаёт направление ширины ленты
  function ribbonStrip(curve, segs, width, getDir, taper, twist) {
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
      var hw = width * (taper ? taper(u) : 1) * 0.5;
      pos.push(p.x + w.x * hw, p.y + w.y * hw, p.z + w.z * hw,
               p.x - w.x * hw, p.y - w.y * hw, p.z - w.z * hw);
      uv.push(u, 0, u, 1);
      if (i < segs) {
        var a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  function mesh(geo, mat, cast, receive) {
    var m = new THREE.Mesh(geo, mat);
    m.castShadow = cast !== false;
    m.receiveShadow = receive !== false;
    return m;
  }

  /* ------------------------------------------------------------------------
     Коробка
     ------------------------------------------------------------------------ */
  gift.add(mesh(roundedBlock(G.W, G.H, G.R, G.B), boxMat));

  // Две ленты на коробке (крест-накрест), открыты сверху — под крышкой их не видно
  var bodyRibbonA = mesh(uRibbon(G.W, G.H, G.T, G.B, G.BW), ribbonMat);
  var bodyRibbonB = mesh(uRibbon(G.W, G.H, G.T, G.B, G.BW), ribbonMat);
  bodyRibbonB.rotation.y = Math.PI / 2;
  gift.add(bodyRibbonA, bodyRibbonB);

  // Мятая бумага тишью внутри (видна, когда крышка открыта)
  var tissue = (function () {
    var geo = new THREE.PlaneGeometry(G.W - 0.28, G.W - 0.28, 22, 22);
    geo.rotateX(-Math.PI / 2);
    var pa = geo.attributes.position;
    for (var i = 0; i < pa.count; i++) {
      var x = pa.getX(i), z = pa.getZ(i);
      var r2 = (x * x + z * z) / ((G.W / 2) * (G.W / 2));
      var y = 0.06 * Math.sin(x * 7.3 + z * 2.1) * Math.cos(z * 6.1 - x * 1.7) +
              0.025 * Math.sin(x * 19 + z * 13) + 0.16 * Math.max(0, 1 - r2);
      pa.setY(i, y);
    }
    geo.computeVertexNormals();
    var m = mesh(geo, new THREE.MeshStandardMaterial({ color: '#FFF6EA', roughness: 0.95, flatShading: true }), false, true);
    m.position.y = G.H - 0.02;
    m.visible = false;
    return m;
  })();
  gift.add(tissue);

  // Тёплое свечение изнутри: спрайт + точечный свет
  var glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTexture('rgba(255,214,140,1)', 'rgba(255,184,77,0)'),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0
  }));
  glowSprite.position.y = G.H + 0.55;
  glowSprite.scale.set(3.2, 3.2, 1);
  gift.add(glowSprite);

  var glowLight = new THREE.PointLight(0xffc066, 0, 5, 1.5);
  glowLight.position.y = G.H + 0.5;
  gift.add(glowLight);

  /* ------------------------------------------------------------------------
     Крышка: вращается вокруг заднего края (lidPivot)
     ------------------------------------------------------------------------ */
  var lidPivot = new THREE.Group();
  lidPivot.position.set(0, LID_Y, -G.LW / 2);
  gift.add(lidPivot);

  var lid = new THREE.Group();
  lid.position.z = G.LW / 2;
  lidPivot.add(lid);

  lid.add(mesh(roundedBlock(G.LW, G.LH, G.R + 0.03, G.LB), boxMat));

  // Ленты на крышке: перевёрнутый U (верх + бока)
  [0, Math.PI / 2].forEach(function (rot) {
    var geo = uRibbon(G.LW, G.LH, G.T, G.LB, G.BW);
    geo.rotateZ(Math.PI);
    geo.translate(0, G.LH, 0);
    var m = mesh(geo, ribbonMat);
    m.rotation.y = rot;
    lid.add(m);
  });

  /* ------------------------------------------------------------------------
     Пышный бант: кольца петель + узелок + хвостики
     ------------------------------------------------------------------------ */
  var bow = new THREE.Group();
  bow.position.y = G.LH + G.T;
  lid.add(bow);

  // Петля-«лепесток» в плоскости XY, ширина ленты — по Z
  var petalCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.22, 0.27, 0),
    new THREE.Vector3(0.58, 0.45, 0),
    new THREE.Vector3(0.9, 0.38, 0),
    new THREE.Vector3(1.0, 0.13, 0),
    new THREE.Vector3(0.78, -0.03, 0),
    new THREE.Vector3(0.36, -0.03, 0)
  ], true, 'centripetal');

  var petalGeo = ribbonStrip(
    petalCurve, Q.segs, 0.3,
    function (u, p, t, out) { out.set(0, 0, 1); },
    function (u) { return 0.45 + 0.55 * Math.sin(Math.PI * u); },   // сужение у узелка
    function (u) { return 0.35 * Math.sin(Math.PI * 2 * u); }        // лёгкий перекрут
  );

  // Кольца петель: [кол-во, масштаб, угол подъёма, смещение по кругу]
  var rings = [
    [7, 0.84, 0.16, 0],
    [6, 0.74, 0.6, Math.PI / 6],
    [4, 0.6, 1.0, Math.PI / 4],
    [3, 0.46, 1.35, Math.PI / 3]
  ];
  var seed = 7;
  function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

  rings.forEach(function (ring) {
    for (var i = 0; i < ring[0]; i++) {
      var holder = new THREE.Group();
      holder.rotation.y = ring[3] + (i / ring[0]) * Math.PI * 2 + (rand() - 0.5) * 0.25;
      var petal = mesh(petalGeo, ribbonMat);
      petal.scale.setScalar(ring[1] * (0.92 + rand() * 0.16));
      // Порядок: сперва «перекат» вдоль петли (X), затем подъём (Z)
      petal.rotation.set((rand() - 0.5) * 0.9, 0, ring[2] + (rand() - 0.5) * 0.15, 'ZYX');
      holder.add(petal);
      bow.add(holder);
    }
  });

  var knot = mesh(new THREE.SphereGeometry(0.17, 24, 16), ribbonMat);
  knot.scale.set(1, 0.72, 1);
  knot.position.y = 0.06;
  bow.add(knot);

  // Хвостики: лежат на крышке и свисают через край
  [0.55, Math.PI - 0.8].forEach(function (a, n) {
    var dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    var side = new THREE.Vector3(-dir.z, 0, dir.x); // горизонталь ⟂ направлению
    var edge = (G.LW / 2) / Math.max(Math.abs(dir.x), Math.abs(dir.z));
    function pt(r, y, s) { return dir.clone().multiplyScalar(r).add(new THREE.Vector3(0, y, 0)).addScaledVector(side, s); }
    var w = n ? -1 : 1;
    var curve = new THREE.CatmullRomCurve3([
      pt(0.06, 0.03, 0),
      pt(0.4, 0.05, 0.04 * w),
      pt(edge * 0.72, 0.03, -0.03 * w),
      pt(edge + 0.02, -0.03, 0),
      pt(edge + 0.05, -0.2, 0.03 * w),
      pt(edge + 0.06, -0.38, 0)
    ]);
    var geo = ribbonStrip(curve, Q.segs, 0.25,
      function (u, p, t, out) { out.copy(side); },
      function (u) { return 0.85 + 0.25 * u; },
      function (u) { return 0.25 * Math.sin(u * Math.PI * 1.5) * w; }
    );
    bow.add(mesh(geo, ribbonMat));
  });

  /* ------------------------------------------------------------------------
     «Пол»: мягкая размытая тень-пятно под подарком.
     (Тени от света падают только на сам подарок: бант на крышку, лента на коробку.)
     ------------------------------------------------------------------------ */
  var GROUND_Y = gift.position.y - 0.42;

  var blob = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 3.6),
    new THREE.MeshBasicMaterial({
      map: radialTexture('rgba(110,45,20,0.5)', 'rgba(110,45,20,0)'),
      transparent: true,
      depthWrite: false
    })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = GROUND_Y + 0.005;
  stage.add(blob);

  /* ------------------------------------------------------------------------
     Фигурки вокруг: звёзды, сердечки, шарики
     ------------------------------------------------------------------------ */
  var shapeGeos = (function () {
    var star = new THREE.Shape();
    for (var i = 0; i < 10; i++) {
      var ang = (i / 10) * Math.PI * 2 + Math.PI / 2;
      var rad = i % 2 ? 0.09 : 0.21;
      if (i === 0) star.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      else star.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
    }
    star.closePath();
    var starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 3, curveSegments: 4 });
    starGeo.center();

    var h = new THREE.Shape();
    h.moveTo(5, 5);
    h.bezierCurveTo(5, 5, 4, 0, 0, 0);
    h.bezierCurveTo(-6, 0, -6, 7, -6, 7);
    h.bezierCurveTo(-6, 11, -3, 15.4, 5, 19);
    h.bezierCurveTo(12, 15.4, 16, 11, 16, 7);
    h.bezierCurveTo(16, 7, 16, 0, 10, 0);
    h.bezierCurveTo(7, 0, 5, 5, 5, 5);
    var heartGeo = new THREE.ExtrudeGeometry(h, { depth: 3, bevelEnabled: true, bevelThickness: 2, bevelSize: 1.8, bevelSegments: 4, curveSegments: 12 });
    heartGeo.center();
    heartGeo.scale(0.019, 0.019, 0.019);
    heartGeo.rotateZ(Math.PI); // остриём вниз

    var ballGeo = new THREE.SphereGeometry(0.14, 24, 16);
    return [starGeo, heartGeo, ballGeo];
  })();

  var shapeMats = ['#FFB84D', '#D9406B', '#FF6B4A', '#FFF4E4'].map(function (c) {
    var m = new Mat({ color: c, roughness: 0.3, metalness: 0.05, envMapIntensity: 1.1 });
    if (!isMobile) { m.clearcoat = 1; m.clearcoatRoughness = 0.15; }
    return m;
  });

  var shapes = [];
  var shapesGroup = new THREE.Group();
  stage.add(shapesGroup);
  for (var si = 0; si < Q.shapes; si++) {
    var kind = si % 3;
    var m = new THREE.Mesh(shapeGeos[kind], shapeMats[(si + kind) % shapeMats.length]);
    var s = 0.75 + rand() * 0.7;
    m.scale.setScalar(s);
    m.rotation.set(rand() * 6, rand() * 6, rand() * 6);
    shapesGroup.add(m);
    shapes.push({
      mesh: m,
      angle: (si / Q.shapes) * Math.PI * 2 + rand() * 0.4,
      radius: 2.0 + rand() * 1.1,
      y: -1.2 + rand() * 2.9,
      speed: (0.04 + rand() * 0.05) * (rand() > 0.5 ? 1 : -1),
      bob: 0.1 + rand() * 0.15,
      phase: rand() * Math.PI * 2,
      rot: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(1.2)
    });
  }

  /* ------------------------------------------------------------------------
     Конфетти: медленно падает по всему экрану (InstancedMesh)
     ------------------------------------------------------------------------ */
  var confettiMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide, envMapIntensity: 0.8 });
  var confettiGeo = new THREE.PlaneGeometry(0.07, 0.12);
  var confetti = new THREE.InstancedMesh(confettiGeo, confettiMat, Q.confetti);
  confetti.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  confetti.frustumCulled = false;
  scene.add(confetti);

  var confettiColors = COLORS.confetti.map(function (c) { return new THREE.Color(c); });
  var conf = [];
  var bounds = { x: 7, y: 4.5 };
  for (var ci = 0; ci < Q.confetti; ci++) {
    conf.push({
      p: new THREE.Vector3((rand() - 0.5) * 14, (rand() - 0.5) * 9, -5 + rand() * 6.5),
      r: new THREE.Euler(rand() * 6, rand() * 6, rand() * 6),
      vr: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(3),
      fall: 0.2 + rand() * 0.35,
      sway: 0.2 + rand() * 0.4,
      phase: rand() * Math.PI * 2,
      s: 0.7 + rand() * 0.7
    });
    confetti.setColorAt(ci, confettiColors[ci % confettiColors.length]);
  }
  confetti.instanceColor.needsUpdate = true;

  /* ------------------------------------------------------------------------
     Залп конфетти из коробки
     ------------------------------------------------------------------------ */
  var burstMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.08, 0.13), confettiMat, Q.burst);
  burstMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  burstMesh.frustumCulled = false;
  burstMesh.visible = false;
  stage.add(burstMesh);
  var bursts = [];
  for (var bi = 0; bi < Q.burst; bi++) {
    bursts.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), vr: new THREE.Vector3(), life: 0, max: 0 });
    burstMesh.setColorAt(bi, confettiColors[bi % confettiColors.length]);
  }
  burstMesh.instanceColor.needsUpdate = true;
  var burstAlive = 0;

  function burst(power) {
    power = power == null ? 1 : power;
    var count = Math.round(Q.burst * Math.min(1, power));
    var top = giftFloat.position.y + gift.position.y + G.H + 0.2;
    for (var i = 0; i < count; i++) {
      var b = bursts[i];
      var ang = rand() * Math.PI * 2;
      var spread = 0.25 + rand() * 0.75;
      var speed = (3.2 + rand() * 3.4) * (0.7 + power * 0.3);
      b.p.set((rand() - 0.5) * 0.8, top, (rand() - 0.5) * 0.8);
      b.v.set(Math.cos(ang) * spread * speed * 0.55, speed, Math.sin(ang) * spread * speed * 0.55);
      b.r.set(rand() * 6, rand() * 6, rand() * 6);
      b.vr.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(14);
      b.max = 1.8 + rand() * 1.2;
      b.life = 0;
    }
    burstAlive = Math.max(burstAlive, count);
    burstMesh.visible = true;
  }

  /* ------------------------------------------------------------------------
     Взаимодействие: курсор, гироскоп, тап, клик по подарку
     ------------------------------------------------------------------------ */
  var pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  var spinVel = 0, spinExtra = 0;
  var pop = { v: 0 };      // «подпрыгнуть и приоткрыть крышку» по клику
  var hovering = false;
  var raycaster = new THREE.Raycaster();
  var ndc = new THREE.Vector2();
  var giftCenter = new THREE.Vector3();
  var giftSphere = new THREE.Sphere();
  var tapTimer = 0;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function hitGift(clientX, clientY) {
    ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    giftSpin.getWorldPosition(giftCenter);
    giftSphere.set(giftCenter, 1.45 * stage.scale.x);
    return raycaster.ray.intersectsSphere(giftSphere);
  }

  function isInteractive(el) {
    return el && el.closest && el.closest('a, button, input, select, textarea, label, summary, [data-no-gift]');
  }

  window.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse') return;
    pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.ty = -((e.clientY / window.innerHeight) * 2 - 1);
    if (!active) return;
    var h = !isInteractive(e.target) && hitGift(e.clientX, e.clientY);
    if (h !== hovering) {
      hovering = h;
      window.dispatchEvent(new CustomEvent('dargo:gifthover', { detail: h }));
    }
  }, { passive: true });

  // Клик/тап по подарку: подпрыгивает, крутится, приоткрывает крышку и бросает конфетти
  window.addEventListener('click', function (e) {
    if (!active || isInteractive(e.target)) return;
    if (hitGift(e.clientX, e.clientY)) popGift();
  });

  function popGift() {
    spinVel += reduced ? 2 : 9;
    if (!window.gsap || pop.busy) return;
    pop.busy = true;
    gsap.timeline({ onComplete: function () { pop.busy = false; } })
      .to(pop, { v: 1, duration: 0.55, ease: 'back.out(2)' })
      .add(function () { if (!reduced) burst(0.55); }, 0.15)
      .to(pop, { v: 0, duration: 0.9, ease: 'power3.inOut' }, '+=0.5');
  }

  // Тап на телефоне: подарок наклоняется к точке касания и потом возвращается
  window.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse') return;
    requestGyro();
    if (gyroOn) return;
    pointer.tx = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
    pointer.ty = clamp(-((e.clientY / window.innerHeight) * 2 - 1), -1, 1);
    clearTimeout(tapTimer);
    tapTimer = setTimeout(function () { pointer.tx = 0; pointer.ty = 0; }, 1400);
  }, { passive: true });

  // Гироскоп (на iOS нужен запрос разрешения по жесту пользователя)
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
     Раскладка под экран: где стоит подарок и какого он размера
     ------------------------------------------------------------------------ */
  var view = { w: 1, h: 1, baseX: 0, baseY: 0, baseS: 1 };

  function resize() {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    var dist = camera.position.length();
    view.h = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist;
    view.w = view.h * camera.aspect;

    if (camera.aspect < 0.9) {
      // Портрет (телефон): подарок сверху по центру, текст под ним
      view.baseX = 0;
      view.baseY = view.h * 0.2;
      view.baseS = Math.min(0.95, view.w / 3.9, view.h / 8.5);
    } else {
      // Ландшафт: подарок справа
      view.baseX = view.w * 0.23;
      view.baseY = -0.05;
      view.baseS = Math.min(1.25, view.h / 5.2, view.w / 9.5);
    }

    bounds.x = view.w / 2 + 1.5;
    bounds.y = view.h / 2 + 1;
    render();
  }

  /* ------------------------------------------------------------------------
     Цикл анимации
     ------------------------------------------------------------------------ */
  var clock = new THREE.Clock();
  var time = 0;
  var running = false;
  var active = true;
  var rafId = 0;
  var dummy = new THREE.Object3D();
  var smooth = {};
  for (var k in params) smooth[k] = params[k];
  var tmpColor = new THREE.Color();

  // Контроль FPS: если тормозит — понижаем pixelRatio
  var perf = { frames: 0, acc: 0, dpr: Q.dpr };

  function tick() {
    rafId = requestAnimationFrame(tick);
    var dt = Math.min(clock.getDelta(), 1 / 20);
    time += dt;
    update(dt);
    render();

    perf.frames++; perf.acc += dt;
    if (perf.acc > 2) {
      var fps = perf.frames / perf.acc;
      if (fps < 42 && perf.dpr > 1) {
        perf.dpr = Math.max(1, perf.dpr - 0.5);
        renderer.setPixelRatio(perf.dpr);
      }
      perf.frames = 0; perf.acc = 0;
    }
  }

  function update(dt) {
    var kPointer = 1 - Math.exp(-dt * 3.2);
    var kParam = 1 - Math.exp(-dt * 7);
    var motion = reduced ? 0.25 : 1;

    pointer.x += (pointer.tx - pointer.x) * kPointer;
    pointer.y += (pointer.ty - pointer.y) * kPointer;

    // Мягко догоняем значения из скролла (scrub уже сглажен, это «довесок» инерции)
    for (var key in params) smooth[key] += (params[key] - smooth[key]) * kParam;
    var S = smooth;

    // Раскладка
    stage.position.x = view.baseX + S.offsetX * view.w;
    stage.position.y = view.baseY + S.offsetY * view.h;
    stage.scale.setScalar(view.baseS * S.scale);

    // Появление: подарок «выпрыгивает» с вращением
    var intro = params.intro;
    giftSpin.scale.setScalar(Math.max(0.0001, intro));

    // Парение + подъём + наклон за курсором
    var floatY = Math.sin(time * 1.1) * 0.12 * motion;
    giftFloat.position.y = floatY + S.lift * 1.3 + pop.v * 0.35;
    giftFloat.rotation.x = -pointer.y * 0.22 + S.tiltX + Math.sin(time * 0.8) * 0.03 * motion;
    giftFloat.rotation.z = -pointer.x * 0.1 + Math.sin(time * 0.6) * 0.035 * motion;

    // Вращение: базовый ракурс 3/4 + курсор + скролл + инерция от клика
    spinVel *= Math.exp(-dt * 2.4);
    spinExtra += spinVel * dt;
    giftSpin.rotation.y = -0.55 + pointer.x * 0.5 + S.heroSpin + S.spin + spinExtra +
      (1 - intro) * -2.4 + Math.sin(time * 0.35) * 0.08 * motion;

    // Крышка
    var open = Math.max(S.lidOpen, pop.v * 0.45);
    lidPivot.rotation.x = -open * 1.9;
    lidPivot.position.y = LID_Y + open * 0.28;
    tissue.visible = open > 0.02;

    // Свечение изнутри
    var glow = Math.max(S.glow, pop.v * 0.6);
    glowSprite.material.opacity = glow * 0.9;
    glowSprite.visible = glow > 0.01;
    glowLight.intensity = glow * 2.2;

    // Цвет ленты: плавный переход по палитре
    var n = ribbonPalette.length - 1;
    var mix = clamp(S.ribbonMix, 0, n);
    var i0 = Math.floor(mix), i1 = Math.min(n, i0 + 1);
    tmpColor.copy(ribbonPalette[i0]).lerp(ribbonPalette[i1], mix - i0);
    ribbonMat.color.copy(tmpColor);

    // Тень на полу реагирует на высоту подарка
    var height = giftFloat.position.y;
    var bs = 1 + height * 0.35;
    blob.scale.set(bs, bs, 1);
    blob.material.opacity = clamp(0.85 - height * 0.5, 0.15, 1) * intro;

    // Фигурки: медленная орбита, покачивание, параллакс
    for (var i = 0; i < shapes.length; i++) {
      var sh = shapes[i];
      sh.angle += sh.speed * dt * motion;
      var ox = Math.cos(sh.angle) * sh.radius;
      var oz = Math.sin(sh.angle) * sh.radius * 0.6 - 0.4;
      sh.mesh.position.set(
        ox + pointer.x * (oz + 3) * 0.06,
        sh.y + Math.sin(time * 0.9 + sh.phase) * sh.bob * motion + pointer.y * 0.1,
        oz
      );
      sh.mesh.rotation.x += sh.rot.x * dt * motion;
      sh.mesh.rotation.y += sh.rot.y * dt * motion;
      sh.mesh.visible = intro > 0.05;
    }
    shapesGroup.scale.setScalar(Math.min(1, intro * 1.1));

    // Конфетти
    var cm = motion;
    for (var c = 0; c < conf.length; c++) {
      var p = conf[c];
      p.p.y -= p.fall * dt * cm;
      p.p.x += Math.sin(time * p.sway * 2 + p.phase) * 0.25 * dt * cm;
      if (p.p.y < -bounds.y) { p.p.y = bounds.y; p.p.x = (rand() - 0.5) * bounds.x * 2; }
      p.r.x += p.vr.x * dt * cm; p.r.y += p.vr.y * dt * cm; p.r.z += p.vr.z * dt * cm;
      dummy.position.set(p.p.x + pointer.x * 0.3 * (p.p.z + 5) * 0.2, p.p.y, p.p.z);
      dummy.rotation.copy(p.r);
      dummy.scale.setScalar(p.s * intro);
      dummy.updateMatrix();
      confetti.setMatrixAt(c, dummy.matrix);
    }
    confetti.instanceMatrix.needsUpdate = true;

    // Залп
    if (burstMesh.visible) {
      var alive = 0;
      for (var b = 0; b < burstAlive; b++) {
        var q = bursts[b];
        if (q.life < q.max) {
          q.life += dt;
          q.v.y -= 7.5 * dt;                 // гравитация
          q.v.multiplyScalar(1 - 1.6 * dt);   // сопротивление воздуха
          q.p.addScaledVector(q.v, dt);
          q.r.x += q.vr.x * dt; q.r.y += q.vr.y * dt; q.r.z += q.vr.z * dt;
          var fade = 1 - Math.pow(q.life / q.max, 3);
          dummy.position.copy(q.p);
          dummy.rotation.copy(q.r);
          dummy.scale.setScalar(Math.max(0.0001, fade));
          alive++;
        } else {
          dummy.scale.setScalar(0.0001);
        }
        dummy.updateMatrix();
        burstMesh.setMatrixAt(b, dummy.matrix);
      }
      burstMesh.instanceMatrix.needsUpdate = true;
      if (!alive) { burstMesh.visible = false; burstAlive = 0; }
    }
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
     Публичный API для scroll.js
     ------------------------------------------------------------------------ */
  var lastStep = -1;
  api.setStep = function (i, dir) {
    if (i === lastStep) return;
    var prev = lastStep;
    lastStep = i;
    // Шаг «Доставка»: залп конфетти из открытой коробки (только при скролле вперёд)
    if (i === 3 && prev === 2 && dir > 0 && !reduced) burst(1);
    // Лёгкий «толчок» вращения при смене шага
    if (prev !== -1) spinVel += (dir > 0 ? 1 : -1) * (reduced ? 0.3 : 1.4);
  };
  api.burst = burst;
  api.setActive = function (v) {
    active = !!v;
    canvas.classList.toggle('is-paused', !active);
    if (!active && hovering) {
      hovering = false;
      window.dispatchEvent(new CustomEvent('dargo:gifthover', { detail: false }));
    }
    if (active) start(); else stop();
  };
  api.refresh = resize;
  api.ready = true;

  /* ------------------------------------------------------------------------
     Старт: компилируем шейдеры, рисуем первый кадр, ждём конца прелоадера
     ------------------------------------------------------------------------ */
  resize();
  renderer.compile(scene, camera);
  start();

  function playIntro() {
    if (window.gsap && !reduced) {
      gsap.to(params, { intro: 1, duration: 1.8, ease: 'elastic.out(1, 0.6)', delay: 0.15 });
    } else {
      params.intro = 1;
    }
  }
  if (window.DARGO_READY) playIntro();
  else window.addEventListener('dargo:ready', playIntro, { once: true });

  /* ------------------------------------------------------------------------
     Процедурные текстуры
     ------------------------------------------------------------------------ */

  // Обёрточная бумага: коралловый фон, кремовые горошки и звёздочки
  function makePaperTexture() {
    var size = 256;
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d');
    g.fillStyle = COLORS.box;
    g.fillRect(0, 0, size, size);
    g.fillStyle = COLORS.pattern;
    for (var y = 0; y < 4; y++) {
      for (var x = 0; x < 4; x++) {
        var cx = x * 64 + (y % 2) * 32 + 16, cy = y * 64 + 16;
        g.globalAlpha = 0.5;
        if ((x + y) % 3 === 0) drawStar(g, cx, cy, 9, 4);
        else { g.beginPath(); g.arc(cx, cy, 5, 0, Math.PI * 2); g.fill(); }
      }
    }
    g.globalAlpha = 1;
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.85, 0.85);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  function drawStar(g, cx, cy, R, r) {
    g.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      var rad = i % 2 ? r : R;
      g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    g.closePath();
    g.fill();
  }

  // Радиальный градиент (свечение, мягкая тень)
  function radialTexture(inner, outer) {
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
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Процедурное окружение: тёплый градиентный купол + «софтбоксы» → PMREM
  function buildEnvironment() {
    var envScene = new THREE.Scene();
    var geo = new THREE.SphereGeometry(10, 32, 16);
    var colors = [];
    var top = new THREE.Color('#FFF8EE'), mid = new THREE.Color('#FFD9B8'), bottom = new THREE.Color('#E8866A');
    var c = new THREE.Color();
    var pa = geo.attributes.position;
    for (var i = 0; i < pa.count; i++) {
      var t = pa.getY(i) / 10; // −1…1
      if (t > 0) c.copy(mid).lerp(top, t); else c.copy(mid).lerp(bottom, -t);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    envScene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));

    // Яркие панели дают красивые блики на ленте и лаке
    [[-5, 5, 5, 5, 3, 3.2], [6, 3, 2, 3, 4, 2.2], [0, 8, -2, 6, 2, 2.6]].forEach(function (s) {
      var panel = new THREE.Mesh(new THREE.PlaneGeometry(s[3], s[4]), new THREE.MeshBasicMaterial({ color: new THREE.Color(s[5], s[5], s[5]), side: THREE.DoubleSide }));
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
