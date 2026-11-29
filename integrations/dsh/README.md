# @yueliudan/lavatar-memory-dsh（DSH 插件：l-avatar 记忆钩子 + 大脑看板）

让 [l-avatar 外置大脑](https://github.com/ljzRober/l-avatar) 在 DeepSeek Harness (DSH) 里自动工作。**薄插件**：本包只含 DSH 侧钩子（写侧 capture + 读侧 bootstrap + 看板 iframe）；l-avatar 后端需**单独部署**（本仓库源码 / Docker），插件通过 `LAVATAR_WEB_URL` 连它。

- **写侧（每轮自动 capture）**：DSH `turn/end` 把本轮「用户 + 助手」文本 **POST 到后端 `/api/capture`**，提炼为洞察（进草稿待确认）；
- **读侧（会话开始注入）**：会话首轮 **GET 后端 `/api/bootstrap`** 取记忆文本 + 本包 skill 全文，注入上下文；
- **「大脑看板」**：看板 iframe **后端面板**（后端 `lavatar web` serve，前后台同源），一键打开记忆工作台。
  入口走 DSH 客户端**正规槽位**：侧边栏 `sidebar.panellist`（order 15，与「插件」「自动化任务」同级同组）+ 中心列 `main` keyed 面板（`key=lavatar`），不再是 DOM 注入；待确认弹窗走 `shell.overlay`。

> 前后台同源：web 面板由**后端**（`lavatar web`）serve（`lavatar/frontend/*.html` + API 同源）；插件只做**写侧 capture + 读侧 bootstrap** 钩子，看板按钮直接 iframe `LAVATAR_WEB_URL`，无需插件内嵌前端/注入 `LAVATAR_API_BASE`/跨域。

---

## 前置：单独部署 l-avatar 后端

插件**只连后端**（不走本机 `lavatar` 命令、无需 `LAVATAR_CMD`、不带后端源码）。所以请**先单独部署** l-avatar 后端（记忆服务）：

- **源码 / 宿主机**：克隆本仓库 → `python -m venv .venv` → `pip install -r requirements.txt` → `.env` 配置模型（`OPENAI_API_KEY`/`BRAIN_BASE_URL`/`BRAIN_CHAT_MODEL` 等，或 `python -m lavatar setup`）→ `python -m lavatar web`（后台常驻 `lavatar serve start`）。
- **Docker**：`docker compose up -d`（数据在 volume `./data:/data`，`BRAIN_DB_PATH=/data/lavatar.db`）。

后端起来后，插件用 `LAVATAR_WEB_URL`（默认 `http://127.0.0.1:8000`）连它。

---

## 安装（npm，一行）

```bash
dsh plugin --profile web add @yueliudan/lavatar-memory-dsh -w
```
> 末尾 `-w` 必须加（pnpm workspace 根）。`dsh plugin add` 透传 pnpm，按你 `.npmrc` 的 registry 解析。
> 装完**重启 DSH web 会话**。

### 从源码/本地开发装
```bash
dsh plugin --profile web add /path/to/l-avatar/integrations/dsh -w
```

---

## 配置（环境变量）

| 变量 | 默认 | 说明 |
|---|---|---|
| `LAVATAR_WEB_URL` | `http://127.0.0.1:8000` | 后端基址（capture/bootstrap + 看板 iframe 都指向它）；部署到服务器时设为服务器地址 |
| `LAVATAR_DOCS_URL` | `https://github.com/ljzRober/l-avatar` | 「查看使用文档」链接 |
| `LAVATAR_API_KEY` | — | 后端鉴权（设了后请求带 `X-API-Key`） |
| `LAVATAR_HOME` | `~` | skill 查找家目录（`~/.agents/skills/lavatar-memory/SKILL.md`） |
| `LAVATAR_STATE_DIR` | `~/.lavatar` | 插件日志等状态目录 |

> 0.3 起变量前缀统一为 `LAVATAR_*`；旧的 `LCLONE_*` 仍会被读取（`LAVATAR_*` 优先），既有配置无需改动。

> 后端模型配置用 lavatar 自身的 env（`OPENAI_API_KEY`/`BRAIN_BASE_URL` 等，见 `lavatar setup`），不经过插件。

---

## 首次运行 / 就绪引导

- **看板**检测到后端未达/skill 缺失时，显示**就绪清单**（"要跑起来还差这几步"）并附命令；
- **会话首轮**若后端不可达，注入一条提示（`python -m lavatar web`）；
- 后端自检：`python -m lavatar doctor`。

## 事件（dsh-session 已确认）

```js
ctx.on('session/event', (session, event) => { ... })   // (session, event)
```
| event.type | 时机 | data |
|---|---|---|
| `turn/end` | 每轮结束 | `{ turn, reason }` |
| `user/message` | 用户消息 | `{ content:[{type:'text',text}], role }` |
| `assistant/message` | 模型消息 | `{ message:{content:[{type:'text'|'reasoning',text}]}, turn, step }` |

## 参考

- bundle 格式照 `~/.dsh/plugins/superdesign-skill-src/`：`package.json` 的 `dsh.bundle.patch` + `dsh/index.js`(导出 `name`/`apply`) + `dsh/cordis.patch.yml`。
- client 面（双面包）：`exports["./client"]` + `dsh.client` 声明 + `window.__ModuleLoader__.load`；bundle 内用 `require('react')`（浏览器模块表提供）注册槽位 `sidebar.panellist` / `main` / `shell.overlay`，与官方插件同构。
- 官方先例 `@deepseek-ai/dsh-session-telemetry` 用 `ctx.on("session/event", ...)`。
