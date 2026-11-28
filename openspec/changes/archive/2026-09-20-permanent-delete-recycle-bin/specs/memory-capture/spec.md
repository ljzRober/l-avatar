## MODIFIED Requirements

### Requirement: 删除项目

lavatar SHALL 支持**两级**项目删除：**删除** = 墓碑式（登记 `project_removals`，不删行与记忆，可撤销，读取时跳过）；**彻底删除** = 永久删除，SHALL 连带删除该项目名下的记忆、`specs_index` 行、墓碑登记与项目行。系统 SHALL 提供**回收站**列举（已移除项目 + 各自待清理的记忆数与 spec 索引数），供用户恢复或彻底删除。

彻底删除 SHALL 只接受**已在回收站里**的项目 —— 对活跃项目调用 SHALL 报错并要求先移除（强制两级，让不可逆动作成为一次明确意图）。彻底删除 SHALL NOT 自动备份，SHALL NOT 可撤销。

删除顺序 SHALL 为 **先 memories、再 specs_index、最后 projects 行**：`memories.project_id` 是 `ON DELETE SET NULL`，顺序颠倒会把整批记忆静默漏成全局层。带 `project_id` 的其他业务表 SHALL 一并清理；`review_log` 留痕 SHALL NOT 被删除 —— 准入精确率必须比被删的记忆活得久。

⚠️ **进化资产 SHALL NOT 随项目彻底删除而删除，只 SHALL 解除项目标签**（`evo_versions.project_id` 置 NULL）。理由：进化资产**按名字全局唯一**（`evo_current` 上没有 `project_id`），同一个资产的各版本可以带不同项目的标签；若把版本行当普通业务表按 `project_id` 删除，会删掉**仍属于另一个活跃项目**的当前版本，使该资产对它的合法主人也变成不可读（`evo_current` 指针悬空），并留下无法回收的内容对象。要删除资产，唯一入口是按名字的 `evolution delete` + `evolution purge`。

#### Scenario: 删除项目

WHEN 用户删除项目
THEN 项目登记到 project_removals（墓碑式），从列表消失、记忆停止加载，数据保留可撤销

#### Scenario: 回收站列举

WHEN 查询回收站
THEN 返回已移除项目及其待清理的记忆数与 spec 索引数；活跃项目 SHALL NOT 出现在其中

#### Scenario: 彻底删除项目

WHEN 对一个已移除项目执行彻底删除
THEN 该项目名下的记忆、spec 索引、墓碑登记与项目行一并被删除，项目名与记忆均不可再取到；同一次操作 SHALL NOT 影响其他项目

#### Scenario: 活跃项目不可直接彻底删除

WHEN 对一个活跃项目执行彻底删除
THEN 拒绝并提示先移除进回收站；该项目及其记忆一行不动

#### Scenario: 留痕不随项目彻底删除而消失

WHEN 彻底删除项目（连带删除其记忆）后查询准入指标
THEN 该项目历史的 `review_log` 留痕仍在，精确率仍可回算

#### Scenario: 项目彻底删除不动进化资产

WHEN 彻底删除一个项目，且某进化资产的部分版本（含当前版本）带着该项目的标签，而该资产另一些版本属于另一个活跃项目
THEN 该资产的索引行与全部版本行都 SHALL NOT 被删除；带该项目标签的版本行 SHALL 只被解绑为全局（`project_id` NULL），属于其他项目的版本标签 SHALL 保持不变；资产内容仍可读，`evo_current` SHALL NOT 指向不存在的版本

WHEN 彻底删除一个项目，且某进化资产的版本只带该项目的标签
THEN 该资产 SHALL 仍然存在并解绑为全局，SHALL NOT 被删除或留下无法读取的悬空指针（要删它须另走 `evolution purge`）
