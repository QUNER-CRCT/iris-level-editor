/* 数据模型：mission.json 的唯一真源、示例关卡与载入校验 */
(function () {
  var NODE_W = 252;
  var NODE_HEAD = 46;
  var NODE_BODY = 60;
  var OPTION_H = 34;
  var VOICE_BRANCH_H = 34;
  var NODE_FOOT = 0;
  var NODE_BORDER = 2;
  var END_BODY = 64;

  // 塔台屏幕：阶段固定六档，与 RadarScreenView.PhaseIndex 的判定顺序一致
  var TOWER_PHASES = ['进近', '建立 ILS', '接地', '脱离跑道', '已脱离', '等待'];
  var TOWER_THEMES = ['navy', 'slate', 'ice'];

  // 版本号唯一真源：mission.json 的 schema、动画预设库、localStorage 存档
  var VERSION = {
    mission: 'iris.mission/0.5',
    presets: 'iris.presets/0.2',
    storage: 'iris.level.editor.v04'
  };

  // id 会拼进 HTML 属性和 localStorage key，导入时只接受安全字符
  var ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

  // 节点 / 选项上的屏幕补丁只允许改这些字段，避免和 Unity 的 TowerScreenState 漂移
  var SCREEN_PATCH_FIELDS = [
    { key: 'phase', label: '阶段', type: 'select' },
    { key: 'statusLine', label: '状态行', type: 'text', max: 40 },
    { key: 'caution', label: '警示灯', type: 'bool' },
    { key: 'altitudeM', label: '高度', type: 'number', min: 0, max: 20000, step: 50, unit: 'm' },
    { key: 'speedKmh', label: '地速', type: 'number', min: 0, max: 1500, step: 5, unit: 'km/h' },
    { key: 'rangeNm', label: '距离', type: 'number', min: 0, max: 40, step: 0.5, unit: 'nm' },
    { key: 'runway', label: '跑道', type: 'text', max: 4 },
    { key: 'callsign', label: '航班号', type: 'text', max: 8 }
  ];
  var SCREEN_PATCH_KEYS = SCREEN_PATCH_FIELDS.map(function (f) { return f.key; });

  // 飞机接地后的地面路径类型，仅用于编辑与显示，运行端按关键帧顺序播放
  var GROUND_KINDS = [
    { id: 'touchdown', label: '接地' },
    { id: 'rollout', label: '滑跑' },
    { id: 'vacate', label: '脱离跑道' },
    { id: 'taxi', label: '滑行' }
  ];
  var GROUND_KIND_IDS = GROUND_KINDS.map(function (k) { return k.id; });
  var GROUND_RUNWAY_X = 38.15;
  var GROUND_RUNWAY_HALF_WIDTH = 22.5;

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 6);
  }

  function letter(i) { return String.fromCharCode(65 + (i % 26)); }

  function isValidId(id) { return typeof id === 'string' && ID_PATTERN.test(id); }

  function freshId(prefix, used) {
    var id = uid(prefix);
    while (used && used[id]) id = uid(prefix);
    if (used) used[id] = true;
    return id;
  }

  function copyValue(v) {
    if (v === undefined) return undefined;
    if (v === null || typeof v !== 'object') return v;
    return clone(v);
  }

  /* 归一化只补齐/收紧已知字段；未知字段原样带过去，保证导入导出幂等 */
  function keepUnknown(src, out, known) {
    if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
    Object.keys(src).forEach(function (key) {
      if (known.indexOf(key) >= 0) return;
      if (src[key] === undefined) return;
      out[key] = copyValue(src[key]);
    });
    return out;
  }

  function isVoiceNode(n) {
    return !!(n && n.type !== 'end' && n.answer === 'voice');
  }

  function nodeHeight(n) {
    if (!n) return 108;
    if (n.type === 'end') return NODE_BORDER + NODE_HEAD + END_BODY;
    var rows = isVoiceNode(n) ? 2 : (n.options ? n.options.length : 0);
    return NODE_BORDER + NODE_HEAD + NODE_BODY + rows * OPTION_H;
  }

  function defaultTTS() {
    return { mode: 'none', voice: '', rate: 1, pitch: 1, volume: 1, clip: '' };
  }

  function presetDefaults(presetId) {
    var p = window.IRIS_PRESETS[presetId];
    var params = {};
    if (p && p.params) {
      p.params.forEach(function (def) { params[def.key] = def.default; });
    }
    return params;
  }

  function makeSegment(presetId, start, duration) {
    var p = window.IRIS_PRESETS[presetId];
    return {
      id: uid('seg'),
      preset: presetId,
      start: Math.max(0, Number(start) || 0),
      duration: Math.max(0.1, Number(duration) || (p ? p.defaultDuration : 0.5)),
      easing: p ? p.defaultEasing : 'outCubic',
      params: presetDefaults(presetId)
    };
  }

  function defaultVoice() {
    return { expect: '', keywords: [], ok: null, miss: null };
  }

  /* ---------- 塔台屏幕 ---------- */

  function defaultTowerRows() {
    return [
      { callsign: 'MU5153', type: 'A320', destination: 'ZUH', plan: '14:25', status: '进近', gate: '12' },
      { callsign: 'CZ3749', type: 'B738', destination: 'ZUH', plan: '14:40', status: '等待', gate: '06' },
      { callsign: 'CCA1589', type: 'A321', destination: 'ZUH', plan: '14:52', status: '已放行', gate: '21' },
      { callsign: 'HU7286', type: 'B738', destination: 'ZUH', plan: '15:05', status: '计划', gate: '18' },
      { callsign: '3U8633', type: 'A319', destination: 'ZUH', plan: '15:18', status: '计划', gate: '09' },
      { callsign: 'MF8302', type: 'B737', destination: 'ZUH', plan: '15:30', status: '计划', gate: '15' },
      { callsign: 'CZ3388', type: 'A320', destination: 'ZUH', plan: '15:42', status: '计划', gate: '04' }
    ];
  }

  function defaultTower() {
    return {
      theme: 'navy',
      radar: {
        enabled: true,
        seat: 'ZUH 金湾 · 塔台进近席位',
        mode: '训练模式',
        tag: 'ILS 05 · 训练空域',
        callsign: 'MU5153',
        aircraftType: 'A320',
        route: 'ZSPD → ZUH',
        altitudeM: 1200,
        speedKmh: 280,
        runway: '05',
        wind: '050° / 4 m/s',
        visibility: '8 km',
        phase: '进近',
        statusLine: 'MU5153 距本场 12 海里，请求进近着陆',
        caution: false,
        bearingDeg: 50,
        rangeNm: 12
      },
      board: {
        enabled: true,
        title: 'ZUH 金湾国际机场 · 塔台放行',
        rows: defaultTowerRows()
      }
    };
  }

  function numOr(v, d) {
    var n = Number(v);
    return isFinite(n) ? n : d;
  }

  function normalizeTowerRow(raw) {
    var r = raw || {};
    var out = {
      callsign: r.callsign == null ? '' : String(r.callsign),
      type: r.type == null ? '' : String(r.type),
      destination: r.destination == null ? 'ZUH' : String(r.destination),
      plan: r.plan == null ? '' : String(r.plan),
      status: r.status == null ? '' : String(r.status),
      gate: r.gate == null ? '' : String(r.gate)
    };
    return keepUnknown(r, out, ['callsign', 'type', 'destination', 'plan', 'status', 'gate']);
  }

  function normalizeTower(raw) {
    var d = defaultTower();
    var t = raw || {};
    var r = t.radar || {};
    var b = t.board || {};

    var theme = TOWER_THEMES.indexOf(t.theme) >= 0 ? t.theme : d.theme;
    var phase = TOWER_PHASES.indexOf(r.phase) >= 0 ? r.phase : d.radar.phase;
    var rows = Array.isArray(b.rows) ? b.rows.slice(0, 7).map(normalizeTowerRow) : d.board.rows;

    var radar = {
      enabled: r.enabled == null ? true : !!r.enabled,
      seat: r.seat == null ? d.radar.seat : String(r.seat),
      mode: r.mode == null ? d.radar.mode : String(r.mode),
      tag: r.tag == null ? d.radar.tag : String(r.tag),
      callsign: r.callsign == null ? d.radar.callsign : String(r.callsign),
      aircraftType: r.aircraftType == null ? d.radar.aircraftType : String(r.aircraftType),
      route: r.route == null ? d.radar.route : String(r.route),
      altitudeM: numOr(r.altitudeM, d.radar.altitudeM),
      speedKmh: numOr(r.speedKmh, d.radar.speedKmh),
      runway: r.runway == null ? d.radar.runway : String(r.runway),
      wind: r.wind == null ? d.radar.wind : String(r.wind),
      visibility: r.visibility == null ? d.radar.visibility : String(r.visibility),
      phase: phase,
      statusLine: r.statusLine == null ? d.radar.statusLine : String(r.statusLine),
      caution: !!r.caution,
      bearingDeg: numOr(r.bearingDeg, d.radar.bearingDeg),
      rangeNm: numOr(r.rangeNm, d.radar.rangeNm)
    };
    var board = {
      enabled: b.enabled == null ? true : !!b.enabled,
      title: b.title == null ? d.board.title : String(b.title),
      rows: rows
    };

    var out = {
      theme: theme,
      radar: keepUnknown(r, radar, Object.keys(radar)),
      board: keepUnknown(b, board, Object.keys(board))
    };
    return keepUnknown(t, out, ['theme', 'radar', 'board']);
  }

  /* ---------- 飞机地面路径 ---------- */

  function defaultGroundPath() {
    return {
      enabled: true,
      wheelY: 6.52,
      points: [
        { x: GROUND_RUNWAY_X, z: -620, time: 7.8, kind: 'touchdown' },
        { x: GROUND_RUNWAY_X, z: -380, time: 10.2, kind: 'rollout' },
        { x: GROUND_RUNWAY_X, z: -110, time: 13.4, kind: 'rollout' },
        { x: GROUND_RUNWAY_X, z: 170, time: 17.0, kind: 'rollout' },
        { x: GROUND_RUNWAY_X, z: 480, time: 21.4, kind: 'rollout' },
        { x: GROUND_RUNWAY_X, z: 820, time: 26.6, kind: 'rollout' }
      ]
    };
  }

  function normalizeGroundPoint(raw) {
    var p = raw || {};
    var out = {
      x: numOr(p.x, GROUND_RUNWAY_X),
      z: numOr(p.z, 0),
      time: numOr(p.time, 0),
      kind: GROUND_KIND_IDS.indexOf(p.kind) >= 0 ? p.kind : 'rollout'
    };
    return keepUnknown(p, out, ['x', 'z', 'time', 'kind']);
  }

  function normalizeAircraft(raw) {
    var d = { ground: defaultGroundPath() };
    var a = raw || {};
    var g = a.ground || {};
    var points = Array.isArray(g.points) ? g.points.slice(0, 24).map(normalizeGroundPoint) : d.ground.points;
    var ground = {
      enabled: g.enabled == null ? true : !!g.enabled,
      wheelY: numOr(g.wheelY, d.ground.wheelY),
      points: points
    };
    return keepUnknown(a, { ground: keepUnknown(g, ground, ['enabled', 'wheelY', 'points']) }, ['ground']);
  }

  function normalizeScreenPatch(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var out = {};
    SCREEN_PATCH_FIELDS.forEach(function (f) {
      if (raw[f.key] === undefined || raw[f.key] === null) return;
      if (f.type === 'select') {
        if (TOWER_PHASES.indexOf(raw[f.key]) >= 0) out[f.key] = raw[f.key];
      } else if (f.type === 'bool') {
        out[f.key] = !!raw[f.key];
      } else if (f.type === 'number') {
        var n = Number(raw[f.key]);
        if (isFinite(n)) out[f.key] = n;
      } else {
        out[f.key] = String(raw[f.key]);
      }
    });
    keepUnknown(raw, out, SCREEN_PATCH_KEYS);
    return Object.keys(out).length ? out : null;
  }

  function applyScreenPatch(radar, patch) {
    var out = clone(radar || {});
    if (!patch) return out;
    SCREEN_PATCH_FIELDS.forEach(function (f) {
      if (patch[f.key] !== undefined) out[f.key] = patch[f.key];
    });
    return out;
  }

  function describeScreenPatch(patch) {
    if (!patch) return '';
    var parts = [];
    SCREEN_PATCH_FIELDS.forEach(function (f) {
      if (patch[f.key] === undefined) return;
      if (f.type === 'bool') parts.push(patch[f.key] ? '警示灯亮' : '警示灯灭');
      else parts.push(f.label + ' ' + patch[f.key]);
    });
    return parts.join(' · ');
  }

  function makeOption(label, target) {
    var actions = [];
    if (target) actions.push({ type: 'goto', target: target });
    return {
      id: uid('opt'), label: label || '新选项', judge: 'neutral', actions: actions, screen: null
    };
  }

  function makeNode(type, x, y) {
    if (type === 'end') {
      return {
        id: uid('n'), type: 'end', x: x == null ? 120 : x, y: y == null ? 120 : y,
        result: 'pass', title: '训练结束', body: '在这里写结局文案。',
        tts: defaultTTS(), enter: [makeSegment('panel_in', 0, 0.4)], options: [], screen: null
      };
    }
    return {
      id: uid('n'), type: 'dialog', x: x == null ? 120 : x, y: y == null ? 120 : y,
      title: '新对话', body: '在这里写弹窗正文。',
      answer: 'options',
      voice: defaultVoice(),
      tts: defaultTTS(),
      enter: [makeSegment('panel_in', 0, 0.4), makeSegment('typewriter', 0.15, 2.4)],
      options: [makeOption('新选项')],
      screen: null
    };
  }

  function getNode(mission, id) {
    if (!mission || !mission.nodes) return null;
    return mission.nodes.find(function (n) { return n.id === id; }) || null;
  }

  function getOption(node, optionId) {
    if (!node || !node.options) return null;
    return node.options.find(function (o) { return o.id === optionId; }) || null;
  }

  function getPlayAction(option) {
    if (!option || !option.actions) return null;
    return option.actions.find(function (a) { return a.type === 'play'; }) || null;
  }

  function getGotoTarget(option) {
    if (!option || !option.actions) return null;
    var a = option.actions.find(function (x) { return x.type === 'goto'; });
    return a ? a.target : null;
  }

  function setPlay(option, presetId, duration) {
    option.actions = (option.actions || []).filter(function (a) { return a.type !== 'play'; });
    if (!presetId) return option;
    var p = window.IRIS_PRESETS[presetId];
    var play = {
      type: 'play',
      preset: presetId,
      start: 0,
      duration: Math.max(0.1, Number(duration) || (p ? p.defaultDuration : 1)),
      easing: p ? p.defaultEasing : 'outCubic',
      params: presetDefaults(presetId)
    };
    // 播放永远排在跳转之前
    var gotoIndex = option.actions.findIndex(function (a) { return a.type === 'goto'; });
    if (gotoIndex >= 0) option.actions.splice(gotoIndex, 0, play);
    else option.actions.push(play);
    return option;
  }

  function setGoto(option, target) {
    option.actions = (option.actions || []).filter(function (a) { return a.type !== 'goto'; });
    if (target) option.actions.push({ type: 'goto', target: target });
    return option;
  }

  function getVoiceTarget(node, key) {
    if (!node || !node.voice) return null;
    return node.voice[key] || null;
  }

  function setVoiceTarget(node, key, target) {
    if (!node) return null;
    node.voice = node.voice || defaultVoice();
    node.voice[key] = target || null;
    return node;
  }

  function normalizeKeywords(raw) {
    var list = Array.isArray(raw) ? raw : String(raw == null ? '' : raw).split(/[\s,，、;；]+/);
    var seen = {};
    return list.map(function (k) {
      return String(k == null ? '' : k).trim();
    }).filter(function (k) {
      if (!k || seen[k]) return false;
      seen[k] = true;
      return true;
    });
  }

  function remapTarget(id, idMap) {
    if (id == null) return null;
    if (!idMap) return id;
    var key = String(id);
    return idMap[key] || id;
  }

  function normalizeVoice(raw, idMap) {
    var v = raw || {};
    var out = {
      expect: v.expect == null ? '' : String(v.expect),
      keywords: normalizeKeywords(v.keywords),
      ok: remapTarget(v.ok, idMap) || null,
      miss: remapTarget(v.miss, idMap) || null
    };
    return keepUnknown(v, out, ['expect', 'keywords', 'ok', 'miss']);
  }

  function normalizeSegment(s) {
    s = s || {};
    var preset = window.IRIS_PRESETS[s.preset];
    var params = {};
    if (preset && preset.params) {
      preset.params.forEach(function (def) {
        var v = s.params && s.params[def.key];
        params[def.key] = v == null ? def.default : v;
      });
    } else {
      params = s.params || {};
    }
    var out = {
      id: isValidId(s.id) ? s.id : freshId('seg'),
      preset: s.preset || 'panel_in',
      start: Math.max(0, Number(s.start) || 0),
      duration: Math.max(0.1, Number(s.duration) || (preset ? preset.defaultDuration : 0.5)),
      easing: s.easing || (preset ? preset.defaultEasing : 'outCubic'),
      params: params
    };
    return keepUnknown(s, out, ['id', 'preset', 'start', 'duration', 'easing', 'params']);
  }

  function normalizeOption(o, idMap) {
    o = o || {};
    var actions = Array.isArray(o.actions) ? o.actions.map(function (a) {
      if (!a || typeof a !== 'object') return a;
      if (a.type === 'goto') {
        return keepUnknown(a, { type: 'goto', target: remapTarget(a.target, idMap) }, ['type', 'target']);
      }
      if (a.type === 'play') {
        var p = window.IRIS_PRESETS[a.preset];
        var params = {};
        if (p && p.params) {
          p.params.forEach(function (def) {
            params[def.key] = a.params && a.params[def.key] != null ? a.params[def.key] : def.default;
          });
        } else {
          params = a.params || {};
        }
        var play = {
          type: 'play',
          preset: a.preset,
          start: Math.max(0, Number(a.start) || 0),
          duration: Math.max(0.1, Number(a.duration) || (p ? p.defaultDuration : 1)),
          easing: a.easing || (p ? p.defaultEasing : 'outCubic'),
          params: params
        };
        return keepUnknown(a, play, ['type', 'preset', 'start', 'duration', 'easing', 'params']);
      }
      return a;
    }) : [];
    var out = {
      id: isValidId(o.id) ? o.id : freshId('opt'),
      label: o.label == null ? '新选项' : String(o.label),
      judge: o.judge === 'correct' || o.judge === 'wrong' ? o.judge : 'neutral',
      actions: actions,
      screen: normalizeScreenPatch(o.screen)
    };
    return keepUnknown(o, out, ['id', 'label', 'judge', 'actions', 'screen', 'input']);
  }

  function rawGoto(actions) {
    var a = (actions || []).find(function (x) { return x.type === 'goto'; });
    return a ? a.target : null;
  }

  function normalizeNode(n, idMap) {
    n = n || {};
    var tts = defaultTTS();
    if (n.tts) {
      tts.mode = n.tts.mode === 'tts' || n.tts.mode === 'clip' ? n.tts.mode : 'none';
      tts.voice = n.tts.voice && n.tts.voice !== 'auto' ? n.tts.voice : '';
      tts.rate = Math.max(0.5, Math.min(2, Number(n.tts.rate) || 1));
      tts.pitch = Math.max(0.5, Math.min(2, Number(n.tts.pitch) || 1));
      tts.volume = Math.max(0, Math.min(1, n.tts.volume == null ? 1 : Number(n.tts.volume)));
      tts.clip = n.tts.clip ? String(n.tts.clip) : '';
      keepUnknown(n.tts, tts, ['mode', 'voice', 'rate', 'pitch', 'volume', 'clip']);
    }
    var enter = Array.isArray(n.enter) ? n.enter.map(normalizeSegment) : [];
    var type = n.type === 'end' ? 'end' : 'dialog';
    var rawOptions = Array.isArray(n.options) ? n.options.slice() : [];
    var answer = n.answer === 'voice' ? 'voice' : 'options';
    var voiceRaw = n.voice || null;

    // 旧存档：选项上的语音回答迁移成节点级语音回答
    if (!n.answer && type !== 'end') {
      var legacy = rawOptions.find(function (o) { return o && o.input && o.input.type === 'voice'; });
      if (legacy) {
        var missOpt = rawOptions.find(function (o) { return o !== legacy && o && o.judge === 'wrong'; });
        answer = 'voice';
        voiceRaw = {
          expect: legacy.input.expect || '',
          keywords: [],
          ok: rawGoto(legacy.actions),
          miss: missOpt ? rawGoto(missOpt.actions) : null
        };
        rawOptions = rawOptions.filter(function (o) { return o !== legacy && o !== missOpt; });
      }
    }

    var node = {
      id: isValidId(n.id) ? n.id : freshId('n'),
      type: type,
      x: Number(n.x) || 0,
      y: Number(n.y) || 0,
      title: n.title == null ? '' : String(n.title),
      body: n.body == null ? '' : String(n.body),
      tts: tts,
      enter: enter,
      screen: normalizeScreenPatch(n.screen),
      options: type === 'end' ? [] : rawOptions.map(function (o) { return normalizeOption(o, idMap); })
    };
    if (type === 'end') node.result = n.result === 'fail' ? 'fail' : 'pass';
    else {
      node.answer = answer;
      node.voice = normalizeVoice(voiceRaw, idMap);
    }
    return keepUnknown(n, node, ['id', 'type', 'x', 'y', 'title', 'body', 'tts', 'enter', 'screen', 'options', 'result', 'answer', 'voice']);
  }

  function defaultAsr() {
    return { provider: 'iflytek', lang: 'zh_cn', accent: 'mandarin', domain: 'iat', sampleRate: 16000 };
  }

  function normalizeAsr(raw) {
    var d = defaultAsr();
    var r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    var out = {};
    Object.keys(d).forEach(function (key) {
      out[key] = r[key] == null ? d[key] : copyValue(r[key]);
    });
    return keepUnknown(r, out, Object.keys(d));
  }

  /* 导入时给节点 id 建立旧→新映射，非法 id 换成本地生成的合法 id，引用一并改写 */
  function buildNodeIdMap(nodes) {
    var map = {};
    var used = {};
    (Array.isArray(nodes) ? nodes : []).forEach(function (n) {
      if (!n || typeof n !== 'object') return;
      var rawId = n.id == null ? '' : String(n.id).trim();
      if (ID_PATTERN.test(rawId)) {
        n.id = rawId;
        used[rawId] = true;
        return;
      }
      var nextId = freshId('n', used);
      if (rawId && !map[rawId]) map[rawId] = nextId;
      n.id = nextId;
    });
    return map;
  }

  function normalizeMission(raw) {
    var m = clone(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {});
    var idMap = buildNodeIdMap(m.nodes);

    m.schema = VERSION.mission;
    m.presetLib = VERSION.presets;
    m.asr = normalizeAsr(m.asr);
    m.tower = normalizeTower(m.tower);
    m.aircraft = normalizeAircraft(m.aircraft);
    m.id = isValidId(m.id) ? m.id : freshId('mission');
    m.title = m.title || '未命名关卡';
    if (m.start != null) m.start = remapTarget(m.start, idMap);
    m.nodes = Array.isArray(m.nodes) ? m.nodes.map(function (n) {
      return normalizeNode(n, idMap);
    }) : [];
    if (!m.nodes.length) {
      var n = makeNode('dialog', 120, 120);
      m.nodes.push(n);
      m.start = n.id;
    }
    var ids = {};
    m.nodes.forEach(function (node) { ids[node.id] = true; });
    if (!m.start || !ids[m.start]) {
      var first = m.nodes.find(function (node) { return node.type === 'dialog'; }) || m.nodes[0];
      m.start = first.id;
    }
    return m;
  }

  function sampleMission() {
    var m = {
      schema: VERSION.mission,
      id: 'tower_approach_01',
      title: '塔台进近指挥 · 训练 01',
      presetLib: VERSION.presets,
      start: 'n_open',
      nodes: []
    };

    function tts() { return { mode: 'tts', voice: '', rate: 1, pitch: 1, volume: 1, clip: '' }; }
    function enter(body, options) {
      var count = String(body).replace(/\s/g, '').length;
      var typeDur = Math.max(1.2, Math.min(4.6, count / 28));
      return [
        makeSegment('panel_in', 0, 0.4),
        makeSegment('typewriter', 0.15, Math.round(typeDur * 10) / 10),
        makeSegment('option_stagger', Math.round((0.15 + typeDur) * 10) / 10, 0.35 + (options || 2) * 0.08)
      ];
    }
    function opt(label, judge, play, target, dur) {
      var o = makeOption(label, null);
      o.judge = judge;
      if (play) setPlay(o, play, dur);
      setGoto(o, target);
      return o;
    }

    m.nodes.push({
      id: 'n_open', type: 'dialog', x: 60, y: 120,
      title: '塔台进近指挥 · 训练 01',
      body: '你是塔台管制员。\n\n航班 MU5153 正处于进近阶段，请根据机组报告与本场气象条件发布正确指令。\n\n右手柄指哪打哪、扣扳机确认；也可以注视按钮 1.2 秒。',
      answer: 'options',
      tts: tts(),
      enter: enter('你是塔台管制员。航班 MU5153 正处于进近阶段，请根据机组报告与本场气象条件发布正确指令。右手柄指哪打哪、扣扳机确认；也可以注视按钮 1.2 秒。', 1),
      options: [opt('开始训练', 'neutral', null, 'n_request')]
    });

    m.nodes.push({
      id: 'n_request', type: 'dialog', x: 390, y: 70,
      title: 'MU5153 进近请求',
      body: '机组报告：距本场 12 海里，高度 1200 米，请求进近着陆。\n\n本场条件：风向 050°、风速 4 米/秒，能见度 8 公里，跑道 05 可用，ILS 工作正常。\n\n请口述你发布的指令。',
      answer: 'voice',
      voice: {
        expect: '许可 ILS 进近，跑道 05',
        keywords: ['许可', 'ILS', '05'],
        ok: 'n_pass',
        miss: 'n_fail'
      },
      tts: tts(),
      enter: enter('机组报告：距本场 12 海里，高度 1200 米，请求进近着陆。本场条件：风向 050°、风速 4 米/秒，能见度 8 公里，跑道 05 可用，ILS 工作正常。请口述你发布的指令。', 1),
      options: []
    });

    m.nodes.push({
      id: 'n_pass', type: 'dialog', x: 720, y: 20,
      title: '判定：指令正确',
      body: '风向 050° 与跑道 05 方向基本一致，ILS 工作正常，许可 ILS 进近是当前条件下最稳妥的选择。\n\nMU5153 已建立进近并正常接地，正在跑道上减速滑跑。',
      answer: 'options',
      tts: tts(),
      enter: [
        makeSegment('panel_in', 0, 0.4),
        makeSegment('typewriter', 0.15, 2.4),
        makeSegment('aircraft_approach', 0.2, 12),
        makeSegment('option_stagger', 2.6, 0.5)
      ],
      options: [
        opt('再练一次', 'neutral', null, 'n_open'),
        opt('结束训练', 'neutral', null, 'n_end_pass')
      ]
    });

    m.nodes.push({
      id: 'n_fail', type: 'dialog', x: 720, y: 340,
      title: '判定：指令不适用',
      body: '当前主用跑道为 05 且 ILS 工作正常，应优先许可 ILS 进近。\n\n指令不符会让机组错过进近窗口，或在跑道 23 形成顺风落地。机组已执行复飞，重新加入等待。',
      answer: 'options',
      tts: tts(),
      enter: [
        makeSegment('panel_in', 0, 0.4),
        makeSegment('typewriter', 0.15, 2.4),
        makeSegment('aircraft_goaround', 0.2, 8),
        makeSegment('option_stagger', 2.6, 0.5)
      ],
      options: [
        opt('再练一次', 'neutral', null, 'n_open'),
        opt('结束训练', 'neutral', null, 'n_end_fail')
      ]
    });

    m.nodes.push({
      id: 'n_end_pass', type: 'end', x: 1050, y: 20, result: 'pass',
      title: '训练通过',
      body: '挑战成功。你做出了正确的判断，MU5153 已安全落地。',
      tts: tts(),
      enter: [makeSegment('panel_in', 0, 0.4), makeSegment('typewriter', 0.15, 1.4)],
      options: []
    });

    m.nodes.push({
      id: 'n_end_fail', type: 'end', x: 1050, y: 340, result: 'fail',
      title: '训练失败',
      body: '挑战失败。机组已复飞，重新加入等待。',
      tts: tts(),
      enter: [makeSegment('panel_in', 0, 0.4), makeSegment('typewriter', 0.15, 1.4)],
      options: []
    });

    // 塔台屏幕基础态与联动：进入判定节点时改变屏幕，选项点击时立即改变
    m.tower = defaultTower();
    m.aircraft = { ground: defaultGroundPath() };
    m.tower.radar.phase = '进近';
    m.tower.radar.statusLine = 'MU5153 距本场 12 海里，请求进近着陆';

    var passNode = m.nodes.find(function (n) { return n.id === 'n_pass'; });
    if (passNode) {
      passNode.screen = {
        phase: '建立 ILS', altitudeM: 700, speedKmh: 250, rangeNm: 7, caution: true,
        statusLine: 'MU5153 建立 ILS 进近，跑道 05'
      };
      var doneOpt = passNode.options[1];
      if (doneOpt) {
        doneOpt.screen = {
          phase: '已脱离', speedKmh: 58, rangeNm: 0.3, caution: false,
          statusLine: '跑道 05 已清空，可接受下一架'
        };
      }
    }
    var failNode = m.nodes.find(function (n) { return n.id === 'n_fail'; });
    if (failNode) {
      failNode.screen = {
        phase: '等待', altitudeM: 1200, speedKmh: 0, rangeNm: 12, caution: false,
        statusLine: 'MU5153 已复飞，重新加入等待'
      };
    }

    return normalizeMission(m);
  }

  function blankMission() {
    var n = makeNode('dialog', 120, 120);
    n.title = '新关卡 · 开场';
    n.body = '在这里写下开场文案。';
    return normalizeMission({
      schema: VERSION.mission,
      id: 'mission_' + Date.now().toString(36),
      title: '未命名关卡',
      presetLib: VERSION.presets,
      tower: defaultTower(),
      aircraft: { ground: defaultGroundPath() },
      start: n.id,
      nodes: [n]
    });
  }

  function visibleLength(s) { return String(s || '').replace(/\s/g, '').length; }

  function eachTarget(n, fn) {
    if (!n) return;
    if (isVoiceNode(n)) {
      if (n.voice && n.voice.ok) fn(n.voice.ok);
      if (n.voice && n.voice.miss) fn(n.voice.miss);
      return;
    }
    (n.options || []).forEach(function (o) {
      var t = getGotoTarget(o);
      if (t) fn(t);
    });
  }

  function reachableFrom(mission, startId) {
    var seen = {};
    var queue = [startId];
    var byId = {};
    mission.nodes.forEach(function (n) { byId[n.id] = n; });
    while (queue.length) {
      var id = queue.shift();
      if (!id || seen[id] || !byId[id]) continue;
      seen[id] = true;
      eachTarget(byId[id], function (t) { if (!seen[t]) queue.push(t); });
    }
    return seen;
  }

  function canReachEnd(mission) {
    var rev = {};
    mission.nodes.forEach(function (n) { rev[n.id] = []; });
    mission.nodes.forEach(function (n) {
      eachTarget(n, function (t) {
        if (rev[t]) rev[t].push(n.id);
      });
    });
    var seen = {};
    var queue = mission.nodes.filter(function (n) { return n.type === 'end'; }).map(function (n) { return n.id; });
    queue.forEach(function (id) { seen[id] = true; });
    while (queue.length) {
      var id = queue.shift();
      (rev[id] || []).forEach(function (p) {
        if (!seen[p]) { seen[p] = true; queue.push(p); }
      });
    }
    return seen;
  }

  function validateScreenPatch(patch, label, nodeId, optionId, push) {
    if (!patch) return;
    if (patch.phase !== undefined && TOWER_PHASES.indexOf(patch.phase) < 0) {
      push('error', label + '的屏幕阶段不在可选范围。', nodeId, optionId);
    }
    if (patch.statusLine !== undefined && visibleLength(patch.statusLine) > 40) {
      push('warn', label + '的屏幕状态行超过 40 字，底部只显示得下一行。', nodeId, optionId);
    }
    if (patch.callsign !== undefined && visibleLength(patch.callsign) > 8) {
      push('warn', label + '的屏幕航班号超过 8 个字符。', nodeId, optionId);
    }
    if (patch.runway !== undefined && visibleLength(patch.runway) > 4) {
      push('warn', label + '的屏幕跑道号超过 4 个字符。', nodeId, optionId);
    }
    if (patch.altitudeM !== undefined && (patch.altitudeM < 0 || patch.altitudeM > 20000)) {
      push('error', label + '的屏幕高度需在 0–20000 米之间。', nodeId, optionId);
    }
    if (patch.speedKmh !== undefined && (patch.speedKmh < 0 || patch.speedKmh > 1500)) {
      push('error', label + '的屏幕地速需在 0–1500 km/h 之间。', nodeId, optionId);
    }
    if (patch.rangeNm !== undefined && (patch.rangeNm < 0 || patch.rangeNm > 40)) {
      push('error', label + '的屏幕距离需在 0–40 海里之间。', nodeId, optionId);
    }
  }

  function validateTower(tower, push) {
    var fallback = defaultTower();
    var r = (tower && tower.radar) || fallback.radar;
    var b = (tower && tower.board) || fallback.board;
    var rows = Array.isArray(b.rows) ? b.rows : [];
    if (!r.enabled && !b.enabled) push('warn', '雷达屏与航班屏都关闭了，塔台内会没有内容。');
    if (!String(r.seat || '').trim()) push('warn', '雷达屏席位名为空。');
    else if (visibleLength(r.seat) > 24) push('warn', '雷达屏席位名超过 24 字，顶部放不下。');
    if (visibleLength(r.mode) > 8) push('warn', '雷达屏模式标签超过 8 字。');
    if (visibleLength(r.tag) > 20) push('warn', '雷达屏右下标签超过 20 字。');
    if (visibleLength(r.callsign) > 8) push('warn', '雷达屏航班号超过 8 个字符。');
    if (!String(r.runway || '').trim()) push('warn', '雷达屏跑道号为空。');
    if (visibleLength(r.statusLine) > 40) push('warn', '雷达屏状态行超过 40 字。');
    if (r.altitudeM < 0 || r.altitudeM > 20000) push('error', '雷达屏高度需在 0–20000 米之间。');
    if (r.speedKmh < 0 || r.speedKmh > 1500) push('error', '雷达屏地速需在 0–1500 km/h 之间。');
    if (r.rangeNm < 0 || r.rangeNm > 40) push('error', '雷达屏距离需在 0–40 海里之间。');
    if (r.bearingDeg < 0 || r.bearingDeg > 360) push('error', '雷达屏方位需在 0–360° 之间。');

    if (!String(b.title || '').trim()) push('warn', '航班屏标题为空。');
    if (visibleLength(b.title) > 24) push('warn', '航班屏标题超过 24 字。');
    if (rows.length < 3) push('warn', '航班屏少于 3 行，真机上会显得空。');
    rows.forEach(function (row, i) {
      if (!String(row.callsign || '').trim()) push('warn', '航班屏第 ' + (i + 1) + ' 行航班号为空。');
      ['callsign', 'type', 'destination', 'plan', 'status', 'gate'].forEach(function (key) {
        if (visibleLength(row[key]) > 10) {
          push('warn', '航班屏第 ' + (i + 1) + ' 行有一格超过 10 字，会被截断。');
        }
      });
    });
  }

  function validateAircraft(aircraft, push) {
    var g = (aircraft && aircraft.ground) || defaultGroundPath();
    if (!g.enabled) return;
    if (g.wheelY < 0 || g.wheelY > 20) push('error', '地面路径轮高需在 0–20 米之间。');
    if (g.points.length < 2) push('error', '地面路径至少需要 2 个航点。');
    if (g.points.length && g.points[0].kind !== 'touchdown') push('warn', '建议把地面路径第一个航点设为接地。');
    var prev = null;
    g.points.forEach(function (p, i) {
      if (!isFinite(p.x) || !isFinite(p.z)) push('error', '地面路径第 ' + (i + 1) + ' 个航点坐标无效。');
      if (p.z < -3000 || p.z > 3000) push('warn', '地面路径第 ' + (i + 1) + ' 个航点 Z 超出跑道范围。');
      if (p.x < -1200 || p.x > 1200) push('warn', '地面路径第 ' + (i + 1) + ' 个航点 X 超出机场范围。');
      if (i === 0) {
        if (p.time < 0) push('error', '地面路径起始时刻不能为负。');
      } else if (prev) {
        if (p.time <= prev.time) {
          push('error', '地面路径第 ' + (i + 1) + ' 个航点的时刻必须晚于前一个。');
        } else {
          var dt = p.time - prev.time;
          var dist = Math.sqrt((p.x - prev.x) * (p.x - prev.x) + (p.z - prev.z) * (p.z - prev.z));
          var v = dist / dt;
          if (v > 120) push('warn', '地面路径第 ' + (i + 1) + ' 段地速约 ' + Math.round(v * 3.6) + ' km/h，明显偏高。');
          if (dist > 2 && v < 0.5) push('warn', '地面路径第 ' + (i + 1) + ' 段几乎静止，检查时刻。');
        }
      }
      prev = p;
    });
  }

  function validateMission(mission) {
    var errors = [];
    var warnings = [];
    function push(level, msg, nodeId, optionId) {
      var item = { level: level, msg: msg, nodeId: nodeId || null, optionId: optionId || null };
      (level === 'error' ? errors : warnings).push(item);
    }

    if (!mission || !Array.isArray(mission.nodes)) {
      push('error', '关卡数据为空。');
      return { errors: errors, warnings: warnings };
    }
    if (!mission.nodes.length) push('error', '关卡里还没有节点。');

    var byId = {};
    mission.nodes.forEach(function (n) {
      if (byId[n.id]) push('error', '节点 ID 重复：' + n.id, n.id);
      byId[n.id] = n;
      if (n.x == null || n.y == null) push('warn', '节点缺少画布位置，自动排版可修复。', n.id);
    });

    if (!mission.start) push('error', '没有设置开始节点。');
    else if (!byId[mission.start]) push('error', '开始节点不存在：' + mission.start);

    var hasEnd = false;
    mission.nodes.forEach(function (n) {
      var label = n.title || n.id;
      if (!String(n.title || '').trim()) push('warn', '节点标题为空。', n.id);
      if (visibleLength(n.title) > 20) push('warn', '标题超过 20 字，VR 弹窗里会显得拥挤。', n.id);
      if (visibleLength(n.body) > 220) push('warn', '正文超过 220 字，建议拆分或缩短。', n.id);
      if (n.tts && n.tts.mode === 'tts' && !String(n.body || '').trim()) {
        push('warn', '已启用 TTS，但正文为空。', n.id);
      }

      if (n.type === 'end') {
        hasEnd = true;
        if (n.result !== 'pass' && n.result !== 'fail') push('error', '结局节点必须选择通过或失败。', n.id);
      } else if (isVoiceNode(n)) {
        var v = n.voice || {};
        var expect = String(v.expect || '').trim();
        var expLen = visibleLength(expect);
        if (!expect) push('error', '语音节点没有填写理想语句。', n.id);
        else if (expLen < 4) push('warn', '理想语句「' + expect + '」太短，容易被其它说法误命中。', n.id);
        else if (expLen > 32) push('warn', '理想语句「' + expect + '」超过 32 字，玩家很难一次说完。', n.id);
        if (!v.keywords || !v.keywords.length) push('warn', '语音节点没有填写必要关键词。', n.id);
        if (!v.ok) push('error', '语音节点「匹配成功」还没有连线。', n.id);
        else if (!byId[v.ok]) push('error', '语音节点「匹配成功」指向不存在的节点。', n.id);
        if (!v.miss) push('error', '语音节点「未匹配」还没有连线。', n.id);
        else if (!byId[v.miss]) push('error', '语音节点「未匹配」指向不存在的节点。', n.id);
      } else {
        if (!n.options || !n.options.length) push('error', '对话节点没有选项，流程会断在这里。', n.id);
        if (n.options && n.options.length > 6) push('error', '选项超过 6 个，VR 面板无法容纳。', n.id);
        else if (n.options && n.options.length > 4) push('warn', '选项超过 4 个，需要换行或分页。', n.id);
        (n.options || []).forEach(function (o) {
          if (!String(o.label || '').trim()) push('error', '选项文案为空。', n.id, o.id);
          var len = visibleLength(o.label);
          if (len > 18) push('error', '选项「' + o.label + '」超过 18 字，按钮放不下。', n.id, o.id);
          else if (len > 12) push('warn', '选项「' + o.label + '」超过 12 字，VR 按钮偏挤。', n.id, o.id);
          if (!getGotoTarget(o)) push('error', '选项「' + (o.label || '未命名') + '」没有连线。', n.id, o.id);
          else if (!byId[getGotoTarget(o)]) push('error', '选项「' + (o.label || '未命名') + '」指向不存在的节点。', n.id, o.id);
          var play = getPlayAction(o);
          if (play && !window.IRIS_PRESETS[play.preset]) push('error', '选项动画使用了未知预设：' + play.preset, n.id, o.id);
          if (play && Number(play.duration) <= 0) push('error', '选项动画时长必须大于 0。', n.id, o.id);
          validateScreenPatch(o.screen, '选项「' + (o.label || '未命名') + '」', n.id, o.id, push);
        });
      }

      (n.enter || []).forEach(function (s) {
        if (!window.IRIS_PRESETS[s.preset]) push('error', '入场动画使用了未知预设：' + s.preset, n.id);
        if (Number(s.duration) <= 0) push('error', '入场动画时长必须大于 0。', n.id);
      });
      if (n.enter && n.enter.length > 6) push('warn', '单个节点的入场动画超过 6 段，时序会很难维护。', n.id);
      validateScreenPatch(n.screen, '节点「' + (n.title || n.id) + '」', n.id, null, push);
      if (label === '') { /* noop */ }
    });

    validateTower(mission.tower || defaultTower(), push);
    validateAircraft(mission.aircraft, push);

    if (!hasEnd) push('warn', '关卡里没有结局节点，试玩时流程无法收束。');

    if (mission.start && byId[mission.start]) {
      var reach = reachableFrom(mission, mission.start);
      mission.nodes.forEach(function (n) {
        if (!reach[n.id]) push('warn', '节点「' + (n.title || n.id) + '」从开始节点不可达。', n.id);
      });
      var toEnd = canReachEnd(mission);
      mission.nodes.forEach(function (n) {
        if (n.type !== 'end' && reach[n.id] && !toEnd[n.id]) {
          push('warn', '节点「' + (n.title || n.id) + '」无法走到任何结局。', n.id);
        }
      });
    }

    return { errors: errors, warnings: warnings };
  }

  function breadthOrder(mission) {
    var byId = {};
    mission.nodes.forEach(function (n) { byId[n.id] = n; });
    var order = [];
    var depth = {};
    var queue = mission.start ? [mission.start] : [];
    depth[mission.start] = 0;
    while (queue.length) {
      var id = queue.shift();
      var n = byId[id];
      if (!n) continue;
      order.push({ node: n, depth: depth[id] || 0 });
      eachTarget(n, function (t) {
        if (byId[t] && depth[t] == null) {
          depth[t] = (depth[id] || 0) + 1;
          queue.push(t);
        }
      });
    }
    mission.nodes.forEach(function (n) {
      if (depth[n.id] == null) order.push({ node: n, depth: 0, orphan: true });
    });
    return order;
  }

  function autoLayout(mission) {
    var order = breadthOrder(mission);
    var byDepth = {};
    var maxDepth = 0;
    order.forEach(function (it) {
      if (it.orphan) return;
      var d = it.depth;
      if (!byDepth[d]) byDepth[d] = [];
      byDepth[d].push(it.node);
      maxDepth = Math.max(maxDepth, d);
    });
    order.forEach(function (it) {
      if (!it.orphan) return;
      if (!byDepth[999]) byDepth[999] = [];
      byDepth[999].push(it.node);
    });
    Object.keys(byDepth).forEach(function (key) {
      var d = Number(key);
      var x = d === 999 ? 80 + (maxDepth + 1) * 340 : 80 + d * 340;
      byDepth[key].forEach(function (n, i) {
        n.x = x;
        n.y = 80 + i * 228;
      });
    });
  }

  function stats(mission) {
    var nodes = mission.nodes.length;
    var options = 0;
    mission.nodes.forEach(function (n) { options += (n.options || []).length; });
    return { nodes: nodes, options: options };
  }

  window.IRIS_MODEL = {
    NODE_W: NODE_W,
    NODE_HEAD: NODE_HEAD,
    NODE_BODY: NODE_BODY,
    OPTION_H: OPTION_H,
    VOICE_BRANCH_H: VOICE_BRANCH_H,
    NODE_FOOT: NODE_FOOT,
    NODE_BORDER: NODE_BORDER,
    END_BODY: END_BODY,
    TOWER_PHASES: TOWER_PHASES,
    TOWER_THEMES: TOWER_THEMES,
    SCREEN_PATCH_FIELDS: SCREEN_PATCH_FIELDS,
    GROUND_KINDS: GROUND_KINDS,
    GROUND_RUNWAY_X: GROUND_RUNWAY_X,
    GROUND_RUNWAY_HALF_WIDTH: GROUND_RUNWAY_HALF_WIDTH,
    clone: clone,
    uid: uid,
    letter: letter,
    isValidId: isValidId,
    nodeHeight: nodeHeight,
    isVoiceNode: isVoiceNode,
    defaultTTS: defaultTTS,
    defaultVoice: defaultVoice,
    defaultAsr: defaultAsr,
    defaultTower: defaultTower,
    normalizeTower: normalizeTower,
    normalizeScreenPatch: normalizeScreenPatch,
    applyScreenPatch: applyScreenPatch,
    describeScreenPatch: describeScreenPatch,
    defaultGroundPath: defaultGroundPath,
    normalizeAircraft: normalizeAircraft,
    presetDefaults: presetDefaults,
    makeSegment: makeSegment,
    makeOption: makeOption,
    makeNode: makeNode,
    getNode: getNode,
    getOption: getOption,
    getPlayAction: getPlayAction,
    getGotoTarget: getGotoTarget,
    getVoiceTarget: getVoiceTarget,
    setPlay: setPlay,
    setGoto: setGoto,
    setVoiceTarget: setVoiceTarget,
    normalizeMission: normalizeMission,
    sampleMission: sampleMission,
    blankMission: blankMission,
    visibleLength: visibleLength,
    validateMission: validateMission,
    breadthOrder: breadthOrder,
    autoLayout: autoLayout,
    stats: stats
  };

  window.IRIS_VERSION = VERSION;
})();
