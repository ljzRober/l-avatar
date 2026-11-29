## MODIFIED Requirements

### Requirement: 侧边栏看板入口按钮

lavatar-memory-dsh SHALL 通过 DSH 客户端槽位 `sidebar.panellist` 注册「大脑看板」入口（`id=lavatar`、`order=15`、`label=大脑看板`），与「插件」（order 0）、「自动化任务」（order 10）同处侧边栏顶部面板区；入口 SHALL 由 ui-sidebar 渲染为图标+文字行，折叠 rail、选中态、pin/「更多」菜单与无障碍标签均由框架负责；SHALL NOT 再以 DOM 注入方式把按钮插入侧边栏根容器。

#### Scenario: 按钮出现

WHEN dsh web 页面加载且 lavatar-memory-dsh client bundle 生效
THEN 侧边栏顶部面板区依次出现「插件」「自动化任务」「大脑看板」，入口为图标+文字行，与「插件」行同构；点击后中心列切换为看板

#### Scenario: 紧凑图标形态

WHEN 侧边栏折叠为窄 rail
THEN 入口与「插件」「自动化任务」一起收敛为仅图标，由侧边栏外壳统一渲染，插件不参与折叠样式

#### Scenario: 自愈重挂

WHEN 页面 React 重新渲染侧边栏
THEN 入口由槽位重新渲染，插件不持有入口 DOM 节点，无需 MutationObserver 自愈，也不出现重复入口

### Requirement: 全屏看板面板与对话切换

点击入口后，lavatar-memory-dsh SHALL 通过 `main` keyed 槽位（`key=lavatar`）在中心列渲染看板面板（顶栏 + iframe 嵌入 lavatar Web 面板），「返回会话」SHALL 调用 `ctx.layout.selectPanel(null)` 切回对话；面板进入即挂载、离开即卸载，不再用 `html` data-attribute 控制显隐。

#### Scenario: 打开看板

WHEN 点击「大脑看板」入口
THEN 中心列渲染看板面板（顶栏 + 全宽 iframe），当前会话不丢失；点「插件」「自动化任务」等其它入口时看板卸载

#### Scenario: 对话列未挂载时不报错

WHEN 页面加载早期对话列尚未挂载（querySelector 返回 null）
THEN 面板由槽位在选中时挂载，不查询对话列 DOM，不抛 null.appendChild

#### Scenario: 返回会话

WHEN 点击看板顶栏「← 返回会话」，或点击任意会话/项目行
THEN 中心列切回对话；点击已激活的入口本身不关闭面板（与「插件」等原生面板一致）

#### Scenario: 点击会话行自动返回

WHEN 看板打开且用户点击侧边栏会话/项目/新建会话行
THEN 中心列切回对话（由 ui-workspace 的会话导航完成），看板卸载

### Requirement: 面板互斥

中心列 `main` 槽位同一时刻只渲染一个面板，看板与其他 main 面板（插件 / 自动化任务）天然互斥；lavatar-memory-dsh SHALL NOT 再依赖 `html[data-dsh-ssh-active]` 或 `dsh-panel-activate` 自定义事件做互斥。

#### Scenario: 本面板激活互斥

WHEN 打开大脑看板
THEN 中心列只显示看板，其他 main 面板不再显示（框架保证单一 main 面板）

#### Scenario: 他面板激活互斥

WHEN 用户选中 task-board / ssh / 插件 / 自动化任务等其它面板
THEN 看板面板卸载，不残留 `html data-*` 激活标记

### Requirement: 看板刷新

lavatar-memory-dsh SHALL 在全屏看板顶栏提供主色「刷新」按钮（带图标），点击后重新加载看板 iframe（重新拉取后端记忆工作台数据）并刷新健康状态指示；**面板每次由关闭切到打开时 SHALL 同样重新加载 iframe**（面板卸载即销毁 iframe，重开即重挂），使用户刚写入的记忆无需手动点击刷新即可看到。

#### Scenario: 点击刷新

WHEN 点击看板顶栏「刷新」按钮
THEN iframe 重新加载后端看板数据，健康状态指示同步刷新

#### Scenario: 离线时刷新

WHEN 看板离线（后端未启动）且点击刷新
THEN 重新探测健康状态并保持离线提示（不残留旧空白 iframe）

#### Scenario: 打开面板自动重新拉取

WHEN 看板面板由关闭切到打开（此前已加载过）
THEN 面板重新挂载并新建 iframe，自然拉取最新记忆列表，刚 capture 进去的记忆立即可见

### Requirement: 决策确认 UI

DSH 洞察确认 SHALL 由客户端表达（不进主 agent）：`client.js` SHALL 轮询 host `/api/lavatar-decisions` 获取待确认洞察，检测到新增时以 `shell.overlay` 槽位弹窗（洞察内容 + 保留/删除/稍后按钮）与「大脑看板」入口图标上的角标呈现；**若为项目级待确认洞察，弹窗在按钮上方 SHALL 提供一个「提升至全局记忆」勾选框**（默认不勾选）。用户勾选后点「保留」→ 后端一步执行 `promote`（提升到全局层 project_id=NULL 并确认落地 status=active）；不勾选点「保留」→ 仅在项目级落地。用户点击保留/删除 SHALL 经 `/api/lavatar-review` 提交（host 代理到 lavatar `/api/review`），「稍后」SHALL 把该洞察留作工作台 pending。

#### Scenario: 新增待确认弹窗

WHEN 客户端轮询到 id 未见过（未入 seen）的待确认洞察
THEN 渲染浮层弹窗（洞察内容 + 保留/删除/稍后）+ 更新入口图标角标计数，主 agent 不参与

#### Scenario: 保留/删除落地

WHEN 用户点击弹窗「保留」或「删除」
THEN 客户端 POST /api/lavatar-review {id, action}，成功后弹窗移除该条并刷新角标

#### Scenario: 提升到全局落地

WHEN 项目级待确认洞察勾选了「提升至全局记忆」并点击「保留」
THEN 客户端 POST /api/lavatar-review {id, action:'promote'}，后端把该洞察提升到全局层(project_id=NULL)并确认落地(active)；弹窗移除该条并刷新角标

#### Scenario: 不勾选保留于项目级

WHEN 项目级待确认洞察未勾选「提升至全局记忆」并点击「保留」
THEN 客户端 POST /api/lavatar-review {id, action:'keep'}，该洞察在项目级落地(active)，不提升到全局

#### Scenario: 稍后留pending

WHEN 用户点击「稍后」
THEN 该洞察从弹窗消失、计入 seen，留在工作台 pending 待后续确认

#### Scenario: 服务离线

WHEN /api/lavatar-decisions 拉取失败（lavatar web 未启动）
THEN 清空角标并隐藏弹窗，轮询继续，服务恢复后重新呈现

## ADDED Requirements

### Requirement: 看板外观跟随 DSH 主题

记忆工作台 SHALL 跟随 DSH 当前配色，不再固定深色皮肤：插件 SHALL 把 DSH 的配色（`light`/`dark`）写入看板 iframe 的 `color-scheme`，并在 iframe 加载完成及 DSH 主题变化时 postMessage `{type:'lavatar-theme', theme}`；看板前端 SHALL 以 `html[data-theme]` 落地该配色（浅色为独立的语义 token 覆盖），**架构画布（`#graph` 背景、SVG 底色矩形、层带/卡片/文字配色）同样 SHALL 随主题切换**，在未收到消息时回退到 `prefers-color-scheme`（依据 iframe 传递的 color-scheme）。

#### Scenario: 浅色跟随

WHEN DSH 处于浅色主题且打开看板
THEN iframe 的 `color-scheme` 为 `light`，看板以浅色渲染（白底、深色文字），与 DSH 侧栏/面板无明暗割裂

#### Scenario: 深色跟随

WHEN DSH 处于深色主题且打开看板
THEN 看板以深色渲染，与原外观一致

#### Scenario: 主题切换无需刷新

WHEN 用户在看板打开期间切换 DSH 浅/深主题
THEN 插件检测到 `html[style]` 与 `body[data-ds-dark-theme]` 的变化，向 iframe 推送新主题，看板立即换肤而不重新加载面板
