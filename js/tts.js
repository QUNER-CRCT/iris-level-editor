/* 编辑期 TTS：走豆包语音合成（本地代理转发），试听与导出配置共用一套参数 */
(function () {
  var KEY = 'iris.tts.doubao.v1';

  var VOICES = [
    { id: 'zh_male_m191_uranus_bigtts', label: '云舟 2.0（男声）' },
    { id: 'zh_male_taocheng_uranus_bigtts', label: '小天 2.0（男声）' },
    { id: 'zh_female_xiaohe_uranus_bigtts', label: '小何 2.0（女声）' },
    { id: 'zh_female_vv_uranus_bigtts', label: 'Vivi 2.0（女声）' },
    { id: 'zh_female_linjianvhai_uranus_bigtts', label: '邻家女孩 2.0（女声）' },
    { id: 'zh_male_wennuanahu_uranus_bigtts', label: '温暖阿虎 2.0（男声）' }
  ];

  function readConfig() {
    var cfg = {
      appid: '',
      token: '',
      cluster: 'volcano_tts',
      voice: VOICES[0].id,
      endpoint: '/api/tts'
    };
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return cfg;
      var data = JSON.parse(raw) || {};
      cfg.appid = String(data.appid || '');
      cfg.token = String(data.token || '');
      cfg.cluster = String(data.cluster || cfg.cluster);
      cfg.voice = String(data.voice || cfg.voice);
      cfg.endpoint = String(data.endpoint || cfg.endpoint);
    } catch (e) { /* 忽略损坏的配置 */ }
    return cfg;
  }

  function writeConfig(cfg) {
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* 忽略 */ }
  }

  function configured() {
    var cfg = readConfig();
    return !!(cfg.appid && cfg.token);
  }

  function getVoices() {
    return VOICES.slice();
  }

  function voiceLabel(id) {
    var v = VOICES.find(function (x) { return x.id === id; });
    return v ? v.label : (id || '默认音色');
  }

  var current = null;

  function stop() {
    if (!current) return;
    try { current.pause(); } catch (e) { /* 忽略 */ }
    current = null;
  }

  function playBase64(b64) {
    return new Promise(function (resolve, reject) {
      var audio = new Audio('data:audio/mp3;base64,' + b64);
      current = audio;
      audio.onended = function () { if (current === audio) current = null; };
      audio.onerror = function () { if (current === audio) current = null; };
      var p = audio.play();
      if (p && p.then) p.then(resolve).catch(reject);
      else resolve();
    });
  }

  function speak(text, cfg) {
    cfg = cfg || {};
    var conf = readConfig();
    var content = String(text || '').trim();
    if (!content) return Promise.reject(new Error('没有可朗读的文本。'));
    if (!conf.appid || !conf.token) {
      return Promise.reject(new Error('还没有填写豆包语音合成的 APPID 与 Access Token。'));
    }
    stop();
    var speed = Math.max(0.2, Math.min(3, Number(cfg.rate) || 1));
    var volume = cfg.volume == null ? 1 : Math.max(0, Math.min(1, Number(cfg.volume)));

    return fetch(conf.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appid: conf.appid,
        token: conf.token,
        cluster: conf.cluster,
        voice_type: cfg.voice || conf.voice,
        text: content,
        speed_ratio: Number(speed.toFixed(2)),
        loudness_ratio: Number((0.5 + volume * 1.5).toFixed(2))
      })
    }).then(function (res) {
      if (!res.ok) throw new Error('本地语音服务返回 ' + res.status);
      return res.json();
    }).then(function (data) {
      if (data.code !== 3000 || !data.data) {
        throw new Error('豆包返回 ' + data.code + '：' + (data.message || '合成失败'));
      }
      return playBase64(data.data);
    }).catch(function (err) {
      if (err instanceof TypeError) {
        throw new Error('本地语音服务未启动，请用 启动编辑器.bat 打开编辑器。');
      }
      throw err;
    });
  }

  function estimate(text, rate) {
    var n = String(text || '').replace(/\s/g, '').length;
    if (!n) return 0;
    return n / (4.2 * (Number(rate) || 1));
  }

  function openSettings(onSaved) {
    var cfg = readConfig();
    var voiceOptions = VOICES.map(function (v) {
      return '<option value="' + window.IRIS_ESCAPE(v.id) + '"' + (cfg.voice === v.id ? ' selected' : '') + '>' + window.IRIS_ESCAPE(v.label) + '</option>';
    }).join('');

    var body =
      '<div class="insp-stack">' +
        '<div class="field"><div class="field-label"><span>APPID</span></div>' +
          '<input class="input" id="ttsAppid" spellcheck="false" autocomplete="off"></div>' +
        '<div class="field"><div class="field-label"><span>Access Token</span></div>' +
          '<input class="input" id="ttsToken" type="password" autocomplete="off"></div>' +
        '<div class="field"><div class="field-label"><span>默认音色</span></div>' +
          '<select class="select" id="ttsVoiceDefault">' + voiceOptions + '</select></div>' +
        '<div class="asr-test">' +
          '<button class="btn btn-sm" id="ttsTest" type="button">' +
            '<span class="btn-icon" data-icon="volume"></span><span>试听一句</span>' +
          '</button>' +
          '<span class="asr-test-text" id="ttsTestText"></span>' +
        '</div>' +
      '</div>';

    return window.IRIS_UI.modal({
      title: '语音合成设置',
      sub: '豆包语音合成，密钥只存本机浏览器。',
      body: body,
      foot: '<button class="btn" data-close>取消</button><button class="btn btn-primary" data-save>保存</button>',
      onMount: function (root, close) {
        var appid = root.querySelector('#ttsAppid');
        var token = root.querySelector('#ttsToken');
        var voice = root.querySelector('#ttsVoiceDefault');
        appid.value = cfg.appid;
        token.value = cfg.token;
        window.IRIS_MOUNT_ICONS(root);

        function collect() {
          return {
            appid: appid.value.trim(),
            token: token.value.trim(),
            cluster: cfg.cluster,
            voice: voice.value,
            endpoint: cfg.endpoint
          };
        }

        var testBtn = root.querySelector('#ttsTest');
        var testText = root.querySelector('#ttsTestText');
        testBtn.addEventListener('click', function () {
          testText.textContent = '合成中…';
          writeConfig(collect());
          speak('塔台，MU5153 请求进近。', { voice: voice.value, rate: 1, volume: 1 }).then(function () {
            testText.textContent = '播放中';
          }).catch(function (err) {
            testText.textContent = err.message || '合成失败';
          });
        });

        root.querySelector('[data-save]').addEventListener('click', function () {
          writeConfig(collect());
          close();
          window.IRIS_UI.toast('已保存语音合成设置', 'ok');
          if (onSaved) onSaved();
        });
      }
    });
  }

  window.IRIS_TTS = {
    getVoices: getVoices,
    voiceLabel: voiceLabel,
    readConfig: readConfig,
    writeConfig: writeConfig,
    configured: configured,
    speak: speak,
    stop: stop,
    estimate: estimate,
    openSettings: openSettings
  };
})();
