/* 右侧检查器：节点、回话方式、TTS、入场动画、屏幕变化
   分区可折叠；同一套分区在塔台/地面视图里换成对应的设置面板。 */
(function () {
  var M = window.IRIS_MODEL;
  var store = null;
  var pane = null;
  var lastScroll = 0;
  // 低频分区默认折叠，避免检查器一屏滚不到底；展开状态在本次会话内记住
  var collapsed = { tts: true, enter: true, screen: true };

  function init(s) {
    store = s;
    pane = document.getElementById('inspector');
    store.on('selection', function () { render(); });
    store.on('mission', function (p) {
      var source = p && p.source;
      if (source === 'inspector') return;
      if (source === 'timeline') { syncSegmentFields(); return; }
      if (source === 'drag' || source === 'layout' || source === 'view' || source === 'tower' || source === 'ground') return;
      render();
    });
    store.on('init-ui', function () { render(); });
    render();
  }

  function render() {
    if (!pane) return;
    var view = window.IRIS_APP ? window.IRIS_APP.getView() : 'flow';
    if (view === 'tower' && window.IRIS_TOWER && window.IRIS_TOWER.panelHTML) {
      pane.innerHTML = window.IRIS_TOWER.panelHTML();
      window.IRIS_TOWER.bindPanel(pane);
      return;
    }
    if (view === 'ground' && window.IRIS_GROUND && window.IRIS_GROUND.panelHTML) {
      pane.innerHTML = window.IRIS_GROUND.panelHTML();
      window.IRIS_GROUND.bindPanel(pane);
      return;
    }

    var sel = store.getSelected();
    lastScroll = pane.scrollTop;
    if (!sel.node) {
      pane.innerHTML = emptyHTML();
      bindEmpty();
      return;
    }
    if (sel.segment) pane.innerHTML = segmentHTML(sel.node, sel.segment);
    else pane.innerHTML = nodeHTML(sel.node, sel.option);
    pane.scrollTop = lastScroll;
    if (sel.segment) bindSegment(sel.node, sel.segment);
    else bindNode(sel.node, sel.option);
    bindSections();
  }

  /* ------------------------------------------------------------------ 分区外壳 */

  function section(id, title, side, body, opts) {
    opts = opts || {};
    var isCollapsed = !!collapsed[id] && !opts.open;
    return '<section class="insp-section' + (isCollapsed ? ' is-collapsed' : '') + '" data-section="' + id + '"' +
      (opts.field ? ' data-field="' + opts.field + '"' : '') + '>' +
      '<div class="insp-section-head">' +
        '<button class="insp-section-toggle" data-toggle-section="' + id + '" aria-expanded="' + (isCollapsed ? 'false' : 'true') + '">' +
          '<span class="insp-caret" aria-hidden="true"></span>' +
          '<span class="insp-section-title">' + title + '</span>' +
        '</button>' +
        (side ? '<span class="insp-section-side">' + side + '</span>' : '') +
      '</div>' +
      '<div class="insp-section-body">' + body + '</div>' +
    '</section>';
  }

  function bindSections() {
    pane.querySelectorAll('[data-toggle-section]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-toggle-section');
        var sec = pane.querySelector('[data-section="' + id + '"]');
        if (!sec) return;
        var next = !sec.classList.contains('is-collapsed');
        sec.classList.toggle('is-collapsed', next);
        btn.setAttribute('aria-expanded', next ? 'false' : 'true');
        collapsed[id] = next;
      });
    });
  }

  function expandSection(id) {
    var sec = pane.querySelector('[data-section="' + id + '"]');
    if (!sec) return null;
    sec.classList.remove('is-collapsed');
    collapsed[id] = false;
    var toggle = sec.querySelector('[data-toggle-section]');
    if (toggle) toggle.setAttribute('aria-expanded', 'true');
    return sec;
  }

  /* 问题面板定位：展开对应分区、滚到字段、闪一下 */
  function focusField(key) {
    if (!pane || !key) return;
    var target = pane.querySelector('[data-field="' + key + '"]');
    if (!target) return;
    var sec = target.closest('.insp-section');
    if (sec && sec.classList.contains('is-collapsed')) expandSection(sec.getAttribute('data-section'));
    target.scrollIntoView({ block: 'center' });
    target.classList.remove('is-flash');
    void target.offsetWidth;
    target.classList.add('is-flash');
    var input = target.querySelector('input, textarea');
    if (input && (key === 'title' || key === 'body' || key === 'voice')) {
      input.focus({ preventScroll: true });
      // 如果有别的渲染在这一帧之后替换了面板，再补一次焦点
      requestAnimationFrame(function () {
        if (document.activeElement !== input && input.isConnected) input.focus({ preventScroll: true });
      });
    }
  }

  /* ------------------------------------------------------------------ 空态 */

  function emptyHTML() {
    return '<div class="inspector-empty">' +
      '<div class="empty-mark">' + window.IRIS_ICON('target', 20) + '</div>' +
      '<div class="empty-title">这里显示选中节点的设置</div>' +
      '<div class="empty-text">点画布上的节点卡片、左栏大纲，或问题面板里的一条问题。</div>' +
      '<div class="empty-steps">' +
        '<div class="empty-step"><span class="empty-num">1</span><span><b>选中节点</b><em>在画布或大纲里点一下</em></span></div>' +
        '<div class="empty-step"><span class="empty-num">2</span><span><b>写内容与回话方式</b><em>选项制或语音回答</em></span></div>' +
        '<div class="empty-step"><span class="empty-num">3</span><span><b>拖连线到下一节点</b><em>拖选项右侧的小圆点</em></span></div>' +
      '</div>' +
      '<div class="empty-actions">' +
        '<button class="btn" data-empty-add="dialog">' + window.IRIS_ICON('plus', 14) + ' 添加对话节点</button>' +
        '<button class="btn" data-empty-add="end">' + window.IRIS_ICON('flag', 14) + ' 添加结局节点</button>' +
        '<button class="btn btn-ghost" data-empty-start>选中开始节点</button>' +
      '</div>' +
    '</div>';
  }

  function bindEmpty() {
    pane.querySelectorAll('[data-empty-add]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        window.IRIS_GRAPH.addNodeAtCenter(btn.getAttribute('data-empty-add'));
      });
    });
    var startBtn = pane.querySelector('[data-empty-start]');
    if (startBtn) startBtn.addEventListener('click', function () { store.selectNode(store.mission.start); });
  }

  /* ------------------------------------------------------------------ 节点 */

  function nodeHTML(n, focusedOption) {
    var isEnd = n.type === 'end';
    var isStart = store.mission.start === n.id;
    var isVoice = M.isVoiceNode(n);
    var titleLen = M.visibleLength(n.title);
    var bodyLen = M.visibleLength(n.body);
    var tts = n.tts || M.defaultTTS();
    var options = n.options || [];

    var head =
      '<div class="insp-head">' +
        '<div class="insp-title">' + (isEnd ? '结局设置' : '节点设置') + '</div>' +
        '<button class="icon-btn icon-btn-sm" data-act="preview" title="从此节点试玩">' + window.IRIS_ICON('play', 14) + '</button>' +
        '<button class="icon-btn icon-btn-sm" data-act="delete" title="删除节点">' + window.IRIS_ICON('trash', 14) + '</button>' +
      '</div>';

    var content =
      section('content', '弹窗内容',
        isStart ? '<span class="insp-badge is-start">开始节点</span>'
                : '<button class="btn btn-sm" data-act="set-start">设为开始节点</button>',
        '<div class="insp-stack">' +
          '<div class="field" data-field="title">' +
            '<div class="field-label"><span>标题</span><span class="counter' + (titleLen > 20 ? ' is-warn' : '') + '" id="titleCount">' + titleLen + ' / 20</span></div>' +
            '<input class="input" id="nodeTitle" value="' + window.IRIS_ESCAPE(n.title) + '">' +
          '</div>' +
          '<div class="field" data-field="body">' +
            '<div class="field-label"><span>正文</span><span class="counter' + (bodyLen > 220 ? ' is-over' : '') + '" id="bodyCount">' + bodyLen + ' / 220</span></div>' +
            '<textarea class="textarea" id="nodeBody">' + window.IRIS_ESCAPE(n.body) + '</textarea>' +
          '</div>' +
          (isEnd
            ? '<div class="field" data-field="result"><div class="field-label"><span>结局结果</span></div>' +
                '<div class="segmented" data-result>' +
                  '<button data-result-val="pass" class="' + (n.result === 'pass' ? 'is-on' : '') + '">通过</button>' +
                  '<button data-result-val="fail" class="' + (n.result === 'fail' ? 'is-on' : '') + '">失败</button>' +
                '</div></div>'
            : '') +
        '</div>') +
      (isEnd ? '' : answerSection(isVoice)) +
      (isEnd ? '' : (isVoice ? voiceSection(n) : optionsSection(options, focusedOption))) +
      ttsSection(tts, n) +
      enterSection(n) +
      screenSection(n, focusedOption);

    return head + content;
  }

  function answerSection(isVoice) {
    return section('answer', '回话方式', '',
      '<div class="segmented" data-field="answer" data-answer>' +
        '<button data-answer-val="options" class="' + (isVoice ? '' : 'is-on') + '">选项</button>' +
        '<button data-answer-val="voice" class="' + (isVoice ? 'is-on' : '') + '">语音回答</button>' +
      '</div>' +
      '<div class="hint-text section-hint">' + (isVoice
        ? '玩家口述回答，节点只有「匹配成功 / 未匹配」两条连线。'
        : '玩家点击选项回答，每条选项各有一个连线口。') + '</div>',
      { open: true });
  }

  function ttsSection(tts, n) {
    var voices = window.IRIS_TTS ? window.IRIS_TTS.getVoices() : [];
    var voiceOpts = '<option value=""' + (tts.voice ? '' : ' selected') + '>默认音色</option>' + voices.map(function (v) {
      return '<option value="' + window.IRIS_ESCAPE(v.id) + '"' + (tts.voice === v.id ? ' selected' : '') + '>' + window.IRIS_ESCAPE(v.label) + '</option>';
    }).join('');
    var est = window.IRIS_TTS ? window.IRIS_TTS.estimate((n.title || '') + '。' + (n.body || ''), tts.rate) : 0;

    var body = '';
    if (tts.mode === 'clip') {
      body = '<div class="field"><div class="field-label"><span>音频片段名</span></div>' +
        '<input class="input" id="ttsClip" value="' + window.IRIS_ESCAPE(tts.clip || '') + '"></div>';
    } else if (tts.mode === 'tts') {
      body =
        '<div class="field"><div class="field-label"><span>音色</span></div>' +
          '<select class="select" id="ttsVoice">' + voiceOpts + '</select>' +
        '</div>' +
        '<div class="field"><div class="field-label"><span>语速</span><span class="counter" id="ttsRateVal">' + tts.rate.toFixed(2) + '×</span></div>' +
          '<div class="range-row"><input type="range" id="ttsRate" min="0.6" max="1.8" step="0.05" value="' + tts.rate + '"></div>' +
        '</div>' +
        '<div class="field"><div class="field-label"><span>音量</span><span class="counter" id="ttsVolVal">' + Math.round(tts.volume * 100) + '%</span></div>' +
          '<div class="range-row"><input type="range" id="ttsVolume" min="0" max="1" step="0.05" value="' + tts.volume + '"></div>' +
        '</div>' +
        '<div class="tts-preview">' + window.IRIS_ICON('volume', 15) +
          '<span class="tts-est">预计 ' + est.toFixed(1) + ' 秒</span>' +
          '<button class="btn btn-sm" data-act="tts-test">试听</button>' +
        '</div>';
    }

    return section('tts', '朗读',
      '<span class="insp-type">' + (tts.mode === 'tts' ? 'TTS' : (tts.mode === 'clip' ? '预置音频' : '关闭')) + '</span>',
      '<div class="segmented" data-tts-mode>' +
        '<button data-mode="none" class="' + (tts.mode === 'none' ? 'is-on' : '') + '">无</button>' +
        '<button data-mode="clip" class="' + (tts.mode === 'clip' ? 'is-on' : '') + '">预置音频</button>' +
        '<button data-mode="tts" class="' + (tts.mode === 'tts' ? 'is-on' : '') + '">TTS</button>' +
      '</div>' +
      (body ? '<div class="insp-stack" style="margin-top:12px">' + body + '</div>' : ''),
      { field: 'tts' });
  }

  function keywordChips(list) {
    return (list || []).map(function (k, i) {
      return '<span class="kw-chip">' + window.IRIS_ESCAPE(k) +
        '<button class="kw-del" data-kw-del="' + i + '" title="删除关键词">' + window.IRIS_ICON('close', 10) + '</button></span>';
    }).join('');
  }

  function branchSummary(n) {
    var rows = [['ok', '匹配成功'], ['miss', '未匹配']].map(function (d) {
      var t = M.getNode(store.mission, M.getVoiceTarget(n, d[0]));
      return '<div class="branch-row' + (t ? '' : ' is-missing') + '" data-branch-go="' + (t ? window.IRIS_ESCAPE(t.id) : '') + '">' +
        '<span class="branch-name">' + d[1] + '</span>' +
        '<span class="branch-target">' + (t ? window.IRIS_ESCAPE(t.title || '未命名节点') : '未连接') + '</span>' +
        '</div>';
    }).join('');
    return '<div class="branch-list" data-field="voice-branch">' + rows + '</div>';
  }

  function voiceSection(n) {
    var v = n.voice || M.defaultVoice();
    var len = M.visibleLength(v.expect);
    return section('voice', '语音回答',
      '<span class="insp-type" id="kwCount">' + (v.keywords.length ? v.keywords.length + ' 个关键词' : '未设关键词') + '</span>',
      '<div class="insp-stack">' +
        '<div class="field" data-field="voice">' +
          '<div class="field-label"><span>理想语句</span><span class="counter' + (len > 32 ? ' is-warn' : '') + '" id="expectCount">' + len + ' / 32</span></div>' +
          '<textarea class="textarea" id="voiceExpect">' + window.IRIS_ESCAPE(v.expect) + '</textarea>' +
        '</div>' +
        '<div class="field" data-field="voice-kw">' +
          '<div class="field-label"><span>必要关键词</span></div>' +
          '<div class="kw-box" id="kwBox">' +
            '<div class="kw-chips" id="kwChips">' + keywordChips(v.keywords) + '</div>' +
            '<input class="kw-input" id="kwInput" spellcheck="false" autocomplete="off" placeholder="回车添加">' +
          '</div>' +
        '</div>' +
        branchSummary(n) +
      '</div>',
      { open: true });
  }

  function optionsSection(options, focusedOption) {
    var cards = options.map(function (o, i) {
      var play = M.getPlayAction(o);
      var focused = focusedOption && focusedOption.id === o.id;
      var scenePresets = Object.keys(window.IRIS_PRESETS).filter(function (id) {
        var p = window.IRIS_PRESETS[id];
        return p.kind === 'scene' || p.kind === 'full';
      });
      var presetOpts = '<option value="">无动画</option>' + scenePresets.map(function (id) {
        var p = window.IRIS_PRESETS[id];
        return '<option value="' + id + '"' + (play && play.preset === id ? ' selected' : '') + '>' + window.IRIS_ESCAPE(p.label) + '</option>';
      }).join('');

      var oid = window.IRIS_ESCAPE(o.id);
      return '<div class="option-card' + (focused ? ' is-focused' : '') + '" data-option-card="' + oid + '" data-field="option:' + oid + '">' +
        '<div class="option-head">' +
          '<span class="option-letter">' + M.letter(i) + '</span>' +
          '<span style="flex:1"></span>' +
          '<button class="icon-btn icon-btn-sm" data-del-option="' + oid + '" title="删除选项">' + window.IRIS_ICON('trash', 12) + '</button>' +
        '</div>' +
        '<div class="option-body">' +
          '<input class="input" data-opt-label="' + oid + '" value="' + window.IRIS_ESCAPE(o.label) + '" aria-label="选项文案">' +
          '<div class="segmented" data-opt-judge="' + oid + '">' +
            '<button data-judge="neutral" class="' + (o.judge === 'neutral' ? 'is-on' : '') + '">中性</button>' +
            '<button data-judge="correct" class="' + (o.judge === 'correct' ? 'is-on' : '') + '">正确</button>' +
            '<button data-judge="wrong" class="' + (o.judge === 'wrong' ? 'is-on' : '') + '">错误</button>' +
          '</div>' +
          '<div class="option-anim">' +
            '<select class="select" data-opt-play="' + oid + '">' + presetOpts + '</select>' +
            '<input class="input" type="number" min="0.1" step="0.5" data-opt-dur="' + oid + '" value="' + (play ? play.duration : '') + '" ' + (play ? '' : 'disabled') + ' title="动画时长（秒）">' +
          '</div>' +
          '<button class="opt-screen' + (o.screen ? ' has-patch' : '') + '" data-opt-screen="' + oid + '" title="在下方「屏幕变化」里编辑">' +
            '<span class="opt-screen-label">屏幕变化</span>' +
            '<span class="opt-screen-text">' + window.IRIS_ESCAPE(o.screen ? (M.describeScreenPatch(o.screen) || '已设置') : '点击不改屏幕') + '</span>' +
          '</button>' +
        '</div>' +
      '</div>';
    }).join('');

    return section('options', '选项',
      '<button class="btn btn-sm" data-act="add-option">' + window.IRIS_ICON('plus', 12) + ' 添加</button>',
      '<div class="insp-stack" data-field="options">' + (cards || '<div class="hint-text">还没有选项，流程会断在这里。</div>') + '</div>',
      { open: true });
  }

  function enterSection(n) {
    var segments = (n.enter || []).slice().sort(function (a, b) { return a.start - b.start; });
    var total = segments.reduce(function (m, s) { return Math.max(m, s.start + s.duration); }, 0);
    var rows = segments.map(function (s) {
      var p = window.IRIS_PRESETS[s.preset];
      var selected = store.selection.segmentId === s.id;
      var sid = window.IRIS_ESCAPE(s.id);
      return '<div class="seg-row' + (selected ? ' is-selected' : '') + '" data-seg="' + sid + '">' +
        '<span class="seg-kind' + (p && p.kind === 'scene' ? ' is-scene' : '') + '"></span>' +
        '<span class="seg-name">' + window.IRIS_ESCAPE(p ? p.label : s.preset) + '</span>' +
        '<span class="seg-time">' + s.start.toFixed(1) + '–' + (s.start + s.duration).toFixed(1) + 's</span>' +
        '<button class="seg-del" data-del-seg="' + sid + '" title="删除片段">' + window.IRIS_ICON('close', 12) + '</button>' +
      '</div>';
    }).join('');

    return section('enter', '入场动画',
      '<span class="insp-type">' + (segments.length ? segments.length + ' 段 · ' + total.toFixed(1) + 's' : '未设置') + '</span>',
      '<div class="seg-list" data-field="enter">' + (rows || '<div class="hint-text">还没有入场动画。</div>') + '</div>' +
      '<div class="hint-text section-hint">时序在下方「入场动画时间轴」里拖动；点片段可调参数。</div>',
      { field: 'enter' });
  }

  function screenSection(n, focusedOption) {
    var patch = n.screen;
    var optPatch = focusedOption ? focusedOption.screen : null;
    var sum = patch ? (M.describeScreenPatch(patch) || '已设置') : '不改变屏幕';
    var side = '<span class="insp-type">' + window.IRIS_ESCAPE(sum) + '</span>' +
      '<button class="btn btn-sm" data-act="goto-tower">在塔台查看</button>';

    var body =
      '<div class="field" data-field="patch-node">' +
        '<div class="field-label"><span>进入节点时</span><span class="counter">' + (patch ? '已覆盖' : '不改屏幕') + '</span></div>' +
        '<div class="patch-block" data-patch-scope="node">' + patchBlockHTML(patch) + '</div>' +
      '</div>' +
      (focusedOption
        ? '<div class="field" data-field="patch-option">' +
            '<div class="field-label"><span>点击选项「' + window.IRIS_ESCAPE(focusedOption.label || '未命名选项') + '」时</span>' +
            '<span class="counter">' + (optPatch ? '已覆盖' : '不改屏幕') + '</span></div>' +
            '<div class="patch-block" data-patch-scope="option">' + patchBlockHTML(optPatch) + '</div>' +
          '</div>'
        : '<div class="hint-text">选中一条选项，这里会多出「点击选项时」的屏幕变化。</div>') +
      '<div class="hint-text section-hint">只勾选需要覆盖的字段，未勾选的沿用上一状态。</div>';

    return section('screen', '屏幕变化', side, body, { field: 'screen' });
  }

  function patchBlockHTML(patch) {
    if (window.IRIS_TOWER && window.IRIS_TOWER.patchBlockHTML) return window.IRIS_TOWER.patchBlockHTML(patch);
    return '<div class="hint-text">塔台模块未载入。</div>';
  }

  function segmentHTML(node, seg) {
    var p = window.IRIS_PRESETS[seg.preset] || { label: seg.preset, params: [] };
    var presetOpts = Object.keys(window.IRIS_PRESETS).map(function (id) {
      var pp = window.IRIS_PRESETS[id];
      return '<option value="' + id + '"' + (seg.preset === id ? ' selected' : '') + '>' + window.IRIS_ESCAPE(pp.label) + '</option>';
    }).join('');
    var easingOpts = window.IRIS_EASINGS.map(function (e) {
      return '<option value="' + e.value + '"' + (seg.easing === e.value ? ' selected' : '') + '>' + e.label + '</option>';
    }).join('');

    var params = (p.params || []).map(function (def) {
      var val = seg.params && seg.params[def.key] != null ? seg.params[def.key] : def.default;
      if (def.type === 'select') {
        return '<div class="field"><div class="field-label"><span>' + window.IRIS_ESCAPE(def.label) + '</span></div>' +
          '<select class="select" data-param="' + def.key + '">' + (def.options || []).map(function (o) {
            return '<option value="' + window.IRIS_ESCAPE(o.value) + '"' + (val === o.value ? ' selected' : '') + '>' + window.IRIS_ESCAPE(o.label) + '</option>';
          }).join('') + '</select></div>';
      }
      if (def.type === 'text') {
        var listId = 'dl_' + window.IRIS_MODEL.uid('x');
        var list = def.suggestions ? '<datalist id="' + listId + '">' + def.suggestions.map(function (s) {
          return '<option value="' + window.IRIS_ESCAPE(s) + '"></option>';
        }).join('') + '</datalist>' : '';
        return '<div class="field"><div class="field-label"><span>' + window.IRIS_ESCAPE(def.label) + '</span></div>' +
          '<input class="input" data-param="' + def.key + '" value="' + window.IRIS_ESCAPE(val) + '" list="' + listId + '">' + list + '</div>';
      }
      return '<div class="field"><div class="field-label"><span>' + window.IRIS_ESCAPE(def.label) + '</span><span class="counter">' + (def.unit || '') + '</span></div>' +
        '<input class="input" type="number" data-param="' + def.key + '" min="' + (def.min == null ? '' : def.min) + '" max="' + (def.max == null ? '' : def.max) + '" step="' + (def.step || 0.1) + '" value="' + val + '"></div>';
    }).join('');

    return '<div class="insp-head">' +
        '<button class="insp-back" data-act="back">' + window.IRIS_ICON('arrowLeft', 13) + '返回节点</button>' +
        '<div class="insp-title" style="text-align:right">动画片段</div>' +
        '<button class="icon-btn icon-btn-sm" data-act="delete-seg" title="删除片段">' + window.IRIS_ICON('trash', 14) + '</button>' +
      '</div>' +
      section('seg-base', '片段', '', '<div class="insp-stack">' +
          '<div class="field"><div class="field-label"><span>所属节点</span></div><div class="hint-text">' + window.IRIS_ESCAPE(node.title || '未命名节点') + '</div></div>' +
          '<div class="field"><div class="field-label"><span>预设</span></div><select class="select" id="segPreset">' + presetOpts + '</select></div>' +
          '<div class="field"><div class="field-label"><span>说明</span></div><div class="hint-text">' + window.IRIS_ESCAPE(p.desc || '') + '</div></div>' +
        '</div>', { open: true }) +
      section('seg-time', '时序', '', '<div class="insp-stack">' +
          '<div class="insp-row">' +
            '<div class="field"><div class="field-label"><span>开始</span><span class="counter">s</span></div><input class="input" id="segStart" type="number" min="0" step="0.1" value="' + seg.start + '"></div>' +
            '<div class="field"><div class="field-label"><span>时长</span><span class="counter">s</span></div><input class="input" id="segDuration" type="number" min="0.1" step="0.1" value="' + seg.duration + '"></div>' +
          '</div>' +
          '<div class="field"><div class="field-label"><span>缓动</span></div><select class="select" id="segEasing">' + easingOpts + '</select></div>' +
        '</div>', { open: true }) +
      (params ? section('seg-params', '参数', '', '<div class="insp-stack">' + params + '</div>', { open: true }) : '');
  }

  /* ------------------------------------------------------------------ 绑定 */

  function bindNode(n, focusedOption) {
    var nodeId = n.id;
    var title = pane.querySelector('#nodeTitle');
    var body = pane.querySelector('#nodeBody');

    if (title) {
      title.addEventListener('input', function () {
        var v = title.value;
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          if (nn) nn.title = v;
        }, { coalesce: 'title:' + nodeId, source: 'inspector' });
        var c = pane.querySelector('#titleCount');
        if (c) {
          var len = M.visibleLength(v);
          c.textContent = len + ' / 20';
          c.classList.toggle('is-warn', len > 20);
        }
      });
    }

    if (body) {
      body.addEventListener('input', function () {
        var v = body.value;
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          if (nn) nn.body = v;
        }, { coalesce: 'body:' + nodeId, source: 'inspector' });
        var c = pane.querySelector('#bodyCount');
        if (c) {
          var len = M.visibleLength(v);
          c.textContent = len + ' / 220';
          c.classList.toggle('is-over', len > 220);
        }
      });
    }

    pane.querySelectorAll('[data-result-val]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var val = btn.getAttribute('data-result-val');
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          if (nn) nn.result = val;
        }, { source: 'inspector' });
        render();
      });
    });

    pane.querySelectorAll('[data-answer-val]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var val = btn.getAttribute('data-answer-val');
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          if (!nn) return;
          nn.answer = val === 'voice' ? 'voice' : 'options';
          if (nn.answer === 'voice' && !nn.voice) nn.voice = M.defaultVoice();
        }, { source: 'inspector' });
        render();
      });
    });

    bindTTS(nodeId);
    bindVoiceAnswer(nodeId);
    bindOptions(nodeId);
    bindEnter(nodeId);
    bindPatchBlocks(nodeId, focusedOption);

    pane.querySelectorAll('[data-act]').forEach(function (btn) {
      var act = btn.getAttribute('data-act');
      if (act === 'delete') {
        btn.addEventListener('click', function () {
          window.IRIS_UI.confirm({
            title: '删除节点',
            text: '删除「' + (n.title || '未命名节点') + '」？指向它的连线会一并清除。',
            okText: '删除',
            danger: true
          }).then(function (ok) {
            if (ok) store.deleteNode(nodeId);
          });
        });
      } else if (act === 'set-start') {
        btn.addEventListener('click', function () {
          store.setStart(nodeId);
          window.IRIS_UI.toast('已设为开始节点', 'ok');
        });
      } else if (act === 'preview') {
        btn.addEventListener('click', function () {
          window.IRIS_PREVIEW.open(nodeId);
        });
      } else if (act === 'goto-tower') {
        btn.addEventListener('click', function () {
          if (window.IRIS_TOWER) window.IRIS_TOWER.openLinkage({ kind: focusedOption ? 'option' : 'node', nodeId: nodeId, optionId: focusedOption ? focusedOption.id : null });
        });
      } else if (act === 'tts-test') {
        btn.addEventListener('click', function () {
          var nn = M.getNode(store.mission, nodeId);
          if (!nn) return;
          var text = (nn.title || '') + '。' + (nn.body || '');
          window.IRIS_TTS.speak(text, nn.tts).catch(function (err) {
            window.IRIS_UI.toast(err.message || '语音合成失败', 'error');
          });
        });
      }
    });
  }

  /* 屏幕变化：节点补丁 + 选中选项的补丁，复用塔台的字段表单 */
  function bindPatchBlocks(nodeId, focusedOption) {
    if (!window.IRIS_TOWER || !window.IRIS_TOWER.bindPatchBlock) return;
    var nodeBlock = pane.querySelector('[data-patch-scope="node"]');
    if (nodeBlock) {
      window.IRIS_TOWER.bindPatchBlock(nodeBlock, function () {
        return { kind: 'node', nodeId: nodeId };
      }, function () { refreshPatchSummary('node'); });
    }
    var optBlock = pane.querySelector('[data-patch-scope="option"]');
    if (optBlock && focusedOption) {
      window.IRIS_TOWER.bindPatchBlock(optBlock, function () {
        return { kind: 'option', nodeId: nodeId, optionId: focusedOption.id };
      }, function () { refreshPatchSummary('option'); });
    }
  }

  function refreshPatchSummary(scope) {
    var field = pane.querySelector('[data-field="patch-' + scope + '"]');
    if (!field) return;
    var counter = field.querySelector('.counter');
    var block = field.querySelector('.patch-block');
    if (!counter || !block) return;
    var n = store.getSelected();
    var patch = scope === 'option'
      ? (n.option ? n.option.screen : null)
      : (n.node ? n.node.screen : null);
    counter.textContent = patch ? '已覆盖' : '不改屏幕';
    block.classList.toggle('is-dirty', !!patch);
  }

  function bindTTS(nodeId) {
    pane.querySelectorAll('[data-tts-mode] [data-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-mode');
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          if (nn) nn.tts.mode = mode;
        }, { source: 'inspector' });
        render();
      });
    });

    var voice = pane.querySelector('#ttsVoice');
    if (voice) {
      voice.addEventListener('change', function () {
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          if (nn) nn.tts.voice = voice.value;
        }, { source: 'inspector' });
      });
    }

    var rate = pane.querySelector('#ttsRate');
    if (rate) {
      rate.addEventListener('input', function () {
        var v = Number(rate.value);
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          if (nn) nn.tts.rate = v;
        }, { coalesce: 'rate:' + nodeId, source: 'inspector' });
        var label = pane.querySelector('#ttsRateVal');
        if (label) label.textContent = v.toFixed(2) + '×';
        var node = M.getNode(store.mission, nodeId);
        var est = window.IRIS_TTS.estimate((node.title || '') + '。' + (node.body || ''), v);
        var estEl = pane.querySelector('.tts-est');
        if (estEl) estEl.textContent = '预计 ' + est.toFixed(1) + ' 秒';
      });
    }

    var vol = pane.querySelector('#ttsVolume');
    if (vol) {
      vol.addEventListener('input', function () {
        var v = Number(vol.value);
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          if (nn) nn.tts.volume = v;
        }, { coalesce: 'vol:' + nodeId, source: 'inspector' });
        var label = pane.querySelector('#ttsVolVal');
        if (label) label.textContent = Math.round(v * 100) + '%';
      });
    }

    var clip = pane.querySelector('#ttsClip');
    if (clip) {
      clip.addEventListener('input', function () {
        var v = clip.value;
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          if (nn) nn.tts.clip = v;
        }, { coalesce: 'clip:' + nodeId, source: 'inspector' });
      });
    }
  }

  function refreshChips(nodeId) {
    var box = pane.querySelector('#kwChips');
    if (!box) return;
    var node = M.getNode(store.mission, nodeId);
    var list = (node.voice && node.voice.keywords) || [];
    box.innerHTML = keywordChips(list);
    var count = pane.querySelector('#kwCount');
    if (count) count.textContent = list.length ? list.length + ' 个关键词' : '未设关键词';
    bindChipDelete(nodeId);
  }

  function bindChipDelete(nodeId) {
    var box = pane.querySelector('#kwChips');
    if (!box) return;
    box.querySelectorAll('[data-kw-del]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-kw-del'));
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          if (nn && nn.voice) nn.voice.keywords.splice(idx, 1);
        }, { source: 'inspector' });
        refreshChips(nodeId);
      });
    });
  }

  function commitKeywords(nodeId, input) {
    var raw = String(input.value || '').trim();
    if (!raw) return;
    store.update(function (m) {
      var nn = M.getNode(m, nodeId);
      if (!nn) return;
      nn.voice = nn.voice || M.defaultVoice();
      raw.split(/[\s,，、;；]+/).forEach(function (k) {
        var key = k.trim();
        if (key && nn.voice.keywords.indexOf(key) < 0) nn.voice.keywords.push(key);
      });
    }, { source: 'inspector' });
    input.value = '';
    refreshChips(nodeId);
  }

  function bindVoiceAnswer(nodeId) {
    var expect = pane.querySelector('#voiceExpect');
    if (expect) {
      expect.addEventListener('input', function () {
        var v = expect.value;
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          if (!nn) return;
          nn.voice = nn.voice || M.defaultVoice();
          nn.voice.expect = v;
        }, { coalesce: 'voice-expect:' + nodeId, source: 'inspector' });
        var c = pane.querySelector('#expectCount');
        if (c) {
          var len = M.visibleLength(v);
          c.textContent = len + ' / 32';
          c.classList.toggle('is-warn', len > 32);
        }
      });
    }

    bindChipDelete(nodeId);

    var kwInput = pane.querySelector('#kwInput');
    if (kwInput) {
      kwInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ',' || e.key === '，' || e.key === ' ') {
          e.preventDefault();
          commitKeywords(nodeId, kwInput);
        } else if (e.key === 'Backspace' && !kwInput.value) {
          var node = M.getNode(store.mission, nodeId);
          if (node && node.voice && node.voice.keywords.length) {
            store.update(function (m) {
              var nn = M.getNode(m, nodeId);
              if (nn) nn.voice.keywords.pop();
            }, { source: 'inspector' });
            refreshChips(nodeId);
          }
        }
      });
      kwInput.addEventListener('blur', function () { commitKeywords(nodeId, kwInput); });
    }

    pane.querySelectorAll('[data-branch-go]').forEach(function (row) {
      row.addEventListener('click', function () {
        var id = row.getAttribute('data-branch-go');
        if (id) store.selectNode(id);
      });
    });
  }

  function bindOptions(nodeId) {
    pane.querySelectorAll('[data-opt-label]').forEach(function (input) {
      var optionId = input.getAttribute('data-opt-label');
      input.addEventListener('input', function () {
        var v = input.value;
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          var oo = M.getOption(nn, optionId);
          if (oo) oo.label = v;
        }, { coalesce: 'opt-label:' + optionId, source: 'inspector' });
      });
    });

    pane.querySelectorAll('[data-opt-judge]').forEach(function (wrap) {
      var optionId = wrap.getAttribute('data-opt-judge');
      wrap.querySelectorAll('[data-judge]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var val = btn.getAttribute('data-judge');
          store.update(function (m) {
            var nn = M.getNode(m, nodeId);
            var oo = M.getOption(nn, optionId);
            if (oo) oo.judge = val;
          }, { source: 'inspector' });
          render();
        });
      });
    });

    pane.querySelectorAll('[data-opt-play]').forEach(function (select) {
      var optionId = select.getAttribute('data-opt-play');
      select.addEventListener('change', function () {
        var val = select.value || null;
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          var oo = M.getOption(nn, optionId);
          if (oo) M.setPlay(oo, val);
        }, { source: 'inspector' });
        render();
      });
    });

    pane.querySelectorAll('[data-opt-dur]').forEach(function (input) {
      var optionId = input.getAttribute('data-opt-dur');
      input.addEventListener('input', function () {
        var v = Math.max(0.1, Number(input.value) || 0.1);
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          var oo = M.getOption(nn, optionId);
          var play = M.getPlayAction(oo);
          if (play) play.duration = v;
        }, { coalesce: 'opt-dur:' + optionId, source: 'inspector' });
      });
    });

    pane.querySelectorAll('[data-del-option]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var optionId = btn.getAttribute('data-del-option');
        var node = M.getNode(store.mission, nodeId);
        var opt = M.getOption(node, optionId);
        window.IRIS_UI.confirm({
          title: '删除选项',
          text: '删除「' + (opt ? opt.label : '该选项') + '」？',
          okText: '删除',
          danger: true
        }).then(function (ok) {
          if (ok) store.deleteOption(nodeId, optionId);
        });
      });
    });

    // 选项上的「屏幕变化」不再另开弹窗：选中该选项，滚到同一处分区
    pane.querySelectorAll('[data-opt-screen]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        store.selectOption(nodeId, btn.getAttribute('data-opt-screen'));
        focusField('screen');
      });
    });

    var add = pane.querySelector('[data-act="add-option"]');
    if (add) add.addEventListener('click', function () { store.addOption(nodeId); });
  }

  function bindEnter(nodeId) {
    pane.querySelectorAll('[data-seg]').forEach(function (row) {
      var segId = row.getAttribute('data-seg');
      row.addEventListener('click', function (e) {
        if (e.target.closest('[data-del-seg]')) return;
        store.selectSegment(nodeId, segId);
      });
    });

    pane.querySelectorAll('[data-del-seg]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var segId = btn.getAttribute('data-del-seg');
        store.deleteSegment(nodeId, segId);
      });
    });
  }

  function bindSegment(node, seg) {
    var nodeId = node.id;
    var preset = pane.querySelector('#segPreset');
    if (preset) {
      preset.addEventListener('change', function () {
        var id = preset.value;
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          var ss = (nn.enter || []).find(function (x) { return x.id === seg.id; });
          if (!ss) return;
          var p = window.IRIS_PRESETS[id];
          ss.preset = id;
          ss.params = M.presetDefaults(id);
          if (p) {
            ss.duration = p.defaultDuration;
            ss.easing = p.defaultEasing;
          }
        }, { source: 'inspector' });
        render();
      });
    }

    var start = pane.querySelector('#segStart');
    if (start) {
      start.addEventListener('input', function () {
        var v = Math.max(0, Number(start.value) || 0);
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          var ss = (nn.enter || []).find(function (x) { return x.id === seg.id; });
          if (ss) ss.start = v;
        }, { coalesce: 'seg-start:' + seg.id, source: 'inspector' });
      });
    }

    var duration = pane.querySelector('#segDuration');
    if (duration) {
      duration.addEventListener('input', function () {
        var v = Math.max(0.1, Number(duration.value) || 0.1);
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          var ss = (nn.enter || []).find(function (x) { return x.id === seg.id; });
          if (ss) ss.duration = v;
        }, { coalesce: 'seg-dur:' + seg.id, source: 'inspector' });
      });
    }

    var easing = pane.querySelector('#segEasing');
    if (easing) {
      easing.addEventListener('change', function () {
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          var ss = (nn.enter || []).find(function (x) { return x.id === seg.id; });
          if (ss) ss.easing = easing.value;
        }, { source: 'inspector' });
      });
    }

    pane.querySelectorAll('[data-param]').forEach(function (input) {
      var key = input.getAttribute('data-param');
      var apply = function () {
        var v = input.type === 'number' ? Number(input.value) : input.value;
        store.update(function (m) {
          var nn = M.getNode(m, nodeId);
          var ss = (nn.enter || []).find(function (x) { return x.id === seg.id; });
          if (ss) {
            ss.params = ss.params || {};
            ss.params[key] = v;
          }
        }, { coalesce: 'seg-param:' + seg.id + ':' + key, source: 'inspector' });
      };
      input.addEventListener('input', apply);
      input.addEventListener('change', apply);
    });

    pane.querySelectorAll('[data-act]').forEach(function (btn) {
      var act = btn.getAttribute('data-act');
      if (act === 'back') {
        btn.addEventListener('click', function () { store.selectNode(nodeId); });
      } else if (act === 'delete-seg') {
        btn.addEventListener('click', function () { store.deleteSegment(nodeId, seg.id); });
      }
    });
  }

  function syncSegmentFields() {
    var sel = store.getSelected();
    if (!sel.segment) return;
    var s = pane.querySelector('#segStart');
    var d = pane.querySelector('#segDuration');
    if (s && document.activeElement !== s) s.value = sel.segment.start;
    if (d && document.activeElement !== d) d.value = sel.segment.duration;
  }

  window.IRIS_INSPECTOR = { init: init, render: render, focusField: focusField };
})();
