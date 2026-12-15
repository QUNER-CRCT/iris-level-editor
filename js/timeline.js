/* 入场动画时间轴：本节点 / 全关卡 两种视角
   本节点：可拖动片段开始时间与右边缘改时长；全关卡：只看所有节点的动画分布。 */
(function () {
  var M = window.IRIS_MODEL;
  var PPS = 84;
  var PPS_OVERVIEW = 46;
  var store = null;
  var pane = null;
  var mode = 'node'; // node | mission

  function init(s) {
    store = s;
    pane = document.getElementById('timelinePane');
    store.on('mission', function (p) {
      var source = p && p.source;
      if (source === 'timeline') return;
      if (source === 'view' || source === 'layout' || source === 'drag' || source === 'tower' || source === 'ground') {
        if (source === 'drag') render();
        return;
      }
      render();
    });
    store.on('selection', render);
    render();
  }

  function render() {
    if (!pane) return;
    var sel = store.getSelected();
    var node = sel.node;

    if (!node) {
      // 没有选中节点时不占一屏：收成一条提示
      pane.classList.add('is-compact');
      pane.innerHTML =
        '<div class="tl-head">' +
          '<span class="tl-title">入场动画时间轴</span>' +
          '<span class="tl-hint">' + window.IRIS_ICON('film', 13) + ' 选中一个节点后显示它的入场动画</span>' +
          modeSwitchHTML(false) +
        '</div>';
      bindMode();
      return;
    }

    pane.classList.remove('is-compact');
    var segments = (node.enter || []).slice().sort(function (a, b) { return a.start - b.start; });

    if (mode === 'mission') {
      renderOverview(node);
      return;
    }

    if (!segments.length) {
      pane.classList.add('is-compact');
      pane.innerHTML =
        '<div class="tl-head">' +
          '<span class="tl-title">入场动画时间轴</span>' +
          '<span class="tl-context">' + window.IRIS_ESCAPE(node.title || '未命名节点') + '</span>' +
          '<span class="tl-hint">这个节点还没有入场动画</span>' +
          '<button class="btn btn-sm" data-add>' + window.IRIS_ICON('plus', 12) + ' 添加</button>' +
          modeSwitchHTML(true) +
        '</div>';
      bindMode();
      bindHead(node);
      return;
    }

    var maxEnd = segments.reduce(function (m, s) { return Math.max(m, s.start + s.duration); }, 0);
    var total = Math.max(8, Math.ceil((maxEnd + 2) * 2) / 2);
    var width = Math.round(total * PPS);

    var ticks = '';
    for (var t = 0; t <= total + 0.001; t += 0.5) {
      var left = Math.round(t * PPS);
      var major = Math.abs(t - Math.round(t)) < 0.001;
      ticks += '<span class="tl-tick' + (major ? ' is-major' : '') + '" style="left:' + left + 'px"></span>';
      if (major) ticks += '<span class="tl-tick-label" style="left:' + left + 'px">' + t + 's</span>';
    }

    var tracks = window.IRIS_TRACKS.map(function (track) {
      var blocks = segments.filter(function (s) {
        var p = window.IRIS_PRESETS[s.preset];
        var kind = p ? p.kind : 'ui';
        if (track.key === 'scene') return kind === 'scene' || kind === 'full';
        return kind === track.key;
      }).map(function (s) {
        var p = window.IRIS_PRESETS[s.preset];
        var selected = store.selection.segmentId === s.id;
        var w = Math.max(30, s.duration * PPS);
        return '<div class="tl-block' + (selected ? ' is-selected' : '') + (p && (p.kind === 'scene' || p.kind === 'full') ? ' is-scene' : '') + '" data-seg="' + window.IRIS_ESCAPE(s.id) + '" style="left:' + (s.start * PPS) + 'px;width:' + w + 'px" title="' + window.IRIS_ESCAPE((p ? p.label : s.preset) + ' · ' + s.start.toFixed(1) + '–' + (s.start + s.duration).toFixed(1) + 's') + '">' +
          '<span class="tl-block-label">' + window.IRIS_ESCAPE(p ? p.short : s.preset) + '</span>' +
          '<span class="tl-resize" data-resize></span>' +
        '</div>';
      }).join('');
      return '<div class="tl-track' + (track.key === 'scene' ? ' is-scene' : '') + '" data-track="' + track.key + '">' + blocks + '</div>';
    }).join('');

    var labels = window.IRIS_TRACKS.map(function (track) {
      return '<div class="tl-label' + (track.key === 'scene' ? ' is-scene' : '') + '">' + track.label + '</div>';
    }).join('');

    pane.innerHTML =
      '<div class="tl-head">' +
        '<span class="tl-title">入场动画时间轴</span>' +
        '<span class="tl-context">' + window.IRIS_ESCAPE(node.title || '未命名节点') + '</span>' +
        '<span class="tl-total">总时长 ' + maxEnd.toFixed(1) + 's</span>' +
        '<button class="btn btn-sm" data-add>' + window.IRIS_ICON('plus', 12) + ' 添加</button>' +
        '<button class="btn btn-sm" data-preview>' + window.IRIS_ICON('play', 12) + ' 试玩此节点</button>' +
        modeSwitchHTML(true) +
      '</div>' +
      '<div class="tl-body">' +
        '<div class="tl-labels">' + labels + '</div>' +
        '<div class="tl-scroll"><div class="tl-canvas" style="width:' + width + 'px">' +
          '<div class="tl-ruler">' + ticks + '</div>' + tracks +
        '</div></div>' +
      '</div>';

    bindMode();
    bindHead(node);
    bindBlocks(node);
  }

  /* 全关卡：每个节点一行，横轴同样从节点进入时刻起算 */
  function renderOverview(currentNode) {
    var m = store.mission;
    var order = M.breadthOrder(m);
    var total = 8;
    order.forEach(function (it) {
      (it.node.enter || []).forEach(function (s) { total = Math.max(total, s.start + s.duration); });
    });
    total = Math.ceil((total + 1) * 2) / 2;
    var width = Math.round(total * PPS_OVERVIEW);

    var ticks = '';
    for (var t = 0; t <= total + 0.001; t += 1) {
      var left = Math.round(t * PPS_OVERVIEW);
      ticks += '<span class="tl-tick is-major" style="left:' + left + 'px"></span>' +
        '<span class="tl-tick-label" style="left:' + left + 'px">' + t + 's</span>';
    }

    var rows = order.map(function (it) {
      var n = it.node;
      var active = store.selection.nodeId === n.id;
      var segs = (n.enter || []).slice().sort(function (a, b) { return a.start - b.start; });
      var blocks = segs.map(function (s) {
        var p = window.IRIS_PRESETS[s.preset];
        var selected = store.selection.segmentId === s.id && store.selection.nodeId === n.id;
        return '<div class="tl-block tl-block-sm' + (selected ? ' is-selected' : '') + (p && (p.kind === 'scene' || p.kind === 'full') ? ' is-scene' : '') + '" data-seg="' + window.IRIS_ESCAPE(s.id) + '" data-node="' + window.IRIS_ESCAPE(n.id) + '" style="left:' + (s.start * PPS_OVERVIEW) + 'px;width:' + Math.max(18, s.duration * PPS_OVERVIEW) + 'px" title="' + window.IRIS_ESCAPE((n.title || '未命名节点') + ' · ' + (p ? p.label : s.preset) + ' · ' + s.start.toFixed(1) + '–' + (s.start + s.duration).toFixed(1) + 's') + '">' +
          '<span class="tl-block-label">' + window.IRIS_ESCAPE(p ? p.short : s.preset) + '</span>' +
        '</div>';
      }).join('');
      return '<div class="tl-row' + (active ? ' is-active' : '') + '">' +
        '<button class="tl-row-label" data-row-node="' + window.IRIS_ESCAPE(n.id) + '" title="' + window.IRIS_ESCAPE(n.title || '未命名节点') + '">' +
          window.IRIS_ESCAPE(n.title || '未命名节点') +
        '</button>' +
        '<div class="tl-row-track' + (segs.length ? '' : ' is-empty') + '">' + (blocks || '<span class="tl-row-empty">无入场动画</span>') + '</div>' +
      '</div>';
    }).join('');

    pane.innerHTML =
      '<div class="tl-head">' +
        '<span class="tl-title">入场动画时间轴</span>' +
        '<span class="tl-context">全关卡 · ' + order.length + ' 个节点</span>' +
        '<span class="tl-total">最长 ' + total.toFixed(1) + 's</span>' +
        '<span class="tl-hint">概览只读，拖动请切回本节点</span>' +
        modeSwitchHTML(true) +
      '</div>' +
      '<div class="tl-body tl-body-overview">' +
        '<div class="tl-rows">' +
          '<div class="tl-row tl-row-ruler"><span class="tl-row-label"></span><div class="tl-row-track">' + ticks + '</div></div>' +
          rows +
        '</div>' +
      '</div>';

    bindMode();
    pane.querySelectorAll('[data-row-node]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        store.selectNode(btn.getAttribute('data-row-node'));
        mode = 'node';
        render();
      });
    });
    pane.querySelectorAll('.tl-block').forEach(function (block) {
      block.addEventListener('click', function (e) {
        e.stopPropagation();
        store.selectSegment(block.getAttribute('data-node'), block.getAttribute('data-seg'));
      });
    });
    if (currentNode) pane.classList.remove('is-compact');
  }

  function modeSwitchHTML(enabled) {
    return '<div class="segmented tl-mode' + (enabled ? '' : ' is-disabled') + '">' +
      '<button data-tl-mode="node" class="' + (mode === 'node' ? 'is-on' : '') + '"' + (enabled ? '' : ' disabled') + '>本节点</button>' +
      '<button data-tl-mode="mission" class="' + (mode === 'mission' ? 'is-on' : '') + '"' + (enabled ? '' : ' disabled') + '>全关卡</button>' +
    '</div>';
  }

  function bindMode() {
    pane.querySelectorAll('[data-tl-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        var next = btn.getAttribute('data-tl-mode');
        if (next === mode) return;
        mode = next;
        render();
      });
    });
  }

  function bindHead(node) {
    var add = pane.querySelector('[data-add]');
    if (add) add.addEventListener('click', function () {
      window.IRIS_UI.pickPreset({ title: '添加入场动画' }).then(function (presetId) {
        if (presetId) store.addSegment(node.id, presetId);
      });
    });
    var preview = pane.querySelector('[data-preview]');
    if (preview) preview.addEventListener('click', function () {
      window.IRIS_PREVIEW.open(node.id);
    });
  }

  function bindBlocks(node) {
    pane.querySelectorAll('.tl-block').forEach(function (block) {
      var segId = block.getAttribute('data-seg');
      block.addEventListener('click', function (e) {
        if (e.target.closest('[data-resize]')) return;
        if (block.getAttribute('data-dragged') === '1') {
          block.removeAttribute('data-dragged');
          return;
        }
        store.selectSegment(node.id, segId);
      });
      block.addEventListener('dblclick', function (e) {
        if (e.target.closest('[data-resize]')) return;
        window.IRIS_PREVIEW.open(node.id);
      });
      block.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        startDrag(e, block, node, segId, !!e.target.closest('[data-resize]'));
      });
    });
  }

  function startDrag(e, block, node, segId, resizing) {
    var seg = (node.enter || []).find(function (s) { return s.id === segId; });
    if (!seg) return;
    var before = M.clone(store.mission);
    var startX = e.clientX;
    var origStart = seg.start;
    var origDuration = seg.duration;
    var moved = false;

    block.classList.add('is-dragging');

    function onMove(ev) {
      var dx = (ev.clientX - startX) / PPS;
      if (Math.abs(ev.clientX - startX) > 2) moved = true;
      if (!moved) return;
      var ns = origStart;
      var nd = origDuration;
      if (resizing) {
        nd = Math.max(0.1, Math.round((origDuration + dx) * 20) / 20);
      } else {
        ns = Math.max(0, Math.round((origStart + dx) * 20) / 20);
      }
      block.style.left = (ns * PPS) + 'px';
      if (resizing) block.style.width = Math.max(30, nd * PPS) + 'px';
      block.setAttribute('data-dragged', '1');
      store.update(function (m) {
        var nn = M.getNode(m, node.id);
        var ss = (nn && nn.enter || []).find(function (x) { return x.id === segId; });
        if (ss) {
          ss.start = ns;
          ss.duration = nd;
        }
      }, { history: false, source: 'timeline' });
    }

    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      block.classList.remove('is-dragging');
      if (moved) {
        store.commitSnapshot(before);
        store.selectSegment(node.id, segId);
      }
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  window.IRIS_TIMELINE = { init: init, render: render };
})();
