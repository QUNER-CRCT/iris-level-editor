/* 动画时间轴：轨道 + 片段，支持拖动开始时间与右边缘改时长 */
(function () {
  var M = window.IRIS_MODEL;
  var PPS = 84;
  var store = null;
  var pane = null;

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
      pane.innerHTML = '<div class="tl-empty">' + window.IRIS_ICON('film', 18) + '<span>选择一个节点，查看入场动画时间轴</span></div>';
      return;
    }

    var segments = (node.enter || []).slice().sort(function (a, b) { return a.start - b.start; });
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
        return '<div class="tl-block' + (selected ? ' is-selected' : '') + (p && (p.kind === 'scene' || p.kind === 'full') ? ' is-scene' : '') + '" data-seg="' + s.id + '" style="left:' + (s.start * PPS) + 'px;width:' + w + 'px" title="' + window.IRIS_ESCAPE((p ? p.label : s.preset) + ' · ' + s.start.toFixed(1) + '–' + (s.start + s.duration).toFixed(1) + 's') + '">' +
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
        '<span class="tl-title">动画时间轴</span>' +
        '<span class="tl-context">' + window.IRIS_ESCAPE(node.title || node.id) + '</span>' +
        '<span class="tl-total">总时长 ' + maxEnd.toFixed(1) + 's</span>' +
        '<button class="btn btn-sm" data-add>' + window.IRIS_ICON('plus', 12) + ' 添加</button>' +
        '<button class="btn btn-sm" data-preview>' + window.IRIS_ICON('play', 12) + ' 试玩此节点</button>' +
      '</div>' +
      '<div class="tl-body">' +
        '<div class="tl-labels">' + labels + '</div>' +
        '<div class="tl-scroll"><div class="tl-canvas" style="width:' + width + 'px">' +
          '<div class="tl-ruler">' + ticks + '</div>' + tracks +
        '</div></div>' +
      '</div>';

    bind(node);
  }

  function bind(node) {
    pane.querySelector('[data-add]').addEventListener('click', function () {
      window.IRIS_UI.pickPreset({ title: '添加入场动画' }).then(function (presetId) {
        if (presetId) store.addSegment(node.id, presetId);
      });
    });
    pane.querySelector('[data-preview]').addEventListener('click', function () {
      window.IRIS_PREVIEW.open(node.id);
    });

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
