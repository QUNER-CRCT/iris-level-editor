/* 塔台界面：雷达屏 / 航班屏 / 配色 / 屏幕联动
   只读写 mission.tower 与节点、选项上的 screen 补丁，不碰 Unity 场景几何。 */
(function () {
  var M = window.IRIS_MODEL;
  var store = null;
  var host = null;
  var tab = 'radar';
  var target = null;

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

  /* ------------------------------------------------------------------ 视图 */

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
    if (tab === 'linkage' && !resolveTarget()) target = firstTarget();
    host.innerHTML = barHTML() + '<div class="tower-body">' + listHTML() + stageHTML() + formHTML() + '</div>';
    bindBar();
    bindList();
    bindForm();
    paintAll();
  }

  function barHTML() {
    var note = {
      radar: '编辑基础态；节点与选项可以覆盖其中字段',
      board: '第一行跟随当前航班，其余行是静态计划',
      theme: '配色同时作用于雷达屏与航班屏',
      linkage: '选一个节点或选项，只写需要变化的字段'
    }[tab];
    return '<div class="tower-bar">' +
      '<div class="segmented" data-tw-tab>' +
        tabBtn('radar', '雷达屏') +
        tabBtn('board', '航班屏') +
        tabBtn('theme', '配色') +
        tabBtn('linkage', '屏幕联动') +
      '</div>' +
      '<span class="tower-bar-note">' + esc(note) + '</span>' +
    '</div>';
  }

  function tabBtn(id, label) {
    return '<button data-tab="' + id + '"' + (tab === id ? ' class="is-on"' : '') + '>' + label + '</button>';
  }

  function listHTML() {
    if (tab === 'theme') return themeListHTML();
    if (tab === 'linkage') return linkageListHTML();
    return screenSideHTML(tab);
  }

  function screenSideHTML(kind) {
    var t = store.mission.tower;
    var on = t[kind].enabled;
    var changed = collectPatches();
    var rows = changed.map(function (it) {
      return '<div class="tw-mini-row">' +
        '<span class="tw-mini-dot"></span>' +
        '<span class="tw-mini-name">' + esc(it.label) + '</span>' +
        '<span class="tw-mini-when">' + esc(it.when) + '</span>' +
      '</div>';
    }).join('');
    return '<aside class="tower-col tower-list">' +
      '<div class="tower-col-head">屏幕</div>' +
      '<div class="tw-side-block">' +
        '<div class="field-label"><span>' + (kind === 'radar' ? '雷达屏' : '航班屏') + '</span><span class="counter">' + (on ? '开启' : '关闭') + '</span></div>' +
        '<div class="segmented" data-tw-enabled="' + kind + '">' +
          '<button data-val="1"' + (on ? ' class="is-on"' : '') + '>开启</button>' +
          '<button data-val="0"' + (on ? '' : ' class="is-on"') + '>关闭</button>' +
        '</div>' +
      '</div>' +
      '<div class="tower-col-head">联动</div>' +
      (rows || '<div class="hint-text">还没有节点改变这面屏。</div>') +
    '</aside>';
  }

  function themeListHTML() {
    var theme = store.mission.tower.theme;
    var cards = M.TOWER_THEMES.map(function (id) {
      var meta = THEME_META[id];
      return '<button class="tw-theme-card' + (theme === id ? ' is-on' : '') + '" data-theme-pick="' + id + '">' +
        '<span class="tw-theme-swatch" data-theme="' + id + '"><i></i><i></i><i></i></span>' +
        '<span class="tw-theme-main"><b>' + meta.label + '</b><em>' + meta.desc + '</em></span>' +
      '</button>';
    }).join('');
    return '<aside class="tower-col tower-list">' +
      '<div class="tower-col-head">配色</div>' +
      '<div class="tw-theme-list">' + cards + '</div>' +
    '</aside>';
  }

  function linkageListHTML() {
    var m = store.mission;
    var order = M.breadthOrder(m);
    var html = '';
    order.forEach(function (it) {
      var n = it.node;
      html += linkItemHTML({ kind: 'node', nodeId: n.id }, n.title || n.id, '进入节点', n.screen);
      (n.options || []).forEach(function (o) {
        html += linkItemHTML({ kind: 'option', nodeId: n.id, optionId: o.id }, o.label || '未命名选项', '点击立即', o.screen);
      });
    });
    return '<aside class="tower-col tower-list">' +
      '<div class="tower-col-head">联动点</div>' +
      '<div class="tw-link-list">' + html + '</div>' +
    '</aside>';
  }

  function linkItemHTML(t, label, when, patch) {
    var key = targetKey(t);
    var active = target && targetKey(target) === key;
    var sum = patch ? (M.describeScreenPatch(patch) || '已开启') : '不改屏幕';
    return '<button class="tw-link-item' + (active ? ' is-active' : '') + (patch ? ' has-patch' : '') + '" data-target-key="' + key + '">' +
      '<span class="tw-link-top"><span class="tw-link-title">' + esc(label) + '</span><span class="tw-link-when">' + when + '</span></span>' +
      '<span class="tw-link-sum">' + esc(sum) + '</span>' +
    '</button>';
  }

  function stageHTML() {
    if (tab === 'theme') {
      return '<section class="tower-stage">' +
        '<div class="tower-stage-top"><span class="tower-stage-title">塔台双屏</span><span class="tower-stage-note">同一套配色</span></div>' +
        '<div class="tower-stage-fit is-pair">' +
          '<div class="tw-pair"><span class="tw-pair-cap">雷达屏</span><div class="tw-fit" id="twStageRadar"></div></div>' +
          '<div class="tw-pair"><span class="tw-pair-cap">航班屏</span><div class="tw-fit" id="twStageBoard"></div></div>' +
        '</div>' +
      '</section>';
    }
    var isBoard = tab === 'board';
    var note = tab === 'linkage' ? '基础态 + 当前联动' : '基础态';
    return '<section class="tower-stage">' +
      '<div class="tower-stage-top"><span class="tower-stage-title">' + (isBoard ? '航班屏' : '雷达屏') + ' · 1024 × 640</span><span class="tower-stage-note" id="twStageNote">' + note + '</span></div>' +
      '<div class="tower-stage-fit"><div class="tw-fit" id="twStage"></div></div>' +
    '</section>';
  }

  function formHTML() {
    if (tab === 'radar') return radarFormHTML();
    if (tab === 'board') return boardFormHTML();
    if (tab === 'theme') return themeFormHTML();
    return linkageFormHTML();
  }

  function radarFormHTML() {
    var r = store.mission.tower.radar;
    return '<aside class="tower-col tower-form">' +
      '<div class="tower-form-head">雷达屏</div>' +
      '<div class="tower-form-scroll">' +
        '<section class="tw-form-section">' +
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
        '</section>' +
      '</div>' +
    '</aside>';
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

    return '<aside class="tower-col tower-form">' +
      '<div class="tower-form-head">航班屏</div>' +
      '<div class="tower-form-scroll">' +
        '<section class="tw-form-section">' +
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
        '</section>' +
      '</div>' +
    '</aside>';
  }

  function themeFormHTML() {
    var theme = store.mission.tower.theme;
    var meta = THEME_META[theme];
    return '<aside class="tower-col tower-form">' +
      '<div class="tower-form-head">配色</div>' +
      '<div class="tower-form-scroll">' +
        '<section class="tw-form-section">' +
          '<div class="tw-form-title">' + meta.label + '</div>' +
          '<div class="hint-text">' + meta.desc + '。配色只影响塔台内的两面屏，不改变 VR 弹窗。</div>' +
        '</section>' +
        '<section class="tw-form-section">' +
          '<div class="tw-form-title">色板</div>' +
          '<div class="tw-swatch-row" data-theme="' + theme + '">' +
            '<i class="is-bg"></i><i class="is-bar"></i><i class="is-accent"></i><i class="is-value"></i><i class="is-warn"></i>' +
          '</div>' +
          '<div class="hint-text">底色 · 顶栏 · 强调 · 数值 · 警示</div>' +
        '</section>' +
        '<section class="tw-form-section">' +
          '<div class="tw-form-title">说明</div>' +
          '<div class="hint-text">运行端按主题名取同一套颜色，编辑器只存主题 ID，不存具体色值。</div>' +
        '</section>' +
      '</div>' +
    '</aside>';
  }

  function linkageFormHTML() {
    var t = resolveTarget();
    if (!t) {
      return '<aside class="tower-col tower-form"><div class="tower-form-head">屏幕变化</div>' +
        '<div class="tower-form-scroll"><div class="hint-text">流程里还没有可联动的节点。</div></div></aside>';
    }
    var when = target.kind === 'option' ? '选项点击时立即生效' : '进入节点时生效';
    return '<aside class="tower-col tower-form">' +
      '<div class="tower-form-head">屏幕变化</div>' +
      '<div class="tower-form-scroll">' +
        '<div class="tw-target">' +
          '<div class="tw-target-name">' + esc(t.label) + '</div>' +
          '<div class="tw-target-when">' + when + '</div>' +
        '</div>' +
        '<div class="tw-patch-list">' + patchRowsHTML(t.patch, store.mission.tower.radar) + '</div>' +
        '<div class="tw-form-foot">' +
          '<button class="btn btn-sm" data-clear-patch>清除全部变化</button>' +
          '<span class="hint-text">勾选才覆盖，未勾选沿用上一状态。</span>' +
        '</div>' +
      '</div>' +
    '</aside>';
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
      return '<div class="tw-patch-row" data-patch-row="' + f.key + '">' +
        '<label class="tw-patch-check"><input type="checkbox" data-patch-enable="' + f.key + '"' + (on ? ' checked' : '') + '></label>' +
        '<div class="tw-patch-main"><div class="tw-patch-label">' + f.label +
          (f.unit ? '<span class="counter">' + f.unit + '</span>' : '') + '</div>' + input + '</div>' +
      '</div>';
    }).join('');
  }

  /* ------------------------------------------------------------------ 目标与补丁 */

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

  function targetHost(mission, t) {
    if (!t) return null;
    var node = M.getNode(mission, t.nodeId);
    if (!node) return null;
    return t.kind === 'option' ? M.getOption(node, t.optionId) : node;
  }

  function resolveTarget() {
    if (!target) return null;
    var node = M.getNode(store.mission, target.nodeId);
    if (!node) return null;
    if (target.kind === 'option') {
      var opt = M.getOption(node, target.optionId);
      if (!opt) return null;
      return { kind: 'option', nodeId: node.id, optionId: opt.id, label: opt.label || '未命名选项', patch: opt.screen };
    }
    return { kind: 'node', nodeId: node.id, label: node.title || node.id, patch: node.screen };
  }

  function firstTarget() {
    var order = M.breadthOrder(store.mission);
    var fallback = null;
    for (var i = 0; i < order.length; i++) {
      var n = order[i].node;
      if (!fallback) fallback = { kind: 'node', nodeId: n.id };
      if (n.screen) return { kind: 'node', nodeId: n.id };
      var opts = n.options || [];
      for (var j = 0; j < opts.length; j++) {
        if (opts[j].screen) return { kind: 'option', nodeId: n.id, optionId: opts[j].id };
      }
    }
    return fallback;
  }

  function collectPatches() {
    var out = [];
    M.breadthOrder(store.mission).forEach(function (it) {
      var n = it.node;
      if (n.screen) out.push({ label: n.title || n.id, when: '节点' });
      (n.options || []).forEach(function (o) {
        if (o.screen) out.push({ label: (n.title || n.id) + ' · ' + (o.label || '选项'), when: '点击' });
      });
    });
    return out;
  }

  function updatePatch(mutator) {
    if (!target) return;
    var key = targetKey(target);
    store.update(function (m) {
      var h = targetHost(m, target);
      if (!h) return;
      var p = h.screen ? M.clone(h.screen) : {};
      mutator(p);
      h.screen = Object.keys(p).length ? M.normalizeScreenPatch(p) : null;
    }, { coalesce: 'tw-patch:' + key, source: 'tower' });
  }

  function defaultPatchValue(key) {
    var r = store.mission.tower.radar;
    if (key === 'caution') return true;
    return r[key];
  }

  /* ------------------------------------------------------------------ 绑定 */

  function bindBar() {
    host.querySelectorAll('[data-tw-tab] [data-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        tab = btn.getAttribute('data-tab');
        render();
      });
    });
  }

  function bindList() {
    host.querySelectorAll('[data-tw-enabled]').forEach(function (group) {
      var kind = group.getAttribute('data-tw-enabled');
      group.querySelectorAll('button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var on = btn.getAttribute('data-val') === '1';
          store.update(function (m) { m.tower[kind].enabled = on; }, { source: 'tower' });
          group.querySelectorAll('button').forEach(function (b) { b.classList.toggle('is-on', b === btn); });
          var counter = group.closest('.tw-side-block').querySelector('.counter');
          if (counter) counter.textContent = on ? '开启' : '关闭';
          paintAll();
        });
      });
    });

    host.querySelectorAll('[data-theme-pick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-theme-pick');
        store.update(function (m) { m.tower.theme = id; }, { source: 'tower' });
        host.querySelectorAll('[data-theme-pick]').forEach(function (b) { b.classList.toggle('is-on', b === btn); });
        paintAll();
      });
    });

    host.querySelectorAll('[data-target-key]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        target = parseTargetKey(btn.getAttribute('data-target-key'));
        render();
      });
    });
  }

  function bindForm() {
    host.querySelectorAll('[data-tw]').forEach(function (el) {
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

    host.querySelectorAll('[data-tw-bool]').forEach(function (group) {
      var path = group.getAttribute('data-tw-bool');
      group.querySelectorAll('button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var on = btn.getAttribute('data-val') === '1';
          store.update(function (m) { setPath(m.tower, path, on); }, { source: 'tower' });
          group.querySelectorAll('button').forEach(function (b) { b.classList.toggle('is-on', b === btn); });
          paintAll();
        });
      });
    });

    host.querySelectorAll('[data-add-row]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        store.update(function (m) {
          if (m.tower.board.rows.length >= 7) return;
          m.tower.board.rows.push({ callsign: '新航班', type: 'A320', destination: 'ZUH', plan: '--:--', status: '计划', gate: '--' });
        }, { source: 'tower' });
        render();
      });
    });

    host.querySelectorAll('[data-del-row]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-del-row'));
        store.update(function (m) { m.tower.board.rows.splice(idx, 1); }, { source: 'tower' });
        render();
      });
    });

    host.querySelectorAll('[data-clear-patch]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!target) return;
        store.update(function (m) {
          var h = targetHost(m, target);
          if (h) h.screen = null;
        }, { source: 'tower' });
        render();
      });
    });

    bindPatchRows(host, null);
  }

  function bindPatchRows(scope, getDraft) {
    var live = !getDraft;
    scope.querySelectorAll('[data-patch-enable]').forEach(function (cb) {
      var key = cb.getAttribute('data-patch-enable');
      var input = scope.querySelector('[data-patch-input="' + key + '"]');
      function sync() {
        if (input) input.disabled = !cb.checked;
      }
      cb.addEventListener('change', function () {
        if (live) {
          if (cb.checked) updatePatch(function (p) { p[key] = defaultPatchValue(key); });
          else updatePatch(function (p) { delete p[key]; });
          sync();
          var host2 = targetHost(store.mission, target);
          if (input && host2 && host2.screen && host2.screen[key] !== undefined) {
            input.value = key === 'caution' ? (host2.screen[key] ? '1' : '0') : host2.screen[key];
          }
          paintAll();
          refreshSummaries();
        } else {
          var draft = getDraft();
          if (cb.checked) { if (draft[key] === undefined) draft[key] = defaultPatchValue(key); }
          else delete draft[key];
          sync();
          if (input && cb.checked) input.value = key === 'caution' ? (draft[key] ? '1' : '0') : draft[key];
        }
      });
      if (input) {
        input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', function () {
          var v;
          if (input.type === 'number') v = input.value === '' ? 0 : Number(input.value);
          else if (key === 'caution') v = input.value === '1';
          else v = input.value;
          if (live) {
            updatePatch(function (p) { p[key] = v; });
            paintAll();
            refreshSummaries();
          } else {
            getDraft()[key] = v;
          }
        });
      }
      sync();
    });
  }

  function refreshSummaries() {
    host.querySelectorAll('[data-target-key]').forEach(function (btn) {
      var t = parseTargetKey(btn.getAttribute('data-target-key'));
      var h = targetHost(store.mission, t);
      var sum = btn.querySelector('.tw-link-sum');
      if (sum) sum.textContent = h && h.screen ? (M.describeScreenPatch(h.screen) || '已开启') : '不改屏幕';
      btn.classList.toggle('has-patch', !!(h && h.screen));
    });
    var clearBtn = host.querySelector('[data-clear-patch]');
    if (clearBtn) {
      var cur = resolveTarget();
      clearBtn.disabled = !(cur && cur.patch);
    }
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

  /* ------------------------------------------------------------------ 绘制 */

  function liveUpdate() {
    if (!host.querySelector('.tower-body')) return;
    paintAll();
    refreshSummaries();
    var note = host.querySelector('.tower-bar-note');
    if (note && tab === 'linkage') note.textContent = '选一个节点或选项，只写需要变化的字段';
  }

  function paintAll() {
    var tower = store.mission.tower;
    if (tab === 'theme') {
      renderScreen(host.querySelector('#twStageRadar'), 'radar', tower, tower.radar);
      renderScreen(host.querySelector('#twStageBoard'), 'board', tower, tower.radar);
      var sw = host.querySelector('.tw-swatch-row');
      if (sw) sw.setAttribute('data-theme', tower.theme);
      return;
    }
    var box = host.querySelector('#twStage');
    if (!box) return;
    var state = tower.radar;
    if (tab === 'linkage') {
      var t = resolveTarget();
      state = M.applyScreenPatch(tower.radar, t ? t.patch : null);
    }
    renderScreen(box, tab === 'board' ? 'board' : 'radar', tower, state);
    var stageNote = host.querySelector('#twStageNote');
    if (stageNote) stageNote.textContent = tab === 'linkage' ? '基础态 + 当前联动' : '基础态';
  }

  function fitAll() {
    document.querySelectorAll('.tw-fit').forEach(fitScreenIn);
  }

  /* ------------------------------------------------------------------ 从流程页打开的补丁编辑 */

  function patchEditorBody(draft, base) {
    return patchRowsHTML(draft, base) +
      '<div class="hint-text" style="margin-top:12px">只勾选需要变化的项；没勾选的字段沿用上一状态。</div>';
  }

  function openPatchEditor(t) {
    if (!store) return;
    var node = M.getNode(store.mission, t.nodeId);
    if (!node) return;
    var hostObj = t.optionId ? M.getOption(node, t.optionId) : node;
    if (!hostObj) return;
    var draft = hostObj.screen ? M.clone(hostObj.screen) : {};
    var sub = t.optionId
      ? '选项「' + (hostObj.label || '未命名') + '」：玩家点击时立即生效。'
      : '节点「' + (hostObj.title || hostObj.id) + '」：进入节点时生效。';

    window.IRIS_UI.modal({
      title: '屏幕变化',
      sub: sub,
      wide: true,
      body: '<div class="insp-stack">' + patchEditorBody(draft, store.mission.tower.radar) + '</div>',
      foot: '<button class="btn" data-close>取消</button><button class="btn btn-primary" data-save>保存</button>',
      onMount: function (root, close) {
        bindPatchRows(root, function () { return draft; });
        root.querySelector('[data-save]').addEventListener('click', function () {
          store.update(function (m) {
            var n = M.getNode(m, t.nodeId);
            var h = t.optionId ? M.getOption(n, t.optionId) : n;
            if (!h) return;
            h.screen = Object.keys(draft).length ? M.normalizeScreenPatch(draft) : null;
          }, { source: 'tower' });
          close();
          window.IRIS_UI.toast('已保存屏幕变化', 'ok');
          if (host && !host.hidden) render();
        });
      }
    });
  }

  window.IRIS_TOWER = {
    init: init,
    open: open,
    render: render,
    screenHTML: screenHTML,
    renderScreen: renderScreen,
    fitAll: fitAll,
    openPatchEditor: openPatchEditor
  };
})();
