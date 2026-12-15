/* 塔台界面：雷达屏 / 航班屏 / 配色 / 屏幕变化
   只读写 mission.tower 与节点、选项上的 screen 补丁，不碰 Unity 场景几何。
   舞台在中间，屏幕开关 + 配色 + 联动点列表在左栏，字段表单在右栏检查器。 */
(function () {
  var M = window.IRIS_MODEL;
  var store = null;
  var host = null;
  var railRoot = null;
  var panelRoot = null;
  var tab = 'radar';
  var linkage = null;

  var THEME_META = {
    navy: { label: '深海军蓝', desc: '默认主题，贴近真实空管席位' },
    slate: { label: '石墨灰', desc: '低对比灰阶，夜间值班更克制' },
    ice: { label: '低饱和蓝', desc: '偏冷的钢蓝，和塔台玻璃反光接近' }
  };

  function esc(v) { return window.IRIS_ESCAPE(v == null ? '' : String(v)); }

  function pad(n) { return String(n).padStart(2, '0'); }

  function phaseIndex(p) {
    if (!p) return 1;
    if (p.indexOf('接地') >= 0) return 3;
    if (p.indexOf('脱离') >= 0) return 4;
    if (p.indexOf('ILS') >= 0) return 2;
    return 1;
  }

  function phaseClass(p, caution) {
    if (caution) return 'is-warn';
    if (!p) return 'is-dim';
    if (p.indexOf('接地') >= 0 || p.indexOf('脱离') >= 0) return 'is-green';
    if (p.indexOf('ILS') >= 0 || p.indexOf('进近') >= 0) return 'is-blue';
    return 'is-dim';
  }

  function blipPosition(r) {
    var k = Math.max(0, Math.min(1, (Number(r.rangeNm) || 0) / 12));
    var d = 214 * k;
    var rad = (Number(r.bearingDeg) || 0) * Math.PI / 180;
    return { x: Math.sin(rad) * d, y: -Math.cos(rad) * d };
  }

  /* ------------------------------------------------------------------ 屏幕仿真 */

  function offHTML(label, theme) {
    return '<div class="tw-screen" data-theme="' + theme + '">' +
      '<div class="tw-off">' +
        '<div class="tw-off-mark"></div>' +
        '<div class="tw-off-text">' + esc(label) + '已关闭</div>' +
      '</div>' +
    '</div>';
  }

  function radarHTML(tower, state) {
    var theme = tower.theme || 'navy';
    if (!tower.radar.enabled) return offHTML('雷达屏', theme);
    var r = state || tower.radar;
    var pos = blipPosition(r);
    var range = Math.round(Number(r.rangeNm) || 0);
    return '<div class="tw-screen" data-theme="' + theme + '" data-kind="radar">' +
      '<div class="tw-bar"><span class="tw-seat">' + esc(r.seat) + '</span><span class="tw-mode">' + esc(r.mode) + '</span></div>' +
      '<div class="tw-accent"></div>' +
      '<div class="tw-range">RANGE ' + range + ' NM</div>' +
      '<div class="tw-scope">' +
        '<div class="tw-ring" style="width:451px;height:451px"></div>' +
        '<div class="tw-ring" style="width:300px;height:300px"></div>' +
        '<div class="tw-ring" style="width:155px;height:155px"></div>' +
        '<div class="tw-cross is-x"></div>' +
        '<div class="tw-cross is-y"></div>' +
        '<div class="tw-rwy"></div>' +
        '<div class="tw-north">N</div>' +
        '<div class="tw-ghost" style="left:calc(50% - 128px);top:calc(50% + 92px)"><i></i><b>CZ3749</b></div>' +
        '<div class="tw-ghost" style="left:calc(50% + 142px);top:calc(50% - 66px)"><i></i><b>CCA1589</b></div>' +
        '<div class="tw-target" style="left:calc(50% + ' + pos.x.toFixed(1) + 'px);top:calc(50% + ' + pos.y.toFixed(1) + 'px)"><i></i></div>' +
        '<div class="tw-target-label" style="left:calc(50% + ' + (pos.x + 18).toFixed(1) + 'px);top:calc(50% + ' + (pos.y - 16).toFixed(1) + 'px)">' + esc(r.callsign) + '</div>' +
      '</div>' +
      '<div class="tw-vdiv"></div>' +
      '<div class="tw-side">' +
        '<div class="tw-cap">当前航班</div>' +
        '<div class="tw-callsign">' + esc(r.callsign) + '</div>' +
        '<div class="tw-type">' + esc(r.aircraftType) + ' · ' + esc(r.route) + '</div>' +
        '<div class="tw-hdiv"></div>' +
        kv('高度', Math.round(Number(r.altitudeM) || 0) + ' m', 'k0') +
        kv('地速', Math.round(Number(r.speedKmh) || 0) + ' km/h', 'k1') +
        kv('跑道', '跑道 ' + esc(r.runway), 'k2') +
        kv('风向', esc(r.wind), 'k3') +
        kv('能见度', esc(r.visibility), 'k4') +
        '<div class="tw-cap is-phase">状态</div>' +
        '<div class="tw-phase ' + phaseClass(r.phase, r.caution) + '"><i class="tw-lamp"></i>' + esc(r.phase) + '</div>' +
        '<div class="tw-step">训练步骤 · ' + phaseIndex(r.phase) + '/4</div>' +
      '</div>' +
      '<div class="tw-bottom"><span class="tw-status">' + esc(r.statusLine) + '</span><span class="tw-tag">' + esc(r.tag) + '</span></div>' +
    '</div>';
  }

  function kv(label, value, cls) {
    return '<div class="tw-kv ' + (cls || '') + '"><span>' + label + '</span><b>' + value + '</b></div>';
  }

  function boardHTML(tower, state) {
    var theme = tower.theme || 'navy';
    if (!tower.board.enabled) return offHTML('航班屏', theme);
    var r = state || tower.radar;
    var now = new Date();
    var clock = pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds());
    var updated = '更新 ' + pad(now.getHours()) + ':' + pad(now.getMinutes());
    var head = ['航班号', '机型', '目的地', '计划', '状态', '机位'];
    var rows = tower.board.rows || [];
    var body = '';
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var first = i === 0;
      var callsign = first ? r.callsign : row.callsign;
      var type = first ? r.aircraftType : row.type;
      var status = first ? r.phase : row.status;
      var statusCls = first ? ('is-phase ' + phaseClass(r.phase, r.caution)) : '';
      body += '<div class="tw-brow' + (first ? ' is-first' : '') + '">' +
        '<span class="tw-bcell is-callsign">' + esc(callsign) + '</span>' +
        '<span class="tw-bcell">' + esc(type) + '</span>' +
        '<span class="tw-bcell">' + esc(row.destination) + '</span>' +
        '<span class="tw-bcell">' + esc(row.plan) + '</span>' +
        '<span class="tw-bcell ' + statusCls + '">' + esc(status) + '</span>' +
        '<span class="tw-bcell">' + esc(row.gate) + '</span>' +
      '</div>';
    }
    return '<div class="tw-screen" data-theme="' + theme + '" data-kind="board">' +
      '<div class="tw-bar"><span class="tw-seat">' + esc(tower.board.title) + '</span><span class="tw-mode">' + clock + '</span></div>' +
      '<div class="tw-accent"></div>' +
      '<div class="tw-bhead">' + head.map(function (h) { return '<span>' + h + '</span>'; }).join('') + '</div>' +
      '<div class="tw-brows">' + body + '</div>' +
      '<div class="tw-bottom"><span class="tw-status">' + esc(r.statusLine) + '</span><span class="tw-tag">' + updated + '</span></div>' +
    '</div>';
  }

  function screenHTML(kind, tower, state) {
    var t = tower || M.defaultTower();
    if (kind === 'board') return boardHTML(t, state);
    return radarHTML(t, state);
  }

  function fitScreenIn(box) {
    if (!box) return;
    var screen = box.querySelector('.tw-screen');
    if (!screen) return;
    var w = box.clientWidth;
    var h = box.clientHeight;
    if (!w || !h) return;
    var s = Math.min(w / 1024, h / 640);
    screen.style.transform = 'translate(-50%, -50%) scale(' + s + ')';
  }

  function renderScreen(box, kind, tower, state) {
    if (!box) return;
    box.innerHTML = screenHTML(kind, tower, state);
    fitScreenIn(box);
  }

  /* ------------------------------------------------------------------ 生命周期 */

  function init(s) {
    store = s;
    host = document.getElementById('towerView');
    store.on('mission', function (p) {
      var src = p && p.source;
      if (src === 'tower') { liveUpdate(); return; }
      if (src === 'drag' || src === 'layout' || src === 'view' || src === 'timeline' || src === 'ground') return;
      render();
    });
    store.on('init-ui', render);
    window.addEventListener('resize', fitAll);
    render();
  }

  function open() {
    if (!store || !store.mission) return;
    if (!host.querySelector('.tower-body')) render();
    requestAnimationFrame(fitAll);
  }

  function render() {
    if (!host || !store || !store.mission) return;
    host.innerHTML = barHTML() + stageHTML();
    bindBar();
    paintStage();
  }

  function barHTML() {
    var note = tab === 'radar'
      ? '基础态；节点与选项的「屏幕变化」会覆盖其中字段'
      : '第一行跟随当前航班，其余行是静态计划';
    var preview = linkage ? targetMeta(linkage) : null;
    return '<div class="tower-bar">' +
      '<div class="segmented" data-tw-tab>' +
        tabBtn('radar', '雷达屏') +
        tabBtn('board', '航班屏') +
      '</div>' +
      '<span class="tower-bar-note">' + esc(note) + '</span>' +
      (preview
        ? '<span class="tw-preview-chip">预览：' + esc(preview.label) + '<button class="tw-preview-x" data-clear-linkage title="回到基础态" aria-label="回到基础态">' + window.IRIS_ICON('close', 11) + '</button></span>'
        : '') +
    '</div>';
  }

  function tabBtn(id, label) {
    return '<button data-tab="' + id + '"' + (tab === id ? ' class="is-on"' : '') + '>' + label + '</button>';
  }

  function stageHTML() {
    return '<div class="tower-body">' +
      '<section class="tower-stage">' +
        '<div class="tower-stage-top">' +
          '<span class="tower-stage-title">' + (tab === 'board' ? '航班屏' : '雷达屏') + ' · 1024 × 640</span>' +
          '<span class="tower-stage-note" id="twStageNote">' + (linkage ? '基础态 + 当前屏幕变化' : '基础态') + '</span>' +
        '</div>' +
        '<div class="tower-stage-fit"><div class="tw-fit" id="twStage"></div></div>' +
      '</section>' +
    '</div>';
  }

  /* ------------------------------------------------------------------ 左栏 */

  function railHTML() {
    var t = store.mission.tower;
    var changes = collectPatches();

    var screens =
      '<div class="rail-sec">' +
        '<div class="rail-sec-title">屏幕</div>' +
        screenToggleHTML('radar', '雷达屏', t.radar.enabled) +
        screenToggleHTML('board', '航班屏', t.board.enabled) +
      '</div>';

    var themes =
      '<div class="rail-sec">' +
        '<div class="rail-sec-title">配色</div>' +
        '<div class="tw-theme-list">' + M.TOWER_THEMES.map(function (id) {
          var meta = THEME_META[id];
          return '<button class="tw-theme-card' + (t.theme === id ? ' is-on' : '') + '" data-theme-pick="' + id + '">' +
            '<span class="tw-theme-swatch" data-theme="' + id + '"><i></i><i></i><i></i></span>' +
            '<span class="tw-theme-main"><b>' + meta.label + '</b><em>' + meta.desc + '</em></span>' +
          '</button>';
        }).join('') + '</div>' +
      '</div>';

    var items = '<button class="tw-link-item' + (linkage ? '' : ' is-active') + '" data-target-key="">' +
        '<span class="tw-link-top"><span class="tw-link-title">基础态</span><span class="tw-link-when">mission.tower</span></span>' +
        '<span class="tw-link-sum">不叠加任何屏幕变化</span>' +
      '</button>' +
      changes.map(function (it) {
        var key = targetKey(it.target);
        var active = linkage && targetKey(linkage) === key;
        return '<button class="tw-link-item' + (active ? ' is-active' : '') + (it.patch ? ' has-patch' : '') + '" data-target-key="' + esc(key) + '">' +
          '<span class="tw-link-top"><span class="tw-link-title">' + esc(it.label) + '</span><span class="tw-link-when">' + it.when + '</span></span>' +
          '<span class="tw-link-sum">' + esc(it.patch ? (M.describeScreenPatch(it.patch) || '已开启') : '不改屏幕') + '</span>' +
        '</button>';
      }).join('');

    var linkageSec =
      '<div class="rail-sec">' +
        '<div class="rail-sec-title">屏幕变化' + (changes.length ? ' · ' + changes.length : '') + '</div>' +
        '<div class="tw-link-list">' + items + '</div>' +
        '<div class="hint-text rail-hint">点一条在中间预览；字段在右栏检查器里改。</div>' +
      '</div>';

    return screens + themes + linkageSec;
  }

  function screenToggleHTML(kind, label, on) {
    return '<div class="tw-side-block" data-tw-enabled="' + kind + '">' +
      '<div class="field-label"><span>' + label + '</span><span class="counter">' + (on ? '开启' : '关闭') + '</span></div>' +
      '<div class="segmented">' +
        '<button data-val="1"' + (on ? ' class="is-on"' : '') + '>开启</button>' +
        '<button data-val="0"' + (on ? '' : ' class="is-on"') + '>关闭</button>' +
      '</div>' +
    '</div>';
  }

  function bindRail(root) {
    if (!root) return;
    railRoot = root;
    root.querySelectorAll('[data-tw-enabled]').forEach(function (group) {
      var kind = group.getAttribute('data-tw-enabled');
      group.querySelectorAll('button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var on = btn.getAttribute('data-val') === '1';
          store.update(function (m) { m.tower[kind].enabled = on; }, { source: 'tower' });
          refreshRail();
        });
      });
    });

    root.querySelectorAll('[data-theme-pick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-theme-pick');
        store.update(function (m) { m.tower.theme = id; }, { source: 'tower' });
        refreshRail();
        paintStage();
      });
    });

    root.querySelectorAll('[data-target-key]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-target-key');
        linkage = key ? parseTargetKey(key) : null;
        refreshRail();
        render();
      });
    });
  }

  function refreshRail() {
    if (!railRoot || host.hidden) return;
    railRoot.innerHTML = railHTML();
    bindRail(railRoot);
  }

  /* ------------------------------------------------------------------ 右栏 */

  function panelHTML() {
    if (tab === 'board') {
      return '<div class="insp-head"><div class="insp-title">航班屏</div></div>' + boardFormHTML();
    }
    return '<div class="insp-head"><div class="insp-title">雷达屏</div></div>' + radarFormHTML();
  }

  function radarFormHTML() {
    var r = store.mission.tower.radar;
    return '<section class="tw-form-section">' +
        '<div class="tw-form-title">席位</div>' +
        textField('席位名', 'radar.seat', r.seat, 24) +
        rowField(textField('模式', 'radar.mode', r.mode, 8), textField('右下标签', 'radar.tag', r.tag, 20)) +
      '</section>' +
      '<section class="tw-form-section">' +
        '<div class="tw-form-title">当前航班</div>' +
        rowField(textField('航班号', 'radar.callsign', r.callsign, 8), textField('机型', 'radar.aircraftType', r.aircraftType, 8)) +
        textField('航线', 'radar.route', r.route, 20) +
      '</section>' +
      '<section class="tw-form-section">' +
        '<div class="tw-form-title">飞行数据</div>' +
        rowField(numField('高度', 'radar.altitudeM', r.altitudeM, 'm', 0, 20000, 50), numField('地速', 'radar.speedKmh', r.speedKmh, 'km/h', 0, 1500, 5)) +
        rowField(textField('跑道', 'radar.runway', r.runway, 4), textField('风向', 'radar.wind', r.wind, 14)) +
        textField('能见度', 'radar.visibility', r.visibility, 10) +
      '</section>' +
      '<section class="tw-form-section">' +
        '<div class="tw-form-title">状态</div>' +
        selectField('阶段', 'radar.phase', r.phase, M.TOWER_PHASES) +
        textAreaField('状态行', 'radar.statusLine', r.statusLine, 40) +
        '<div class="field"><div class="field-label"><span>警示灯</span></div>' +
          '<div class="segmented" data-tw-bool="radar.caution">' +
            '<button data-val="1"' + (r.caution ? ' class="is-on"' : '') + '>亮起</button>' +
            '<button data-val="0"' + (r.caution ? '' : ' class="is-on"') + '>熄灭</button>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<section class="tw-form-section">' +
        '<div class="tw-form-title">雷达目标</div>' +
        rowField(numField('方位', 'radar.bearingDeg', r.bearingDeg, '°', 0, 360, 1), numField('距离', 'radar.rangeNm', r.rangeNm, 'nm', 0, 40, 0.5)) +
      '</section>';
  }

  function boardFormHTML() {
    var b = store.mission.tower.board;
    var head = ['航班号', '机型', '目的地', '计划', '状态', '机位'];
    var keys = ['callsign', 'type', 'destination', 'plan', 'status', 'gate'];
    var rows = b.rows.map(function (row, i) {
      var cells = keys.map(function (key) {
        return '<input class="tw-cell-input" data-tw="board.rows.' + i + '.' + key + '" value="' + esc(row[key]) + '">';
      }).join('');
      return '<div class="tw-brow-edit">' +
        '<div class="tw-brow-cells">' + cells + '</div>' +
        '<button class="tw-brow-del" data-del-row="' + i + '" title="删除这一行">' + window.IRIS_ICON('trash', 12) + '</button>' +
      '</div>';
    }).join('');

    return '<section class="tw-form-section">' +
        textField('标题', 'board.title', b.title, 24) +
      '</section>' +
      '<section class="tw-form-section">' +
        '<div class="tw-form-headline"><span class="tw-form-title">航班计划</span>' +
          '<button class="btn btn-sm" data-add-row' + (b.rows.length >= 7 ? ' disabled' : '') + '>' + window.IRIS_ICON('plus', 12) + ' 添加行</button>' +
        '</div>' +
        '<div class="tw-table">' +
          '<div class="tw-table-head">' + head.map(function (h) { return '<span>' + h + '</span>'; }).join('') + '</div>' +
          rows +
        '</div>' +
        '<div class="hint-text">第一行始终显示当前航班，其他行是机场计划。</div>' +
      '</section>';
  }

  function textField(label, path, value, max) {
    return '<div class="field"><div class="field-label"><span>' + label + '</span>' +
      (max ? '<span class="counter" data-tw-counter="' + max + '">' + M.visibleLength(value) + ' / ' + max + '</span>' : '') +
      '</div><input class="input" data-tw="' + path + '" data-max="' + (max || '') + '" value="' + esc(value) + '"></div>';
  }

  function textAreaField(label, path, value, max) {
    return '<div class="field"><div class="field-label"><span>' + label + '</span>' +
      '<span class="counter" data-tw-counter="' + max + '">' + M.visibleLength(value) + ' / ' + max + '</span>' +
      '</div><textarea class="textarea is-short" data-tw="' + path + '" data-max="' + max + '">' + esc(value) + '</textarea></div>';
  }

  function numField(label, path, value, unit, min, max, step) {
    return '<div class="field"><div class="field-label"><span>' + label + '</span><span class="counter">' + unit + '</span></div>' +
      '<input class="input" type="number" data-tw="' + path + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '"></div>';
  }

  function selectField(label, path, value, options) {
    return '<div class="field"><div class="field-label"><span>' + label + '</span></div>' +
      '<select class="select" data-tw="' + path + '">' + options.map(function (o) {
        return '<option value="' + esc(o) + '"' + (o === value ? ' selected' : '') + '>' + esc(o) + '</option>';
      }).join('') + '</select></div>';
  }

  function rowField(a, b) {
    return '<div class="tw-row">' + a + b + '</div>';
  }

  function bindPanel(root) {
    if (!root) return;
    panelRoot = root;
    root.querySelectorAll('[data-tw]').forEach(function (el) {
      var path = el.getAttribute('data-tw');
      var isSelect = el.tagName === 'SELECT';
      var handler = function () {
        var v;
        if (el.type === 'checkbox') v = el.checked;
        else if (el.type === 'number') v = el.value === '' ? 0 : Number(el.value);
        else v = el.value;
        store.update(function (m) { setPath(m.tower, path, v); }, { coalesce: 'tw:' + path, source: 'tower' });
        var max = Number(el.getAttribute('data-max'));
        if (max) {
          var counter = el.closest('.field').querySelector('.counter');
          if (counter) {
            var len = M.visibleLength(el.value);
            counter.textContent = len + ' / ' + max;
            counter.classList.toggle('is-warn', len > max);
            counter.classList.toggle('is-over', len > max * 1.2);
          }
        }
      };
      el.addEventListener(isSelect ? 'change' : 'input', handler);
    });

    root.querySelectorAll('[data-tw-bool]').forEach(function (group) {
      var path = group.getAttribute('data-tw-bool');
      group.querySelectorAll('button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var on = btn.getAttribute('data-val') === '1';
          store.update(function (m) { setPath(m.tower, path, on); }, { source: 'tower' });
          group.querySelectorAll('button').forEach(function (b) { b.classList.toggle('is-on', b === btn); });
          paintStage();
        });
      });
    });

    root.querySelectorAll('[data-add-row]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        store.update(function (m) {
          if (m.tower.board.rows.length >= 7) return;
          m.tower.board.rows.push({ callsign: '新航班', type: 'A320', destination: 'ZUH', plan: '--:--', status: '计划', gate: '--' });
        }, { source: 'tower' });
        refreshPanel();
      });
    });

    root.querySelectorAll('[data-del-row]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-del-row'));
        store.update(function (m) { m.tower.board.rows.splice(idx, 1); }, { source: 'tower' });
        refreshPanel();
      });
    });
  }

  function refreshPanel() {
    if (!panelRoot) return;
    panelRoot.innerHTML = panelHTML();
    bindPanel(panelRoot);
  }

  function setPath(root, path, value) {
    var parts = String(path).split('.');
    var obj = root;
    for (var i = 0; i < parts.length - 1; i++) {
      var key = parts[i];
      if (obj[key] == null) obj[key] = /^\d+$/.test(parts[i + 1]) ? [] : {};
      obj = obj[key];
    }
    obj[parts[parts.length - 1]] = value;
  }

  /* ------------------------------------------------------------------ 屏幕变化表单（检查器内联，唯一编辑入口） */

  function patchRowsHTML(patch, base) {
    return M.SCREEN_PATCH_FIELDS.map(function (f) {
      var on = patch && patch[f.key] !== undefined;
      var value = on ? patch[f.key] : base[f.key];
      var input;
      if (f.type === 'select') {
        input = '<select class="select" data-patch-input="' + f.key + '"' + (on ? '' : ' disabled') + '>' +
          M.TOWER_PHASES.map(function (p) {
            return '<option value="' + esc(p) + '"' + (p === value ? ' selected' : '') + '>' + esc(p) + '</option>';
          }).join('') + '</select>';
      } else if (f.type === 'bool') {
        input = '<select class="select" data-patch-input="' + f.key + '"' + (on ? '' : ' disabled') + '>' +
          '<option value="1"' + (value ? ' selected' : '') + '>亮起</option>' +
          '<option value="0"' + (value ? '' : ' selected') + '>熄灭</option>' +
        '</select>';
      } else if (f.type === 'number') {
        input = '<input class="input" type="number" data-patch-input="' + f.key + '" min="' + f.min + '" max="' + f.max + '" step="' + (f.step || 1) + '" value="' + value + '"' + (on ? '' : ' disabled') + '>';
      } else {
        input = '<input class="input" data-patch-input="' + f.key + '" value="' + esc(value) + '"' + (on ? '' : ' disabled') + '>';
      }
      return '<div class="tw-patch-row' + (on ? '' : ' is-off') + '" data-patch-row="' + f.key + '">' +
        '<label class="tw-patch-check"><input type="checkbox" data-patch-enable="' + f.key + '"' + (on ? ' checked' : '') + '></label>' +
        '<div class="tw-patch-main"><div class="tw-patch-label">' + f.label +
          (f.unit ? '<span class="counter">' + f.unit + '</span>' : '') + '</div>' + input + '</div>' +
      '</div>';
    }).join('');
  }

  function patchBlockHTML(patch) {
    return patchRowsHTML(patch, store.mission.tower.radar);
  }

  function defaultPatchValue(key) {
    var r = store.mission.tower.radar;
    if (key === 'caution') return true;
    return r[key];
  }

  function targetHost(mission, t) {
    if (!t) return null;
    var node = M.getNode(mission, t.nodeId);
    if (!node) return null;
    return t.kind === 'option' ? M.getOption(node, t.optionId) : node;
  }

  function updatePatchFor(t, mutator) {
    if (!t) return;
    var key = targetKey(t);
    store.update(function (m) {
      var h = targetHost(m, t);
      if (!h) return;
      var p = h.screen ? M.clone(h.screen) : {};
      mutator(p);
      h.screen = Object.keys(p).length ? M.normalizeScreenPatch(p) : null;
    }, { coalesce: 'tw-patch:' + key, source: 'tower' });
  }

  function bindPatchBlock(scope, getTarget, onAfter) {
    if (!scope || !getTarget) return;
    scope.querySelectorAll('[data-patch-enable]').forEach(function (cb) {
      var key = cb.getAttribute('data-patch-enable');
      var input = scope.querySelector('[data-patch-input="' + key + '"]');
      function sync() {
        if (input) input.disabled = !cb.checked;
        var row = cb.closest('.tw-patch-row');
        if (row) row.classList.toggle('is-off', !cb.checked);
      }
      cb.addEventListener('change', function () {
        var t = getTarget();
        if (cb.checked) updatePatchFor(t, function (p) { p[key] = defaultPatchValue(key); });
        else updatePatchFor(t, function (p) { delete p[key]; });
        sync();
        var h = targetHost(store.mission, t);
        if (input && h && h.screen && h.screen[key] !== undefined) {
          input.value = key === 'caution' ? (h.screen[key] ? '1' : '0') : h.screen[key];
        }
        if (onAfter) onAfter();
      });
      if (input) {
        input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', function () {
          var v;
          if (input.type === 'number') v = input.value === '' ? 0 : Number(input.value);
          else if (key === 'caution') v = input.value === '1';
          else v = input.value;
          updatePatchFor(getTarget(), function (p) { p[key] = v; });
          if (onAfter) onAfter();
        });
      }
      sync();
    });
  }

  /* ------------------------------------------------------------------ 目标与联动 */

  function targetKey(t) {
    if (!t) return '';
    return t.kind === 'option' ? ('option:' + t.nodeId + ':' + t.optionId) : ('node:' + t.nodeId);
  }

  function parseTargetKey(key) {
    var parts = String(key || '').split(':');
    if (parts[0] === 'option') return { kind: 'option', nodeId: parts[1], optionId: parts[2] };
    if (parts[0] === 'node') return { kind: 'node', nodeId: parts[1] };
    return null;
  }

  function targetMeta(t) {
    var node = M.getNode(store.mission, t.nodeId);
    if (!node) return null;
    if (t.kind === 'option') {
      var opt = M.getOption(node, t.optionId);
      if (!opt) return null;
      return { label: (node.title || '未命名节点') + ' · ' + (opt.label || '未命名选项'), patch: opt.screen };
    }
    return { label: node.title || '未命名节点', patch: node.screen };
  }

  function collectPatches() {
    var out = [];
    M.breadthOrder(store.mission).forEach(function (it) {
      var n = it.node;
      if (n.screen) out.push({ target: { kind: 'node', nodeId: n.id }, label: n.title || '未命名节点', when: '进入节点', patch: n.screen });
      (n.options || []).forEach(function (o) {
        if (o.screen) out.push({ target: { kind: 'option', nodeId: n.id, optionId: o.id }, label: (n.title || '未命名节点') + ' · ' + (o.label || '选项'), when: '点击选项', patch: o.screen });
      });
    });
    return out;
  }

  function openLinkage(t) {
    if (!t) return;
    var btn = document.querySelector('#viewSwitch [data-view="tower"]');
    if (btn && window.IRIS_APP && window.IRIS_APP.getView() !== 'tower') btn.click();
    linkage = t;
    if (t.kind === 'option') tab = 'radar';
    render();
    if (window.IRIS_APP) window.IRIS_APP.renderWings();
  }

  /* ------------------------------------------------------------------ 绘制 */

  function stageState() {
    var tower = store.mission.tower;
    if (!linkage) return tower.radar;
    var meta = targetMeta(linkage);
    return M.applyScreenPatch(tower.radar, meta ? meta.patch : null);
  }

  function paintStage() {
    var box = host && host.querySelector('#twStage');
    if (!box || !store.mission) return;
    var tower = store.mission.tower;
    renderScreen(box, tab === 'board' ? 'board' : 'radar', tower, stageState());
    var note = host.querySelector('#twStageNote');
    if (note) note.textContent = linkage ? '基础态 + 当前屏幕变化' : '基础态';
  }

  function liveUpdate() {
    if (!host || !host.querySelector('.tower-body')) return;
    // 左栏由 app 统一重绘，这里只更新舞台，避免同一次输入画两遍
    paintStage();
  }

  function bindBar() {
    host.querySelectorAll('[data-tw-tab] [data-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        tab = btn.getAttribute('data-tab');
        render();
        if (window.IRIS_APP) window.IRIS_APP.renderWings();
      });
    });
    var clear = host.querySelector('[data-clear-linkage]');
    if (clear) {
      clear.addEventListener('click', function () {
        linkage = null;
        render();
        refreshRail();
      });
    }
  }

  function fitAll() {
    document.querySelectorAll('.tw-fit').forEach(fitScreenIn);
  }

  window.IRIS_TOWER = {
    init: init,
    open: open,
    render: render,
    railHTML: railHTML,
    bindRail: bindRail,
    panelHTML: panelHTML,
    bindPanel: bindPanel,
    patchBlockHTML: patchBlockHTML,
    bindPatchBlock: bindPatchBlock,
    openLinkage: openLinkage,
    screenHTML: screenHTML,
    renderScreen: renderScreen,
    fitAll: fitAll
  };
})();
