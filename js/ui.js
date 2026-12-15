/* 轻量 UI 层：提示、弹窗、确认、预设选择、常驻问题面板 */
(function () {
  var modalRoot = null;
  var toastRoot = null;

  function roots() {
    modalRoot = modalRoot || document.getElementById('modalRoot');
    toastRoot = toastRoot || document.getElementById('toastRoot');
  }

  function toast(msg, type) {
    roots();
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' is-' + type : '');
    el.innerHTML = '<span class="toast-dot"></span><span>' + window.IRIS_ESCAPE(msg) + '</span>';
    toastRoot.appendChild(el);
    setTimeout(function () {
      el.classList.add('is-out');
      setTimeout(function () { el.remove(); }, 220);
    }, 2600);
  }

  function modal(opts) {
    roots();
    var backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML =
      '<div class="modal' + (opts.wide ? ' is-wide' : '') + '" role="dialog" aria-modal="true">' +
        '<div class="modal-head">' +
          '<div style="flex:1;min-width:0">' +
            '<div class="modal-title">' + window.IRIS_ESCAPE(opts.title || '') + '</div>' +
            (opts.sub ? '<div class="modal-sub">' + opts.sub + '</div>' : '') +
          '</div>' +
          '<button class="icon-btn modal-close" data-close aria-label="关闭">' + window.IRIS_ICON('close', 15) + '</button>' +
        '</div>' +
        '<div class="modal-body">' + (opts.body || '') + '</div>' +
        (opts.foot ? '<div class="modal-foot">' + opts.foot + '</div>' : '') +
      '</div>';
    modalRoot.appendChild(backdrop);

    var closed = false;
    function close() {
      if (closed) return;
      closed = true;
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
      if (opts.onClose) opts.onClose();
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
    }
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) close();
      if (e.target.closest('[data-close]')) close();
    });
    document.addEventListener('keydown', onKey);
    if (opts.onMount) opts.onMount(backdrop, close);
    return { el: backdrop, close: close };
  }

  function confirm(opts) {
    return new Promise(function (resolve) {
      var m = modal({
        title: opts.title || '确认操作',
        sub: opts.sub || '',
        body: '<div style="font-size:13px;line-height:1.7;color:var(--ink-2)">' + window.IRIS_ESCAPE(opts.text || '') + '</div>',
        foot:
          '<button class="btn" data-cancel>取消</button>' +
          '<button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-ok>' + window.IRIS_ESCAPE(opts.okText || '确定') + '</button>',
        onClose: function () { resolve(false); },
        onMount: function (root, close) {
          root.querySelector('[data-cancel]').addEventListener('click', close);
          root.querySelector('[data-ok]').addEventListener('click', function () {
            resolve(true);
            close();
          });
        }
      });
      return m;
    });
  }

  function pickPreset(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var groups = {};
      Object.keys(window.IRIS_PRESETS).forEach(function (id) {
        var p = window.IRIS_PRESETS[id];
        if (opts.kind && p.kind !== opts.kind) return;
        if (!groups[p.kind]) groups[p.kind] = [];
        groups[p.kind].push({ id: id, p: p });
      });

      var kindOrder = ['ui', 'text', 'options', 'scene', 'full'];
      var body = '';
      kindOrder.forEach(function (kind) {
        if (!groups[kind]) return;
        var meta = window.IRIS_KIND_META[kind];
        body += '<div class="preset-section-title">' + meta.label + '</div><div class="preset-grid">';
        groups[kind].forEach(function (item) {
          var p = item.p;
          body +=
            '<button class="preset-card' + (p.kind === 'scene' ? ' is-scene' : '') + '" data-preset="' + item.id + '">' +
              '<span class="preset-name">' + window.IRIS_ICON(meta.icon, 13) + window.IRIS_ESCAPE(p.label) + '</span>' +
              '<span class="preset-desc">' + window.IRIS_ESCAPE(p.desc) + '</span>' +
              '<span class="preset-meta">' + p.defaultDuration + 's · ' + window.IRIS_ESCAPE(p.kind === 'scene' ? '场景' : 'UI') + '</span>' +
            '</button>';
        });
        body += '</div>';
      });

      var m = modal({
        title: opts.title || '添加动画',
        wide: true,
        body: body,
        onClose: function () { resolve(null); },
        onMount: function (root, close) {
          root.querySelectorAll('[data-preset]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              var id = btn.getAttribute('data-preset');
              resolve(id);
              close();
            });
          });
        }
      });
      return m;
    });
  }

  /* ============================================================
     常驻问题面板
     目标：不显示内部 ID、级联问题合并、点一条就滚到对应字段。
     ============================================================ */

  var CASCADE_RULES = [
    { key: 'unreachable', test: /从开始节点不可达/, title: '个节点从开始节点不可达', field: 'title' },
    { key: 'deadend', test: /无法走到任何结局/, title: '个节点走不到任何结局', field: 'options' }
  ];

  function nodeTitle(mission, id) {
    if (!id) return '';
    var node = null;
    (mission && mission.nodes || []).forEach(function (n) { if (n.id === id) node = n; });
    return node ? (node.title || '未命名节点') : '未命名节点';
  }

  function optionLabel(mission, nodeId, optionId) {
    if (!optionId) return '';
    var label = '';
    (mission && mission.nodes || []).forEach(function (n) {
      if (n.id !== nodeId) return;
      (n.options || []).forEach(function (o) { if (o.id === optionId) label = o.label || '未命名选项'; });
    });
    return label;
  }

  /* 把校验消息里的 n_/opt_/seg_ 内部 ID 换成人类可读的名字 */
  function humanize(msg, mission) {
    return String(msg || '').replace(/\b(n|opt|seg)_[a-z0-9]+/gi, function (token) {
      var kind = token.slice(0, token.indexOf('_'));
      if (kind === 'n') return '「' + nodeTitle(mission, token) + '」';
      if (kind === 'opt') return '某个选项';
      return '某个动画片段';
    }).replace(/「未命名节点」/g, '未命名节点');
  }

  function locateText(it, mission) {
    var bits = [];
    var title = it.nodeId ? nodeTitle(mission, it.nodeId) : '';
    if (title) bits.push(title);
    var opt = optionLabel(mission, it.nodeId, it.optionId);
    if (opt) bits.push('选项：' + opt);
    return bits.join(' · ');
  }

  function fieldFor(it) {
    var msg = it.msg || '';
    if (/标题/.test(msg)) return 'title';
    if (/正文|TTS/.test(msg)) return 'body';
    if (/理想语句|关键词|匹配成功|未匹配|语音/.test(msg)) return 'voice';
    if (/选项|连线/.test(msg)) return it.optionId ? 'option:' + it.optionId : 'options';
    if (/入场动画|时长|预设|缓动/.test(msg)) return 'enter';
    if (/屏幕|阶段|状态行|高度|地速|距离|跑道|航班号|方位|警示/.test(msg)) return 'screen';
    if (/结局/.test(msg)) return 'result';
    if (/节点 ID|开始节点/.test(msg)) return 'title';
    return '';
  }

  function buildGroups(validation, mission) {
    var items = [];
    (validation.errors || []).forEach(function (it) { items.push({ it: it, level: 'error' }); });
    (validation.warnings || []).forEach(function (it) { items.push({ it: it, level: 'warn' }); });

    var clusters = {};
    var rows = [];
    items.forEach(function (row) {
      var rule = null;
      for (var i = 0; i < CASCADE_RULES.length; i++) {
        if (CASCADE_RULES[i].test.test(row.it.msg || '')) { rule = CASCADE_RULES[i]; break; }
      }
      if (!rule) { rows.push({ kind: 'single', row: row }); return; }
      if (!clusters[rule.key]) {
        clusters[rule.key] = { kind: 'cluster', key: rule.key, rule: rule, level: row.level, children: [] };
        rows.push(clusters[rule.key]);
      }
      clusters[rule.key].children.push(row);
    });
    return rows;
  }

  function renderProblems(host, validation, opts) {
    if (!host) return;
    opts = opts || {};
    var mission = opts.mission || {};
    var errors = (validation && validation.errors) || [];
    var warnings = (validation && validation.warnings) || [];
    var total = errors.length + warnings.length;
    var open = opts.open !== false;

    var head =
      '<button class="problem-head" data-problem-toggle aria-expanded="' + (open ? 'true' : 'false') + '">' +
        '<span class="problem-caret" aria-hidden="true"></span>' +
        '<span class="problem-title">问题</span>' +
        (total
          ? '<span class="problem-counts">' +
              (errors.length ? '<b class="is-error">' + errors.length + ' 错误</b>' : '') +
              (warnings.length ? '<b class="is-warn">' + warnings.length + ' 提醒</b>' : '') +
            '</span>'
          : '<span class="problem-counts"><b class="is-ok">通过</b></span>') +
      '</button>';

    var body = '';
    if (!total) {
      body = '<div class="problem-empty">' + window.IRIS_ICON('check', 13) + ' 没有发现问题，可以试玩或导出。</div>';
    } else {
      var rows = buildGroups(validation, mission);
      body = '<div class="problem-list">' + rows.map(function (row) {
        if (row.kind === 'single') return problemRow(row.row, mission);
        return clusterRow(row, mission);
      }).join('') + '</div>';
    }

    host.classList.toggle('is-open', open);
    host.classList.toggle('is-clean', !total);
    host.innerHTML = head + '<div class="problem-body">' + body + '</div>';

    var toggle = host.querySelector('[data-problem-toggle]');
    if (toggle) {
      toggle.addEventListener('click', function () {
        if (opts.onToggle) opts.onToggle(!open);
      });
    }

    host.querySelectorAll('[data-locate]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!opts.onLocate) return;
        opts.onLocate(
          btn.getAttribute('data-node') || null,
          btn.getAttribute('data-option') || null,
          btn.getAttribute('data-field') || ''
        );
      });
    });
    host.querySelectorAll('[data-cluster-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var wrap = btn.closest('.problem-cluster');
        if (!wrap) return;
        var next = !wrap.classList.contains('is-collapsed');
        wrap.classList.toggle('is-collapsed', next);
        btn.setAttribute('aria-expanded', next ? 'false' : 'true');
      });
    });
  }

  function problemRow(row, mission) {
    var it = row.it;
    var loc = locateText(it, mission);
    var msg = humanize(it.msg, mission);
    return '<button class="problem-row is-' + row.level + '" data-locate data-node="' + window.IRIS_ESCAPE(it.nodeId || '') + '" data-option="' + window.IRIS_ESCAPE(it.optionId || '') + '" data-field="' + fieldFor(it) + '">' +
      '<span class="problem-dot"></span>' +
      '<span class="problem-main">' +
        '<span class="problem-msg">' + window.IRIS_ESCAPE(msg) + '</span>' +
        (loc ? '<span class="problem-loc">' + window.IRIS_ESCAPE(loc) + '</span>' : '') +
      '</span>' +
    '</button>';
  }

  /* 级联问题：一条 line 断掉会连出多条「不可达」，合并成一条可展开的分组 */
  function clusterRow(row, mission) {
    var names = row.children.map(function (c) { return nodeTitle(mission, c.it.nodeId); });
    var title = names.length + ' ' + row.rule.title;
    var children = row.children.map(function (c) {
      var it = c.it;
      return '<button class="problem-row is-' + c.level + ' is-child" data-locate data-node="' + window.IRIS_ESCAPE(it.nodeId || '') + '" data-option="' + window.IRIS_ESCAPE(it.optionId || '') + '" data-field="' + row.rule.field + '">' +
        '<span class="problem-dot"></span>' +
        '<span class="problem-main"><span class="problem-msg">' + window.IRIS_ESCAPE(nodeTitle(mission, it.nodeId)) + '</span>' +
        '<span class="problem-loc">' + window.IRIS_ESCAPE(humanize(it.msg, mission)) + '</span></span>' +
      '</button>';
    }).join('');

    return '<div class="problem-cluster is-collapsed">' +
      '<button class="problem-row is-' + row.level + '" data-cluster-toggle aria-expanded="false">' +
        '<span class="problem-dot"></span>' +
        '<span class="problem-main">' +
          '<span class="problem-msg">' + window.IRIS_ESCAPE(title) + '</span>' +
          '<span class="problem-loc">展开看是哪些节点</span>' +
        '</span>' +
        '<span class="problem-caret-sm" aria-hidden="true"></span>' +
      '</button>' +
      '<div class="problem-children">' + children + '</div>' +
    '</div>';
  }

  function showHelp() {
    return modal({
      title: '怎么用',
      wide: true,
      body:
        '<div class="help-list">' +
          '<div class="help-step"><span class="help-num">1</span><div><div class="help-step-title">编排流程</div><div class="help-step-text">在画布上添加对话节点与结局节点，拖动节点调整位置。节点右侧的小圆点是连线口：点一下，再点目标节点就建立跳转；所有跳转都在画布上连线完成。</div></div></div>' +
          '<div class="help-step"><span class="help-num">2</span><div><div class="help-step-title">选择回话方式</div><div class="help-step-text">每个对话节点二选一：选项制——玩家点选项回答，每条选项一个连线口；语音回答制——玩家口述回答，节点上只有「匹配成功」与「未匹配」两条连线。</div></div></div>' +
          '<div class="help-step"><span class="help-num">3</span><div><div class="help-step-title">写语音回答</div><div class="help-step-text">语音节点填写理想语句和必要关键词。识别文本与理想语句整句比对，且关键词必须全部出现，两个条件同时满足才算匹配成功。讯飞密钥在顶栏麦克风按钮里填。</div></div></div>' +
          '<div class="help-step"><span class="help-num">4</span><div><div class="help-step-title">入场动画与屏幕变化</div><div class="help-step-text">底部时间轴分「本节点 / 全关卡」两种视角：本节点里拖动片段调时序，点片段在检查器里调参数。塔台屏怎么变，在检查器的「屏幕变化」里勾字段；塔台视图只做预览与配色。</div></div></div>' +
          '<div class="help-step"><span class="help-num">5</span><div><div class="help-step-title">问题面板与试玩</div><div class="help-step-text">左栏下方常驻问题面板，点一条问题会选中节点并滚到对应字段。试玩走一遍分支，顶部状态条显示当前节点、屏幕阶段与起始状态来源，右下角是事件日志。</div></div></div>' +
        '</div>' +
        '<div class="preset-section-title" style="margin-top:16px">快捷键</div>' +
        '<div class="kbd-list">' +
          '<div class="kbd-row"><span>撤销 / 重做</span><span><span class="kbd">Ctrl</span> + <span class="kbd">Z</span> / <span class="kbd">Ctrl</span> + <span class="kbd">Y</span></span></div>' +
          '<div class="kbd-row"><span>导出 JSON</span><span><span class="kbd">Ctrl</span> + <span class="kbd">S</span></span></div>' +
          '<div class="kbd-row"><span>删除选中节点</span><span><span class="kbd">Delete</span></span></div>' +
          '<div class="kbd-row"><span>取消连线 / 关闭</span><span><span class="kbd">Esc</span></span></div>' +
          '<div class="kbd-row"><span>节点试玩</span><span>双击节点</span></div>' +
        '</div>' +
        '<div class="hint-text" style="margin-top:16px">双击「启动编辑器.bat」打开编辑器，语音合成依赖其中的本地服务。</div>',
      foot: '<button class="btn btn-primary" data-close>知道了</button>'
    });
  }

  window.IRIS_UI = {
    toast: toast,
    modal: modal,
    confirm: confirm,
    pickPreset: pickPreset,
    renderProblems: renderProblems,
    showHelp: showHelp
  };
})();
