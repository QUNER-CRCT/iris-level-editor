/* 轻量 UI 层：提示、弹窗、确认、预设选择、校验清单 */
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

  function showValidation(issues, onLocate) {
    var errors = issues.errors || [];
    var warnings = issues.warnings || [];
    if (!errors.length && !warnings.length) {
      toast('校验通过，没有发现问题。', 'ok');
      return;
    }
    var body = '<div class="issue-list">';
    if (errors.length) {
      body += '<div class="issue-group-title">错误 · ' + errors.length + '</div>';
      errors.forEach(function (it, i) {
        body += issueRow(it, i, 'error');
      });
    }
    if (warnings.length) {
      body += '<div class="issue-group-title">提醒 · ' + warnings.length + '</div>';
      warnings.forEach(function (it, i) {
        body += issueRow(it, i, 'warn');
      });
    }
    body += '</div>';

    var m = modal({
      title: '载入校验',
      body: body,
      foot: '<button class="btn" data-close>关闭</button>',
      onMount: function (root) {
        root.querySelectorAll('[data-locate]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var nodeId = btn.getAttribute('data-node');
            var optionId = btn.getAttribute('data-option');
            if (nodeId) onLocate(nodeId, optionId);
            root.querySelector('[data-close]').click();
          });
        });
      }
    });
    return m;
  }

  function issueRow(it, index, level) {
    return '<button class="issue-row" data-locate data-node="' + (it.nodeId || '') + '" data-option="' + (it.optionId || '') + '">' +
      '<span class="issue-dot is-' + level + '"></span>' +
      '<span class="issue-main">' +
        '<span class="issue-msg">' + window.IRIS_ESCAPE(it.msg) + '</span>' +
        (it.nodeId ? '<span class="issue-loc">' + window.IRIS_ESCAPE(it.nodeId) + (it.optionId ? ' · ' + window.IRIS_ESCAPE(it.optionId) : '') + '</span>' : '') +
      '</span>' +
      '<span class="issue-go">定位</span>' +
    '</button>';
  }

  function showHelp() {
    return modal({
      title: '怎么用',
      wide: true,
      body:
        '<div class="help-list">' +
          '<div class="help-step"><span class="help-num">1</span><div><div class="help-step-title">编排流程</div><div class="help-step-text">在画布上添加对话与结局节点，拖动节点调整位置。节点右侧的小圆点是连线口：点一下，再点目标节点就建立跳转；所有跳转都在画布上连线完成。</div></div></div>' +
          '<div class="help-step"><span class="help-num">2</span><div><div class="help-step-title">选择回话方式</div><div class="help-step-text">每个对话节点二选一：选项制——玩家点按钮回答，每条选项一个连线口；语音识别制——玩家口述回答，节点上只有「匹配成功」与「未匹配」两条连线。</div></div></div>' +
          '<div class="help-step"><span class="help-num">3</span><div><div class="help-step-title">写语音回答</div><div class="help-step-text">语音节点填写理想语句和必要关键词。识别文本与理想语句整句比对，且关键词必须全部出现，两个条件同时满足才算匹配成功。讯飞密钥在顶栏麦克风按钮里填。</div></div></div>' +
          '<div class="help-step"><span class="help-num">4</span><div><div class="help-step-title">配音与动画</div><div class="help-step-text">语音合成走豆包，音色在顶栏扬声器按钮里配置并可试听。底部时间轴调节入场动画，右上角「试玩」走一遍分支。</div></div></div>' +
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
    showValidation: showValidation,
    showHelp: showHelp
  };
})();
