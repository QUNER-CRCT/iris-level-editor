/* 右侧检查器：节点、回话方式、TTS、动画片段 */
(function () {
  var M = window.IRIS_MODEL;
  var store = null;
  var pane = null;
  var lastScroll = 0;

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
  }

  function emptyHTML() {
    return '<div class="inspector-empty">' +
      window.IRIS_ICON('dialog', 26) +
      '<div class="empty-title">选择一个节点</div>' +
      '<button class="btn" data-empty-add="dialog">' + window.IRIS_ICON('plus', 14) + ' 添加对话节点</button>' +
      '<button class="btn" data-empty-add="end">' + window.IRIS_ICON('flag', 14) + ' 添加结局节点</button>' +
    '</div>';
  }

  function bindEmpty() {
    pane.querySelectorAll('[data-empty-add]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        window.IRIS_GRAPH.addNodeAtCenter(btn.getAttribute('data-empty-add'));
      });
    });
  }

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
      '<section class="insp-section">' +
        '<div class="insp-section-head">' +
          '<div class="insp-section-title">弹窗内容</div>' +
          (isStart
            ? '<span class="save-status">开始节点</span>'
            : '<button class="btn btn-sm" data-act="set-start">设为开始节点</button>') +
        '</div>' +
        '<div class="insp-stack">' +
          '<div class="field">' +
            '<div class="field-label"><span>标题</span><span class="counter' + (titleLen > 20 ? ' is-warn' : '') + '" id="titleCount">' + titleLen + ' / 20</span></div>' +
            '<input class="input" id="nodeTitle" value="' + window.IRIS_ESCAPE(n.title) + '">' +
          '</div>' +
          '<div class="field">' +
            '<div class="field-label"><span>正文</span><span class="counter' + (bodyLen > 220 ? ' is-over' : '') + '" id="bodyCount">' + bodyLen + ' / 220</span></div>' +
            '<textarea class="textarea" id="nodeBody">' + window.IRIS_ESCAPE(n.body) + '</textarea>' +
          '</div>' +
          (isEnd
            ? '<div class="field"><div class="field-label"><span>结局结果</span></div>' +
                '<div class="segmented" data-result>' +
                  '<button data-result-val="pass" class="' + (n.result === 'pass' ? 'is-on' : '') + '">通过</button>' +
                  '<button data-result-val="fail" class="' + (n.result === 'fail' ? 'is-on' : '') + '">失败</button>' +
                '</div></div>'
            : '') +
        '</div>' +
      '</section>' +
      (isEnd ? '' : answerSection(isVoice)) +
      (isEnd ? '' : (isVoice ? voiceSection(n) : optionsSection(options, focusedOption))) +
      ttsSection(tts, n) +
      enterSection(n) +
      screenSection(n);

    return head + content;
  }

  function answerSection(isVoice) {
    return '<section class="insp-section">' +
      '<div class="insp-section-head"><div class="insp-section-title">回话方式</div></div>' +
      '<div class="segmented" data-answer>' +
        '<button data-answer-val="options" class="' + (isVoice ? '' : 'is-on') + '">选项</button>' +
        '<button data-answer-val="voice" class="' + (isVoice ? 'is-on' : '') + '">语音识别</button>' +
      '</div>' +
    '</section>';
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

    return '<section class="insp-section">' +
      '<div class="insp-section-head"><div class="insp-section-title">朗读</div>' +
        '<span class="insp-type">' + (tts.mode === 'tts' ? 'TTS' : (tts.mode === 'clip' ? 'CLIP' : 'OFF')) + '</span>' +
      '</div>' +
      '<div class="segmented" data-tts-mode>' +
        '<button data-mode="none" class="' + (tts.mode === 'none' ? 'is-on' : '') + '">无</button>' +
        '<button data-mode="clip" class="' + (tts.mode === 'clip' ? 'is-on' : '') + '">预置音频</button>' +
        '<button data-mode="tts" class="' + (tts.mode === 'tts' ? 'is-on' : '') + '">TTS</button>' +
      '</div>' +
      (body ? '<div class="insp-stack" style="margin-top:12px">' + body + '</div>' : '') +
    '</section>';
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
      return '<div class="branch-row' + (t ? '' : ' is-missing') + '" data-branch-go="' + (t ? t.id : '') + '">' +
        '<span class="branch-name">' + d[1] + '</span>' +
        '<span class="branch-target">' + (t ? window.IRIS_ESCAPE(t.title || t.id) : '未连接') + '</span>' +
        '</div>';
    }).join('');
    return '<div class="branch-list">' + rows + '</div>';
  }

  function voiceSection(n) {
    var v = n.voice || M.defaultVoice();
    var len = M.visibleLength(v.expect);
    return '<section class="insp-section">' +
      '<div class="insp-section-head">' +
        '<div class="insp-section-title">语音回答</div>' +
        '<span class="insp-type" id="kwCount">' + (v.keywords.length ? v.keywords.length + ' 个关键词' : '未设关键词') + '</span>' +
      '</div>' +
      '<div class="insp-stack">' +
        '<div class="field">' +
          '<div class="field-label"><span>理想语句</span><span class="counter' + (len > 32 ? ' is-warn' : '') + '" id="expectCount">' + len + ' / 32</span></div>' +
          '<textarea class="textarea" id="voiceExpect">' + window.IRIS_ESCAPE(v.expect) + '</textarea>' +
        '</div>' +
        '<div class="field">' +
          '<div class="field-label"><span>必要关键词</span></div>' +
          '<div class="kw-box" id="kwBox">' +
            '<div class="kw-chips" id="kwChips">' + keywordChips(v.keywords) + '</div>' +
            '<input class="kw-input" id="kwInput" spellcheck="false" autocomplete="off">' +
          '</div>' +
        '</div>' +
        branchSummary(n) +
      '</div>' +
    '</section>';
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

      return '<div class="option-card' + (focused ? ' is-focused' : '') + '" data-option-card="' + o.id + '">' +
        '<div class="option-head">' +
          '<span class="option-letter">' + M.letter(i) + '</span>' +
          '<span style="flex:1"></span>' +
          '<button class="icon-btn icon-btn-sm" data-del-option="' + o.id + '" title="删除选项">' + window.IRIS_ICON('trash', 12) + '</button>' +
        '</div>' +
        '<div class="option-body">' +
          '<input class="input" data-opt-label="' + o.id + '" value="' + window.IRIS_ESCAPE(o.label) + '">' +
          '<div class="segmented" data-opt-judge="' + o.id + '">' +
            '<button data-judge="neutral" class="' + (o.judge === 'neutral' ? 'is-on' : '') + '">中性</button>' +
            '<button data-judge="correct" class="' + (o.judge === 'correct' ? 'is-on' : '') + '">正确</button>' +
            '<button data-judge="wrong" class="' + (o.judge === 'wrong' ? 'is-on' : '') + '">错误</button>' +
          '</div>' +
          '<div class="option-anim">' +
            '<select class="select" data-opt-play="' + o.id + '">' + presetOpts + '</select>' +
            '<input class="input" type="number" min="0.1" step="0.5" data-opt-dur="' + o.id + '" value="' + (play ? play.duration : '') + '" ' + (play ? '' : 'disabled') + ' title="动画时长（秒）">' +
          '</div>' +
          '<button class="opt-screen' + (o.screen ? ' has-patch' : '') + '" data-opt-screen="' + o.id + '">' +
            '<span class="opt-screen-label">屏幕</span>' +
            '<span class="opt-screen-text">' + window.IRIS_ESCAPE(o.screen ? (M.describeScreenPatch(o.screen) || '已设置') : '点击不改屏幕') + '</span>' +
          '</button>' +
        '</div>' +
      '</div>';
    }).join('');

    return '<section class="insp-section">' +
      '<div class="insp-section-head">' +
        '<div class="insp-section-title">选项</div>' +
        '<button class="btn btn-sm" data-act="add-option">' + window.IRIS_ICON('plus', 12) + ' 添加</button>' +
      '</div>' +
      '<div class="insp-stack">' + (cards || '<div class="hint-text">还没有选项。</div>') + '</div>' +
    '</section>';
  }

  function enterSection(n) {
    var segments = (n.enter || []).slice().sort(function (a, b) { return a.start - b.start; });
    var rows = segments.map(function (s) {
      var p = window.IRIS_PRESETS[s.preset];
      var selected = store.selection.segmentId === s.id;
      return '<div class="seg-row' + (selected ? ' is-selected' : '') + '" data-seg="' + s.id + '">' +
        '<span class="seg-kind' + (p && p.kind === 'scene' ? ' is-scene' : '') + '"></span>' +
        '<span class="seg-name">' + window.IRIS_ESCAPE(p ? p.label : s.preset) + '</span>' +
        '<span class="seg-time">' + s.start.toFixed(1) + '–' + (s.start + s.duration).toFixed(1) + 's</span>' +
        '<button class="seg-del" data-del-seg="' + s.id + '" title="删除片段">' + window.IRIS_ICON('close', 12) + '</button>' +
      '</div>';
    }).join('');

    return '<section class="insp-section">' +
      '<div class="insp-section-head">' +
        '<div class="insp-section-title">入场动画</div>' +
        '<button class="btn btn-sm" data-act="add-seg">' + window.IRIS_ICON('plus', 12) + ' 添加</button>' +
      '</div>' +
      '<div class="seg-list">' + (rows || '<div class="hint-text">还没有入场动画。</div>') + '</div>' +
    '</section>';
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
      '<section class="insp-section">' +
        '<div class="insp-stack">' +
          '<div class="field"><div class="field-label"><span>所属节点</span></div><div class="hint-text" style="font-size:12.5px;color:var(--ink-2)">' + window.IRIS_ESCAPE(node.title || node.id) + '</div></div>' +
          '<div class="field"><div class="field-label"><span>预设</span></div><select class="select" id="segPreset">' + presetOpts + '</select></div>' +
          '<div class="field"><div class="field-label"><span>说明</span></div><div class="hint-text">' + window.IRIS_ESCAPE(p.desc || '') + '</div></div>' +
        '</div>' +
      '</section>' +
      '<section class="insp-section">' +
        '<div class="insp-section-title" style="margin-bottom:10px">时序</div>' +
        '<div class="insp-stack">' +
          '<div class="insp-row">' +
            '<div class="field"><div class="field-label"><span>开始</span><span class="counter">s</span></div><input class="input" id="segStart" type="number" min="0" step="0.1" value="' + seg.start + '"></div>' +
            '<div class="field"><div class="field-label"><span>时长</span><span class="counter">s</span></div><input class="input" id="segDuration" type="number" min="0.1" step="0.1" value="' + seg.duration + '"></div>' +
          '</div>' +
          '<div class="field"><div class="field-label"><span>缓动</span></div><select class="select" id="segEasing">' + easingOpts + '</select></div>' +
        '</div>' +
      '</section>' +
      (params ? '<section class="insp-section"><div class="insp-section-title" style="margin-bottom:10px">参数</div><div class="insp-stack">' + params + '</div></section>' : '');
  }

  function screenSection(n) {
    var patch = n.screen;
    var sum = patch ? M.describeScreenPatch(patch) : '';
    return '<section class="insp-section">' +
      '<div class="insp-section-head">' +
        '<div class="insp-section-title">塔台屏幕</div>' +
        '<button class="btn btn-sm" data-act="edit-screen">' + (patch ? '编辑' : '添加变化') + '</button>' +
      '</div>' +
      '<div class="tw-summary' + (patch ? ' has-patch' : '') + '">' +
        '<span class="tw-summary-when">进入节点时</span>' +
        '<span class="tw-summary-text">' + window.IRIS_ESCAPE(sum || '不改变屏幕') + '</span>' +
      '</div>' +
    '</section>';
  }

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

    pane.querySelectorAll('[data-act]').forEach(function (btn) {
      var act = btn.getAttribute('data-act');
      if (act === 'delete') {
        btn.addEventListener('click', function () {
          window.IRIS_UI.confirm({
            title: '删除节点',
            text: '删除「' + (n.title || n.id) + '」？指向它的连线会一并清除。',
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
      } else if (act === 'edit-screen') {
        btn.addEventListener('click', function () {
          window.IRIS_TOWER.openPatchEditor({ kind: 'node', nodeId: nodeId });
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

    pane.querySelectorAll('[data-opt-screen]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        window.IRIS_TOWER.openPatchEditor({
          kind: 'option',
          nodeId: nodeId,
          optionId: btn.getAttribute('data-opt-screen')
        });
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

    var add = pane.querySelector('[data-act="add-seg"]');
    if (add) {
      add.addEventListener('click', function () {
        window.IRIS_UI.pickPreset({ title: '添加入场动画' }).then(function (presetId) {
          if (presetId) store.addSegment(nodeId, presetId);
        });
      });
    }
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

  window.IRIS_INSPECTOR = { init: init, render: render };
})();
