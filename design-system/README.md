# IRIS 设计系统 · 交接文档

面向接手这套界面的人（设计 / 前端 / 运行端）。看完应该能直接改东西，不用再问原作者。

---

## 1. 边界

这套设计系统只负责**视觉语言与通用控件**：

- 颜色、字号、圆角、阴影、字体从哪里取
- 按钮、输入、分段控件、弹窗、Toast 长什么样、怎么用
- 图标怎么调

**不负责**：业务布局（三栏、画布、时间轴）、数据结构、动画预设、语音识别的业务逻辑。
这些在 `../styles.css` 和 `../js/` 里，属于关卡编辑器本身。

设计系统是纯 CSS + 一个图标脚本，**没有构建步骤、没有依赖**，改完刷新即可生效。

---

## 2. 文件与加载顺序

```
05-关卡编辑器/
├─ design-system/
│  ├─ tokens.css        设计令牌（唯一色值来源）
│  ├─ base.css          重置、排版基线、选区、滚动条
│  ├─ components.css    通用控件
│  ├─ icons.js          线性图标集 + IRIS_ICON()
│  ├─ preview.html      组件总览页（对照用，不参与产品运行）
│  └─ README.md         本文档
└─ styles.css           编辑器业务布局与业务组件（依赖上面三个 CSS）
```

`index.html` 里的顺序不能调换：

```html
<link rel="stylesheet" href="design-system/tokens.css">
<link rel="stylesheet" href="design-system/base.css">
<link rel="stylesheet" href="design-system/components.css">
<link rel="stylesheet" href="styles.css">
```

`icons.js` 必须最先加载（在 `tts.js`、`voice.js` 之前），因为其余脚本在渲染时会直接调 `IRIS_ICON`。

---

## 3. 设计令牌

全在 [tokens.css](tokens.css) 的 `:root` 里。**组件里不允许出现硬编码色值**，要新颜色先加令牌。

### 颜色

| 令牌 | 值 | 用途 |
| --- | --- | --- |
| `--bg` | `#F3F5FA` | 页面底色（浅蓝灰） |
| `--surface` | `#FFFFFF` | 面板、弹窗、输入框聚焦底色 |
| `--surface-2` | `#FAFBFD` | 次级面（卡片、列表行） |
| `--surface-3` | `#F0F3F8` | 三级面（分段控件槽、hover 背景） |
| `--ink` | `#1D2129` | 主文字、标题 |
| `--ink-2` | `#4E5969` | 正文、控件文字 |
| `--ink-3` | `#7A8494` | 辅助说明、占位、次要标签 |
| `--line` | `#E4E8F0` | 常态分隔线、边框 |
| `--line-2` | `#CBD3E0` | hover 边框、较重分隔 |
| `--blue` | `#2E6BD6` | **唯一强调色**：选中、主按钮、聚焦环 |
| `--blue-deep` | `#1D4FA0` | 强调色按下/深一档 |
| `--blue-soft` | `#EEF3FD` | 选中底、浅色块 |
| `--blue-line` | `#B9CDF3` | 强调色的浅描边、选区 |
| `--green` / `--green-soft` | `#0E9F5B` / `#E9F8F0` | 仅用于「通过 / 正确 / 匹配」 |
| `--amber` / `--amber-soft` | `#B96A00` / `#FFF6E6` | 仅用于「提醒 / 未匹配」 |
| `--red` / `--red-soft` | `#D93026` / `#FDEDEB` | 仅用于「错误 / 失败 / 删除」 |

规则：**语义色只在有语义时出现**。不要为了「好看」给按钮、徽章上色，这正是上一版被否掉的原因。

### 字号与行高

只有三档，别再发明第四档：

| 角色 | 字号 / 行高 | 用在哪 |
| --- | --- | --- |
| 标题 | `14px / 1.5`，字重 600 | 面板标题、节点标题、检查器标题 |
| 正文 | `13.5px / 1.6`，字重 400 | 输入框、正文、按钮、列表主文案 |
| 辅助 | `12.5px / 1.6`，字重 400/600 | 字段标签、提示文字、次要信息 |

数值型信息一律用等宽字体 `--mono`，字号 11.5–12px（计数、时长、ID）。

### 形状与阴影

| 令牌 | 值 | 用途 |
| --- | --- | --- |
| `--radius-sm` | `6px` | 按钮、输入框、小卡片 |
| `--radius` | `8px` | 弹窗内块、Toast、列表卡 |
| `--radius-lg` | `12px` | 弹窗本体 |
| `--shadow-1` | `0 1px 2px rgba(29,33,41,.05)` | 卡片常态、分段选中 |
| `--shadow-2` | `0 10px 30px rgba(29,33,41,.10)` | 弹窗、拖拽中 |
| `--shadow-3` | `0 24px 80px rgba(8,12,18,.45)` | 试玩层压顶面板 |

阴影只到 1px 就够。选中态不用多层光晕，用 **2px 单层描边**（`box-shadow: 0 0 0 2px` 或 `border-color` + `0 0 0 3px` 的 14% 蓝）。

### 字体

```
--sans: "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", "Segoe UI", system-ui, ...
--mono: "JetBrains Mono", "Cascadia Code", "SFMono-Regular", Consolas, ...
```

---

## 4. 组件清单

完整示例见 [preview.html](preview.html)，在浏览器打开即可对照。

### 按钮

```html
<button class="btn">次要操作</button>
<button class="btn btn-primary">主操作</button>
<button class="btn btn-danger">删除</button>
<button class="btn btn-ghost">白底/工具条里用</button>
<button class="btn btn-sm">紧凑 28px</button>
<button class="btn btn-block">占满宽度</button>
```

带图标时图标包一层：`<span class="btn-icon" data-icon="plus"></span>`。
一个视图里只放**一个** `btn-primary`。

### 图标按钮

```html
<button class="icon-btn" title="撤销" aria-label="撤销"><span class="btn-icon" data-icon="undo"></span></button>
<button class="icon-btn icon-btn-sm" title="删除"></button>
```

`icon-btn` 32×32，`icon-btn-sm` 26×26。纯图标按钮必须给 `title` 和 `aria-label`。

### 字段

```html
<div class="field">
  <div class="field-label">
    <span>标题</span>
    <span class="counter">11 / 20</span>      <!-- 超限加 is-warn / is-over -->
  </div>
  <input class="input" value="...">
</div>
```

- `.input` / `.select` 高 32px；`.textarea` 最小高 112px、`resize: vertical`
- 聚焦态由 CSS 统一处理（蓝描边 + 12% 环），业务代码不要再写 focus 样式

### 分段控件（互斥选择）

```html
<div class="segmented">
  <button class="is-on">TTS</button>
  <button>预置音频</button>
  <button>无</button>
</div>
```

2–4 项、每项 1–4 个字。超过 4 项说明你该换下拉。

### 滑块

```html
<div class="range-row">
  <input type="range" min="0.5" max="0.95" step="0.01" value="0.75">
  <span class="range-val">75%</span>
</div>
```

### 提示文字

```html
<div class="hint-text">中性说明</div>
<div class="warn-text">提醒</div>
```

**能删就删**。这两类是上一版「小字又多又乱」的主要来源，只在用户可能误操作时保留一句。

### 弹窗

结构固定（见 `js/ui.js` 的 `modal()`）：`.modal-backdrop > .modal > .modal-head/.modal-body/.modal-foot`。
`modal({ wide: true })` 加 `.is-wide`（640px）。

### Toast

`IRIS_UI.toast('已保存', 'ok' | 'error')`，2.6s 自动消失，不要用它承载需要用户确认的信息（那是弹窗的活）。

### 校验清单 / 预设卡 / 帮助步骤 / 键帽

`.issue-row`、`.preset-card`、`.help-step`、`.kbd` 都是稳定组件，直接看 [preview.html](preview.html) 的结构照抄。

---

## 5. 图标

统一 1.8 描边、24×24 viewBox 线性图标，放在 [icons.js](icons.js)。

```js
IRIS_ICON('mic', 14);          // 返回 SVG 字符串
```

```html
<span class="btn-icon" data-icon="mic"></span>   <!-- 由 IRIS_MOUNT_ICONS() 填充 -->
```

| 名字 | 语义 | 名字 | 语义 |
| --- | --- | --- | --- |
| `check` | 校验通过 | `close` | 关闭 |
| `alert` | 警告 | `help` | 帮助 |
| `plus` | 新增 | `trash` | 删除 |
| `play` / `stop` | 试玩 / 停止 | `undo` / `redo` | 撤销 / 重做 |
| `upload` / `download` | 导入 / 导出 | `arrowLeft` / `chevronRight` | 返回 / 进入 |
| `dialog` | 对话节点 | `flag` | 结局节点 |
| `layout` | 自动排版 | `target` | 定位 / 重新开始 |
| `mic` / `micOff` | 语音开 / 关 | `volume` / `volumeOff` | 朗读开 / 关 |
| `text` | 文本动画 | `timer` | 时长 |
| `film` | 场景动画 | `layers` | 分层 |
| `plane` | 飞机 | `restart` | 重播 |
| `spark` | 生成 / 灵感 | `grip` | 拖拽手柄 |

新增图标：往 `paths` 里加一条 path，遵循「无填充、`stroke="currentColor"`、24 网格」。

---

## 6. 视觉原则（改之前先读）

这四条是上一轮推倒重来的结论，别回退：

1. **一个强调色**。界面里所有「被选中/可点主操作」都用 `--blue`，其余一律灰阶。彩色徽章、彩虹标签会让界面显得像 AI 生成的模板。
2. **三档字号**。信息层级靠**删信息**拉开，不靠再调小一号字。删掉「节点底部统计条」「选项答对答错的彩圈」「类型图标色块」之后，界面才安静下来。
3. **低噪音表面**。网格降对比（`#E3E8F1`，24px 步进）、阴影 1px、分隔线只用 `--line`。分隔符用 `·`，不用小圆点装饰。
4. **状态用文字，不用装饰**。起点是「左侧 2px 蓝条 + 起点」两字，不是悬浮 START 徽章；结局是「通过 / 失败」纯文字，不是彩色胶囊。

---

## 7. 内容约束（已固化为校验规则）

这些不是审美偏好，是 VR 面板的物理限制，写在 `js/model.js` 的 `validateMission()` 里：

| 项 | 提醒 | 错误 |
| --- | --- | --- |
| 选项制节点的选项数 | > 4 | > 6 |
| 选项文案 | > 12 字 | > 18 字 |
| 弹窗标题 | > 20 字 | — |
| 弹窗正文 | > 220 字 | — |
| 入场动画段数 | > 6 段 | — |
| 语音回答的理想语句 | < 4 或 > 32 字 | 为空 |
| 语音回答的必要关键词 | 为空（只按整句比对） | — |
| 语音节点的匹配成功 / 未匹配连线 | — | 未连线 |

语音节点的判定固定为「整句相似度 ≥ 75% 且必要关键词全部出现」，阈值不在界面上暴露。

---

## 8. 怎么扩展

**加一个颜色**：先问「能不能用现有灰阶/蓝阶表达」。确实要加，写进 `tokens.css` 并在这里的表格补一行，说明用途。不要在组件里写十六进制。

**加一个组件**：
1. 先看 `preview.html` 里有没有能改的
2. 样式写进 `components.css`，类名用 `.块-元素` 连字符（`.field-label`、`.issue-row`）
3. 在 `preview.html` 补一块示例
4. 只用 `tokens.css` 的变量，禁止 `!important`（`[hidden]` 那条是唯一例外）

**加一个业务样式**：写进 `styles.css`，不要污染设计系统。判断标准——「运行端或其他页面会复用吗？会 → design-system；只服务关卡编辑器 → styles.css」。

---

## 9. 交接状态

已完成：

- 令牌、基础层、通用控件、图标从编辑器样式里抽离，编辑器只剩业务布局
- `index.html` 加载顺序已切换，`js/icons.js` 已迁到 `design-system/icons.js`
- 拆分后计算样式比对：31 个关键选择器 × 13 个属性，与拆分前**完全一致**；无 console 报错、无 404

已知缺口：

- 只有浅色主题，没有暗色令牌集（试玩层是独立深色，未走令牌）
- 没有构建产物，靠 `<link>` 直接加载；如果要给 Unity 运行端或别的仓库用，直接复制该文件夹
- `preview.html` 是静态对照页，不是自动化视觉回归；改令牌后请人工过一眼
- 设计系统不包含动画曲线常量，缓动值散落在 `js/presets.js`，如果要做统一动效规范再抽

下一步建议（按价值排序）：

1. 运行端（GLBayViewer）按 `tokens.css` 对齐配色，保证编辑器与真机观感一致
2. 把试玩层的深色配色也收进令牌（`--stage-*` 一组），避免两套色值各改各的
3. 给 `preview.html` 加一个「字号层级」区块，方便后续评审讨论时对照

---

## 10. 三十秒自检

```bat
双击 启动编辑器.bat
```

- 页面顶部标题、按钮是否正常（说明 `components.css` 加载到了）
- 选中节点后右侧检查器是否有点缀蓝（说明 `tokens.css` 生效）
- 图标是否全部显示（说明 `icons.js` 路径没写错）
- 控制台无 404、无样式告警

再打开 `design-system/preview.html`，所有控件应排列整齐、无错位。
