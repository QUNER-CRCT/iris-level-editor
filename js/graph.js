/* 流程画布：节点渲染、拖拽、连线、缩放平移 */
(function () {
  var M = window.IRIS_MODEL;
  var store = null;
  var viewport, world, nodeLayer, edgeLayer, edgeGroup, emptyEl;
  var drag = null;
  var pan = null;

  function init(s) {
    store = s;
    viewport = document.getElementById('graphViewport');
    world = document.getElementById('graphWorld');
    nodeLayer = document.getElementById('nodeLayer');
    edgeLayer = document.getElementById('edgeLayer');
    emptyEl = document.getElementById('graphEmpty');

    edgeGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    edgeGroup.setAttribute('id', 'edgeGroup');
    edgeLayer.appendChild(edgeGroup);

    store.on('mission', function (payload) {
      if (payload && (payload.source === 'view' || payload.source === 'tower' || payload.source === 'ground')) return;
      render();
    });
    store.on('selection', updateSelection);
    store.on('view', applyView);
    store.on('connect', updateConnect);
    store.on('graph-focus', focusNode);

    bindViewport();
    bindNodes();
    render();
    applyView(store.view);
  }

  function render() {
    var m = store.mission;
    if (!m) return;
    nodeLayer.innerHTML = m.nodes.map(nodeHTML).join('');
    emptyEl.hidden = m.nodes.length > 0;
    applyView(store.view);
    updateSelection();
    requestAnimationFrame(function () { drawEdges(); });
  }

  function nodeHTML(n) {
    var isEnd = n.type === 'end';
    var isVoice = M.isVoiceNode(n);
    var sel = store.selection.nodeId === n.id;
    var isStart = store.mission.start === n.id;
    var cls = 'node-card' + (isEnd ? ' is-end' : '') + (isEnd ? (n.result === 'fail' ? ' is-fail' : ' is-pass') : '') + (sel ? ' is-selected' : '') + (isStart ? ' is-start' : '') + (isVoice ? ' is-voice-node' : '');
    var h = M.nodeHeight(n);
    var title = window.IRIS_ESCAPE(n.title || '未命名节点');
    var body = String(n.body || '').trim();
    var kindText = isEnd ? '结局' : (isVoice ? '语音' : '对话');
    var startMark = isStart ? '<span class="node-start-inline">开始</span>' : '';
    var resultBadge = isEnd ? '<span class="node-result ' + (n.result === 'fail' ? 'fail' : 'pass') + '">' + (n.result === 'fail' ? '失败' : '通过') + '</span>' : '';

    var optionsHTML = '';
    if (!isEnd) {
      optionsHTML = '<div class="node-options">' + (isVoice ? branchRows(n) : optionRows(n)) + '</div>';
    }

    return '<div class="' + cls + '" data-node="' + window.IRIS_ESCAPE(n.id) + '" style="left:' + n.x + 'px;top:' + n.y + 'px;height:' + h + 'px">' +
      '<div class="node-head" data-drag>' +
        '<span class="node-kind">' + kindText + '</span>' +
        '<span class="node-title">' + title + '</span>' +
        startMark +
        resultBadge +
      '</div>' +
      '<div class="node-body' + (body ? '' : ' is-empty') + '">' + (body ? window.IRIS_ESCAPE(body.replace(/\n+/g, ' ')) : '还没有正文') + '</div>' +
      optionsHTML +
    '</div>';
  }

  function optionRows(n) {
    return (n.options || []).map(function (o, i) {
      var target = M.getGotoTarget(o);
      var missing = !target || !M.getNode(store.mission, target);
      var active = store.selection.nodeId === n.id && store.selection.optionId === o.id;
      return '<div class="node-option' + (active ? ' is-active' : '') + '" data-option="' + window.IRIS_ESCAPE(o.id) + '" title="' + window.IRIS_ESCAPE(o.label) + '">' +
        '<span class="node-option-letter">' + M.letter(i) + '</span>' +
        '<span class="node-option-label">' + window.IRIS_ESCAPE(o.label || '未命名选项') + '</span>' +
        (missing ? '<span class="node-option-missing" title="未连接"></span>' : '') +
        '<span class="node-port" data-port="' + window.IRIS_ESCAPE(o.id) + '" title="拖动连线"></span>' +
        '</div>';
    }).join('');
  }

  function branchRows(n) {
    var defs = [
      { key: 'ok', label: '匹配成功', icon: 'check' },
      { key: 'miss', label: '未匹配', icon: 'alert' }
    ];
    return defs.map(function (d) {
      var target = M.getVoiceTarget(n, d.key);
      var missing = !target || !M.getNode(store.mission, target);
      var armed = store.connect && store.connect.nodeId === n.id && store.connect.optionId === 'voice:' + d.key;
      return '<div class="node-option node-branch' + (d.key === 'ok' ? ' is-ok' : '') + (armed ? ' is-active' : '') + '" data-branch="' + d.key + '">' +
        '<span class="node-option-letter">' + window.IRIS_ICON(d.icon, 11) + '</span>' +
        '<span class="node-option-label">' + d.label + '</span>' +
        (missing ? '<span class="node-option-missing" title="未连接"></span>' : '') +
        '<span class="node-port" data-port="voice:' + d.key + '" title="拖动连线"></span>' +
        '</div>';
    }).join('');
  }

  function drawEdges(override) {
    var m = store.mission;
    if (!m) return;
    var svg = '';
    m.nodes.forEach(function (n) {
      if (n.type === 'end') return;
      var nx = override && override[n.id] ? override[n.id].x : n.x;
      var ny = override && override[n.id] ? override[n.id].y : n.y;
      var push = function (rowIndex, targetId, active, key) {
        var target = M.getNode(m, targetId);
        if (!target) return;
        var sx = nx + M.NODE_W;
        var sy = ny + M.NODE_BORDER / 2 + M.NODE_HEAD + M.NODE_BODY + rowIndex * M.OPTION_H + M.OPTION_H / 2;
        var tx = target.x;
        var ty = target.y + M.nodeHeight(target) / 2;
        var dx = Math.abs(tx - sx);
        var c = Math.max(44, Math.min(180, dx * 0.5));
        var d = 'M' + sx + ' ' + sy + ' C' + (sx + c) + ' ' + sy + ', ' + (tx - c) + ' ' + ty + ', ' + tx + ' ' + ty;
        svg += '<path class="edge-hit" data-node="' + window.IRIS_ESCAPE(n.id) + '" data-option="' + window.IRIS_ESCAPE(key) + '" d="' + d + '"></path>' +
          '<path class="edge' + (active ? ' is-active' : '') + '" d="' + d + '" marker-end="url(#' + (active ? 'arrow-active' : 'arrow-neutral') + ')"></path>';
      };

      if (M.isVoiceNode(n)) {
        ['ok', 'miss'].forEach(function (key, i) {
          push(i, M.getVoiceTarget(n, key), store.connect && store.connect.nodeId === n.id && store.connect.optionId === 'voice:' + key, 'voice:' + key);
        });
        return;
      }
      (n.options || []).forEach(function (o, i) {
        push(i, M.getGotoTarget(o), store.selection.nodeId === n.id && store.selection.optionId === o.id, o.id);
      });
    });
    edgeGroup.innerHTML = svg;
  }

  function applyView(v) {
    if (!world) return;
    world.style.transform = 'translate(' + v.x + 'px,' + v.y + 'px) scale(' + v.scale + ')';
    var label = document.getElementById('btnZoomReset');
    if (label) label.textContent = Math.round(v.scale * 100) + '%';
  }

  function updateSelection() {
    var sel = store.selection;
    nodeLayer.querySelectorAll('.node-card').forEach(function (el) {
      el.classList.toggle('is-selected', el.getAttribute('data-node') === sel.nodeId);
    });
    nodeLayer.querySelectorAll('.node-option').forEach(function (el) {
      var opt = el.getAttribute('data-option');
      var nodeEl = el.closest('.node-card');
      el.classList.toggle('is-active', !!sel.optionId && opt === sel.optionId && nodeEl && nodeEl.getAttribute('data-node') === sel.nodeId);
    });
    drawEdges();
  }

  function updateConnect(connect) {
    if (!viewport) return;
    viewport.classList.toggle('is-connecting', !!connect);
    nodeLayer.querySelectorAll('.node-port').forEach(function (el) {
      el.classList.remove('is-armed');
    });
    nodeLayer.querySelectorAll('.node-card').forEach(function (el) {
      el.classList.toggle('is-connect-target', !!connect && el.getAttribute('data-node') !== connect.nodeId);
    });
    nodeLayer.querySelectorAll('.node-option.node-branch').forEach(function (el) {
      var card = el.closest('.node-card');
      var key = el.getAttribute('data-branch');
      el.classList.toggle('is-active', !!connect && card && card.getAttribute('data-node') === connect.nodeId && connect.optionId === 'voice:' + key);
    });
    if (connect) {
      // 不用拼接选择器：id 来自 mission.json，拼进 CSS 选择器会破坏匹配
      nodeLayer.querySelectorAll('.node-card .node-port').forEach(function (el) {
        var card = el.closest('.node-card');
        if (!card || card.getAttribute('data-node') !== connect.nodeId) return;
        if (el.getAttribute('data-port') === connect.optionId) el.classList.add('is-armed');
      });
    }
  }

  function focusNode(nodeId) {
    if (!nodeId) return;
    var n = M.getNode(store.mission, nodeId);
    if (!n) return;
    var rect = viewport.getBoundingClientRect();
    var sx = store.view.x + (n.x + M.NODE_W / 2) * store.view.scale;
    var sy = store.view.y + (n.y + M.nodeHeight(n) / 2) * store.view.scale;
    if (sx < 50 || sx > rect.width - 50 || sy < 50 || sy > rect.height - 50) {
      var scale = store.view.scale;
      store.setView({
        x: rect.width / 2 - (n.x + M.NODE_W / 2) * scale,
        y: rect.height / 2 - (n.y + M.nodeHeight(n) / 2) * scale,
        scale: scale
      });
    }
  }

  function bindNodes() {
    nodeLayer.addEventListener('pointerdown', function (e) {
      var head = e.target.closest('.node-head');
      if (!head) return;
      var card = head.closest('.node-card');
      if (!card) return;
      var id = card.getAttribute('data-node');
      var n = M.getNode(store.mission, id);
      if (!n) return;
      store.selectNode(id);
      startNodeDrag(e, card, n);
    });

    nodeLayer.addEventListener('click', function (e) {
      if (drag && drag.moved) return;
      var port = e.target.closest('.node-port');
      var card = e.target.closest('.node-card');
      if (!card) return;
      var nodeId = card.getAttribute('data-node');
      var node = M.getNode(store.mission, nodeId);
      if (!node) return;

      if (port) {
        e.stopPropagation();
        var optionId = port.getAttribute('data-port');
        if (store.connect && store.connect.nodeId === nodeId && store.connect.optionId === optionId) {
          store.setConnect(null);
        } else {
          store.setConnect(nodeId, optionId);
          window.IRIS_UI.toast('点击目标节点完成连线，Esc 取消');
        }
        return;
      }

      if (store.connect) {
        var src = store.connect;
        if (src.nodeId === nodeId) {
          store.setConnect(null);
          return;
        }
        store.update(function (m) {
          var sn = M.getNode(m, src.nodeId);
          if (!sn) return;
          if (src.optionId.indexOf('voice:') === 0) {
            M.setVoiceTarget(sn, src.optionId.slice(6), nodeId);
            return;
          }
          var so = M.getOption(sn, src.optionId);
          if (so) M.setGoto(so, nodeId);
        }, { source: 'graph' });
        store.setConnect(null);
        if (src.optionId.indexOf('voice:') !== 0) store.selectOption(src.nodeId, src.optionId);
        else store.selectNode(src.nodeId);
        window.IRIS_UI.toast('已连接到「' + (node.title || node.id) + '」', 'ok');
        return;
      }

      var optionEl = e.target.closest('.node-option');
      if (optionEl) {
        var branch = optionEl.getAttribute('data-branch');
        if (branch) store.selectNode(nodeId);
        else store.selectOption(nodeId, optionEl.getAttribute('data-option'));
      } else {
        store.selectNode(nodeId);
      }
    });

    nodeLayer.addEventListener('dblclick', function (e) {
      var card = e.target.closest('.node-card');
      if (!card) return;
      if (e.target.closest('.node-port')) return;
      var id = card.getAttribute('data-node');
      if (window.IRIS_PREVIEW) window.IRIS_PREVIEW.open(id);
    });
  }

  function startNodeDrag(e, card, n) {
    if (e.button !== 0) return;
    e.preventDefault();
    var startX = e.clientX;
    var startY = e.clientY;
    var ox = n.x;
    var oy = n.y;
    var scale = store.view.scale;
    var moved = false;
    var override = {};
    drag = { moved: false };

    card.classList.add('is-dragging');

    function onMove(ev) {
      var dx = (ev.clientX - startX) / scale;
      var dy = (ev.clientY - startY) / scale;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) moved = true;
      if (!moved) return;
      drag.moved = true;
      n.x = Math.round(ox + dx);
      n.y = Math.round(oy + dy);
      card.style.left = n.x + 'px';
      card.style.top = n.y + 'px';
      override[n.id] = { x: n.x, y: n.y };
      drawEdges(override);
    }

    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      card.classList.remove('is-dragging');
      if (moved) {
        var finalX = n.x;
        var finalY = n.y;
        n.x = ox;
        n.y = oy;
        store.update(function (m) {
          var target = M.getNode(m, n.id);
          if (target) { target.x = finalX; target.y = finalY; }
        }, { source: 'graph' });
      }
      setTimeout(function () { drag = null; }, 0);
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function bindViewport() {
    viewport.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      if (e.target.closest('.node-card') || e.target.closest('.edge-hit')) return;
      if (store.connect) {
        store.setConnect(null);
      }
      pan = {
        startX: e.clientX,
        startY: e.clientY,
        ox: store.view.x,
        oy: store.view.y
      };
      viewport.classList.add('is-panning');
      viewport.setPointerCapture && viewport.setPointerCapture(e.pointerId);
    });

    viewport.addEventListener('pointermove', function (e) {
      if (!pan) return;
      store.setView({
        x: pan.ox + (e.clientX - pan.startX),
        y: pan.oy + (e.clientY - pan.startY),
        scale: store.view.scale
      }, true);
      applyView(store.view);
    });

    viewport.addEventListener('pointerup', function () {
      if (!pan) return;
      pan = null;
      viewport.classList.remove('is-panning');
      store.emit('view', store.view);
    });

    viewport.addEventListener('wheel', function (e) {
      e.preventDefault();
      var rect = viewport.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        var px = e.clientX - rect.left;
        var py = e.clientY - rect.top;
        var wx = (px - store.view.x) / store.view.scale;
        var wy = (py - store.view.y) / store.view.scale;
        var next = Math.max(0.35, Math.min(1.8, store.view.scale * (e.deltaY > 0 ? 0.9 : 1.1)));
        store.setView({
          x: px - wx * next,
          y: py - wy * next,
          scale: next
        });
      } else {
        store.setView({
          x: store.view.x - e.deltaX,
          y: store.view.y - e.deltaY,
          scale: store.view.scale
        });
      }
    }, { passive: false });

    edgeGroup.addEventListener('click', function (e) {
      var hit = e.target.closest('.edge-hit');
      if (!hit) return;
      store.selectOption(hit.getAttribute('data-node'), hit.getAttribute('data-option'));
    });
  }

  function zoomBy(factor) {
    var rect = viewport.getBoundingClientRect();
    var px = rect.width / 2;
    var py = rect.height / 2;
    var wx = (px - store.view.x) / store.view.scale;
    var wy = (py - store.view.y) / store.view.scale;
    var next = Math.max(0.35, Math.min(1.8, store.view.scale * factor));
    store.setView({
      x: px - wx * next,
      y: py - wy * next,
      scale: next
    });
  }

  function fit() {
    var m = store.mission;
    if (!m || !m.nodes.length) return;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    m.nodes.forEach(function (n) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + M.NODE_W);
      maxY = Math.max(maxY, n.y + M.nodeHeight(n));
    });
    var rect = viewport.getBoundingClientRect();
    if (rect.width < 80 || rect.height < 80) return;
    var pad = 40;
    var w = Math.max(1, maxX - minX);
    var h = Math.max(1, maxY - minY);
    // 下限与 store.setView 的缩放范围一致：整张流程图必须能缩进画布，而不是卡在 85%
    var scale = Math.min(1.15, Math.min((rect.width - pad * 2) / w, (rect.height - pad * 2) / h));
    scale = Math.max(0.35, Math.round(scale * 100) / 100);
    store.setView({
      x: (rect.width - w * scale) / 2 - minX * scale,
      y: (rect.height - h * scale) / 2 - minY * scale,
      scale: scale
    });
  }

  function addNodeAtCenter(type) {
    var rect = viewport.getBoundingClientRect();
    var wx = (rect.width / 2 - store.view.x) / store.view.scale - M.NODE_W / 2;
    var wy = (rect.height / 2 - store.view.y) / store.view.scale - 70;
    var offset = (store.mission.nodes.length % 4) * 18;
    store.addNode(type, Math.round(wx + offset), Math.round(wy + offset));
  }

  window.IRIS_GRAPH = {
    init: init,
    fit: fit,
    zoomBy: zoomBy,
    addNodeAtCenter: addNodeAtCenter,
    cancelConnect: function () { store.setConnect(null); }
  };
})();
