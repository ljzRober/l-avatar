## ADDED Requirements

### Requirement: 永久删除（purge）

进化资产 SHALL 提供**永久删除**通道 `purge`，与墓碑式 `delete` 并存且语义互斥：`delete` 把资产移入回收站（`evo_current.deleted_at`，可 `restore`）；`purge` 则 SHALL 物理删除该资产的索引行与**全部**版本行，并 SHALL 只回收**没有任何剩余版本引用**的内容对象。`purge` SHALL NOT 提供自动备份，SHALL NOT 可撤销。

`purge` SHALL 只接受**已在回收站里**的资产（`deleted_at` 非空）：对活跃资产调用 SHALL 报错并要求先 `delete`（强制两级，让不可逆动作成为一次明确意图，而不是一次误点）。名字不存在时 SHALL 报错，SHALL NOT 幂等 —— 这一点与幂等的 `delete` 刻意不同。

`purge` SHALL 清理**本机**物化缓存（缓存文件与 manifest 条目），否则本地副本会以 `untracked` 重新出现在看板上、甚至被再次上传，删除就不成立。其他设备上的既有副本不在服务端可见范围内：SHALL 作为**已知边界**（可能以 `untracked` 重现），本需求 SHALL NOT 声称跨设备已彻底清除。

#### Scenario: 清理回收站里的资产

WHEN 对一个已删除（墓碑）资产执行 `purge`
THEN 删除其 `evo_current` 行与全部 `evo_versions` 行，回收零引用的内容对象，清理本机缓存文件与 manifest 条目，并报告删除的版本数与回收的对象数

#### Scenario: 活跃资产不可直接彻底删除

WHEN 对一个活跃（未删除）资产执行 `purge`
THEN 拒绝并提示先删除进回收站；该资产的索引行、版本行与内容对象一行不动

#### Scenario: 共享内容对象不被误回收

WHEN 彻底删除的资产与另一个仍存在的资产或版本共享同一内容对象
THEN 该内容对象 SHALL NOT 被回收，另一资产仍可读全文

#### Scenario: 彻底删除后名字取不到

WHEN 对同一个名字再次执行 `purge`
THEN 报"资产不存在"；按名字读取内容 SHALL 取不到（不再表现为"仍在回收站"）

#### Scenario: 版本窗口与彻底删除的边界

WHEN 资产从未被彻底删除
THEN `prune` 的"`evo_current` 指向的当前版本永远保留"约束照旧；`purge` 是用户显式要求的整体删除，SHALL NOT 被该约束限制

#### Scenario: 项目彻底删除不替代资产彻底删除

WHEN 一个项目被彻底删除（见 memory-capture「删除项目」）
THEN 进化资产 SHALL NOT 被删除 —— 资产按名字全局唯一，`evo_versions.project_id` 只是发布时的归属标签，项目消失时该标签 SHALL 只被解除（置 NULL）；删除资产只能按名字走 `delete` + `purge`
