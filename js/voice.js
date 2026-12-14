/* 语音回答：整句相似度匹配 + 讯飞实时语音听写（浏览器直连） */
(function () {
  var CFG_KEY = 'iris.asr.v1';
  var IFLYTEK_HOST = 'iat-api.xfyun.cn';
  var IFLYTEK_PATH = '/v2/iat';

  /* ============================================================
     整句匹配：归一化后算编辑距离，不用关键词命中
     ============================================================ */
  var CN_DIGIT = {
    '零': 0, '洞': 0, '〇': 0, '一': 1, '幺': 1, '二': 2, '两': 2,
    '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '拐': 7, '八': 8, '九': 9
  };

  function normalize(text) {
    var s = String(text == null ? '' : text);
    // 全角转半角
    s = s.replace(/[\uFF01-\uFF5E]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
    });
    s = s.replace(/\u3000/g, ' ');
    s = s.toLowerCase();
    // 中文数字统一成阿拉伯数字：两边都做同样替换，不会偏向某一种说法
    s = s.replace(/[零洞〇一幺二两三四五六七八九拐]/g, function (ch) {
      return String(CN_DIGIT[ch]);
    });
    // 去掉标点、空白与字母间的空格（"I L S" → "ils"）
    s = s.replace(/[^0-9a-z\u4e00-\u9fa5]/g, '');
    return s;
  }

  function distance(a, b) {
    if (a === b) return 0;
    var n = a.length, m = b.length;
    if (!n) return m;
    if (!m) return n;
    var prev = new Array(m + 1), cur = new Array(m + 1), i, j, t;
    for (j = 0; j <= m; j++) prev[j] = j;
    for (i = 1; i <= n; i++) {
      cur[0] = i;
      for (j = 1; j <= m; j++) {
        var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      t = prev; prev = cur; cur = t;
    }
    return prev[m];
  }

  function similarity(spoken, expect) {
    var x = normalize(spoken);
    var y = normalize(expect);
    if (!x && !y) return 1;
    if (!x || !y) return 0;
    return Math.max(0, 1 - distance(x, y) / Math.max(x.length, y.length));
  }

  /* 语音节点判定：整句相似度过线，且必要关键词全部出现 */
  var DEFAULT_THRESHOLD = 0.75;

  function evaluate(spoken, spec) {
    spec = spec || {};
    var keywords = Array.isArray(spec.keywords) ? spec.keywords : [];
    var score = similarity(spoken, spec.expect);
    var text = normalize(spoken);
    var missing = keywords.filter(function (k) {
      var key = normalize(k);
      return key && text.indexOf(key) < 0;
    });
    return {
      ok: score >= DEFAULT_THRESHOLD && !missing.length,
      score: score,
      missing: missing,
      threshold: DEFAULT_THRESHOLD
    };
  }

  /* ============================================================
     识别配置：密钥只存本机 localStorage，不写进 mission.json
     ============================================================ */
  function readConfig() {
    var cfg = { engine: 'auto', appid: '', apiKey: '', apiSecret: '' };
    try {
      var raw = localStorage.getItem(CFG_KEY);
      if (!raw) return cfg;
      var data = JSON.parse(raw) || {};
      if (data.engine === 'iflytek' || data.engine === 'browser' || data.engine === 'text') cfg.engine = data.engine;
      cfg.appid = String(data.appid || '');
      cfg.apiKey = String(data.apiKey || '');
      cfg.apiSecret = String(data.apiSecret || '');
    } catch (e) { /* 忽略损坏的配置 */ }
    return cfg;
  }

  function writeConfig(cfg) {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) { /* 忽略 */ }
  }

  function hasIflytek(cfg) {
    return !!(cfg.appid && cfg.apiKey && cfg.apiSecret);
  }

  function browserSupported() {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  function resolveEngine(cfg) {
    cfg = cfg || readConfig();
    if (cfg.engine === 'iflytek') return hasIflytek(cfg) ? 'iflytek' : 'text';
    if (cfg.engine === 'browser') return browserSupported() ? 'browser' : 'text';
    if (cfg.engine === 'text') return 'text';
    if (hasIflytek(cfg)) return 'iflytek';
    if (browserSupported()) return 'browser';
    return 'text';
  }

  function engineLabel(engine) {
    if (engine === 'iflytek') return '讯飞语音听写';
    if (engine === 'browser') return '浏览器识别';
    return '文本模拟';
  }

  /* ============================================================
     讯飞实时语音听写：wss 直连，前端用 WebCrypto 算 HMAC 签名
     ============================================================ */
  function bin2b64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 4096) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096));
    }
    return btoa(s);
  }

  function signUrl(cfg) {
    var date = new Date().toUTCString();
    var origin = 'host: ' + IFLYTEK_HOST + '\ndate: ' + date + '\nGET ' + IFLYTEK_PATH + ' HTTP/1.1';
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(cfg.apiSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
      .then(function (key) { return crypto.subtle.sign('HMAC', key, enc.encode(origin)); })
      .then(function (sig) {
        var signature = bin2b64(new Uint8Array(sig));
        var authOrigin = 'api_key="' + cfg.apiKey + '", algorithm="hmac-sha256", ' +
          'headers="host date request-line", signature="' + signature + '"';
        var authorization = bin2b64(enc.encode(authOrigin));
        return 'wss://' + IFLYTEK_HOST + IFLYTEK_PATH +
          '?authorization=' + encodeURIComponent(authorization) +
          '&date=' + encodeURIComponent(date) +
          '&host=' + encodeURIComponent(IFLYTEK_HOST);
      });
  }

  function startIflytek(cfg, opts) {
    var ctx = null, stream = null, source = null, proc = null;
    var ws = null;
    var pending = [];
    var pendingLen = 0;
    var firstSent = false;
    var parts = {};
    var done = false;
    var graceTimer = null;

    function joinParts() {
      return Object.keys(parts).sort(function (a, b) { return Number(a) - Number(b); })
        .map(function (k) { return parts[k]; }).join('');
    }

    function release() {
      clearTimeout(graceTimer);
      if (proc) { try { proc.disconnect(); } catch (e) { } proc.onaudioprocess = null; }
      if (source) { try { source.disconnect(); } catch (e) { } }
      if (ctx) { try { ctx.close(); } catch (e) { } }
      if (stream) stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { } });
      if (ws) { try { ws.close(); } catch (e) { } }
      proc = source = ctx = stream = ws = null;
      if (session && session.engine === 'iflytek') session = null;
    }

    function finish() {
      if (done) return;
      done = true;
      var text = joinParts().trim();
      release();
      if (opts.onFinal) opts.onFinal(text);
    }

    function abort(message) {
      if (done) return;
      done = true;
      release();
      if (opts.onError) opts.onError({ code: 'iflytek', message: message });
    }

    function sendFrame(samples, status) {
      if (!ws || ws.readyState !== 1) return;
      var frame = {
        data: {
          status: status,
          format: 'audio/L16;rate=16000',
          encoding: 'raw',
          audio: bin2b64(new Uint8Array(samples.buffer))
        }
      };
      if (status === 0) {
        frame.common = { app_id: cfg.appid };
        frame.business = {
          language: 'zh_cn',
          domain: 'iat',
          accent: 'mandarin',
          vad_eos: 3000,
          dwa: 'wpgs'
        };
      }
      try { ws.send(JSON.stringify(frame)); } catch (e) { abort('音频发送失败。'); }
    }

    function pushSamples(int16) {
      pending.push(int16);
      pendingLen += int16.length;
      while (pendingLen >= 640) {
        var chunk = new Int16Array(640);
        var filled = 0;
        while (filled < 640 && pending.length) {
          var head = pending[0];
          var take = Math.min(head.length, 640 - filled);
          chunk.set(head.subarray(0, take), filled);
          filled += take;
          if (take === head.length) pending.shift();
          else pending[0] = head.subarray(take);
        }
        pendingLen -= 640;
        sendFrame(chunk, firstSent ? 1 : 0);
        firstSent = true;
      }
    }

    function startMic() {
      navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
      }).then(function (s) {
        stream = s;
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        source = ctx.createMediaStreamSource(stream);
        proc = ctx.createScriptProcessor(4096, 1, 1);
        var ratio = ctx.sampleRate / 16000;
        proc.onaudioprocess = function (e) {
          if (done) return;
          var input = e.inputBuffer.getChannelData(0);
          var count = Math.floor(input.length / ratio);
          if (count <= 0) return;
          var out = new Int16Array(count);
          for (var i = 0; i < count; i++) {
            var v = input[Math.floor(i * ratio)] || 0;
            v = v > 1 ? 1 : (v < -1 ? -1 : v);
            out[i] = v < 0 ? v * 0x8000 : v * 0x7FFF;
          }
          pushSamples(out);
        };
        source.connect(proc);
        proc.connect(ctx.destination);
      }).catch(function (err) {
        abort(err && err.name === 'NotAllowedError'
          ? '麦克风被拒绝，请在浏览器地址栏允许麦克风权限。'
          : '无法打开麦克风：' + (err && err.message ? err.message : '未知错误'));
      });
    }

    function stopListening() {
      if (done) return;
      if (proc) { proc.onaudioprocess = null; }
      if (stream) stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { } });
      if (pendingLen > 0) {
        var tail = new Int16Array(pendingLen);
        var at = 0;
        pending.forEach(function (p) { tail.set(p, at); at += p.length; });
        pending = []; pendingLen = 0;
        sendFrame(tail, firstSent ? 1 : 0);
        firstSent = true;
      } else if (!firstSent) {
        // 一帧都没发过时补一段静音，避免讯飞直接收到结束帧
        sendFrame(new Int16Array(640), 0);
        firstSent = true;
      }
      if (ws && ws.readyState === 1) {
        try {
          ws.send(JSON.stringify({
            data: { status: 2, format: 'audio/L16;rate=16000', encoding: 'raw', audio: '' }
          }));
        } catch (e) { }
        graceTimer = setTimeout(finish, 2500);
      } else {
        finish();
      }
    }

    session = {
      engine: 'iflytek',
      stop: stopListening,
      cancel: function () { done = true; release(); }
    };

    signUrl(cfg).then(function (url) {
      try { ws = new WebSocket(url); } catch (e) { abort('无法建立讯飞连接。'); return; }
      ws.onopen = startMic;
      ws.onmessage = function (ev) {
        if (done) return;
        var data;
        try { data = JSON.parse(ev.data); } catch (e) { return; }
        if (data.code && data.code !== 0) {
          abort('讯飞返回 ' + data.code + '：' + (data.message || '签名或参数有误'));
          return;
        }
        var res = data.data && data.data.result;
        if (res) {
          if (res.pgs === 'rpl' && res.rg) {
            var rg = String(res.rg).split('-');
            for (var i = Number(rg[0]); i <= Number(rg[1]); i++) delete parts[i];
          }
          parts[res.sn] = (res.ws || []).map(function (w) {
            return (w.cw || []).map(function (c) { return c.w; }).join('');
          }).join('');
          if (opts.onPartial) opts.onPartial(joinParts());
        }
        if (data.data && data.data.status === 2) finish();
      };
      ws.onerror = function () { abort('讯飞连接失败，请检查网络与密钥。'); };
      ws.onclose = function () { if (!done) finish(); };
    }).catch(function () {
      abort('签名计算失败，请确认 APIKey 与 APISecret 抄写正确。');
    });

    return session;
  }

  /* ============================================================
     浏览器识别：无密钥时的兜底
     ============================================================ */
  function describeSpeechError(code) {
    if (code === 'not-allowed' || code === 'service-not-allowed') return '麦克风被拒绝，请允许麦克风权限。';
    if (code === 'no-speech') return '没有听到声音，请靠近麦克风再说一次。';
    if (code === 'audio-capture') return '没有检测到麦克风设备。';
    if (code === 'network') return '浏览器识别服务不可用，请改用讯飞或文本模拟。';
    return '语音识别失败：' + code;
  }

  function startBrowser(opts) {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      if (opts.onError) opts.onError({ code: 'no-engine', message: '当前浏览器不支持语音识别。' });
      return null;
    }
    var rec = new SR();
    rec.lang = 'zh-CN';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    var finalText = '';
    var ended = false;
    var guard = setTimeout(function () { try { rec.stop(); } catch (e) { } }, 9000);

    function done() {
      ended = true;
      clearTimeout(guard);
      session = null;
    }

    rec.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      if (opts.onPartial) opts.onPartial((finalText + interim).trim());
    };
    rec.onerror = function (e) {
      if (ended) return;
      done();
      if (opts.onError) opts.onError({ code: e.error || 'speech', message: describeSpeechError(e.error) });
    };
    rec.onend = function () {
      if (ended) return;
      done();
      if (opts.onFinal) opts.onFinal(finalText.trim());
    };

    try {
      rec.start();
    } catch (e) {
      done();
      if (opts.onError) opts.onError({ code: 'speech', message: '无法启动浏览器识别。' });
      return null;
    }

    session = {
      engine: 'browser',
      stop: function () { try { rec.stop(); } catch (e) { } },
      cancel: function () { done(); try { rec.abort(); } catch (e) { } }
    };
    return session;
  }

  var session = null;

  function start(opts) {
    opts = opts || {};
    cancel();
    var cfg = readConfig();
    var engine = resolveEngine(cfg);
    if (engine === 'iflytek') return startIflytek(cfg, opts);
    if (engine === 'browser') return startBrowser(opts);
    if (opts.onError) opts.onError({ code: 'no-engine', message: '没有可用的识别引擎。' });
    return null;
  }

  function stop() { if (session) session.stop(); }

  function cancel() {
    if (session) {
      try { session.cancel(); } catch (e) { }
      session = null;
    }
  }

  /* ============================================================
     设置弹窗
     ============================================================ */
  function openSettings(onSaved) {
    var cfg = readConfig();
    var apply = function (root) {
      var engine = root.querySelector('[data-engine].is-on');
      var picked = engine ? engine.getAttribute('data-engine') : 'auto';
      var next = {
        engine: picked,
        appid: root.querySelector('#asrAppid').value.trim(),
        apiKey: root.querySelector('#asrApiKey').value.trim(),
        apiSecret: root.querySelector('#asrApiSecret').value.trim()
      };
      return next;
    };

    var body =
      '<div class="insp-stack">' +
        '<div class="field">' +
          '<div class="field-label"><span>识别引擎</span><span class="counter" id="asrNow"></span></div>' +
          '<div class="segmented" id="asrEngine">' +
            '<button data-engine="auto">自动</button>' +
            '<button data-engine="iflytek">讯飞</button>' +
            '<button data-engine="browser">浏览器</button>' +
            '<button data-engine="text">文本模拟</button>' +
          '</div>' +
        '</div>' +
        '<div class="asr-keys" id="asrKeys">' +
          '<div class="field"><div class="field-label"><span>APPID</span></div>' +
            '<input class="input" id="asrAppid" spellcheck="false" autocomplete="off"></div>' +
          '<div class="field"><div class="field-label"><span>APIKey</span></div>' +
            '<input class="input" id="asrApiKey" spellcheck="false" autocomplete="off"></div>' +
          '<div class="field"><div class="field-label"><span>APISecret</span></div>' +
            '<input class="input" id="asrApiSecret" type="password" autocomplete="off"></div>' +
        '</div>' +
        '<div class="asr-test">' +
          '<button class="btn btn-sm" id="asrTest" type="button">' +
            '<span class="btn-icon" data-icon="mic"></span><span>说一句测试</span>' +
          '</button>' +
          '<span class="asr-test-text" id="asrTestText">未测试</span>' +
        '</div>' +
      '</div>';

    return window.IRIS_UI.modal({
      title: '语音识别设置',
      sub: '讯飞实时听写，密钥只存本机浏览器。',
      body: body,
      foot: '<button class="btn" data-close>取消</button><button class="btn btn-primary" data-save>保存</button>',
      onMount: function (root, close) {
        root.querySelector('#asrAppid').value = cfg.appid;
        root.querySelector('#asrApiKey').value = cfg.apiKey;
        root.querySelector('#asrApiSecret').value = cfg.apiSecret;

        var now = root.querySelector('#asrNow');
        var keys = root.querySelector('#asrKeys');

        function paint() {
          var cur = apply(root);
          var engine = resolveEngine(cur);
          var noKeys = !(cur.appid && cur.apiKey && cur.apiSecret);
          if (cur.engine === 'iflytek' && noKeys) now.textContent = '讯飞 · 待填密钥';
          else now.textContent = engineLabel(engine);
          keys.hidden = cur.engine === 'browser' || cur.engine === 'text';
        }

        root.querySelectorAll('[data-engine]').forEach(function (btn) {
          btn.classList.toggle('is-on', btn.getAttribute('data-engine') === cfg.engine);
          btn.addEventListener('click', function () {
            root.querySelectorAll('[data-engine]').forEach(function (b) { b.classList.remove('is-on'); });
            btn.classList.add('is-on');
            paint();
          });
        });
        root.querySelectorAll('#asrAppid,#asrApiKey,#asrApiSecret').forEach(function (input) {
          input.addEventListener('input', paint);
        });
        paint();

        var testBtn = root.querySelector('#asrTest');
        var testText = root.querySelector('#asrTestText');
        var testing = false;
        testBtn.addEventListener('click', function () {
          if (testing) {
            stop();
            testing = false;
            testBtn.querySelector('span:last-child').textContent = '说一句测试';
            return;
          }
          writeConfig(apply(root));
          var engine = resolveEngine();
          if (engine === 'text') {
            testText.textContent = '文本模拟不录音，直接在试玩里输入。';
            return;
          }
          testing = true;
          testBtn.querySelector('span:last-child').textContent = '停止';
          testText.textContent = '正在听…';
          start({
            onPartial: function (text) { testText.textContent = text || '正在听…'; },
            onFinal: function (text) {
              testing = false;
              testBtn.querySelector('span:last-child').textContent = '说一句测试';
              testText.textContent = text ? '识别：' + text : '没有识别到内容';
            },
            onError: function (err) {
              testing = false;
              testBtn.querySelector('span:last-child').textContent = '说一句测试';
              testText.textContent = err.message || '识别失败';
            }
          });
        });

        root.querySelector('[data-save]').addEventListener('click', function () {
          writeConfig(apply(root));
          close();
          window.IRIS_UI.toast('已保存语音识别设置', 'ok');
          if (onSaved) onSaved();
        });
      }
    });
  }

  window.IRIS_VOICE = {
    normalize: normalize,
    similarity: similarity,
    evaluate: evaluate,
    readConfig: readConfig,
    writeConfig: writeConfig,
    resolveEngine: resolveEngine,
    engineLabel: engineLabel,
    browserSupported: browserSupported,
    start: start,
    stop: stop,
    cancel: cancel,
    openSettings: openSettings
  };
})();
