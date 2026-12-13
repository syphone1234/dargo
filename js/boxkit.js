/* ==========================================================================
   boxkit.js — «конструктор» люксовой коробки dargo (three.js r152, глобальный THREE).

   Одна и та же коробка нужна в двух местах:
   • scene.js   — главная: коробка с распаковкой и историей при прокрутке;
   • fitting.js — упаковка: 3D-примерочная, коробку можно крутить и красить.
   Чтобы не дублировать код, общие детали живут здесь:
   • размеры коробки (dims);
   • помощники геометрии: скруглённый блок, U-профиль ленты, лента вдоль кривой,
     склейка геометрий в одну (меньше вызовов отрисовки);
   • процедурные текстуры: «кожа», верх крышки со скошенными швами и строчкой,
     табличка «ДАРГО», золотое тиснение, мягкие градиенты;
   • материалы (кожа, атлас с «тканевым» отливом, шампань, золото);
   • крышка целиком: корпус, верх, табличка, лента с бантом и мягкой тенью;
   • «студия» для отражений (вместо HDR-файла).

   Использование:
     var K = DargoKit(THREE, renderer, { tex: 512, top: 2048, segs: 72, box: '#2A211C', ribbon: '#1F2A55' });
     var lid = K.buildLid();            // { group, mesh, ribbon }
     scene.environment = K.buildEnvironment();
     K.refreshText();                   // после загрузки шрифтов — перерисовать надписи
   ========================================================================== */
(function () {
  'use strict';

  // Размеры коробки (в условных единицах сцены)
  function dims() {
    return {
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
      PX: -0.22                 // табличка чуть левее центра — чтобы бант её не закрывал
    };
  }

  function DargoKit(THREE, renderer, opts) {
    opts = opts || {};
    var G = opts.dims || dims();
    var texSize = opts.tex || 512;        // плитка «кожи»
    var topSize = opts.top || 2048;       // текстура верха крышки (крупная — без пикселей)
    var segs = opts.segs || 72;           // сегменты лент банта
    var plateText = opts.plateText || 'ДАРГО';
    var plateSub = opts.plateSub || 'ПОДАРКИ С ЗАБОТОЙ';

    // Детерминированный «случайный» генератор: фактура одинакова при каждой загрузке
    var seed = opts.seed || 11;
    function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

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
    function ribbonStrip(curve, n, width, getDir, taper, twist, vcut) {
      var cols = vcut ? 3 : 2;
      var pos = [], uv = [], idx = [];
      var p = new THREE.Vector3(), t = new THREE.Vector3(), w = new THREE.Vector3();
      var q = new THREE.Quaternion();
      for (var i = 0; i <= n; i++) {
        var u = i / n;
        curve.getPointAt(u, p);
        curve.getTangentAt(u, t);
        getDir(u, p, t, w);
        w.addScaledVector(t, -w.dot(t)).normalize(); // ширина всегда ⟂ касательной
        if (twist) { q.setFromAxisAngle(t, twist(u)); w.applyQuaternion(q); }
        var hw = width * (taper ? taper(u) : 1);
        for (var j = 0; j < cols; j++) {
          var s = j / (cols - 1) - 0.5;           // −0.5…0.5 поперёк ленты
          var back = (i === n && vcut) ? vcut * (1 - Math.abs(s) * 2) : 0;
          pos.push(
            p.x + w.x * s * hw - t.x * back,
            p.y + w.y * s * hw - t.y * back,
            p.z + w.z * s * hw - t.z * back
          );
          uv.push(u, s + 0.5);
        }
        if (i < n) {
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
    // Светлая (≈ белая) — цвет даёт материал, поэтому коробку можно перекрашивать.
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
          // «Зерно» кожи: светлые бугорки с тёмными бороздками между ними.
          // Перепад небольшой — фактура читается вблизи, но не «рябит» издалека
          var v = 228 + Math.pow(b, 0.6) * 18 + s * 4 + (rand() - 0.5) * 2;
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
      emboss(plateText, Math.round(h * 0.25), h * 0.55, h * 0.05, 600, 'Unbounded, "Arial Black", sans-serif');
      g.fillStyle = 'rgba(138,106,63,0.8)';
      g.fillRect(w / 2 - w * 0.12, h * 0.64, w * 0.24, 2);
      emboss(plateSub, Math.round(h * 0.07), h * 0.76, h * 0.018, 500, 'Onest, Arial, sans-serif');
    }

    // Тиснение на стенке: белые буквы на прозрачном фоне (цвет даёт металл материала)
    function drawFoil(g, w) {
      g.fillStyle = '#fff';
      g.textBaseline = 'alphabetic';
      g.font = '600 120px Unbounded, "Arial Black", sans-serif';
      spacedText(g, plateText, w / 2, 168, 26);
      g.fillRect(w / 2 - 150, 206, 300, 3);
      g.font = '500 40px Onest, Arial, sans-serif';
      spacedText(g, plateSub, w / 2, 274, 11);
    }

    // Вертикальный градиент (alphaMap: верх — непрозрачно, низ — прозрачно)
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

    /* ------------------------------------------------------------------------
       Материалы
       ------------------------------------------------------------------------ */
    var boxColor = new THREE.Color(opts.box || '#2A211C');

    // «Кожа»: мелкая фактура и рельеф из одной плитки (UV стенок — в единицах сцены)
    var leather = leatherTexture(texSize);
    leather.repeat.set(1.6, 1.6);
    var boxMat = new THREE.MeshStandardMaterial({
      color: boxColor.clone(),
      map: leather,
      bumpMap: leather,
      bumpScale: 0.05,           // рельеф «кожи» едва заметный: мелкий шум не должен рябить
      roughness: 0.56,           // сатиновая кожа: мягкий, но заметный блик
      metalness: 0,
      envMapIntensity: 0.75
    });
    // Верх крышки: 4 скошенные панели, строчка по краю, углубление под табличку
    var topTex = textTexture(topSize, Math.round(topSize * (G.LD - 0.07) / (G.LW - 0.07)), drawLidTop);
    var lidTopMat = new THREE.MeshStandardMaterial({
      color: boxColor.clone(),
      map: topTex,
      bumpMap: topTex,
      bumpScale: 0.3,
      roughness: 0.5,
      envMapIntensity: 0.8
    });
    // Табличка цвета шампань с тиснением
    var plateMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(opts.plate || '#D9C3A0'), roughness: 0.4, metalness: 0.3, envMapIntensity: 1
    });
    var plateTex = textTexture(1024, Math.round(1024 * G.PD / G.PW), drawPlate);
    var plateTopMat = new THREE.MeshStandardMaterial({
      map: plateTex, bumpMap: plateTex, bumpScale: 0.6, roughness: 0.38, metalness: 0.3, envMapIntensity: 1.1
    });
    // Атлас: «тканевый» отлив (sheen) + отражения студии
    var ribbonMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(opts.ribbon || '#1F2A55'),
      roughness: 0.42,
      metalness: 0.05,
      sheen: 0.7,
      sheenRoughness: 0.35,
      sheenColor: new THREE.Color(0xffffff),
      envMapIntensity: 0.55,
      side: THREE.DoubleSide
    });
    // Золотое тиснение на передней стенке: металл, форма букв — из альфа-канала
    var foilTex = textTexture(1024, 320, drawFoil);
    var foilMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(opts.foil || '#D8B57A'),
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
       Крышка: корпус, верх со швами, табличка, лента с бантом.
       Начало координат — центр нижней кромки крышки. Вся лента и бант
       склеены в ОДНУ геометрию (один вызов отрисовки).
       ------------------------------------------------------------------------ */
    function buildLid() {
      var lid = new THREE.Group();

      var lidMesh = new THREE.Mesh(roundedBlock(G.LW, G.LD, G.LH, G.R + 0.02, 0.026), boxMat);
      lid.add(lidMesh);

      var lidTop = new THREE.Mesh(new THREE.PlaneGeometry(G.LW - 0.07, G.LD - 0.07), lidTopMat);
      lidTop.rotation.x = -Math.PI / 2;
      lidTop.position.y = G.LH + 0.0015;
      lid.add(lidTop);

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
        petalCurve, segs, G.RW * 1.1,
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
        ribbonParts.push(ribbonStrip(curve, segs, G.RW * 0.92,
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

      return { group: lid, mesh: lidMesh, ribbon: lidRibbon };
    }

    // Надписи (табличка, тиснение) перерисовываем, когда загрузятся шрифты
    function refreshText() {
      redraw(plateTex, drawPlate);
      redraw(foilTex, drawFoil);
    }

    // Цвет атласа: отлив (sheen) — тот же цвет, высветленный к белому
    var WHITE = new THREE.Color(0xffffff);
    function syncSheen() { ribbonMat.sheenColor.copy(ribbonMat.color).lerp(WHITE, 0.3); }
    syncSheen();

    return {
      G: G,
      rand: rand,
      // геометрия
      roundedRect: roundedRect,
      roundedBlock: roundedBlock,
      uRibbon: uRibbon,
      ribbonStrip: ribbonStrip,
      tint: tint,
      mergeGeometries: mergeGeometries,
      transformed: transformed,
      // текстуры
      makeCanvas: makeCanvas,
      textTexture: textTexture,
      redraw: redraw,
      spacedText: spacedText,
      gradientTexture: gradientTexture,
      radialTexture: radialTexture,
      buildEnvironment: buildEnvironment,
      // материалы
      mats: { box: boxMat, lidTop: lidTopMat, plate: plateMat, plateTop: plateTopMat, ribbon: ribbonMat, foil: foilMat },
      syncSheen: syncSheen,
      // сборка
      buildLid: buildLid,
      refreshText: refreshText
    };
  }

  DargoKit.dims = dims;
  window.DargoKit = DargoKit;
})();
