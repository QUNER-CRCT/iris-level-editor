/* 极简测试外壳：零依赖，node test/run.js 即可跑 */
var tests = [];
var failures = [];

function test(name, fn) {
  tests.push({ name: name, fn: fn });
}

function run() {
  var passed = 0;
  tests.forEach(function (t) {
    try {
      t.fn();
      passed++;
      console.log('  ok   ' + t.name);
    } catch (e) {
      failures.push({ name: t.name, error: e });
      console.log('  FAIL ' + t.name);
    }
  });
  console.log('');
  if (failures.length) {
    failures.forEach(function (f) {
      var text = (f.error && f.error.stack) || String(f.error);
      console.log('FAIL ' + f.name);
      console.log(text.replace(/^/gm, '    '));
      console.log('');
    });
    console.log(passed + ' passed, ' + failures.length + ' failed, ' + tests.length + ' total');
    process.exitCode = 1;
    return;
  }
  console.log(passed + ' passed, ' + tests.length + ' total');
}

module.exports = {
  test: test,
  run: run,
  assert: require('assert')
};
