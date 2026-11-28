## Why

删除在整个工程里目前是**两套不一致的语义**：

- **进化资产**：`delete` 是墓碑（`evo_current.deleted_at`）——索引行留着、`evo_versions` 与 blob 都不动，按名字直读仍可取到，`restore` 一条 UPDATE 复活。**没有任何路径能真正删掉一个资产**；唯一会物理删数据的 `prune_versions` 只剪超出保留窗口的历史版本，且永远保留当前版本。
- **项目**：`remove_project` 只写 `project_removals` 一行——项目行与它名下的全部记忆都保留，仅靠读侧 `_alive_filter()` 停止加载。`projects.py:105-118` 的注释写明"是否真正删除记忆由用户通过 suggest 提示后自行决定"。
- （记忆本身的 `review(action='delete')` 已经是真删，不在本次范围。）

结果是：用户想"真的删掉"时无路可走（只能进容器手删行与 blob），而"删除"这个词在 UI 上又承诺了它做不到的事。同时项目墓碑在面板上**根本没有入口**——`restoreProject` 定义在 API 对象里从未被调用，`list_projects` 把墓碑项目过滤掉，侧边栏没有回收站，导致项目一旦删除，在 Web 上既看不到也恢复不了。

本次补齐缺失的那一半：**保留墓碑作为显式回收站，新增永久删除（purge）通道，并让两种回收站在面板上都能走完**。

## What Changes

- `delete` 语义**不变**（进回收站、可 restore），`rename` 语义**不变**（新名发布 + 旧名回收站 + `renamed_to`）。
- **新增 `purge`（永久删除）**，不可逆、**不写自动备份**：
  - 进化资产：删 `evo_current` 行 + 该名字全部 `evo_versions` 行 → 复用 `_gc_blobs` 只回收**零引用**内容对象 → 清理本机缓存文件与 manifest 条目。
  - 项目：删该项目 `memories` → `specs_index` → `project_removals` → `projects` 行，其余带 `project_id` 的表按 `_project_tables()` 枚举一并处理；`review_log` 留痕**故意保留**。
- **强制两级**：`purge` 只接受**已在回收站里的对象**；对活跃资产/活跃项目调用一律报错并提示先删除。
- **面板补齐两种回收站**：进化资产墓碑态新增「彻底删除」；侧边栏新增「回收站 (N)」分区（列出已删除项目，带记忆数，支持恢复与彻底删除）。
- **新增 API**：`POST /api/evolution/purge`、`POST /api/projects/{pid}/purge`、`GET /api/projects/removed`。
- **新增 CLI**：`lavatar evolution purge <名字>`、`lavatar proj purge <项目>`、`lavatar proj list` 附回收站摘要。
- **不加 MCP 工具**：永久删除不进自动通道（agent 侧无入口）。
- **不做数据迁移**：现有 7 个 evo 墓碑与 3 个空墓碑项目原样留在回收站，本次不对存量做任何不可逆动作。

**BREAKING**：无。既有 `delete`/`restore`/`rename`/`remove`/`restore_project` 的行为、端点与响应形状全部不变；本次只**新增**端点、命令与 UI 入口。

## Capabilities

### New Capabilities

（无。落地在既有的 `evolution-store` / `memory-capture` / `web-hierarchy` 三个能力上。）

### Modified Capabilities

- `evolution-store`：**新增**一条需求「永久删除（purge）」——只允许墓碑资产、删索引与全部版本行、只回收零引用对象、清理本机缓存、不可逆、无备份；并新增一条场景划清它与项目删除的边界（项目删除只解绑资产，不删资产）。
- `memory-capture`：**修改**「删除项目」为两级删除——墓碑式移除语义不变（原场景逐字保留），补「回收站列举」「彻底删除项目」「活跃项目不可直接彻底删除」「留痕不随彻底删除消失」「项目彻底删除不动进化资产」五个场景。
- `web-hierarchy`：**新增**一条需求「回收站与彻底删除」——面板上的两种回收站与不可逆入口；既有「记忆工作台」需求与场景一行不动（新增界面，不改既有行为）。

> 与初稿的两处差异（实现时按 openspec 的 "adding new concerns without changing existing behavior → 用 ADDED" 调整，已落实）：`web-hierarchy` 由 MODIFIED 改为 **ADDED**（回收站是新增界面，既有场景无需全量替换）；`evolution-store` 的「本地只读缓存与同步」不单列 MODIFIED，purge 的缓存清理写在新增需求内（避免为了加一句而全量替换该需求）。

## Impact

- **领域层**：`lavatar/evolutions.py`（`purge` + `LocalBackend.purge` + `HttpBackend.purge`）、`lavatar/projects.py`（`purge_project` + `list_removed_projects`）。
- **API**：`lavatar/web.py`（三个新端点 + `EvoPurgeIn`）。
- **CLI**：`lavatar/cli.py`（`evolution purge`、`proj purge`、`proj list` 摘要）。
- **前端**：`lavatar/frontend/index.html`（evo 墓碑「彻底删除」按钮、侧边栏回收站分区、三个 API 客户端方法）。
- **测试**：`tests/test_offline.py`（purge 行为与端点）、`tests/frontend_evo_test.js`（按钮条件、取消不发请求、回收站渲染）。
- **数据模型**：**不改 schema**，无迁移；`project_removals` 表与两个墓碑列**保留**（回收站就是它）。
- **部署**：后端重建容器即可（无迁移）。部署前手工备份一次生产库；用一个临时资产生死全流程验证（建 → 删 → purge → 确认取不到）。
- **不影响**：记忆准入闸门、提炼提示词、归属判定、`prune_versions` 的版本窗口语义、鉴权层。

## 方案

### 领域层

```
evolutions.purge(conn, name) -> {name, versions_removed, blobs_removed, cache_removed}
  ├─ 前置: current(name) 存在 (否则 ValueError)
  ├─ 前置: current(name)["deleted_at"] 非空 (活跃资产 → ValueError "请先删除进回收站")
  ├─ _immediate(conn): DELETE evo_current WHERE name=?, DELETE evo_versions WHERE name=?
  ├─ 提交后 _gc_blobs(conn)  ← 复用现成实现: 只回收"没有任何剩余版本引用"的 hash
  └─ 删 cache_dir()/<name> + manifest 条目 (否则本地副本会以 untracked 重现 / 被再次上传)

projects.purge_project(conn, project_id) -> {project_id, name, deleted: {表: 行数}, detached_evo_versions}
  ├─ 前置: is_removed(project_id) 为真 (否则 ValueError "请先移除进回收站"; 检查在事务内, 避免与并发 restore 抢跑)
  ├─ 顺序硬约束: 带 project_id 的业务表在循环里删, projects 行最后删
  │   (memories.project_id 是 ON DELETE SET NULL, 顺序颠倒会把记忆静默漏成全局层)
  ├─ ⚠️ 进化资产**不删只解绑**: evo_versions 排除在删除之外, 只 UPDATE project_id=NULL
  │   理由: 资产按名字全局唯一 (evo_current 无 project_id), 同一资产各版本可带不同项目标签;
  │   按 project_id 删版本行会毁掉"仍属于别的活跃项目"的当前版本 (current 指针悬空 + 孤儿对象)
  ├─ 其余带 project_id 的表用 _project_tables() 枚举 (已排除 projects/project_removals/review_log)
  └─ review_log 不碰 (无外键, 准入指标靠它回算)

projects.list_removed_projects(conn) -> [{id, name, path, remote, removed_at, mem_count, spec_count}]
```

### 端点与命令

```
POST /api/evolution/purge        {name}  → {result}
POST /api/projects/{pid}/purge           → {result}
GET  /api/projects/removed               → {items: [...]}

lavatar evolution purge <名字>
lavatar proj purge <项目名|id>
lavatar proj list        # 末尾附回收站摘要 (与 evolution list 的"(已删除 N 个: …)"同构)
```

前置不满足 → 400（沿用 `_evo_conflict` 的 `ValueError → 400` 路径，不新增异常类型）。

### 文件

- `lavatar/evolutions.py`：`purge()`、`LocalBackend.purge()`、`HttpBackend.purge()`、manifest/缓存清理
- `lavatar/projects.py`：`purge_project()`、`list_removed_projects()`
- `lavatar/web.py`：`EvoPurgeIn`、`/api/evolution/purge`、`/api/projects/{pid}/purge`、`/api/projects/removed`
- `lavatar/cli.py`：`cmd_evolution_purge`、`cmd_proj` 的 `purge` 分支、`cmd_evolution_list`/`proj list` 摘要
- `lavatar/frontend/index.html`：`API.purgeEvo` / `API.purgeProject` / `API.removedProjects`、`evoPurgeSelected()`、回收站分区渲染与事件委托
- `tests/test_offline.py`：领域与端点断言
- `tests/frontend_evo_test.js`：前端行为断言

## Frontend Design

**判定**：本项目已有成熟的前端规范与设计 token（`index.html` 内联 CSS 变量、`.ghost`/`.act`/`.hot` 按钮语义、modal 语言、`prefers-reduced-motion` 兜底、760px 断点）。按既有工程规范优先的原则，**不引入新的视觉体系、不新建配色或字体**——本次的"设计"是把"不可逆"这件事在既有语言里表达清楚。

- **签名元素（唯一一处用力）**：回收站分组。它读起来必须与"活跃内容列表"明确不同——沿用现有 `.hot` 警示语义与墓碑行的划掉样式，并在**破坏性按钮上写出不可逆的后果与数量**（"彻底删除项目「X」？将永久删除 12 条记忆、3 条 spec 索引，且无法恢复"）。信息本身承担警示，不靠动画或红色大字。
- **词表一致性**：删除 → 「删除」（进回收站，可恢复）；永久 → 「彻底删除」。按钮名与结果文案同名，不混用"移除/清除/销毁"。危险动作**不复用**「删除」二字，避免两个不同后果的动作共用一个词。
- **空态与错误给方向**：回收站为空时说明它是干什么的（"删除的项目会先移到这里，可恢复或彻底删除"）；前置不满足（活跃对象调 purge）时文案给下一步动作，不报内部状态码。
- **质量底线**：回收站项沿用现有 `button` + 事件委托（无内联 handler，防转义问题）；键盘可达与 focus 可见沿用既有样式；不新增动效，`prefers-reduced-motion` 兜底不变；移动端沿用既有断点。
  （**例外**：进化资产工具条上的「彻底删除」用的是行内 `onclick`，与同排的 31 个既有按钮一致 —— 静态无参调用，不引入转义面；"无内联 handler" 这条针对的是**新 DOM 内容**，不是静态工具条。）

## Spec Constraints

- `evolution-store` > 版本化内容寻址存储：「内容对象 SHALL 只在**没有任何剩余版本引用**时才回收（同一 hash 可能被多个版本或多个资产共享），SHALL NOT 删除仍被引用的对象」——purge 复用 `_gc_blobs`，**不得**按名字删 blob。
- `evolution-store` > 版本历史与回滚：「`evo_current` 指向的当前版本 SHALL 永远保留」——这条约束的是 `prune`；purge 是用户显式要求的整体删除，不与之冲突，但 spec 必须写清两者边界（prune 保当前版；purge 删全部）。
- `evolution-store` > 本地只读缓存与同步：`deleted` 是六态之一，purge 后该资产**不再出现在任何状态里**（不是第七态）；本机缓存 SHALL 在 purge 时清理，其他设备副本仍可能以 `untracked` 重现——这条作为**已知边界**写进 spec。
- `memory-capture` > 「`remember()`（用户显式记录通道）SHALL NOT 因此改变既有语义」——本次不动 `remember`。
- `memory-capture` > 准入质量可测量：「`review_log` 留痕 SHALL NOT 随记忆删除而级联清理（留痕必须比被删的记忆活得久）」——项目 purge 连带删记忆时**不得**删 `review_log`，否则精确率无法回算。
- `web-hierarchy` > 记忆工作台：既有「删除项目」「添加记忆」等场景的**行为不变**（仍是墓碑式移除），只新增回收站与彻底删除场景；MODIFIED 块必须带齐原有全部场景。
