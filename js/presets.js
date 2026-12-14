/* 动画预设库：编辑器只暴露“预设 + 参数”，不暴露自由关键帧 */
(function () {
  var EASINGS = [
    { value: 'linear', label: '线性' },
    { value: 'outCubic', label: '缓出' },
    { value: 'inOutCubic', label: '缓入缓出' },
    { value: 'outBack', label: '轻微回弹' }
  ];

  var TRACKS = [
    { key: 'ui', label: '弹窗', icon: 'dialog' },
    { key: 'text', label: '文本', icon: 'text' },
    { key: 'options', label: '选项', icon: 'layers' },
    { key: 'scene', label: '场景', icon: 'plane' }
  ];

  var ACTOR_OPTIONS = [
    { value: 'B737', label: 'B737 客机' },
    { value: '地勤车', label: '地勤车' }
  ];

  var ROUTE_SUGGESTIONS = ['rwy05_approach', 'rwy23_approach', 'rwy05_lineup', 'rwy23_lineup', 'rwy05_cross', 'apron_taxi'];

  var PRESETS = {
    panel_in: {
      label: '弹窗入场', short: '入场', kind: 'ui', defaultDuration: 0.4, defaultEasing: 'outCubic',
      desc: '面板淡入并轻微上浮，默认所有弹窗都有', params: []
    },
    panel_out: {
      label: '弹窗出场', short: '出场', kind: 'ui', defaultDuration: 0.3, defaultEasing: 'outCubic',
      desc: '面板淡出并轻微下沉', params: []
    },
    typewriter: {
      label: '文字逐字显示', short: '逐字', kind: 'text', defaultDuration: 2.6, defaultEasing: 'linear',
      desc: '按片段时长匀速显示正文', params: []
    },
    option_stagger: {
      label: '选项依次浮现', short: '选项浮现', kind: 'options', defaultDuration: 0.7, defaultEasing: 'outCubic',
      desc: '按钮从上到下逐个出现', params: [
        { key: 'interval', label: '间隔', type: 'number', min: 0.02, max: 0.4, step: 0.02, default: 0.08, unit: 's' }
      ]
    },
    screen_fade: {
      label: '闪黑过渡', short: '闪黑', kind: 'full', defaultDuration: 0.8, defaultEasing: 'inOutCubic',
      desc: '整屏淡出再淡入，用于场景切换', params: [
        { key: 'color', label: '颜色', type: 'select', default: 'black', options: [{ value: 'black', label: '黑' }, { value: 'white', label: '白' }] }
      ]
    },
    dim: {
      label: '背景压暗', short: '压暗', kind: 'full', defaultDuration: 0.4, defaultEasing: 'outCubic',
      desc: '降低场景亮度，突出弹窗', params: [
        { key: 'opacity', label: '深度', type: 'number', min: 0.1, max: 0.8, step: 0.05, default: 0.35 }
      ]
    },
    aircraft_approach: {
      label: '飞机进近', short: '进近', kind: 'scene', defaultDuration: 12, defaultEasing: 'inOutCubic',
      desc: '从空域入口进近并接地', params: [
        { key: 'actor', label: '对象', type: 'select', default: 'B737', options: ACTOR_OPTIONS },
        { key: 'route', label: '航路锚点', type: 'text', default: 'rwy05_approach', suggestions: ROUTE_SUGGESTIONS }
      ]
    },
    aircraft_goaround: {
      label: '飞机复飞', short: '复飞', kind: 'scene', defaultDuration: 8, defaultEasing: 'inOutCubic',
      desc: '进近后拉起复飞，重新加入等待', params: [
        { key: 'actor', label: '对象', type: 'select', default: 'B737', options: ACTOR_OPTIONS },
        { key: 'route', label: '航路锚点', type: 'text', default: 'rwy05_approach', suggestions: ROUTE_SUGGESTIONS }
      ]
    },
    aircraft_taxi: {
      label: '飞机滑行', short: '滑行', kind: 'scene', defaultDuration: 9, defaultEasing: 'inOutCubic',
      desc: '沿滑行道从一侧移动到另一侧', params: [
        { key: 'actor', label: '对象', type: 'select', default: 'B737', options: ACTOR_OPTIONS },
        { key: 'route', label: '航路锚点', type: 'text', default: 'apron_taxi', suggestions: ROUTE_SUGGESTIONS }
      ]
    },
    aircraft_takeoff: {
      label: '飞机起飞', short: '起飞', kind: 'scene', defaultDuration: 10, defaultEasing: 'inOutCubic',
      desc: '从跑道加速离地并爬升', params: [
        { key: 'actor', label: '对象', type: 'select', default: 'B737', options: ACTOR_OPTIONS },
        { key: 'route', label: '航路锚点', type: 'text', default: 'rwy05_lineup', suggestions: ROUTE_SUGGESTIONS }
      ]
    },
    camera_push: {
      label: '镜头推进', short: '推镜', kind: 'scene', defaultDuration: 2.5, defaultEasing: 'inOutCubic',
      desc: '画面轻微推近，强调当前事件', params: [
        { key: 'amount', label: '幅度', type: 'number', min: 0.02, max: 0.3, step: 0.01, default: 0.08 }
      ]
    }
  };

  window.IRIS_PRESETS = PRESETS;
  window.IRIS_TRACKS = TRACKS;
  window.IRIS_EASINGS = EASINGS;
  window.IRIS_ROUTE_SUGGESTIONS = ROUTE_SUGGESTIONS;

  window.IRIS_KIND_META = {
    ui: { label: '弹窗动效', icon: 'dialog' },
    text: { label: '文本', icon: 'text' },
    options: { label: '选项', icon: 'layers' },
    scene: { label: '场景动作', icon: 'plane' },
    full: { label: '全屏', icon: 'film' }
  };

  window.IRIS_TRACK_BY_KIND = function (kind) {
    if (kind === 'full') return 'scene';
    var t = TRACKS.find(function (x) { return x.key === kind; });
    return t ? t.key : 'ui';
  };
})();
