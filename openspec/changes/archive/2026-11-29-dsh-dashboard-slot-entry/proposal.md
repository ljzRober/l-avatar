## Why

「大脑看板」当前用 DOM 注入把按钮塞进侧边栏根容器的子节点末尾，落不进顶部「插件 / 自动化任务」那组槽位导航：位置贴底、排序不可控，还要靠 MutationObserver 自愈对抗 React 重渲染。DSH 已提供客户端槽位机制，应改为正规注册。

## What Changes

- 侧边栏入口：改注册 `sidebar.panellist` 槽位（`id=lavatar`、`order=15`、`label=大脑看板`），与「插件」（0）、「自动化任务」（10）同处顶部面板区；删除 DOM 注入、MutationObserver 自愈与入口 CSS。
- 中心列看板：改注册 `main` keyed 槽位（`key=lavatar`）；「返回会话」走 `ctx.layout.selectPanel(null)`；进入面板即挂载、离开即卸载，iframe 随之重新加载。
- 待确认弹窗：改注册 `shell.overlay` 槽位（React 渲染），角标画在槽位图标上；轮询与 review 提交逻辑保留。
- **看板跟随 DSH 主题**：插件把当前 `color-scheme` 写进 iframe 并 postMessage 主题；看板前端（`lavatar/frontend/index.html`）把写死的颜色抽成语义 token，新增 `html[data-theme=light]` 浅色皮肤，并支持 `prefers-color-scheme` 回退与 `?theme=` 直开。
- **BREAKING**（交互语义）：点击已激活的入口不再 toggle 关闭（与「插件」等原生面板一致），改为「返回会话」按钮或点击会话/项目行返回。
- 删除原 `html[data-dsh-lavatar-active]` + `dsh-panel-activate` 互斥协议：中心列同一时刻只渲染一个 main 面板，互斥由框架保证。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `dsh-web-dashboard`：入口与面板的实现契约从「DOM 注入 + data-attribute 切换」改为「客户端槽位注册」，相关场景同步改写。

## 方案

- 唯一改动文件 `integrations/dsh/dsh/client.js`；bundle 仍是 `window.__ModuleLoader__.load({ id, factory })` 外壳。
- `factory(require)` 内 `require('react')` 取框架模块表里的 React（不是新依赖），用它定义三个注册项：
  - `LavatarPanelIcon`：`sidebar.panellist` 的图标组件，用 `useSyncExternalStore` 订阅待确认 store 渲染角标。
  - `LavatarBoard`：`main` 面板组件，React 壳 + `useEffect` 内挂原生 DOM（顶栏 / 健康提示 / iframe），`inject` 提供 `close`。
  - `LavatarDecisionToast`：`shell.overlay` 条目，`useSyncExternalStore` 订阅弹窗 store。
- `exports.inject = ['slots', 'layout']`；页面内防重挂标志沿用。
- 状态不再放 DOM 上：待确认集合用两个模块级快照 store（角标 / 弹窗），轮询写在 `mountDecisionConfirm()` 里。

## Spec Constraints

- `dsh-web-dashboard` > 侧边栏看板入口按钮：入口位于侧边栏顶部面板区，与「插件」「自动化任务」同级。
- `dsh-web-dashboard` > 面板互斥：中心列同一时刻只有一个 main 面板。
- `dsh-web-dashboard` > 看板刷新：面板每次「关→开」重新加载 iframe，刚 capture 的记忆立即可见。

## Impact

- 代码：`integrations/dsh/dsh/client.js`（重写）、`integrations/dsh/README.md`（说明更新）。
- 运行时：bundle 依赖浏览器模块表的 `react`（内置），无新增 npm 依赖；无需再读侧边栏 DOM 选择器。
- 行为：入口位置由 order 决定，可随「更多」菜单 pin/unpin；折叠 rail、选中态、无障碍标签全部由 ui-sidebar 渲染。
