/* store.js：导出对象、localStorage 读写与旧 key 迁移 */
var harness = require('./harness');
var env = require('./helpers');

var test = harness.test;
var assert = harness.assert;

var Store = env.store();
var V = env.version();
var storage = env.storage();

var sample = env.fixture('mission.sample.json');
var unknown = env.fixture('mission.unknown-fields.json');

function clone(o) { return JSON.parse(JSON.stringify(o)); }

test('exportObject：与归一化结果一致，版本号统一', function () {
  storage.clear();
  var store = new Store();
  store.init(sample, { silentSave: true });
  var out = store.exportObject();
  assert.strictEqual(out.schema, V.mission);
  assert.strictEqual(out.presetLib, V.presets);
  assert.deepStrictEqual(out, clone(store.mission));
});

test('exportObject：保留导入时的未知字段', function () {
  storage.clear();
  var store = new Store();
  store.init(unknown, { silentSave: true });
  var out = store.exportObject();
  assert.deepStrictEqual(out.x_mission_tag, { release: '2026.12' });
  assert.strictEqual(out.asr.x_engine, 'custom');
  assert.strictEqual(out.nodes[0].x_node_note, 'keep me');
});

test('exportObject：导出再导入结果不变', function () {
  storage.clear();
  var store = new Store();
  store.init(unknown, { silentSave: true });
  var first = store.exportObject();
  var second = new Store();
  second.init(first, { silentSave: true });
  assert.deepStrictEqual(second.exportObject(), first);
});

test('loadSaved：读取当前 key', function () {
  storage.clear();
  var store = new Store();
  store.init(sample, { silentSave: true });
  store.saveNow();
  var saved = new Store().loadSaved();
  assert.ok(saved && saved.mission, '当前 key 应能读出存档');
  assert.strictEqual(saved.mission.id, 'tower_approach_01');
});

test('loadSaved：只有旧 key 时迁到当前 key，且不删旧数据', function () {
  storage.clear();
  var legacyKey = 'iris.level.editor.v03';
  var payload = {
    mission: clone(sample),
    view: { x: 1, y: 2, scale: 1 },
    selection: { nodeId: 'n_open', optionId: null, segmentId: null },
    savedAt: 111
  };
  payload.mission.schema = 'iris.mission/0.4';
  storage.setItem(legacyKey, JSON.stringify(payload));

  var saved = new Store().loadSaved();
  assert.ok(saved, '旧存档应能读出');
  assert.strictEqual(saved.mission.id, 'tower_approach_01');
  assert.strictEqual(saved.selection.nodeId, 'n_open');
  assert.strictEqual(saved.mission.schema, V.mission);

  var migrated = storage.getItem(V.storage);
  assert.ok(migrated, '应写回当前 key');
  assert.strictEqual(JSON.parse(migrated).mission.schema, V.mission);
  assert.ok(storage.getItem(legacyKey), '旧 key 应保留，避免迁移失败丢数据');
});

test('loadSaved：当前 key 存在时优先当前 key', function () {
  storage.clear();
  storage.setItem('iris.level.editor.v03', JSON.stringify({ mission: clone(sample), savedAt: 999 }));
  var current = { mission: clone(sample), savedAt: 1 };
  current.mission.id = 'current_mission';
  storage.setItem(V.storage, JSON.stringify(current));
  assert.strictEqual(new Store().loadSaved().mission.id, 'current_mission');
});

test('loadSaved：损坏 JSON 不会抛错', function () {
  storage.clear();
  storage.setItem(V.storage, '{oops');
  assert.strictEqual(new Store().loadSaved(), null);
});

test('loadSaved：空存储返回 null', function () {
  storage.clear();
  assert.strictEqual(new Store().loadSaved(), null);
});
