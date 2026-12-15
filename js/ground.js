/* 飞机地面路径：接地后的滑跑/脱离/滑行关键帧编辑
   只读写 mission.aircraft.ground，不改场景里的进近与复飞。 */
(function () {
  var M = window.IRIS_MODEL;
  var store = null;
  var host = null;
  var railRoot = null;
  var panelRoot = null;
  var selected = 0;
  var playing = false;
  var playT = 0;
  var raf = 0;
  var lastNow = 0;
  var dragging = null;
  var dragRaf = 0;

  /* 舞台、左栏、右栏三块各在自己的容器里，按需查 */
  function q(sel) {
    return (host && host.querySelector(sel)) ||
      (panelRoot && panelRoot.querySelector(sel)) ||
      (railRoot && railRoot.querySelector(sel)) || null;
  }

  var VB = { w: 980, h: 540, pad: 42 };
  var B = { xMin: -120, xMax: 200, zMin: -1300, zMax: 1300 };

  function esc(v) { return window.IRIS_ESCAPE(v == null ? '' : String(v)); }
  function round(v, d) { var k = Math.pow(10, d || 0); return Math.round(v * k) / k; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function innerW() { return VB.w - VB.pad * 2; }
  function innerH() { return VB.h - VB.pad * 2; }

  function sx(z) { return VB.pad + (z - B.zMin) / (B.zMax - B.zMin) * innerW(); }
  function sy(x) { return VB.pad + (B.xMax - x) / (B.xMax - B.xMin) * innerH(); }
  function zFromSvg(px) { return B.zMin + (px - VB.pad) / innerW() * (B.zMax - B.zMin); }
  function xFromSvg(py) { return B.xMax - (py - VB.pad) / innerH() * (B.xMax - B.xMin); }

  function ground() { return store.mission.aircraft.ground; }
  function points() { return ground().points; }
  function selectedPoint() { return points()[selected] || points()[0]; }
  function kindLabel(id) {
    for (var i = 0; i < M.GROUND_KINDS.length; i++) if (M.GROUND_KINDS[i].id === id) return M.GROUND_KINDS[i].label;
    return id;
  }

  /* ------------------------------------------------------------------ 视图 */

  function init(s) {
    store = s;
    host = document.getElementById('groundView');
    store.on('mission', function (p) {
      var src = p && p.source;
      if (src === 'ground') { liveUpdate(); return; }
      if (src === 'drag' || src === 'layout' || src === 'view' || src === 'timeline' || src === 'tower') return;
      render();
    });
    render();
  }

  function open() {
    if (!store || !store.mission) return;
    if (!host.querySelector('.ground-body')) render();
    requestAnimationFrame(paintPlayhead);
  }

  /* 中间舞台只放跑道示意；参数在右栏，航点列表在左栏 */
  function render() {
    if (!host || !store || !store.mission) return;
    var pts = points();
    if (selected >= pts.length) selected = pts.length - 1;
    if (selected < 0) selected = 0;
    host.innerHTML = headHTML() + '<div class="ground-body">' + mapHTML() + '</div>';
    bindStage();
    paintMap();
    refreshDerived();
    clampPlayhead();
    paintPlayhead();
  }

  function headHTML() {
    return '<div class="ground-head">' +
      '<div class="ground-head-title">飞机地面路径</div>' +
      '<div class="ground-head-note">接地后到滑出跑道 · 写入 mission.json 的 aircraft.ground</div>' +
      '<div class="ground-head-actions">' +
        '<button class="btn btn-sm" id="gdResetDefault">恢复默认</button>' +
      '</div>' +
    '</div>';
  }

  function mapHTML() {
    return '<div class="ground-map">' +
      '<div class="ground-map-card">' +
        '<div class="ground-map-head">' +
          '<span class="ground-map-title">跑道平面示意 · 单位 m</span>' +
          '<div class="ground-play">' +
            '<button class="icon-btn icon-btn-sm" id="gdPlayBtn" title="播放" aria-label="播放">▶</button>' +
            '<input class="gd-range" type="range" id="gdTime" min="0" max="1" step="0.1" value="0">' +
            '<span class="gd-clock" id="gdClock">--</span>' +
          '</div>' +
        '</div>' +
        '<div class="ground-canvas" id="gdCanvas"><svg id="gdSvg" viewBox="0 0 ' + VB.w + ' ' + VB.h + '" role="img" aria-label="跑道与飞机地面路径示意"></svg></div>' +
      '</div>' +
      '<div class="hint-text ground-hint">拖动航点改变位置，双击空白处追加航点。横向为跑道 Z 轴，纵向为 X 轴。</div>' +
    '</div>';
  }

  /* 左栏：航点列表 */
  function railHTML() {
    var pts = points();
    return '<div class="rail-sec">' +
      '<div class="rail-sec-title">航点 · ' + pts.length + ' 个</div>' +
      '<div class="tw-form-headline">' +
        '<span class="hint-text" id="gdRailSummary">' + railSummary() + '</span>' +
        '<button class="btn btn-sm" id="gdAdd">' + window.IRIS_ICON('plus', 12) + ' 添加</button>' +
      '</div>' +
      '<div class="gd-point-list" id="gdPointList"></div>' +
    '</div>' +
    '<div class="rail-sec">' +
      '<div class="rail-sec-title">校验</div>' +
      '<div class="gd-issues" id="gdIssues"></div>' +
    '</div>';
  }

  function railSummary() {
    var pts = points();
    if (!pts.length) return '还没有航点';
    var span = pts[pts.length - 1].time - pts[0].time;
    return '总时长 ' + span.toFixed(1) + ' s';
  }

  /* 右栏：路径参数 + 航点详情 */
  function panelHTML() {
    var g = ground();
    return '<div class="insp-head"><div class="insp-title">地面路径</div></div>' +
      '<section class="tw-form-section">' +
        '<div class="tw-form-title">路径</div>' +
        '<label class="gd-check"><input type="checkbox" id="gdEnabled"' + (g.enabled ? ' checked' : '') + '> 启用地面路径</label>' +
        '<div class="tw-row">' +
          '<div class="field"><div class="field-label"><span>轮高</span><span class="counter">m</span></div>' +
            '<input class="input" type="number" id="gdWheelY" step="0.1" min="0" max="20" value="' + g.wheelY + '"></div>' +
          '<div class="field"><div class="field-label"><span>总时长</span><span class="counter">s</span></div>' +
            '<div class="gd-readout" id="gdDuration">--</div></div>' +
        '</div>' +
        '<div class="tw-row">' +
          '<div class="field"><div class="field-label"><span>接地时刻</span><span class="counter">s</span></div>' +
            '<div class="gd-readout" id="gdTouch">--</div></div>' +
          '<div class="field"><div class="field-label"><span>结束时刻</span><span class="counter">s</span></div>' +
            '<div class="gd-readout" id="gdEnd">--</div></div>' +
        '</div>' +
      '</section>' +
      '<section class="tw-form-section" id="gdPointEditor"></section>' +
      '<section class="tw-form-section">' +
        '<div class="hint-text">航点增删在左栏；这里改当前航点的类型、时刻与坐标。</div>' +
      '</section>';
  }

  function bindRail(root) {
    if (!root) return;
    railRoot = root;
    var add = root.querySelector('#gdAdd');
    if (add) add.addEventListener('click', function () { appendPoint(); });
    var list = root.querySelector('#gdPointList');
    if (list) {
      list.addEventListener('click', function (e) {
        var del = e.target.closest('[data-del-point]');
        if (del) {
          e.stopPropagation();
          deletePoint(Number(del.getAttribute('data-del-point')));
          return;
        }
        var row = e.target.closest('[data-point-row]');
        if (row) selectPoint(Number(row.getAttribute('data-point-row')));
      });
    }
    // 左栏是新建的 DOM，先把航点与校验画进去
    refreshDerived();
  }

  function bindPanel(root) {
    if (!root) return;
    panelRoot = root;
    var enabled = root.querySelector('#gdEnabled');
    if (enabled) {
      enabled.addEventListener('change', function () {
        store.update(function (m) { m.aircraft.ground.enabled = enabled.checked; }, { source: 'ground' });
        paintMap();
      });
    }
    var wheel = root.querySelector('#gdWheelY');
    if (wheel) {
      wheel.addEventListener('input', function () {
        var v = wheel.value === '' ? 0 : Number(wheel.value);
        store.update(function (m) { m.aircraft.ground.wheelY = v; }, { coalesce: 'gd:wheel', source: 'ground' });
      });
    }
    renderPointEditor();
    refreshDerived();
  }

  /* ------------------------------------------------------------------ 地图 */

  function paintMap() {
    var svg = host && host.querySelector('#gdSvg');
    if (!svg) return;
    svg.innerHTML = mapContent();
  }

  function mapContent() {
    var g = ground();
    var pts = g.points;
    var out = '';

    // 网格
    for (var z = -1000; z <= 1000; z += 500) {
      out += '<line class="gd-grid" x1="' + sx(z) + '" y1="' + VB.pad + '" x2="' + sx(z) + '" y2="' + (VB.h - VB.pad) + '"/>' +
        '<text class="gd-tick" x="' + sx(z) + '" y="' + (VB.h - VB.pad + 22) + '" text-anchor="middle">' + z + ' m</text>';
    }
    for (var x = -100; x <= 200; x += 100) {
      out += '<line class="gd-grid" x1="' + VB.pad + '" y1="' + sy(x) + '" x2="' + (VB.w - VB.pad) + '" y2="' + sy(x) + '"/>' +
        '<text class="gd-tick" x="' + (VB.pad - 10) + '" y="' + (sy(x) + 4) + '" text-anchor="end">' + x + '</text>';
    }

    // 跑道
    var rwTop = sy(M.GROUND_RUNWAY_X + M.GROUND_RUNWAY_HALF_WIDTH);
    var rwBottom = sy(M.GROUND_RUNWAY_X - M.GROUND_RUNWAY_HALF_WIDTH);
    out += '<rect class="gd-runway" x="' + VB.pad + '" y="' + rwTop + '" width="' + innerW() + '" height="' + (rwBottom - rwTop) + '"/>';
    out += '<line class="gd-centerline" x1="' + VB.pad + '" y1="' + sy(M.GROUND_RUNWAY_X) + '" x2="' + (VB.w - VB.pad) + '" y2="' + sy(M.GROUND_RUNWAY_X) + '"/>';
    out += '<text class="gd-rwy-label" x="' + (VB.pad + 8) + '" y="' + (rwTop - 8) + '">05 · 接地端</text>';
    out += '<text class="gd-rwy-label" x="' + (VB.w - VB.pad - 8) + '" y="' + (rwTop - 8) + '" text-anchor="end">23 · 远端</text>';

    // 接地带
    var td = pts.length ? pts[0].z : -620;
    out += '<rect class="gd-tdz" x="' + sx(td - 90) + '" y="' + rwTop + '" width="' + (sx(td + 90) - sx(td - 90)) + '" height="' + (rwBottom - rwTop) + '"/>';
    out += '<text class="gd-label" x="' + sx(td) + '" y="' + (rwTop - 26) + '" text-anchor="middle">接地带</text>';

    // 塔台方向
    out += '<path class="gd-tower-arrow" d="M' + (VB.pad + 2) + ' 34 L' + (VB.pad + 2) + ' 16 M' + (VB.pad - 4) + ' 22 L' + (VB.pad + 2) + ' 16 L' + (VB.pad + 8) + ' 22"/>';
    out += '<text class="gd-tick" x="' + (VB.pad + 14) + '" y="22">塔台 · 西侧 720 m</text>';

    // 路径
    if (pts.length) {
      var d = '';
      for (var i = 0; i < pts.length; i++) {
        d += (i === 0 ? 'M' : ' L') + sx(pts[i].z).toFixed(1) + ' ' + sy(pts[i].x).toFixed(1);
      }
      out += '<path class="gd-path' + (g.enabled ? '' : ' is-off') + '" d="' + d + '"/>';

      for (var j = 1; j < pts.length; j++) {
        var a = pts[j - 1];
        var b = pts[j];
        var dt = b.time - a.time;
        if (dt <= 0) continue;
        var dist = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z));
        var v = Math.round(dist / dt * 3.6);
        if (dist < 30) continue;
        var mx = (sx(a.z) + sx(b.z)) / 2;
        var my = (sy(a.x) + sy(b.x)) / 2;
        out += '<text class="gd-speed" x="' + mx + '" y="' + (my - 9) + '" text-anchor="middle">' + v + ' km/h</text>';
      }

      for (var k = 0; k < pts.length; k++) {
        var on = k === selected;
        out += '<g class="gd-node' + (on ? ' is-on' : '') + '" data-point="' + k + '" role="button" tabindex="0" aria-label="航点 ' + (k + 1) + '">' +
          '<circle cx="' + sx(pts[k].z) + '" cy="' + sy(pts[k].x) + '" r="' + (on ? 13 : 10) + '"/>' +
          '<text x="' + sx(pts[k].z) + '" y="' + (sy(pts[k].x) + 4) + '" text-anchor="middle">' + (k + 1) + '</text>' +
        '</g>';
      }
    }

    out += '<g id="gdPlane" class="gd-plane"><path d="M16 0 L-8 7 L-3 0 L-8 -7 Z"/></g>';
    return out;
  }

  /* ------------------------------------------------------------------ 播放 */

  function sampleAt(t) {
    var pts = points();
    if (!pts.length) return { x: M.GROUND_RUNWAY_X, z: 0, vx: 0, vz: 1, speed: 0 };
    if (pts.length === 1 || t <= pts[0].time) {
      var n = pts.length > 1 ? pts[1] : pts[0];
      return { x: pts[0].x, z: pts[0].z, vx: n.x - pts[0].x, vz: n.z - pts[0].z, speed: 0 };
    }
    for (var i = 1; i < pts.length; i++) {
      if (t <= pts[i].time) {
        var a = pts[i - 1];
        var b = pts[i];
        var span = Math.max(0.001, b.time - a.time);
        var u = clamp((t - a.time) / span, 0, 1);
        var dx = b.x - a.x;
        var dz = b.z - a.z;
        return {
          x: a.x + dx * u,
          z: a.z + dz * u,
          vx: dx,
          vz: dz,
          speed: Math.sqrt(dx * dx + dz * dz) / span
        };
      }
    }
    var last = pts[pts.length - 1];
    var prev = pts[pts.length - 2] || last;
    return { x: last.x, z: last.z, vx: last.x - prev.x, vz: last.z - prev.z, speed: 0 };
  }

  function paintPlayhead() {
    if (!host) return;
    var plane = host.querySelector('#gdPlane');
    if (!plane) return;
    var s = sampleAt(playT);
    var px = sx(s.z);
    var py = sy(s.x);
    var dsx = s.vz;
    var dsy = -s.vx;
    var ang = Math.atan2(dsy, dsx) * 180 / Math.PI;
    if (Math.abs(dsx) < 0.0001 && Math.abs(dsy) < 0.0001) ang = 0;
    plane.setAttribute('transform', 'translate(' + px.toFixed(1) + ' ' + py.toFixed(1) + ') rotate(' + ang.toFixed(1) + ')');
    var clock = host.querySelector('#gdClock');
    if (clock) clock.textContent = playT.toFixed(1) + ' s · ' + Math.round(s.speed * 3.6) + ' km/h';
    var slider = host.querySelector('#gdTime');
    if (slider && !dragging) slider.value = playT;
  }

  function clampPlayhead() {
    var pts = points();
    if (!pts.length) { playT = 0; return; }
    playT = clamp(playT, pts[0].time, pts[pts.length - 1].time);
    var slider = host.querySelector('#gdTime');
    if (slider) {
      slider.min = pts[0].time;
      slider.max = Math.max(pts[0].time, pts[pts.length - 1].time);
      slider.value = playT;
    }
  }

  function togglePlay() {
    if (playing) { stopPlay(); return; }
    var pts = points();
    if (!pts.length) return;
    if (playT >= pts[pts.length - 1].time - 0.01) playT = pts[0].time;
    playing = true;
    lastNow = performance.now();
    var btn = host.querySelector('#gdPlayBtn');
    if (btn) btn.textContent = '❚❚';
    raf = requestAnimationFrame(tick);
  }

  function stopPlay() {
    playing = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    var btn = host && host.querySelector('#gdPlayBtn');
    if (btn) btn.textContent = '▶';
  }

  function tick(now) {
    if (!playing) return;
    if (!host || host.hidden) { stopPlay(); return; }
    var pts = points();
    if (!pts.length) { stopPlay(); return; }
    var end = pts[pts.length - 1].time;
    playT += Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;
    if (playT >= end) {
      playT = end;
      paintPlayhead();
      stopPlay();
      return;
    }
    paintPlayhead();
    raf = requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------------ 联动绘制 */

  function liveUpdate() {
    if (!host || !host.querySelector('.ground-body')) return;
    paintMap();
    refreshDerived();
    paintPlayhead();
  }

  function refreshDerived() {
    if (!host) return;
    var g = ground();
    var pts = g.points;
    var touch = pts.length ? pts[0].time : 0;
    var end = pts.length ? pts[pts.length - 1].time : 0;

    setText('#gdDuration', pts.length ? (end - touch).toFixed(1) + ' s' : '--');
    setText('#gdTouch', pts.length ? touch.toFixed(1) + ' s' : '--');
    setText('#gdEnd', pts.length ? end.toFixed(1) + ' s' : '--');
    setText('#gdRailSummary', railSummary());

    var list = q('#gdPointList');
    if (list) {
      var html = '';
      pts.forEach(function (p, i) {
        var dt = i === 0 ? 0 : p.time - pts[i - 1].time;
        var dist = i === 0 ? 0 : Math.sqrt((p.x - pts[i - 1].x) * (p.x - pts[i - 1].x) + (p.z - pts[i - 1].z) * (p.z - pts[i - 1].z));
        var speed = i === 0 || dt <= 0 ? '—' : Math.round(dist / dt * 3.6) + ' km/h';
        html += '<div class="gd-point' + (i === selected ? ' is-active' : '') + '" data-point-row="' + i + '">' +
          '<span class="gd-point-index">' + (i + 1) + '</span>' +
          '<span class="gd-point-main">' +
            '<b>' + kindLabel(p.kind) + ' · Z ' + round(p.z, 0) + '</b>' +
            '<em>X ' + round(p.x, 1) + ' · ' + round(p.time, 1) + ' s · ' + speed + '</em>' +
          '</span>' +
          '<button class="gd-point-del" data-del-point="' + i + '" title="删除航点">' + window.IRIS_ICON('trash', 12) + '</button>' +
        '</div>';
      });
      list.innerHTML = html || '<div class="hint-text">还没有航点。</div>';
    }

    var issues = M.validateMission(store.mission);
    var list2 = (issues.errors || []).concat(issues.warnings || []).filter(function (it) {
      return it && it.msg && it.msg.indexOf('地面路径') >= 0;
    });
    var box = q('#gdIssues');
    if (box) {
      box.innerHTML = list2.length
        ? list2.map(function (it) {
          return '<div class="gd-issue' + (it.level === 'error' ? ' is-error' : '') + '">' + esc(it.msg) + '</div>';
        }).join('')
        : '<div class="gd-issue is-ok">路径数据正常。</div>';
    }

    clampPlayhead();
    var enabled = q('#gdEnabled');
    if (enabled) enabled.checked = !!g.enabled;
  }

  function setText(sel, text) {
    var el = q(sel);
    if (el) el.textContent = text;
  }

  function renderPointEditor() {
    var box = panelRoot && panelRoot.querySelector('#gdPointEditor');
    if (!box) return;
    var p = selectedPoint();
    if (!p) { box.innerHTML = ''; return; }
    var kindOpts = M.GROUND_KINDS.map(function (k) {
      return '<option value="' + k.id + '"' + (p.kind === k.id ? ' selected' : '') + '>' + k.label + '</option>';
    }).join('');
    box.innerHTML =
      '<div class="tw-form-headline"><span class="tw-form-title">航点 ' + (selected + 1) + '</span>' +
        '<span class="gd-speed-in" id="gdSpeedIn">' + segmentSpeedText(selected) + '</span></div>' +
      '<div class="tw-row">' +
        '<div class="field"><div class="field-label"><span>类型</span></div><select class="select" data-gd-point="kind">' + kindOpts + '</select></div>' +
        '<div class="field"><div class="field-label"><span>时刻</span><span class="counter">s</span></div>' +
          '<input class="input" type="number" step="0.1" data-gd-point="time" value="' + p.time + '"></div>' +
      '</div>' +
      '<div class="tw-row">' +
        '<div class="field"><div class="field-label"><span>X</span><span class="counter">m</span></div>' +
          '<input class="input" type="number" step="0.5" data-gd-point="x" value="' + round(p.x, 1) + '"></div>' +
        '<div class="field"><div class="field-label"><span>Z</span><span class="counter">m</span></div>' +
          '<input class="input" type="number" step="1" data-gd-point="z" value="' + round(p.z, 0) + '"></div>' +
      '</div>' +
      '<div class="hint-text">跑道中心 X ' + M.GROUND_RUNWAY_X + '；+Z 为滑跑方向。</div>';
    bindPointFields();
  }

  function segmentSpeedText(i) {
    var pts = points();
    if (i <= 0 || !pts[i - 1]) return '首个航点';
    var dt = pts[i].time - pts[i - 1].time;
    if (dt <= 0) return '时刻异常';
    var dist = Math.sqrt((pts[i].x - pts[i - 1].x) * (pts[i].x - pts[i - 1].x) + (pts[i].z - pts[i - 1].z) * (pts[i].z - pts[i - 1].z));
    return Math.round(dist / dt * 3.6) + ' km/h';
  }

  function syncPointInputs() {
    var p = selectedPoint();
    if (!p) return;
    var box = panelRoot && panelRoot.querySelector('#gdPointEditor');
    if (!box) return;
    box.querySelectorAll('[data-gd-point]').forEach(function (el) {
      var key = el.getAttribute('data-gd-point');
      if (key === 'kind') el.value = p.kind;
      else if (key === 'time') el.value = p.time;
      else if (key === 'x') el.value = round(p.x, 1);
      else if (key === 'z') el.value = round(p.z, 0);
    });
    setText('#gdSpeedIn', segmentSpeedText(selected));
  }

  /* ------------------------------------------------------------------ 绑定 */

  function bindStage() {
    var reset = host.querySelector('#gdResetDefault');
    if (reset) reset.addEventListener('click', resetDefault);

    var playBtn = host.querySelector('#gdPlayBtn');
    if (playBtn) playBtn.addEventListener('click', togglePlay);

    var slider = host.querySelector('#gdTime');
    if (slider) {
      slider.addEventListener('input', function () {
        stopPlay();
        playT = Number(slider.value);
        paintPlayhead();
      });
    }

    var svg = host.querySelector('#gdSvg');
    if (svg) {
      svg.addEventListener('pointerdown', function (e) {
        var node = e.target.closest('[data-point]');
        if (!node) return;
        e.preventDefault();
        selectPoint(Number(node.getAttribute('data-point')));
        beginDrag();
      });
      svg.addEventListener('dblclick', function (e) {
        if (e.target.closest('[data-point]')) return;
        var pt = svgPoint(e, svg);
        appendAt(zFromSvg(pt.x), xFromSvg(pt.y));
      });
    }
  }

  function qa(sel) {
    var out = [];
    [host, panelRoot, railRoot].forEach(function (root) {
      if (!root) return;
      root.querySelectorAll(sel).forEach(function (el) { if (out.indexOf(el) < 0) out.push(el); });
    });
    return out;
  }

  /* 结构变化后先把左右两翼换成新内容，再重画舞台 */
  function syncWings() {
    if (window.IRIS_APP) window.IRIS_APP.renderWings();
  }

  function bindPointFields() {
    var box = panelRoot && panelRoot.querySelector('#gdPointEditor');
    if (!box) return;
    box.querySelectorAll('[data-gd-point]').forEach(function (el) {
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', function () {
        var key = el.getAttribute('data-gd-point');
        var p = selectedPoint();
        if (!p) return;
        var v;
        if (key === 'kind') v = el.value;
        else v = el.value === '' ? 0 : Number(el.value);
        store.update(function (m) {
          var pt = m.aircraft.ground.points[selected];
          if (pt) pt[key] = v;
        }, { coalesce: 'gd:pt:' + key, source: 'ground' });
        setText('#gdSpeedIn', segmentSpeedText(selected));
      });
    });
  }

  function selectPoint(i) {
    var pts = points();
    if (!pts.length) return;
    selected = clamp(i, 0, pts.length - 1);
    paintMap();
    qa('[data-point-row]').forEach(function (row) {
      row.classList.toggle('is-active', Number(row.getAttribute('data-point-row')) === selected);
    });
    renderPointEditor();
    paintPlayhead();
  }

  function beginDrag() {
    dragging = true;
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', endDrag);
  }

  function onDragMove(e) {
    if (dragRaf) return;
    dragRaf = requestAnimationFrame(function () {
      dragRaf = 0;
      if (dragging == null) return;
      var svg = host.querySelector('#gdSvg');
      if (!svg) return;
      var pt = svgPoint(e, svg);
      var z = round(zFromSvg(pt.x), 0);
      var x = round(xFromSvg(pt.y), 1);
      x = clamp(x, -1100, 1100);
      z = clamp(z, -2900, 2900);
      store.update(function (m) {
        var p = m.aircraft.ground.points[selected];
        if (!p) return;
        p.x = x;
        p.z = z;
      }, { coalesce: 'gd:drag', source: 'ground' });
      syncPointInputs();
    });
  }

  function endDrag() {
    dragging = null;
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', endDrag);
  }

  function svgPoint(e, svg) {
    var pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }

  function appendPoint() {
    var pts = points();
    var last = pts[pts.length - 1];
    if (!last) return;
    appendAt(last.z + 180, last.x);
  }

  function appendAt(z, x) {
    var pts = points();
    if (pts.length >= 24) {
      window.IRIS_UI.toast('最多 24 个航点', 'warn');
      return;
    }
    var last = pts[pts.length - 1];
    var index = pts.length;
    store.update(function (m) {
      m.aircraft.ground.points.push({
        x: round(x, 1),
        z: round(z, 0),
        time: last ? last.time + 4 : 0,
        kind: 'taxi'
      });
    }, { coalesce: 'gd:add', source: 'ground' });
    selected = index;
    render();
    syncWings();
  }

  function deletePoint(i) {
    var pts = points();
    if (pts.length <= 2) {
      window.IRIS_UI.toast('地面路径至少保留 2 个航点', 'warn');
      return;
    }
    store.update(function (m) { m.aircraft.ground.points.splice(i, 1); }, { source: 'ground' });
    if (selected >= i && selected > 0) selected--;
    render();
    syncWings();
  }

  function resetDefault() {
    window.IRIS_UI.confirm({
      title: '恢复默认地面路径',
      text: '当前航点会被默认的沿跑道直行路径替换。',
      okText: '恢复'
    }).then(function (ok) {
      if (!ok) return;
      store.update(function (m) { m.aircraft = { ground: M.defaultGroundPath() }; }, { source: 'ground' });
      selected = 0;
      playT = 0;
      render();
      syncWings();
    });
  }

  window.IRIS_GROUND = {
    init: init,
    open: open,
    render: render,
    railHTML: railHTML,
    bindRail: bindRail,
    panelHTML: panelHTML,
    bindPanel: bindPanel
  };
})();
