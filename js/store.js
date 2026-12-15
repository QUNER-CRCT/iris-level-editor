/* 状态管理：唯一 mission、选择态、历史、自动保存 */
(function () {
  var KEY = window.IRIS_VERSION.storage;
  var M = window.IRIS_MODEL;

  function readPayload(key) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !data.mission || !Array.isArray(data.mission.nodes)) return null;
      return data;
    } catch (e) { return null; }
  }

  /* 旧存档 key 回退：当前 key 缺失时找同前缀的历史存档，取出最新一份并迁到当前 key */
  function findLegacyKey() {
    var prefix = KEY.replace(/[^.]*$/, '');
    var best = null;
    var bestAt = -1;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (!key || key === KEY || key.indexOf(prefix) !== 0) continue;
        var data = readPayload(key);
        if (!data) continue;
        var at = Number(data.savedAt) || 0;
        if (at > bestAt) { bestAt = at; best = key; }
      }
    } catch (e) { return null; }
    return best;
  }

  function Store() {
    this.mission = null;
    this.selection = { nodeId: null, optionId: null, segmentId: null };
    this.view = { x: 40, y: 40, scale: 1 };
    this.connect = null;
    this.validation = { errors: [], warnings: [] };
    this.history = [];
    this.redoStack = [];
    this.lastCoalesce = null;
    this.lastCoalesceAt = 0;
    this.dirty = false;
    this._listeners = {};
    this._saveTimer = null;
  }

  Store.prototype.on = function (event, fn) {
    if (!this._listeners[event]) this._listeners[event] = [];
    this._listeners[event].push(fn);
    return this;
  };

  Store.prototype.emit = function (event, payload) {
    (this._listeners[event] || []).forEach(function (fn) {
      try { fn(payload); } catch (e) { console.error(e); }
    });
  };

  Store.prototype.init = function (mission, opts) {
    opts = opts || {};
    this.mission = M.normalizeMission(mission);
    this.selection = { nodeId: null, optionId: null, segmentId: null };
    this.history = [];
    this.redoStack = [];
    this.connect = null;
    this.view = { x: 40, y: 40, scale: 1 };
    this.revalidate();
    this.emit('mission', { source: 'init' });
    this.emit('selection', this.selection);
    this.emit('view', this.view);
    if (!opts.silentSave) this.saveNow();
    this.dirty = false;
  };

  Store.prototype.getSelected = function () {
    var node = M.getNode(this.mission, this.selection.nodeId);
    var option = M.getOption(node, this.selection.optionId);
    var segment = null;
    if (node && this.selection.segmentId) {
      segment = (node.enter || []).find(function (s) { return s.id === this.selection.segmentId; }, this) || null;
    }
    return { node: node, option: option, segment: segment };
  };

  Store.prototype.revalidate = function () {
    this.validation = M.validateMission(this.mission);
    this.emit('validation', this.validation);
  };

  Store.prototype._afterChange = function (source) {
    if (this.selection.nodeId && !M.getNode(this.mission, this.selection.nodeId)) {
      this.selection = { nodeId: null, optionId: null, segmentId: null };
      this.emit('selection', this.selection);
    }
    this.revalidate();
    this.dirty = true;
    this.emit('mission', { source: source || 'store' });
    this.scheduleSave();
  };

  Store.prototype.update = function (mutator, opts) {
    opts = opts || {};
    var before = M.clone(this.mission);
    mutator(this.mission);
    if (opts.history !== false) {
      var now = Date.now();
      var sameCoalesce = opts.coalesce && this.lastCoalesce === opts.coalesce && now - this.lastCoalesceAt < 900;
      if (!sameCoalesce) {
        this.history.push(before);
        if (this.history.length > 80) this.history.shift();
        this.redoStack = [];
      }
      this.lastCoalesce = opts.coalesce || null;
      this.lastCoalesceAt = now;
    }
    this._afterChange(opts.source);
  };

  Store.prototype.commitSnapshot = function (before) {
    if (!before) return;
    this.history.push(before);
    if (this.history.length > 80) this.history.shift();
    this.redoStack = [];
    this.lastCoalesce = null;
    this._afterChange('drag');
  };

  Store.prototype.undo = function () {
    if (!this.history.length) return false;
    var prev = this.history.pop();
    this.redoStack.push(M.clone(this.mission));
    this.mission = prev;
    this.lastCoalesce = null;
    this._afterChange('undo');
    this.saveNow();
    return true;
  };

  Store.prototype.redo = function () {
    if (!this.redoStack.length) return false;
    var next = this.redoStack.pop();
    this.history.push(M.clone(this.mission));
    this.mission = next;
    this.lastCoalesce = null;
    this._afterChange('redo');
    this.saveNow();
    return true;
  };

  Store.prototype.canUndo = function () { return this.history.length > 0; };
  Store.prototype.canRedo = function () { return this.redoStack.length > 0; };

  Store.prototype.selectNode = function (id) {
    if (this.selection.nodeId === id && !this.selection.optionId && !this.selection.segmentId) return;
    this.selection = { nodeId: id, optionId: null, segmentId: null };
    this.emit('selection', this.selection);
    this.emit('graph-focus', id);
  };

  Store.prototype.selectOption = function (nodeId, optionId) {
    this.selection = { nodeId: nodeId, optionId: optionId, segmentId: null };
    this.emit('selection', this.selection);
    this.emit('graph-focus', nodeId);
  };

  Store.prototype.selectSegment = function (nodeId, segmentId) {
    this.selection = { nodeId: nodeId, optionId: null, segmentId: segmentId };
    this.emit('selection', this.selection);
  };

  Store.prototype.clearSelection = function () {
    this.selection = { nodeId: null, optionId: null, segmentId: null };
    this.emit('selection', this.selection);
  };

  Store.prototype.setView = function (view, silent) {
    this.view = {
      x: Number(view.x) || 0,
      y: Number(view.y) || 0,
      scale: Math.max(0.35, Math.min(1.8, Number(view.scale) || 1))
    };
    if (!silent) this.emit('view', this.view);
  };

  Store.prototype.setConnect = function (nodeId, optionId) {
    this.connect = nodeId ? { nodeId: nodeId, optionId: optionId } : null;
    this.emit('connect', this.connect);
  };

  Store.prototype.addNode = function (type, x, y) {
    var n = M.makeNode(type, x, y);
    this.update(function (m) { m.nodes.push(n); }, { source: 'graph' });
    this.selectNode(n.id);
    return n;
  };

  Store.prototype.deleteNode = function (id) {
    var self = this;
    this.update(function (m) {
      m.nodes = m.nodes.filter(function (n) { return n.id !== id; });
      m.nodes.forEach(function (n) {
        (n.options || []).forEach(function (o) {
          o.actions = (o.actions || []).filter(function (a) { return !(a.type === 'goto' && a.target === id); });
        });
      });
      if (m.start === id) {
        var first = m.nodes.find(function (n) { return n.type === 'dialog'; }) || m.nodes[0];
        m.start = first ? first.id : null;
      }
    }, { source: 'graph' });
    if (self.selection.nodeId === id) this.clearSelection();
  };

  Store.prototype.addOption = function (nodeId) {
    var node = M.getNode(this.mission, nodeId);
    if (!node) return null;
    var o = M.makeOption('新选项');
    this.update(function (m) {
      var target = M.getNode(m, nodeId);
      if (target) target.options.push(o);
    }, { source: 'inspector' });
    this.selectOption(nodeId, o.id);
    return o;
  };

  Store.prototype.deleteOption = function (nodeId, optionId) {
    var node = M.getNode(this.mission, nodeId);
    if (!node) return;
    this.update(function () {
      node.options = node.options.filter(function (o) { return o.id !== optionId; });
    }, { source: 'inspector' });
    if (this.selection.optionId === optionId) this.selectNode(nodeId);
  };

  Store.prototype.addSegment = function (nodeId, presetId) {
    var node = M.getNode(this.mission, nodeId);
    if (!node) return null;
    var start = 0;
    if (presetId !== 'panel_in' && presetId !== 'panel_out') {
      start = (node.enter || []).reduce(function (max, s) { return Math.max(max, s.start + s.duration); }, 0);
    }
    var seg = M.makeSegment(presetId, Math.round(start * 10) / 10);
    this.update(function (m) {
      var target = M.getNode(m, nodeId);
      if (!target) return;
      target.enter = target.enter || [];
      target.enter.push(seg);
    }, { source: 'inspector' });
    this.selectSegment(nodeId, seg.id);
    return seg;
  };

  Store.prototype.deleteSegment = function (nodeId, segmentId) {
    var node = M.getNode(this.mission, nodeId);
    if (!node) return;
    this.update(function () {
      node.enter = (node.enter || []).filter(function (s) { return s.id !== segmentId; });
    }, { source: 'inspector' });
    if (this.selection.segmentId === segmentId) this.selectNode(nodeId);
  };

  Store.prototype.setStart = function (id) {
    this.update(function (m) { m.start = id; }, { source: 'inspector' });
  };

  Store.prototype.autoLayout = function () {
    this.update(function (m) { M.autoLayout(m); }, { source: 'layout' });
  };

  Store.prototype.stats = function () { return M.stats(this.mission); };

  Store.prototype.scheduleSave = function () {
    var self = this;
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(function () { self.saveNow(); }, 450);
  };

  Store.prototype.saveNow = function () {
    clearTimeout(this._saveTimer);
    try {
      var payload = JSON.stringify({
        mission: this.mission,
        view: this.view,
        selection: this.selection,
        savedAt: Date.now()
      });
      localStorage.setItem(KEY, payload);
      this.dirty = false;
      this.emit('saved', { at: Date.now() });
    } catch (e) {
      this.emit('save-error', e);
    }
  };

  Store.prototype.loadSaved = function () {
    var data = readPayload(KEY);
    if (data) return data;
    var legacyKey = findLegacyKey();
    if (!legacyKey) return null;
    data = readPayload(legacyKey);
    if (!data) return null;
    // 旧版本存档先按当前版本归一化，再写回当前 key；旧 key 保留，避免迁移失败时丢数据
    data.mission = M.normalizeMission(data.mission);
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) { /* 写不进去就先只用内存里的数据继续 */ }
    return data;
  };

  Store.prototype.exportObject = function () {
    // 归一化已经保留未知字段，直接导出即可保证「导入 → 导出」幂等
    return M.normalizeMission(this.mission);
  };

  Store.prototype.replaceMission = function (mission) {
    this.mission = M.normalizeMission(mission);
    this.selection = { nodeId: null, optionId: null, segmentId: null };
    this.history = [];
    this.redoStack = [];
    this.connect = null;
    this.revalidate();
    this.saveNow();
    this.emit('mission', { source: 'replace' });
    this.emit('selection', this.selection);
    this.emit('saved', { at: Date.now() });
  };

  window.IRIS_STORE = Store;
})();
