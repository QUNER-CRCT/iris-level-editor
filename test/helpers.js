/* 测试用浏览器环境：window / localStorage 垫片 + 模块装载 */
var path = require('path');
var ROOT = path.join(__dirname, '..');
var booted = false;

function installStorage() {
  var data = {};
  global.localStorage = {
    getItem: function (key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem: function (key, value) { data[key] = String(value); },
    removeItem: function (key) { delete data[key]; },
    clear: function () { data = {}; },
    key: function (index) { return Object.keys(data)[index] || null; },
    get length() { return Object.keys(data).length; }
  };
  return global.localStorage;
}

function boot() {
  if (booted) return;
  global.window = global;
  installStorage();
  require(path.join(ROOT, 'js/presets.js'));
  require(path.join(ROOT, 'js/model.js'));
  require(path.join(ROOT, 'js/store.js'));
  require(path.join(ROOT, 'js/voice.js'));
  booted = true;
}

function model() { boot(); return global.IRIS_MODEL; }
function store() { boot(); return global.IRIS_STORE; }
function voice() { boot(); return global.IRIS_VOICE; }
function version() { boot(); return global.IRIS_VERSION; }
function storage() { boot(); return global.localStorage; }

function fixture(name) {
  return require(path.join(__dirname, 'fixtures', name));
}

module.exports = {
  model: model,
  store: store,
  voice: voice,
  version: version,
  storage: storage,
  fixture: fixture
};
