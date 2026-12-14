/* 应用入口：装配各模块、顶栏动作、导入导出与快捷键 */
(function () {
  var M = window.IRIS_MODEL;
  var store = null;
  var el = {};
  var saveErrorShown = false;

  document.addEventListener('DOMContentLoaded', function () {
    el.missionTitle = document.getElementById('missionTitle');
    el.saveStatus = document.getElementById('saveStatus');
    el.outline = document.getElementById('outline');
    el.statNodes = document.getElementById('statNodes');
    el.statOptions = document.getElementById('statOptions');
    el.issueCount = document.getElementById('issueCount');
    el.btnUndo = document.getElementById('btnUndo');
    el.btnRedo = document.getElementById('btnRedo');

    store = new window.IRIS_STORE();
    window.IRIS_APP = { store: store };

    // 模块先订阅，再载入数据
    window.IRIS_GRAPH.init(store);
    window.IRIS_INSPECTOR.init(store);
    window.IRIS_TIMELINE.init(store);
    window.IRIS_PREVIEW.init(store);
    window.IRIS_TOWER.init(store);
    window.IRIS_GROUND.init(store);

    var saved = store.loadSaved();
    var mission = saved ? saved.mission : M.sampleMission();
    store.init(mission, { silentSave: true });

    var useSavedView = saved && saved.view && Number(saved.view.scale) >= 0.95;
    if (useSavedView) {
      store.setView(saved.view);
    }
    if (saved && saved.selection && M.getNode(store.mission, saved.selection.nodeId)) {
      var sid = saved.selection;
      if (sid.segmentId) store.selectSegment(sid.nodeId, sid.segmentId);
      else if (sid.optionId) store.selectOption(sid.nodeId, sid.optionId);
      else store.selectNode(sid.nodeId);
    } else {
      store.selectNode(store.mission.start);
    }

    bindTopbar();
    bindShortcuts();
    bindViewSwitch();
    subscribe();

    el.btnUndo.innerHTML = window.IRIS_ICON('undo', 16);
    el.btnRedo.innerHTML = window.IRIS_ICON('redo', 16);
    window.IRIS_MOUNT_ICONS(document);

    renderOutline();
    renderStats();
    renderTopbar();
    renderValidationBadge();
    updateUndoRedo();

    store.saveNow();

    if (!useSavedView) {
      requestAnimationFrame(function () { window.IRIS_GRAPH.focusStart(); });
    }
  });

  function bindViewSwitch() {
    var workspace = document.querySelector('.workspace');
    var views = {
      flow: document.getElementById('flowView'),
      tower: document.getElementById('towerView'),
      ground: document.getElementById('groundView')
    };
    var note = document.getElementById('viewNote');
    document.querySelectorAll('#viewSwitch [data-view]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var view = btn.getAttribute('data-view');
        document.querySelectorAll('#viewSwitch [data-view]').forEach(function (b) {
          b.classList.toggle('is-on', b === btn);
        });
        workspace.classList.toggle('is-tower', view === 'tower');
        workspace.classList.toggle('is-ground', view === 'ground');
        Object.keys(views).forEach(function (key) {
          if (views[key]) views[key].hidden = key !== view;
        });
        if (note) {
          note.textContent = view === 'tower'
            ? '编辑 VR 塔台内的雷达屏与航班屏'
            : (view === 'ground' ? '编辑飞机接地后的滑跑与滑行路径' : '编排对话与分支');
        }
        if (view === 'tower') window.IRIS_TOWER.open();
        else if (view === 'ground') window.IRIS_GROUND.open();
        else window.IRIS_INSPECTOR.render();
      });
    });
  }

  function subscribe() {
    store.on('mission', function () {
      renderOutline();
      renderStats();
      renderTopbar();
      updateUndoRedo();
    });
    store.on('selection', function () {
      renderOutline();
    });
    store.on('validation', renderValidationBadge);
    store.on('saved', function (p) {
      if (!el.saveStatus) return;
      var t = new Date(p.at);
      el.saveStatus.classList.remove('is-dirty');
      el.saveStatus.textContent = '已保存 ' + pad(t.getHours()) + ':' + pad(t.getMinutes());
    });
    store.on('save-error', function () {
      if (saveErrorShown) return;
      saveErrorShown = true;
      window.IRIS_UI.toast('浏览器禁用了本地存储，请用“导出”备份。', 'error');
    });
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  function bindTopbar() {
    document.getElementById('btnUndo').addEventListener('click', function () {
      if (!store.undo()) window.IRIS_UI.toast('没有可撤销的操作');
    });
    document.getElementById('btnRedo').addEventListener('click', function () {
      if (!store.redo()) window.IRIS_UI.toast('没有可重做的操作');
    });
    document.getElementById('btnValidate').addEventListener('click', function () {
      window.IRIS_UI.showValidation(store.validation, locate);
    });
    document.getElementById('btnPreview').addEventListener('click', function () {
      window.IRIS_PREVIEW.open(store.mission.start);
    });
    document.getElementById('btnHelp').addEventListener('click', function () {
      window.IRIS_UI.showHelp();
    });
    document.getElementById('btnAsr').addEventListener('click', function () {
      window.IRIS_VOICE.openSettings();
    });
    document.getElementById('btnTts').addEventListener('click', function () {
      window.IRIS_TTS.openSettings();
    });

    document.getElementById('btnImport').addEventListener('click', function () {
      document.getElementById('fileInput').click();
    });
    document.getElementById('fileInput').addEventListener('change', importFile);

    document.getElementById('btnExport').addEventListener('click', exportJSON);

    document.getElementById('btnNewMission').addEventListener('click', function () {
      window.IRIS_UI.confirm({
        title: '新建关卡',
        text: '当前关卡会从编辑器中清空（已导出的 JSON 不受影响）。',
        okText: '新建',
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        store.replaceMission(M.blankMission());
        window.IRIS_GRAPH.fit();
        window.IRIS_UI.toast('已新建关卡', 'ok');
      });
    });

    document.getElementById('btnAutoLayout').addEventListener('click', function () {
      store.autoLayout();
      window.IRIS_GRAPH.fit();
      window.IRIS_UI.toast('已按流程深度重新排版', 'ok');
    });

    document.getElementById('btnAddDialog').addEventListener('click', function () {
      window.IRIS_GRAPH.addNodeAtCenter('dialog');
    });
    document.getElementById('btnAddEnd').addEventListener('click', function () {
      window.IRIS_GRAPH.addNodeAtCenter('end');
    });

    document.getElementById('btnZoomIn').addEventListener('click', function () { window.IRIS_GRAPH.zoomBy(1.15); });
    document.getElementById('btnZoomOut').addEventListener('click', function () { window.IRIS_GRAPH.zoomBy(0.87); });
    document.getElementById('btnZoomReset').addEventListener('click', function () {
      store.setView({ x: store.view.x, y: store.view.y, scale: 1 });
    });
    document.getElementById('btnFit').addEventListener('click', function () { window.IRIS_GRAPH.fit(); });

    el.missionTitle.addEventListener('input', function () {
      var v = el.missionTitle.value;
      store.update(function (m) { m.title = v; }, { coalesce: 'mission-title', source: 'inspector' });
    });
  }

  function bindShortcuts() {
    document.addEventListener('keydown', function (e) {
      if (document.querySelector('.modal-backdrop')) return;
      var tag = (e.target.tagName || '').toUpperCase();
      var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) store.redo(); else store.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        store.redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        exportJSON();
        return;
      }
      if (e.key === 'Escape') {
        if (store.connect) {
          store.setConnect(null);
          return;
        }
        if (!typing) store.clearSelection();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !typing) {
        if (document.querySelector('.preview')) return;
        var sel = store.getSelected();
        if (!sel.node) return;
        e.preventDefault();
        window.IRIS_UI.confirm({
          title: '删除节点',
          text: '删除「' + (sel.node.title || sel.node.id) + '」？指向它的选项连线会一并清除。',
          okText: '删除',
          danger: true
        }).then(function (ok) {
          if (ok) store.deleteNode(sel.node.id);
        });
      }
    });
  }

  function locate(nodeId, optionId) {
    if (optionId) store.selectOption(nodeId, optionId);
    else store.selectNode(nodeId);
  }

  function renderOutline() {
    if (!el.outline) return;
    var m = store.mission;
    if (!m) return;
    var order = M.breadthOrder(m);
    var errorNodes = {};
    (store.validation.errors || []).forEach(function (e) { if (e.nodeId) errorNodes[e.nodeId] = true; });

    el.outline.innerHTML = order.map(function (it) {
      var n = it.node;
      var active = store.selection.nodeId === n.id;
      var isStart = m.start === n.id;
      var typeText = it.orphan ? '未接入' : (n.type === 'end' ? (n.result === 'fail' ? '失败' : '通过') : (M.isVoiceNode(n) ? '语音' : '对话'));
      var hasError = !!errorNodes[n.id];
      return '<button class="outline-item' + (active ? ' is-active' : '') + (isStart ? ' is-start' : '') + (it.depth > 0 && !it.orphan ? ' is-child' : '') + '" data-node="' + n.id + '">' +
        '<span class="outline-title">' + window.IRIS_ESCAPE(n.title || '未命名节点') + '</span>' +
        (hasError ? '<span class="outline-error" title="有校验错误"></span>' : '') +
        '<span class="outline-type">' + typeText + '</span>' +
      '</button>';
    }).join('');

    el.outline.querySelectorAll('[data-node]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        store.selectNode(btn.getAttribute('data-node'));
      });
    });
  }

  function renderStats() {
    var s = store.stats();
    el.statNodes.textContent = s.nodes + ' 个节点';
    el.statOptions.textContent = s.options + ' 个选项';
  }

  function renderTopbar() {
    if (document.activeElement !== el.missionTitle) {
      el.missionTitle.value = store.mission.title || '';
    }
    el.saveStatus.classList.add('is-dirty');
    el.saveStatus.textContent = '保存中…';
    document.title = (store.mission.title || '未命名关卡') + ' · IRIS 关卡编辑器';
  }

  function renderValidationBadge() {
    var errors = store.validation.errors.length;
    var warnings = store.validation.warnings.length;
    var total = errors + warnings;
    if (!total) {
      el.issueCount.hidden = true;
      document.getElementById('btnValidate').title = '运行载入校验：通过';
      return;
    }
    el.issueCount.hidden = false;
    el.issueCount.textContent = total;
    el.issueCount.classList.toggle('is-warn', errors === 0);
    el.issueCount.classList.toggle('is-ok', false);
    document.getElementById('btnValidate').title = '错误 ' + errors + ' · 提醒 ' + warnings;
  }

  function updateUndoRedo() {
    el.btnUndo.disabled = !store.canUndo();
    el.btnRedo.disabled = !store.canRedo();
  }

  function exportJSON() {
    var data = store.exportObject();
    store.saveNow();
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = (data.id || 'mission') + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    window.IRIS_UI.toast('已导出 ' + a.download, 'ok');
  }

  function importFile(e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var raw = JSON.parse(reader.result);
        if (!raw || !Array.isArray(raw.nodes)) throw new Error('不是有效的 mission.json');
        window.IRIS_UI.confirm({
          title: '导入关卡',
          text: '导入「' + (raw.title || raw.id || '未命名') + '」将替换当前编辑内容。',
          okText: '导入'
        }).then(function (ok) {
          if (!ok) return;
          store.replaceMission(raw);
          window.IRIS_GRAPH.fit();
          window.IRIS_UI.toast('已导入关卡', 'ok');
        });
      } catch (err) {
        window.IRIS_UI.toast('导入失败：' + err.message, 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }
})();
