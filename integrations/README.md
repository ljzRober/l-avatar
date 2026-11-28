# integrations — 各端接入（下载与使用）

本目录是 l-avatar 到各 AI 工具的**触发胶水层**（生命周期点 → 调 lavatar），零业务逻辑。记忆引擎在 `lavatar/`。

| 目录 | 环境 | 接入方式 | 生命周期 |
|---|---|---|---|
| `claude-code/` | Claude Code | hooks | SessionStart→`bootstrap`；Stop→`capture` |
| `codex/` | OpenAI Codex CLI | hooks + AGENTS.md | SessionStart→`bootstrap`；Stop→`capture` |
| `dsh/` | DeepSeek Harness | 插件（薄插件/后端驱动） | 会话首轮→记忆注入；轮结束→`capture`(走后端 HTTP) |
| `skill/` | 任意支持 skill 的环境 | 指令注入（软兜底） | 会话开始→`bootstrap`；对话中→`capture` |

---

## 通用前提

先让 lavatar 大脑就绪。两种装法：
- **A. 装 lavatar（pip，Claude/Codex 必需）**：`pip install lavatar`（或仓库 `pip install -e .`）。
- **B. DSH 薄插件 + 单独部署后台**：插件不打包大脑，后台用 `lavatar web` 或 Docker 单独跑。

装好后配置模型：`lavatar setup`（选 provider + 填 key → `.env` + 初始化库）。

---

## DSH（DeepSeek Harness）

DSH 插件**只连后端 HTTP**（`/api/capture`、`/api/bootstrap`），无需本机 `lavatar`/`LAVATAR_CMD`；后台需**单独部署**。
```bash
# 后台（任选其一）：lavatar web 或 docker compose up -d
lavatar setup && lavatar web                 # 源码/venv 起后端
# 安装插件（远程引用，已发布 scoped 包）
dsh plugin --profile web add @yueliudan/lavatar-memory-dsh -w
# 设 LAVATAR_WEB_URL=http://127.0.0.1:8000(或服务器地址)，重启 DSH web
```
> 从仓库源码本地开发装：`dsh plugin --profile web add /路径/l-avatar/integrations/dsh -w`。

## Claude Code

```bash
lavatar setup
lavatar integrate --target claude     # 装 skill + 合并 hooks → ~/.claude/settings.json
```
- hooks 自动：会话开始 `bootstrap`、结束 `capture`；用到的 `lavatar` 在 PATH（或仓库 `.venv`）。
- **后台 web 不必起**（hooks 走 CLI 直接写库）；要浏览记忆才 `lavatar web`。

## Codex (OpenAI Codex CLI)

```bash
lavatar setup
lavatar integrate --target codex      # 装 skill + 合并 hooks → ~/.codex/hooks.json
# 再把 integrations/codex/AGENTS.md 内容追加到仓库 AGENTS.md(记忆规则)
```
- hooks: SessionStart→`bootstrap`、Stop→`capture`；AGENTS.md 指导 agent 记忆行为。

---

## 各端对比

| 端 | 需要 lavatar 大脑 | 连接方式 | 后台 web 必需? | 接入命令 |
|---|---|---|---|---|
| **Claude Code** | 是（pip） | hooks（CLI） | 否（浏览才要） | `lavatar integrate --target claude` |
| **Codex** | 是（pip） | hooks + AGENTS.md | 否 | `lavatar integrate --target codex` |
| **DSH** | 是（单独部署后台） | 插件 → 后端 HTTP | **是** | `dsh plugin add @yueliudan/lavatar-memory-dsh` |

## 自检

装完任一端：`lavatar doctor`（后端 + 集成分段自检）。要可视化看板/改记忆：浏览器开 `lavatar web`（部署到服务器时开服务器域名，`LAVATAR_WEB_URL` 指向它）。

> 路径占位：示例用 `/Users/didi/github/l-avatar`，实际按你的安装路径替换。
