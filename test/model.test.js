/* model.js：归一化 / 校验 / 语音相似度 / 导入导出幂等 */
var harness = require('./harness');
var env = require('./helpers');

var test = harness.test;
var assert = harness.assert;

var M = env.model();
var V = env.version();

var sample = env.fixture('mission.sample.json');
var unknown = env.fixture('mission.unknown-fields.json');
var legacy = env.fixture('mission.legacy-voice.json');
var unsafeIds = env.fixture('mission.unsafe-ids.json');

var SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

function clone(o) { return JSON.parse(JSON.stringify(o)); }

function roundTrip(raw) {
  var first = clone(M.normalizeMission(raw));
  var second = clone(M.normalizeMission(clone(first)));
  return { first: first, second: second };
}

/* ---------- 归一化 ---------- */

test('normalize：版本号来自单一常量', function () {
  var m = M.normalizeMission({ id: 'x', nodes: [] });
  assert.strictEqual(m.schema, V.mission);
  assert.strictEqual(m.presetLib, V.presets);
  assert.strictEqual(V.mission, 'iris.mission/0.5');
  assert.strictEqual(V.presets, 'iris.presets/0.2');
  assert.strictEqual(V.storage, 'iris.level.editor.v04');
});

test('normalize：缺字段补默认值，已有字段不动', function () {
  var m = M.normalizeMission({
    id: 'x',
    title: '自定义标题',
    start: 'a',
    nodes: [{ id: 'a', type: 'dialog', title: 'A', body: 'B' }]
  });
  assert.strictEqual(m.title, '自定义标题');
  assert.strictEqual(m.nodes[0].id, 'a');
  assert.strictEqual(m.nodes[0].answer, 'options');
  assert.deepStrictEqual(m.nodes[0].voice, { expect: '', keywords: [], ok: null, miss: null });
  assert.deepStrictEqual(m.nodes[0].options, []);
  assert.ok(m.tower.radar && m.tower.board);
  assert.ok(m.aircraft.ground.points.length >= 2);
  assert.strictEqual(m.asr.provider, 'iflytek');
});

test('normalize：未知字段在各层都被保留', function () {
  var m = M.normalizeMission(unknown);
  assert.deepStrictEqual(m.x_mission_tag, { release: '2026.12' });
  var open = m.nodes.find(function (n) { return n.id === 'n_open'; });
  assert.ok(open, '应保留合法节点 id');
  assert.strictEqual(open.x_node_note, 'keep me');
  assert.strictEqual(open.tts.x_tts_engine, 'doubao');
  assert.strictEqual(open.enter[0].x_seg_tag, 1);
  assert.strictEqual(open.options[0].x_option_tag, 'keep');
  assert.strictEqual(open.options[0].actions[0].x_action_tag, true);
  assert.strictEqual(open.options[0].screen.x_patch_tag, 'keep');
  assert.strictEqual(m.tower.x_tower_tag, 'keep');
  assert.strictEqual(m.tower.radar.x_radar_tag, 1);
  assert.strictEqual(m.tower.board.x_board_tag, 'keep');
  assert.strictEqual(m.tower.board.rows[0].x_row_tag, 'keep');
  assert.strictEqual(m.aircraft.x_aircraft_tag, 'keep');
  assert.strictEqual(m.aircraft.ground.x_ground_tag, 'keep');
  assert.strictEqual(m.aircraft.ground.points[0].x_point_tag, 1);
  assert.strictEqual(m.asr.x_engine, 'custom');
});

test('normalize：asr 已知字段保留、缺省补齐', function () {
  var m = M.normalizeMission(unknown);
  assert.strictEqual(m.asr.provider, 'browser');
  assert.strictEqual(m.asr.lang, 'en_us');
  assert.strictEqual(m.asr.sampleRate, 8000);
  var empty = M.normalizeMission({ id: 'x', nodes: [] });
  assert.deepStrictEqual(empty.asr, M.defaultAsr());
});

test('normalize：非法 id 被替换，start / goto / voice 引用同步改写', function () {
  var m = M.normalizeMission(unsafeIds);
  m.nodes.forEach(function (n) {
    assert.ok(SAFE_ID.test(n.id), '节点 id 不安全：' + n.id);
    (n.options || []).forEach(function (o) {
      assert.ok(SAFE_ID.test(o.id), '选项 id 不安全：' + o.id);
    });
    (n.enter || []).forEach(function (s) {
      assert.ok(SAFE_ID.test(s.id), '片段 id 不安全：' + s.id);
    });
  });
  assert.ok(SAFE_ID.test(m.id), 'mission id 不安全：' + m.id);
  assert.strictEqual(m.start, m.nodes[0].id);
  assert.strictEqual(M.getGotoTarget(m.nodes[0].options[0]), m.nodes[1].id);
  var ids = JSON.stringify({
    id: m.id,
    start: m.start,
    nodes: m.nodes.map(function (n) { return n.id; })
  });
  assert.strictEqual(ids.indexOf('<'), -1);
  assert.strictEqual(ids.indexOf('>'), -1);
});

test('normalize：合法 id 原样保留（示例关卡）', function () {
  var m = M.normalizeMission(sample);
  assert.strictEqual(m.id, 'tower_approach_01');
  assert.strictEqual(m.start, 'n_open');
  assert.deepStrictEqual(m.nodes.map(function (n) { return n.id; }),
    ['n_open', 'n_request', 'n_pass', 'n_fail', 'n_end_pass', 'n_end_fail']);
});

test('normalize：旧版「选项上的语音回答」迁移成节点级 voice', function () {
  var m = M.normalizeMission(legacy);
  var ask = m.nodes[0];
  assert.strictEqual(ask.answer, 'voice');
  assert.strictEqual(ask.options.length, 0);
  assert.strictEqual(ask.voice.expect, '许可 ILS 进近');
  assert.strictEqual(ask.voice.ok, 'n_ok');
  assert.strictEqual(ask.voice.miss, 'n_miss');
});

/* ---------- 导入导出幂等 ---------- */

test('幂等：示例关卡往返两次完全一致', function () {
  var r = roundTrip(sample);
  assert.deepStrictEqual(r.second, r.first);
  assert.strictEqual(JSON.stringify(r.second), JSON.stringify(r.first));
});

test('幂等：未知字段 / 旧 schema 往返一致', function () {
  var r = roundTrip(unknown);
  assert.deepStrictEqual(r.second, r.first);
  assert.strictEqual(r.first.schema, V.mission);
});

test('幂等：旧版语音节点往返一致', function () {
  var r = roundTrip(legacy);
  assert.deepStrictEqual(r.second, r.first);
});

test('幂等：非法 id 首次归一化后趋于稳定', function () {
  var r = roundTrip(unsafeIds);
  assert.deepStrictEqual(r.second, r.first);
});

/* ---------- 校验 ---------- */

test('validate：示例关卡无错误无提醒', function () {
  var r = M.validateMission(M.sampleMission());
  assert.deepStrictEqual(r.errors, []);
  assert.deepStrictEqual(r.warnings, []);
});

test('validate：没有选项 / 空文案 / 未连线报 error', function () {
  var m = M.normalizeMission({
    id: 'v1',
    title: 'V1',
    start: 'a',
    nodes: [
      { id: 'a', type: 'dialog', title: 'A', body: 'B', x: 0, y: 0, options: [] },
      { id: 'b', type: 'dialog', title: 'B', body: 'B', x: 0, y: 0, options: [{ id: 'o1', label: '', actions: [] }] },
      { id: 'e', type: 'end', title: 'E', body: 'E', x: 0, y: 0, result: 'pass' }
    ]
  });
  var msgs = M.validateMission(m).errors.map(function (e) { return e.msg; }).join('\n');
  assert.ok(/没有选项/.test(msgs), msgs);
  assert.ok(/选项文案为空/.test(msgs), msgs);
  assert.ok(/没有连线/.test(msgs), msgs);
});

test('validate：语音节点连线指向不存在节点 / 缺少未匹配连线报 error', function () {
  var m = M.normalizeMission({
    id: 'v2',
    title: 'V2',
    start: 'a',
    nodes: [{
      id: 'a', type: 'dialog', title: 'A', body: 'B', x: 0, y: 0,
      answer: 'voice',
      voice: { expect: '许可 ILS 进近 跑道 05', keywords: ['ILS'], ok: 'nope', miss: null },
      options: []
    }]
  });
  var msgs = M.validateMission(m).errors.map(function (e) { return e.msg; }).join('\n');
  assert.ok(/指向不存在的节点/.test(msgs), msgs);
  assert.ok(/还没有连线/.test(msgs), msgs);
});

test('validate：不可达节点只进提醒不进错误', function () {
  var m = M.normalizeMission({
    id: 'v3',
    title: 'V3',
    start: 'a',
    nodes: [
      { id: 'a', type: 'dialog', title: 'A', body: 'B', x: 0, y: 0, options: [{ id: 'o1', label: '去', actions: [{ type: 'goto', target: 'e' }] }] },
      { id: 'b', type: 'dialog', title: 'B', body: 'B', x: 0, y: 0, options: [{ id: 'o2', label: '去', actions: [{ type: 'goto', target: 'e' }] }] },
      { id: 'e', type: 'end', title: 'E', body: 'E', x: 0, y: 0, result: 'pass' }
    ]
  });
  var r = M.validateMission(m);
  assert.deepStrictEqual(r.errors, []);
  assert.ok(r.warnings.some(function (w) { return /不可达/.test(w.msg); }));
});

/* ---------- 语音相似度 ---------- */

test('similarity：标点 / 空格 / 中文数字归一化后完全一致', function () {
  var Vv = env.voice();
  assert.strictEqual(Vv.similarity('许可 ILS 进近，跑道 05', '许可 ils进近 跑道 洞五'), 1);
});

test('similarity：差一句时低于阈值，轻微错字仍在阈值之上', function () {
  var Vv = env.voice();
  var weak = Vv.similarity('可以落地', '许可 ILS 进近，跑道 05');
  assert.ok(weak < 0.75, 'weak=' + weak);
  var typo = Vv.similarity('许可 ILS 近进 跑道 05', '许可 ILS 进近 跑道 05');
  assert.ok(typo > 0.75 && typo < 1, 'typo=' + typo);
  assert.strictEqual(Vv.similarity('', ''), 1);
  assert.strictEqual(Vv.similarity('', '许可'), 0);
});

test('evaluate：过阈值且关键词齐全才判通过', function () {
  var Vv = env.voice();
  var spec = { expect: '许可 ILS 进近，跑道 05', keywords: ['ILS', '05'] };
  var ok = Vv.evaluate('许可 ILS 进近跑道 05', spec);
  assert.strictEqual(ok.ok, true);
  assert.strictEqual(ok.score, 1);
  assert.strictEqual(ok.threshold, 0.75);
  assert.deepStrictEqual(ok.missing, []);

  var missing = Vv.evaluate('许可 ILS 进近跑道 23', spec);
  assert.strictEqual(missing.ok, false);
  assert.deepStrictEqual(missing.missing, ['05']);
});
