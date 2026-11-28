## Why

回收站上一版落地时，入口分散在两处：进化资产的墓碑只能靠进化面板的「显示已删除」开关看到，已删除项目则在侧边栏单独一段。同一个「恢复 / 彻底删除」动作因此有两个入口、两种行样式，用户在侧边栏看到「回收站 N」却不知道里面同时还有资产墓碑——而资产恰恰是更常见的那类（本次线上就有 7 个资产墓碑 vs 3 个空项目）。

## What Changes

- 工具栏新增**回收站按钮**（带计数徽标 = 资产墓碑数 + 已删除项目数），点击打开**回收站弹窗**。
- 弹窗分两段列出：**进化资产（已删除）** 与 **已删除项目**；资产行显示**类型**（kind + 扩展名，ref 类标出 ref）、版本号、大小、删除时间、引用数，改名墓碑标出 `→ 新名`；项目行显示名字、路径/remote、记忆数、spec 索引数、删除时间。
- 每行提供「恢复」「彻底删除」；确认文案写明后果与数量（项目行说明不会删它名下的进化资产）。
- **撤掉侧边栏的项目回收站分区**；**撤掉进化面板里的「彻底删除」**（不可逆动作只在回收站内提供）：
  - 进化面板保留 `显示已删除` —— 那是**浏览**能力（在资产列表里看墓碑），不是回收站入口；
- 空回收站给说明性空态；**读取失败报错**而不是渲染成空（避免把"读不到"显示成"没有东西"）。
- 不改后端、端点、CLI、数据库。

**BREAKING**：无。仅前端界面重组；三个端点与 CLI 输出不变。

## Capabilities

### New Capabilities

（无。）

### Modified Capabilities

- `web-hierarchy`：**修改**「回收站与彻底删除」——入口由「侧边栏分区 + 进化面板开关」改为「工具栏按钮 + 弹窗两段」，且不可逆动作只在弹窗内提供（进化面板不再有彻底删除按钮，仅保留浏览）；补计数徽标、类型与元信息、读取失败不渲染成空、侧边栏不再另设入口四条新场景。原有 6 个场景名全部保留（按 openspec 规则，MODIFIED 中已存在的场景不得改名），其中 4 个的场景文本随入口变更改写，`取消不产生任何写请求` 与 `服务端拒绝时不报假成功` 逐字保留。

## Impact

- **前端**：`lavatar/frontend/index.html`（工具栏按钮与徽标、`#recycle-modal` 弹窗 DOM、`getChecked` 读接口真错误、`syncRecycleBadge`/`openRecycleBin`/`renderRecycleBin`/`rec*` 四个动作；删除侧边栏 `_removedNode`/`restoreRemovedProject`/`purgeRemovedProject` 与分区渲染）。
- **测试**：`tests/frontend_evo_test.js`（355-363：改写原侧边栏用例为弹窗等价断言 + 新增徽标/类型列/空态/读失败/侧边栏无入口）。
- **不影响**：后端端点与响应形状、CLI（`evolution purge`/`proj purge`/`proj list` 摘要）、MCP（无 purge）、准入闸门、数据库。
- **部署**：随容器重建生效（无迁移）。

## 方案

```
工具栏: [刷新][整理][进化][回收站 N][＋ 添加记忆]
                                  │ onclick=openRecycleBin()
                                  ▼
#recycle-modal (复用 .modal-bg/.modal/.modal-lg/.modal-head)
  #recycle-note   动作结果/错误提示
  #recycle-body   两段: recSection('进化资产', n, rows) / recSection('已删除项目', n, rows)
                  每行 recRow(cells, [{恢复},{彻底删除}]) —— 全部 createElement/textContent
数据: getChecked('/api/evolution/index?include_deleted=true') + getChecked('/api/projects/removed')
徽标: loadAll 里另拉一次(容错), RECYCLE_N = 资产墓碑数 + 已删除项目数
```

- 读路径用新增的 `getChecked`（不是 `getJSON`）：后者只对 401 抛错，5xx 会把错误 body 当数据返回 —— 那会让"读不到"渲染成"空回收站"。徽标那条走容错路径（拿不到就不显示数字，属附加信息）。
- 动作四个（资产/项目 × 恢复/彻底删除）全部走已有的 `postChecked`，失败只在弹窗内报错、不报假成功；成功后 `openRecycleBin()` 就地重绘 + `loadAll()` 刷看板与徽标。
- 行的构建全部用 DOM API（`textContent`），不新增 innerHTML 插值 sink —— 保持 `tests/test_offline.py` 检查 303 的冻结白名单不变。

### 文件

- `lavatar/frontend/index.html`
- `tests/frontend_evo_test.js`

## Frontend Design

**判定**：本工程已有成熟前端规范与设计 token，本次**不引入新视觉体系**，只重组信息结构。

- **签名元素**：「两段 + 一行一物」的回收站列表 —— 每行左对齐一件事（名字被划掉），中段是把"它是什么"讲清楚的元信息（类型/版本/大小/删除时间/引用数），右端是两个后果不同的动作。信息本身承担警示，不靠大红色或动画。
- **词表一致**：可恢复的那一步叫「删除」，不可逆的那步叫「彻底删除」；按钮名与结果文案同名，SHALL NOT 混用「移除/清除/销毁」。
- **空态与错误给方向**：空回收站说明它会收什么、能做什么；读取失败明确「这不代表回收站是空的」并指向刷新——错误不是空态。
- **质量底线**：沿用既有 `.ghost`/`.ghost.hot` 与 `.modal-*` 结构；行用 `createElement`/`textContent`（无内联 handler 拼接、无新转义面）；键盘可达与 focus 沿用既有样式；不新增动效（`prefers-reduced-motion` 兜底不变）；移动端沿用 760px 断点。

## Spec Constraints

- `web-hierarchy` > 回收站与彻底删除（本次 MODIFIED）：既有 6 个场景名 SHALL 保留；`取消不产生任何写请求` 与 `服务端拒绝时不报假成功` 两条逐字不变。
- `memory-capture` > 删除项目：「项目彻底删除不动进化资产」不变——弹窗的项目行文案必须继续声明这一点（不得让界面暗示会删掉资产）。
- `memory-capture` > 准入质量可测量：「`review_log` 留痕 SHALL NOT 随记忆删除而级联清理」不变——本改动纯前端，不触碰。
- `evolution-store` > 永久删除（purge）：`purge` 只接受回收站里的对象、只回收零引用内容对象 —— 弹窗的「彻底删除」按钮即该端点的入口，活跃资产不出现在回收站里，故不会给出必然失败的入口。
