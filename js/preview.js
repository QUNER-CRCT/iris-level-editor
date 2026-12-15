/* 浏览器试玩：弹窗、选项、场景动画与 TTS 的逻辑预览
   状态条与事件日志只展示真实存在的状态；无法判定的地方（是否真的出声、识别置信度）直接标注。 */
(function () {
  var M = window.IRIS_MODEL;
  var store = null;
  var root = null;
  var state = null;

  function init(s) {
    store = s;
    root = document.getElementById('previewRoot');
  }

  function alive(token) {
    return !!state && state.token === token;
  }

  function open(startNodeId) {
    if (!store || !store.mission) return;
    var start = startNodeId || store.mission.start;
    if (!start) {
      window.IRIS_UI.toast('还没有开始节点。', 'error');
      return;
    }
    close(true);
    var entry = deriveEntryScreen(start);
    state = {
      token: 0,
      muted: false,
      trail: [],
      current: null,
      busy: false,
      timers: [],
      skipTypewriter: null,
      voice: null,
      voiceSession: null,
      screen: entry.screen,
      entry: entry,
      log: [],
      startedAt: Date.now(),
      logOpen: true
    };
    root.innerHTML = template();
    bind();
    if (entry.derived) {
      logEvent('state', '起始屏幕状态按上游连线推定（' + entry.path.length + ' 步回溯），多上游路径时可能与真机不同');
    } else {
      logEvent('state', start === store.mission.start ? '从开始节点起播，屏幕用塔台基础态' : '该节点没有可回溯的上游连线，屏幕用塔台基础态');
    }
    runNode(start, true);
  }

  /* 从某个节点起播时，用上游连线回溯推一个屏幕状态：
     走一遍 start → 目标节点的连线，沿途应用选项与节点上的屏幕变化。
     只做「能解释得通」的推定，推不出来就退回基础态并在状态条标注。 */
  function deriveEntryScreen(startId) {
    var base = M.clone(store.mission.tower.radar);
    var mission = store.mission;
    var origin = { screen: base, derived: false, path: [] };
    if (!mission.start || startId === mission.start) return origin;

    var visited = {};
    var queue = [{ id: mission.start, path: [] }];
    visited[mission.start] = true;
    var found = null;
    while (queue.length) {
      var cur = queue.shift();
      if (cur.id === startId && cur.path.length) { found = cur.path; break; }
      var node = M.getNode(mission, cur.id);
      if (!node) continue;
      outgoing(node).forEach(function (edge) {
        if (!edge.target || visited[edge.target] || !M.getNode(mission, edge.target)) return;
        visited[edge.target] = true;
        queue.push({ id: edge.target, path: cur.path.concat([{ from: node.id, edge: edge }]) });
      });
    }
    if (!found) return origin;

    var screen = M.clone(base);
    found.forEach(function (step, i) {
      if (step.edge.option && step.edge.option.screen) screen = M.applyScreenPatch(screen, step.edge.option.screen);
      if (i < found.length - 1) {
        var next = M.getNode(mission, step.edge.target);
        if (next && next.screen) screen = M.applyScreenPatch(screen, next.screen);
      }
    });
    return { screen: screen, derived: true, path: found };
  }

  function outgoing(node) {
    var list = [];
    if (M.isVoiceNode(node)) {
      ['ok', 'miss'].forEach(function (key) {
        var t = M.getVoiceTarget(node, key);
        if (t) list.push({ target: t, option: null, branch: key });
      });
      return list;
    }
    (node.options || []).forEach(function (o) {
      var t = M.getGotoTarget(o);
      if (t) list.push({ target: t, option: o });
    });
    return list;
  }

  function close(silent) {
    if (state) {
      state.token++;
      (state.timers || []).forEach(clearTimeout);
      if (window.IRIS_TTS) window.IRIS_TTS.stop();
      if (window.IRIS_VOICE) window.IRIS_VOICE.cancel();
    }
    if (root) root.innerHTML = '';
    state = null;
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onPreviewResize);
    if (!silent) document.body.focus();
  }

  function template() {
    return '<div class="preview has-screens">' +
      '<div class="preview-head">' +
        '<span class="preview-tag">试玩预览</span>' +
        '<span class="preview-title" id="pvTitle"></span>' +
        '<div class="preview-head-actions">' +
          '<button class="pv-btn is-on" id="pvScreenBtn">' + window.IRIS_ICON('layers', 14) + '<span>塔台屏</span></button>' +
          '<button class="pv-btn" id="pvMute">' + window.IRIS_ICON('volume', 14) + '<span>语音</span></button>' +
          '<button class="pv-btn" id="pvReplay">' + window.IRIS_ICON('restart', 14) + '<span>重播</span></button>' +
          '<button class="pv-btn" id="pvRestart">' + window.IRIS_ICON('target', 14) + '<span>重新开始</span></button>' +
          '<button class="pv-btn" id="pvLogBtn">' + window.IRIS_ICON('film', 14) + '<span>日志</span></button>' +
          '<button class="pv-btn pv-icon" id="pvClose" title="关闭" aria-label="关闭">' + window.IRIS_ICON('close', 15) + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="pv-statusbar" id="pvStatus">' +
        '<span class="pv-status-item"><b>节点</b><span id="pvStNode">—</span></span>' +
        '<span class="pv-status-item"><b>步骤</b><span id="pvStStep">0</span></span>' +
        '<span class="pv-status-item"><b>屏幕阶段</b><span id="pvStPhase">—</span></span>' +
        '<span class="pv-status-item"><b>起始状态</b><span id="pvStOrigin">—</span></span>' +
        '<span class="pv-status-item"><b>语音</b><span id="pvStVoice">—</span></span>' +
        '<span class="pv-status-note">浏览器模拟：TTS 是否真正出声、识别置信度无法在编辑器内确认</span>' +
      '</div>' +
      '<div class="preview-stage">' +
        '<div class="preview-sky"></div>' +
        '<div class="horizon"></div>' +
        '<div class="runway"></div>' +
        '<div class="stage-tower"></div>' +
        '<div class="stage-light"></div>' +
        '<svg class="stage-route" id="pvRoute" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">' +
          '<path d="M 920 58 C 824 178, 592 306, 500 338" />' +
        '</svg>' +
        '<div class="stage-plane" id="pvPlane">' + window.IRIS_PLANE_SVG + '</div>' +
        '<div class="stage-label" id="pvStageLabel">' + window.IRIS_ICON('film', 12) + '<span id="pvStageText"></span></div>' +
        '<div class="preview-panel" id="pvPanel">' +
          '<div class="pv-panel-kicker" id="pvKicker"></div>' +
          '<div class="pv-panel-title" id="pvPanelTitle"></div>' +
          '<div class="pv-panel-body" id="pvPanelBody"></div>' +
          '<div class="pv-options" id="pvOptions"></div>' +
        '</div>' +
        '<div class="preview-trail" id="pvTrail"></div>' +
        '<div class="pv-log" id="pvLog">' +
          '<div class="pv-log-head"><span>事件日志</span><span class="pv-log-count" id="pvLogCount">0</span></div>' +
          '<div class="pv-log-list" id="pvLogList"></div>' +
        '</div>' +
        '<div class="pv-screens" id="pvScreensDock">' +
          '<div class="pv-screen-card">' +
            '<div class="pv-screen-cap"><span>雷达屏</span><span id="pvScreenPhase"></span></div>' +
            '<div class="tw-fit" id="pvRadar"></div>' +
          '</div>' +
          '<div class="pv-screen-card">' +
            '<div class="pv-screen-cap"><span>航班屏</span><span>跟随当前航班</span></div>' +
            '<div class="tw-fit" id="pvBoard"></div>' +
          '</div>' +
        '</div>' +
        '<div class="pv-flash" id="pvFlash"></div>' +
      '</div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------ 状态条与事件日志 */

  function logEvent(type, text) {
    if (!state) return;
    state.log.push({ type: type, text: text, at: Date.now() - state.startedAt });
    paintLog();
  }

  function paintLog() {
    if (!root || !state) return;
    var list = root.querySelector('#pvLogList');
    var count = root.querySelector('#pvLogCount');
    if (count) count.textContent = state.log.length;
    if (!list) return;
    var items = state.log.slice(-60);
    list.innerHTML = items.map(function (it) {
      var t = (it.at / 1000).toFixed(1);
      return '<div class="pv-log-row is-' + it.type + '">' +
        '<span class="pv-log-time">+' + t + 's</span>' +
        '<span class="pv-log-text">' + window.IRIS_ESCAPE(it.text) + '</span>' +
      '</div>';
    }).join('');
    list.scrollTop = list.scrollHeight;
  }

  function paintStatus(node) {
    if (!root || !state) return;
    var set = function (id, text) {
      var el = root.querySelector('#' + id);
      if (el) el.textContent = text;
    };
    set('pvStNode', node ? (node.title || '未命名节点') : '—');
    set('pvStStep', String(state.trail.length));
    set('pvStPhase', (state.screen && state.screen.phase) || '—');
    set('pvStOrigin', state.entry && state.entry.derived ? '按上游连线推定' : '塔台基础态');
    var cfg = node ? (node.tts || {}) : {};
    var voice = '无';
    if (state.muted) voice = '已静音';
    else if (cfg.mode === 'tts') voice = window.IRIS_TTS && window.IRIS_TTS.configured() ? 'TTS' : 'TTS 未配置';
    else if (cfg.mode === 'clip') voice = '预置音频';
    set('pvStVoice', voice);
  }

  function bind() {
    root.querySelector('#pvClose').addEventListener('click', function () { close(); });
    root.querySelector('#pvRestart').addEventListener('click', function () {
      state.trail = [];
      logEvent('state', '重新从开始节点起播');
      runNode(store.mission.start, true);
    });
    root.querySelector('#pvReplay').addEventListener('click', function () {
      if (state.current) runNode(state.current, false);
    });
    root.querySelector('#pvMute').addEventListener('click', toggleMute);
    root.querySelector('#pvScreenBtn').addEventListener('click', toggleScreens);
    root.querySelector('#pvLogBtn').addEventListener('click', toggleLog);
    window.addEventListener('resize', onPreviewResize);
    paintScreens();
    paintStatus(null);
    paintLog();
    document.addEventListener('keydown', onKey);
  }

  function toggleLog() {
    if (!state) return;
    state.logOpen = !state.logOpen;
    var wrap = root.querySelector('#pvLog');
    var btn = root.querySelector('#pvLogBtn');
    if (wrap) wrap.classList.toggle('is-collapsed', !state.logOpen);
    if (btn) btn.classList.toggle('is-on', state.logOpen);
  }

  function onPreviewResize() {
    if (window.IRIS_TOWER) window.IRIS_TOWER.fitAll();
  }

  function toggleScreens() {
    var wrap = root && root.querySelector('.preview');
    if (!wrap) return;
    var on = !wrap.classList.contains('has-screens');
    wrap.classList.toggle('has-screens', on);
    var btn = root.querySelector('#pvScreenBtn');
    if (btn) btn.classList.toggle('is-on', on);
    requestAnimationFrame(function () {
      if (window.IRIS_TOWER) window.IRIS_TOWER.fitAll();
    });
  }

  function paintScreens() {
    if (!root || !state || !window.IRIS_TOWER) return;
    var tower = store.mission.tower;
    var radarBox = root.querySelector('#pvRadar');
    var boardBox = root.querySelector('#pvBoard');
    if (radarBox) window.IRIS_TOWER.renderScreen(radarBox, 'radar', tower, state.screen);
    if (boardBox) window.IRIS_TOWER.renderScreen(boardBox, 'board', tower, state.screen);
    var phase = root.querySelector('#pvScreenPhase');
    if (phase) phase.textContent = state.screen.phase || '';
  }

  function onKey(e) {
    if (!state) {
      document.removeEventListener('keydown', onKey);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === ' ' && state.skipTypewriter) {
      e.preventDefault();
      state.skipTypewriter();
    }
  }

  function toggleMute() {
    if (!state) return;
    state.muted = !state.muted;
    var btn = root.querySelector('#pvMute');
    btn.classList.toggle('is-on', !state.muted);
    btn.innerHTML = window.IRIS_ICON(state.muted ? 'volumeOff' : 'volume', 14) + '<span>' + (state.muted ? '静音' : '语音') + '</span>';
    if (state.muted) {
      if (window.IRIS_TTS) window.IRIS_TTS.stop();
    } else {
      var node = M.getNode(store.mission, state.current);
      if (node) speakNode(node);
    }
  }

  function speakNode(node) {
    if (!state || state.muted || !window.IRIS_TTS || !window.IRIS_TTS.configured()) return;
    var cfg = node.tts || {};
    if (cfg.mode !== 'tts') return;
    var text = (node.title ? node.title + '。' : '') + (node.body || '');
    logEvent('tts', '请求 TTS 朗读（是否真正出声无法在编辑器内确认）');
    window.IRIS_TTS.speak(text, cfg).catch(function () {});
  }

  function runNode(nodeId, pushTrail) {
    var node = M.getNode(store.mission, nodeId);
    if (!node) {
      window.IRIS_UI.toast('节点不存在：' + nodeId, 'error');
      return;
    }
    var token = ++state.token;
    state.busy = false;
    state.current = nodeId;
    state.skipTypewriter = null;
    (state.timers || []).forEach(clearTimeout);
    state.timers = [];
    if (window.IRIS_TTS) window.IRIS_TTS.stop();
    if (window.IRIS_VOICE) window.IRIS_VOICE.cancel();
    state.voice = null;
    state.voiceSession = null;
    hideVoiceBar();
    if (node.screen) {
      state.screen = M.applyScreenPatch(state.screen, node.screen);
      logEvent('screen', '进入节点应用屏幕变化：' + (M.describeScreenPatch(node.screen) || '已设置'));
    }
    paintScreens();

    if (pushTrail) {
      state.trail.push({ id: node.id, title: node.title || node.id });
      if (state.trail.length > 12) state.trail.shift();
    }
    logEvent(node.type === 'end' ? 'end' : 'node', (node.type === 'end' ? '进入结局：' : '进入节点：') + (node.title || '未命名节点'));

    var panel = root.querySelector('#pvPanel');
    var options = root.querySelector('#pvOptions');
    var bodyEl = root.querySelector('#pvPanelBody');
    var titleEl = root.querySelector('#pvPanelTitle');
    var kicker = root.querySelector('#pvKicker');
    var plane = root.querySelector('#pvPlane');
    var stage = root.querySelector('.preview-stage');

    panel.classList.remove('is-end');
    if (panel.getAnimations) panel.getAnimations().forEach(function (a) { a.cancel(); });
    panel.style.opacity = '0';
    panel.style.transform = 'translate(-50%, -46%) translateY(10px) scale(.985)';
    options.innerHTML = '';
    bodyEl.textContent = '';
    titleEl.textContent = node.title || '未命名节点';
    kicker.innerHTML = '<span class="pv-node-index">' + String(state.trail.length).padStart(2, '0') + '</span>';

    root.querySelector('#pvTitle').textContent = node.title || '';
    updateTrail();
    paintStatus(node);
    resetPlane();

    if (node.type === 'end') {
      renderEnd(node, token);
      return;
    }

    var fullText = node.body || '';
    renderOptions(node, token);

    // 没有选项浮现动画时，按钮直接可见
    var hasStagger = (node.enter || []).some(function (s) { return s.preset === 'option_stagger'; });
    if (!hasStagger) {
      root.querySelectorAll('.pv-option').forEach(function (b) {
        b.style.opacity = '1';
        b.style.pointerEvents = 'auto';
      });
    }

    // 面板入场
    var hasPanelIn = (node.enter || []).some(function (s) { return s.preset === 'panel_in'; });
    if (!hasPanelIn) {
      panel.style.opacity = '1';
      panel.style.transform = 'translate(-50%, -46%)';
    }

    // 逐字显示
    var tw = (node.enter || []).find(function (s) { return s.preset === 'typewriter'; });
    if (tw) {
      state.timers.push(setTimeout(function () {
        if (!alive(token)) return;
        typewriter(bodyEl, fullText, tw.duration * 1000, token);
      }, Math.max(0, tw.start * 1000)));
    } else {
      bodyEl.textContent = fullText;
    }

    // 入场动画按时间轴依次触发
    (node.enter || []).forEach(function (seg) {
      if (seg.preset === 'typewriter') return;
      state.timers.push(setTimeout(function () {
        if (!alive(token)) return;
        playEnterSegment(seg, node, token);
      }, Math.max(0, seg.start * 1000)));
    });

    if (node.tts && node.tts.mode === 'tts') {
      state.timers.push(setTimeout(function () {
        if (alive(token)) speakNode(node);
      }, 180));
    }
  }

  function renderOptions(node, token) {
    var wrap = root.querySelector('#pvOptions');
    wrap.innerHTML = '';

    if (M.isVoiceNode(node)) {
      var voiceBtn = document.createElement('button');
      voiceBtn.className = 'pv-voice-start';
      voiceBtn.innerHTML = '<span class="pv-voice-start-icon">' + window.IRIS_ICON('mic', 15) + '</span><span>语音回答</span>';
      voiceBtn.addEventListener('click', function () {
        if (state.busy) return;
        startVoice(node, token);
      });
      wrap.appendChild(voiceBtn);
      return;
    }

    var opts = node.options || [];
    opts.forEach(function (o, i) {
      var btn = document.createElement('button');
      btn.className = 'pv-option';
      btn.style.opacity = '0';
      btn.style.pointerEvents = 'none';
      btn.innerHTML =
        '<span class="pv-option-letter">' + M.letter(i) + '</span>' +
        '<span class="pv-option-text">' + window.IRIS_ESCAPE(o.label || '未命名选项') + '</span>' +
        '<span class="pv-option-go">' + window.IRIS_ICON('chevronRight', 13) + '</span>';
      btn.addEventListener('click', function () {
        if (state.busy) return;
        chooseOption(o, node, token);
      });
      wrap.appendChild(btn);
    });
  }

  /* ---------- 语音回答 ---------- */
  function hideVoiceBar() {
    var bar = root && root.querySelector('#pvVoice');
    if (bar) bar.remove();
  }

  function voiceBar() {
    if (!root) return null;
    var bar = root.querySelector('#pvVoice');
    if (!bar) {
      var panel = root.querySelector('#pvPanel');
      if (!panel) return null;
      bar = document.createElement('div');
      bar.id = 'pvVoice';
      bar.className = 'pv-voice';
      panel.appendChild(bar);
    }
    return bar;
  }

  function paintVoiceBar(node, token) {
    var bar = voiceBar();
    if (!bar || !state || !state.voice) return;
    var v = state.voice;
    if (v.status === 'listening') {
      bar.className = 'pv-voice is-live';
      bar.innerHTML =
        '<span class="pv-voice-icon">' + window.IRIS_ICON('mic', 13) + '</span>' +
        '<span class="pv-voice-state">正在听</span>' +
        '<span class="pv-voice-text">' + window.IRIS_ESCAPE(v.text || '') + '</span>' +
        '<button class="pv-voice-btn" data-voice-stop>停止</button>';
      var stop = bar.querySelector('[data-voice-stop]');
      if (stop) {
        stop.addEventListener('click', function () {
          if (state && state.voiceSession) state.voiceSession.stop();
        });
      }
      return;
    }
    var ok = v.status === 'ok';
    var missed = v.missing && v.missing.length;
    bar.className = 'pv-voice ' + (ok ? 'is-ok' : 'is-miss');
    bar.innerHTML =
      '<span class="pv-voice-icon">' + window.IRIS_ICON(ok ? 'check' : 'alert', 13) + '</span>' +
      '<span class="pv-voice-state">' + (ok ? '匹配 ' + Math.round(v.score * 100) + '%' : (missed ? '缺关键词' : '未匹配 ' + Math.round(v.score * 100) + '%')) + '</span>' +
      '<span class="pv-voice-text">' + window.IRIS_ESCAPE(v.text || '没有识别到语音') + '</span>' +
      (!M.getVoiceTarget(node, 'miss') ? '<button class="pv-voice-btn" data-voice-retry>再说一次</button>' : '');
    var retry = bar.querySelector('[data-voice-retry]');
    if (retry) {
      retry.addEventListener('click', function () {
        if (!state) return;
        state.voice = null;
        startVoice(node, token);
      });
    }
  }

  function startVoice(node, token) {
    if (!state || state.busy) return;
    if (state.voice && state.voice.status === 'listening') return;
    state.voice = null;
    var spec = node.voice || {};
    if (!String(spec.expect || '').trim()) {
      window.IRIS_UI.toast('这个语音节点还没有填写理想语句。', 'error');
      return;
    }
    if (window.IRIS_TTS) window.IRIS_TTS.stop();
    if (!window.IRIS_VOICE) return;

    var engine = window.IRIS_VOICE.resolveEngine();
    state.voice = { engine: engine, status: 'listening', text: '', score: 0, missing: [] };

    if (engine === 'text') {
      simulateSpeech(node, token);
      return;
    }

    paintVoiceBar(node, token);
    state.voiceSession = window.IRIS_VOICE.start({
      onPartial: function (text) {
        if (!alive(token) || !state.voice) return;
        state.voice.text = text;
        paintVoiceBar(node, token);
      },
      onFinal: function (text) {
        if (!alive(token)) return;
        finishVoice(node, token, text);
      },
      onError: function (err) {
        if (!alive(token)) return;
        state.voice = null;
        state.voiceSession = null;
        hideVoiceBar();
        window.IRIS_UI.toast(err.message || '语音识别失败', 'error');
      }
    });
    if (!state.voiceSession) {
      state.voice = null;
      hideVoiceBar();
    }
  }

  function finishVoice(node, token, spoken) {
    if (!state || !state.voice) return;
    state.voiceSession = null;
    var res = window.IRIS_VOICE.evaluate(spoken, node.voice);
    state.voice.status = res.ok ? 'ok' : 'miss';
    state.voice.score = res.score;
    state.voice.missing = res.missing;
    state.voice.text = spoken || '';
    paintVoiceBar(node, token);
    logEvent('voice', (res.ok ? '语音匹配 ' : '语音未匹配 ') + Math.round(res.score * 100) + '%：' + (spoken || '没有识别到语音'));

    var target = M.getVoiceTarget(node, res.ok ? 'ok' : 'miss');
    if (!target) return;
    state.timers.push(setTimeout(function () {
      if (alive(token)) routeVoice(token, target);
    }, res.ok ? 620 : 900));
  }

  function routeVoice(token, target) {
    if (!state || state.busy) return;
    state.busy = true;
    var panel = root.querySelector('#pvPanel');
    if (panel) panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
    root.querySelectorAll('.pv-voice-start').forEach(function (b) { b.disabled = true; });
    state.timers.push(setTimeout(function () {
      if (alive(token)) runNode(target, true);
    }, 120));
  }

  function simulateSpeech(node, token) {
    window.IRIS_UI.modal({
      title: '模拟语音输入',
      sub: '直接输入玩家说出的话，判定规则与真机一致。',
      body:
        '<div class="insp-stack">' +
          '<div class="field"><div class="field-label"><span>玩家说</span></div>' +
            '<textarea class="textarea" id="simSpeech"></textarea></div>' +
        '</div>',
      foot: '<button class="btn" data-close>取消</button><button class="btn btn-primary" data-go>判定</button>',
      onClose: function () {
        if (state && state.voice && state.voice.status === 'listening') state.voice = null;
      },
      onMount: function (rootEl, closeModal) {
        var ta = rootEl.querySelector('#simSpeech');
        ta.focus();
        function go() {
          var text = ta.value;
          if (alive(token)) finishVoice(node, token, text);
          closeModal();
        }
        rootEl.querySelector('[data-go]').addEventListener('click', go);
        ta.addEventListener('keydown', function (e) {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            go();
          }
        });
      }
    });
  }

  function chooseOption(option, node, token) {
    if (!state || state.busy) return;
    state.busy = true;
    if (window.IRIS_TTS) window.IRIS_TTS.stop();
    if (window.IRIS_VOICE) window.IRIS_VOICE.cancel();
    state.voice = null;
    state.voiceSession = null;
    hideVoiceBar();
    var buttons = root.querySelectorAll('.pv-option');
    buttons.forEach(function (b) { b.disabled = true; });

    if (option.screen) {
      state.screen = M.applyScreenPatch(state.screen, option.screen);
      logEvent('screen', '点击选项应用屏幕变化：' + (M.describeScreenPatch(option.screen) || '已设置'));
      paintScreens();
      paintStatus(node);
    }
    logEvent('choice', '选择选项：' + (option.label || '未命名选项'));

    var actions = (option.actions || []).slice();
    var panel = root.querySelector('#pvPanel');
    if (panel) {
      panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
    }

    var chain = Promise.resolve();
    actions.forEach(function (a) {
      chain = chain.then(function () {
        if (!alive(token)) return;
        if (a.type === 'play') {
          return playSceneAction(a, token);
        }
        if (a.type === 'goto') {
          return new Promise(function (resolve) {
            setTimeout(function () {
              if (alive(token)) runNode(a.target, true);
              resolve();
            }, 120);
          });
        }
      });
    });
    chain.catch(function () {});
  }

  function playEnterSegment(seg, node, token) {
    var panel = root.querySelector('#pvPanel');
    var p = window.IRIS_PRESETS[seg.preset];
    if (!p) return;
    if (seg.preset === 'panel_in') {
      panel.animate([
        { opacity: 0, transform: 'translate(-50%, -46%) translateY(10px) scale(.985)' },
        { opacity: 1, transform: 'translate(-50%, -46%)' }
      ], { duration: seg.duration * 1000, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
      panel.style.opacity = '1';
      panel.style.transform = 'translate(-50%, -46%)';
    } else if (seg.preset === 'panel_out') {
      panel.animate([
        { opacity: 1, transform: 'translate(-50%, -46%)' },
        { opacity: 0, transform: 'translate(-50%, -46%) translateY(8px) scale(.99)' }
      ], { duration: seg.duration * 1000, fill: 'forwards' });
    } else if (seg.preset === 'option_stagger') {
      staggerOptions(seg, token);
    } else if (seg.preset === 'screen_fade' || seg.preset === 'dim') {
      flash(seg);
    } else if (p.kind === 'scene') {
      runStage(seg, token);
    }
  }

  function staggerOptions(seg, token) {
    var buttons = root.querySelectorAll('.pv-option');
    if (!buttons.length) return;
    var interval = Number(seg.params && seg.params.interval) || 0.08;
    var total = seg.duration * 1000;
    var last = 0;
    buttons.forEach(function (b, i) {
      var delay = i * interval * 1000;
      var dur = Math.max(140, total - delay);
      last = Math.max(last, delay + dur);
      b.style.opacity = '1';
      b.animate([
        { opacity: 0, transform: 'translateY(5px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], { duration: dur, delay: delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
      setTimeout(function () {
        if (alive(token)) b.style.pointerEvents = 'auto';
      }, delay + dur);
    });
  }

  function typewriter(el, text, duration, token) {
    var total = Math.max(240, duration);
    var start = performance.now();
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      el.textContent = text;
      if (state) state.skipTypewriter = null;
    }
    state.skipTypewriter = finish;
    function step(now) {
      if (done) return;
      if (!alive(token)) { finish(); return; }
      var t = Math.min(1, (now - start) / total);
      var n = Math.floor(text.length * t);
      el.textContent = text.slice(0, n);
      if (t < 1) requestAnimationFrame(step);
      else finish();
    }
    requestAnimationFrame(step);
  }

  function flash(seg) {
    var el = root.querySelector('#pvFlash');
    var color = (seg.params && seg.params.color) === 'white' ? '#fff' : '#000';
    el.style.background = color;
    var peak = seg.preset === 'dim' ? Math.max(0.1, Math.min(0.8, Number(seg.params && seg.params.opacity) || 0.35)) : 1;
    el.animate([
      { opacity: 0 },
      { opacity: peak, offset: 0.45 },
      { opacity: 0 }
    ], { duration: Math.max(160, seg.duration * 1000), easing: 'ease-in-out', fill: 'forwards' });
  }

  function resetPlane() {
    var plane = root.querySelector('#pvPlane');
    var route = root.querySelector('#pvRoute');
    if (route) route.classList.remove('is-on');
    if (!plane) return;
    if (plane.getAnimations) plane.getAnimations().forEach(function (a) { a.cancel(); });
    plane.style.opacity = '0';
    plane.style.transform = 'none';
  }

  function runStage(seg, token) {
    var preset = seg.preset;
    var plane = root.querySelector('#pvPlane');
    var sky = root.querySelector('.preview-sky');
    var dur = Math.max(300, seg.duration * 1000);
    var label = root.querySelector('#pvStageLabel');
    var text = root.querySelector('#pvStageText');
    var route = root.querySelector('#pvRoute');
    text.textContent = (window.IRIS_PRESETS[preset] ? window.IRIS_PRESETS[preset].label : preset) + ' · ' + seg.duration.toFixed(1) + 's';
    label.classList.add('is-on');
    if (route) {
      route.classList.toggle('is-on', preset === 'aircraft_approach' || preset === 'aircraft_goaround');
    }
    setTimeout(function () {
      if (!alive(token)) return;
      label.classList.remove('is-on');
      if (route) route.classList.remove('is-on');
    }, dur);

    var frames = null;
    if (preset === 'aircraft_approach') {
      frames = [
        { opacity: 0, transform: 'translate(42vw, -40vh) scale(.16) rotate(-18deg)' },
        { opacity: 1, offset: 0.12, transform: 'translate(34vw, -32vh) scale(.24) rotate(-16deg)' },
        { opacity: 1, transform: 'translate(0, 6vh) scale(1) rotate(-2deg)' }
      ];
    } else if (preset === 'aircraft_goaround') {
      frames = [
        { opacity: 0, transform: 'translate(38vw, -36vh) scale(.18) rotate(-18deg)' },
        { opacity: 1, offset: 0.15, transform: 'translate(30vw, -28vh) scale(.28) rotate(-16deg)' },
        { opacity: 1, offset: 0.62, transform: 'translate(0, 6vh) scale(1) rotate(-2deg)' },
        { opacity: 1, transform: 'translate(-30vw, -34vh) scale(.36) rotate(-26deg)' }
      ];
    } else if (preset === 'aircraft_taxi') {
      frames = [
        { opacity: 0, transform: 'translate(-34vw, 4vh) scale(.85)' },
        { opacity: 1, offset: 0.1, transform: 'translate(-28vw, 4vh) scale(.88)' },
        { opacity: 1, transform: 'translate(28vw, 6vh) scale(.95)' }
      ];
    } else if (preset === 'aircraft_takeoff') {
      frames = [
        { opacity: 0, transform: 'translate(0, 0) scale(.95)' },
        { opacity: 1, offset: 0.15, transform: 'translate(0, 0) scale(1)' },
        { opacity: 1, transform: 'translate(-24vw, -34vh) scale(.3) rotate(-14deg)' }
      ];
    }

    if (preset === 'camera_push') {
      var amount = 1 + Math.min(0.3, Number(seg.params && seg.params.amount) || 0.08);
      if (sky) {
        sky.animate([
          { transform: 'scale(1)' },
          { transform: 'scale(' + amount + ')' }
        ], { duration: dur, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
      }
      setTimeout(function () { if (alive(token)) label.classList.remove('is-on'); }, dur);
      return Promise.resolve();
    }

    if (!frames || !plane) {
      setTimeout(function () { if (alive(token)) label.classList.remove('is-on'); }, dur);
      return Promise.resolve();
    }

    plane.style.opacity = '1';
    var anim = plane.animate(frames, {
      duration: dur,
      easing: preset === 'aircraft_approach' ? 'cubic-bezier(.35,0,.6,1)' : 'cubic-bezier(.3,.1,.4,1)',
      fill: 'forwards'
    });
    anim.onfinish = function () {
      if (alive(token)) label.classList.remove('is-on');
    };
    return anim.finished.catch(function () {}).then(function () {
      if (alive(token)) label.classList.remove('is-on');
    });
  }

  function playSceneAction(action, token) {
    var preset = action.preset;
    var p = window.IRIS_PRESETS[preset];
    if (!p) return Promise.resolve();
    if (p.kind === 'scene') {
      return runStage({
        preset: preset,
        duration: action.duration,
        params: action.params
      }, token);
    }
    if (preset === 'screen_fade' || preset === 'dim') {
      flash({ preset: preset, duration: action.duration, params: action.params });
      return new Promise(function (resolve) {
        setTimeout(resolve, action.duration * 1000);
      });
    }
    return new Promise(function (resolve) {
      setTimeout(resolve, Math.max(0, action.duration) * 1000);
    });
  }

  function renderEnd(node, token) {
    var panel = root.querySelector('#pvPanel');
    var kicker = root.querySelector('#pvKicker');
    var titleEl = root.querySelector('#pvPanelTitle');
    var bodyEl = root.querySelector('#pvPanelBody');
    var options = root.querySelector('#pvOptions');

    panel.classList.add('is-end');
    logEvent('end', '结局判定：' + (node.result === 'fail' ? '失败' : '通过'));
    paintStatus(node);
    kicker.innerHTML = '<span class="pv-end-tag ' + (node.result === 'fail' ? 'fail' : 'pass') + '">' + (node.result === 'fail' ? 'FAIL' : 'PASS') + '</span>' +
      '<span class="pv-node-index">' + String(state.trail.length).padStart(2, '0') + '</span>';
    titleEl.textContent = node.title || (node.result === 'fail' ? '训练失败' : '训练通过');
    bodyEl.textContent = '';
    options.innerHTML = '';

    var fullText = node.body || '';
    var tw = (node.enter || []).find(function (s) { return s.preset === 'typewriter'; });
    if (tw) {
      state.timers.push(setTimeout(function () {
        if (alive(token)) typewriter(bodyEl, fullText, tw.duration * 1000, token);
      }, Math.max(0, tw.start * 1000)));
    } else {
      bodyEl.textContent = fullText;
    }

    panel.animate([
      { opacity: 0, transform: 'translate(-50%, -46%) translateY(10px) scale(.985)' },
      { opacity: 1, transform: 'translate(-50%, -46%)' }
    ], { duration: 400, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
    panel.style.opacity = '1';
    panel.style.transform = 'translate(-50%, -46%)';

    var wrap = document.createElement('div');
    wrap.className = 'pv-end-actions';
    wrap.innerHTML =
      '<button class="pv-primary" data-again>重新开始</button>' +
      '<button class="pv-secondary" data-close>关闭</button>';
    options.appendChild(wrap);
    wrap.querySelector('[data-again]').addEventListener('click', function () {
      state.trail = [];
      logEvent('state', '重新开始');
      runNode(store.mission.start, true);
    });
    wrap.querySelector('[data-close]').addEventListener('click', function () { close(); });

    if (node.tts && node.tts.mode === 'tts') {
      state.timers.push(setTimeout(function () {
        if (alive(token)) speakNode(node);
      }, 180));
    }
  }

  function updateTrail() {
    var el = root.querySelector('#pvTrail');
    if (!el) return;
    var items = state.trail.slice(-7);
    el.innerHTML = items.map(function (it, i) {
      var title = it.title.length > 8 ? it.title.slice(0, 8) + '…' : it.title;
      return (i ? '<span class="trail-arrow">›</span>' : '') + '<span class="trail-chip">' + window.IRIS_ESCAPE(title) + '</span>';
    }).join('');
  }

  window.IRIS_PREVIEW = {
    init: init,
    open: open,
    close: close
  };
})();
