// l-avatar 大脑看板 (DSH 客户端 UI bundle)
//
// 入口与面板都走 DSH 客户端槽位, 不再做 DOM 注入:
//   - 侧边栏入口: sidebar.panellist (order 15, 排在「自动化任务」下方), 与「插件」「自动化任务」同级,
//     自动跟随折叠 rail / pin / 「更多」菜单, 且由 slot 渲染图标。
//   - 看板面板: main keyed 槽位 key='lavatar'; 选中该入口时中心列渲染记忆工作台 iframe。
//     返回会话 = ctx.layout.selectPanel(null); 点会话行由 ui-workspace 自动切回对话。
//   - 待确认决策: shell.overlay 槽位弹窗 + 入口角标 (React 渲染, 主题变量随框架作用域解析)。
//
// 格式照已验证先例:
//   - bundle 外壳: window.__ModuleLoader__.load({ id: <包名>, factory })  (dshmarket 同款)
//   - React 由浏览器模块表提供: factory 内 require('react') (官方 decoration 模板同款)
//   - 零依赖: 不引 React DOM / 组件库; 面板内容仍是原生 DOM, 由 React 壳挂载。
//
// 安装: dsh plugin --profile web add <本目录绝对路径> (与 host 端 index.js 同包, 双面包)。

window.__ModuleLoader__.load({
  id: "@yueliudan/lavatar-memory-dsh",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const React = require("react");
    const h = React.createElement;
    const { useEffect, useRef, useState, useSyncExternalStore } = React;
    // 本地调试标记: 控制台看到这行 = 当前页面跑的就是本地 link 的新 bundle。
    console.info("[lavatar-memory-dsh] client bundle loaded · slot build (2026-11-29)");

    // ---- 常量 ----
    const PANEL_ID = "lavatar";
    const PANEL_LABEL = "大脑看板";
    // 顶部面板区排序: 插件=0, 自动化任务=10 (见 ui-sidebar / ui-plugin-manager / ui-schedule)。
    const PANEL_ORDER = 15;
    const HEALTH_ENDPOINT = "/api/lavatar-health";
    const DECISIONS_ENDPOINT = "/api/lavatar-decisions";
    const REVIEW_ENDPOINT = "/api/lavatar-review";
    const DECISION_POLL_MS = 4000;
    const HEALTH_POLL_MS = 30000;

    let DASHBOARD_URL = "/"; // 看板 iframe 后端面板(由后端 serve, 前后台同源); 会从 health 的 boardUrl 更新为 LAVATAR_WEB_URL
    let DOCS_URL = "https://github.com/ljzRober/l-avatar"; // 文档链接; 会从 health 的 docsUrl 更新
    let apiKey = ""; // 由 host 端 /api/lavatar-health 注入 (免人工输入 key)

    // ---- 内联 CSS (主题变量自适应; 焦点环; reduced-motion) ----
    const CSS = `
/* 侧边栏入口的待确认角标 (画在槽位图标上, 相对于图标定位) */
.lavatar-entry-badge{position:absolute;top:-6px;right:-8px;box-sizing:border-box;min-width:16px;background:var(--dsw-alias-state-error-primary,#d93025);color:#fff;border:2px solid var(--dsw-alias-bg-base,#fff);border-radius:9px;padding:0 4px;font-size:10px;line-height:14px;font-weight:600;text-align:center;pointer-events:none}
/* 看板面板: main 槽位里的整列内容 */
.lavatar-board{box-sizing:border-box;flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;padding-top:var(--dsh-frame-top-clearance,0px);background:var(--dsw-alias-bg-base)}
.lavatar-board-bar{box-sizing:border-box;flex:none;height:44px;border-bottom:1px solid var(--dsw-alias-border-l2);align-items:center;gap:8px;padding:0 12px;display:flex}
.lavatar-board-back{color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap;background:0 0;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;align-items:center;gap:4px;padding:4px 10px;font-size:12px;font-family:inherit;display:inline-flex}
.lavatar-board-back:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.lavatar-board-back:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
/* 刷新按钮: 主色填充 + 图标, 显眼 (区别于 ghost 的返回会话) */
.lavatar-board-refresh{color:var(--dsw-alias-label-primary-foreground);cursor:pointer;white-space:nowrap;background:var(--dsw-alias-button-info-fill);border:none;border-radius:8px;align-items:center;gap:5px;padding:5px 12px;font-size:12px;font-family:inherit;display:inline-flex}
.lavatar-board-refresh:hover{background:var(--dsw-alias-button-info-hover);opacity:.92}
.lavatar-board-refresh:active{transform:translateY(1px)}
.lavatar-board-refresh:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.lavatar-board-refresh svg{width:13px;height:13px;display:block}
@media (prefers-reduced-motion:reduce){.lavatar-board-refresh{transition:none}}
.lavatar-board-title{min-width:0;color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap;flex:1;margin:0;font-size:13px;font-weight:600;overflow:hidden}
.lavatar-board-status{flex:none;align-items:center;gap:6px;color:var(--dsw-alias-label-tertiary);font-size:12px;display:inline-flex}
.lavatar-board-dot{width:8px;height:8px;border-radius:50%;flex:none}
.lavatar-board-dot[data-state=online]{background:var(--dsw-alias-state-success-primary,#0f6b3a)}
.lavatar-board-dot[data-state=offline]{background:var(--dsw-alias-state-error-primary,#d93025)}
.lavatar-board-frame{box-sizing:border-box;min-width:0;min-height:0;border:0;flex:1;width:100%;display:block}
.lavatar-board-offline{box-sizing:border-box;flex:1;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary);gap:12px;padding:24px;font-size:13px;text-align:center;flex-direction:column;display:flex}
.lavatar-board-offline code{color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-markdown-code-block-small);background:var(--dsw-alias-markdown-code-block);border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:2px 6px}
/* 决策确认弹窗 (非侵入, 右下角), 主题变量自适应深浅色; shell.overlay 条目已由框架开启 pointer-events */
[data-dsh-lavatar-decision-toast]{position:fixed;right:16px;bottom:16px;z-index:70;box-sizing:border-box;width:min(360px,calc(100vw - 32px));max-height:60vh;overflow:auto;background:var(--dsw-alias-bg-base,#151517);border:1px solid var(--dsw-alias-border-l2,#ffffff1f);border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.18);padding:12px 14px;display:flex;flex-direction:column;gap:8px;font-family:var(--dsw-font-family);color:var(--dsw-alias-label-primary,#f9fafb);animation:dshLavatarToastIn .18s ease-out}
[data-dsh-lavatar-decision-toast] .dsh-lavatar-dt-head{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
[data-dsh-lavatar-decision-toast] .dsh-lavatar-dt-head .dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-business-primary,#2264d1);flex:none}
[data-dsh-lavatar-decision-toast] .dsh-lavatar-dt-item{display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px}
[data-dsh-lavatar-decision-toast] .dsh-lavatar-dt-body{font-size:13px;line-height:1.5;white-space:pre-wrap;word-break:break-word;color:inherit;opacity:.92}
[data-dsh-lavatar-decision-toast] .dsh-lavatar-dt-actions{display:flex;gap:8px;flex-wrap:wrap}
[data-dsh-lavatar-decision-toast] .dsh-lavatar-dt-actions button{flex:1;min-width:64px;padding:6px 10px;font-size:12px;font-family:inherit;border:1px solid var(--dsw-alias-border-l2,#c9cfd6);border-radius:8px;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));color:var(--dsw-alias-label-primary,#1a1d21);cursor:pointer}
[data-dsh-lavatar-decision-toast] .dsh-lavatar-dt-actions button:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.24))}
[data-dsh-lavatar-decision-toast] .dsh-lavatar-dt-actions button:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
[data-dsh-lavatar-decision-toast] .dsh-lavatar-dt-actions button.dsh-lavatar-dt-keep{background:var(--dsw-alias-button-info-fill);color:var(--dsw-alias-label-primary-foreground);border:none}
@keyframes dshLavatarToastIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){[data-dsh-lavatar-decision-toast]{animation:none}}
@media (max-width:520px){[data-dsh-lavatar-decision-toast]{right:12px;left:12px;bottom:12px;width:auto}}`;

    const tagId = "lavatar-memory-dsh/dashboard.css";
    if (typeof document !== "undefined" && document.querySelector('style[data-plugin-css="' + tagId + '"]') === null) {
      const tag = document.createElement("style");
      tag.dataset.plugin = "lavatar-memory-dsh";
      tag.dataset.pluginCss = tagId;
      tag.textContent = CSS;
      document.head.appendChild(tag);
    }

    // ---- 小快照 store: 轮询写入, React 组件订阅 ----
    function createStore(initial) {
      let value = initial;
      const listeners = new Set();
      return {
        get: () => value,
        set: (next) => {
          value = next;
          for (const fn of listeners) fn();
        },
        subscribe: (fn) => {
          listeners.add(fn);
          return () => {
            listeners.delete(fn);
          };
        },
      };
    }
    // 待确认集合 (角标) 与弹窗展示集合 (新出现、未处理的条目)
    const pendingStore = createStore([]);
    const toastStore = createStore([]);
    // 由 mountDecisionConfirm() 在 apply 时填充
    let decisionApi = { review: () => {}, later: () => {} };

    // ---- 侧边栏入口: sidebar.panellist 槽位的图标 (+ 待确认角标) ----
    const ICON_PATH_1 =
      "M8 2.5c1.6 0 2.8 1.1 2.8 2.6 0 1.2-.7 2.2-1.8 2.9.8.4 1.4 1.1 1.7 1.9.3.9.2 1.8-.2 2.4.4.2.6.5.6.9v.4H8.6C7.3 13.7 6 13.4 4.9 12.5 3.7 11.5 3 10 3 8.5 3 5.2 5.2 2.5 8 2.5z";
    const ICON_PATH_2 = "M8 2.5V1M5.5 4.2 4.4 3.1M10.5 4.2l1.1-1.1";

    function LavatarPanelIcon(props) {
      const pending = useSyncExternalStore(pendingStore.subscribe, pendingStore.get);
      const size = props !== undefined && typeof props.size === "number" ? props.size : 18;
      const count = pending.length;
      return h(
        "span",
        { style: { position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center", width: size, height: size } },
        h(
          "svg",
          {
            viewBox: "0 0 16 16",
            width: size,
            height: size,
            fill: "none",
            stroke: "currentColor",
            strokeWidth: 1.3,
            strokeLinecap: "round",
            strokeLinejoin: "round",
            "aria-hidden": true,
          },
          h("path", { d: ICON_PATH_1 }),
          h("path", { d: ICON_PATH_2 }),
        ),
        count > 0
          ? h(
              "span",
              {
                className: "lavatar-entry-badge",
                title: count + " 条待确认",
                "aria-label": count + " 条待确认",
              },
              count > 99 ? "99+" : String(count),
            )
          : null,
      );
    }

    // ---- 看板面板: main 槽位的内容; DOM 由 mountBoardDom 挂进 React 壳 ----
    function LavatarBoard(props) {
      const hostRef = useRef(null);
      const [failure, setFailure] = useState(null);
      const close = props !== undefined && typeof props.close === "function" ? props.close : () => {};
      useEffect(() => {
        const host = hostRef.current;
        if (host === null) return void 0;
        try {
          return mountBoardDom(host, close);
        } catch (error) {
          console.error("[lavatar-memory-dsh] board mount failed:", error);
          setFailure(error instanceof Error ? error.message : String(error));
          return void 0;
        }
      }, []);
      return h(
        "div",
        { className: "lavatar-board", "data-dsh-lavatar-view": "", ref: hostRef },
        failure === null
          ? null
          : h("div", { className: "lavatar-board-offline", style: { display: "flex" } }, "大脑看板挂载失败：" + failure),
      );
    }

    // 渲染期异常兜底: 宁可显示错误文本, 也不要整列空白。
    class LavatarBoardBoundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }
      static getDerivedStateFromError(error) {
        return { error };
      }
      componentDidCatch(error) {
        console.error("[lavatar-memory-dsh] board render failed:", error);
      }
      render() {
        const error = this.state.error;
        if (error !== null && error !== undefined) {
          return h(
            "div",
            { className: "lavatar-board" },
            h(
              "div",
              { className: "lavatar-board-offline", style: { display: "flex" } },
              "大脑看板渲染失败：" + (error instanceof Error ? error.message : String(error)),
            ),
          );
        }
        return this.props.children;
      }
    }

    function LavatarBoardPanel(props) {
      return h(LavatarBoardBoundary, null, h(LavatarBoard, props));
    }

    // 每次面板被选中即挂载 / 取消选中即卸载: 关→开天然重新加载 iframe (刚 capture 的记忆立即可见)。
    function mountBoardDom(host, close) {
      const bar = document.createElement("div");
      bar.className = "lavatar-board-bar";

      const back = document.createElement("button");
      back.type = "button";
      back.className = "lavatar-board-back";
      back.textContent = "← 返回会话";
      back.addEventListener("click", close);

      const refresh = document.createElement("button");
      refresh.type = "button";
      refresh.className = "lavatar-board-refresh";
      refresh.innerHTML =
        '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2v3h-3"/></svg><span>刷新</span>';

      const title = document.createElement("span");
      title.className = "lavatar-board-title";
      title.textContent = "外置大脑 · 记忆工作台";

      const status = document.createElement("span");
      status.className = "lavatar-board-status";
      const statusDot = document.createElement("span");
      statusDot.className = "lavatar-board-dot";
      statusDot.dataset.state = "unknown";
      const statusText = document.createElement("span");
      statusText.textContent = "检测中…";
      status.appendChild(statusDot);
      status.appendChild(statusText);

      bar.appendChild(back);
      bar.appendChild(refresh);
      bar.appendChild(title);
      bar.appendChild(status);

      const iframe = document.createElement("iframe");
      iframe.className = "lavatar-board-frame";
      iframe.src = DASHBOARD_URL;
      iframe.title = "l-avatar 记忆工作台";
      iframe.dataset.dshPlugin = "lavatar-memory-dsh";

      // 跟随 DSH 主题: ui-theme 把 html.style.color-scheme 与 body[data-ds-dark-theme] 写成当前配色。
      // iframe 的 color-scheme 会传递给内嵌文档 (prefers-color-scheme 随之匹配), 同时显式 postMessage 一份,
      // 供看板前端在 data-theme 上落值 (不依赖宿主浏览器的系统配色)。
      const readTheme = () => {
        const declared = document.documentElement.style.colorScheme;
        if (declared === "light" || declared === "dark") return declared;
        if (document.body !== null && document.body.hasAttribute("data-ds-dark-theme")) return "dark";
        return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      };
      let theme = readTheme();
      const pushTheme = () => {
        iframe.style.colorScheme = theme;
        let target = "*";
        try {
          const u = new URL(iframe.src || DASHBOARD_URL);
          if (u && u.origin) target = u.origin;
        } catch (e) {}
        try {
          if (iframe.contentWindow !== null) iframe.contentWindow.postMessage({ type: "lavatar-theme", theme: theme }, target);
        } catch (e) {}
      };
      const syncTheme = () => {
        const next = readTheme();
        if (next === theme) return;
        theme = next;
        pushTheme();
      };
      const themeObserver = new MutationObserver(syncTheme);
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
      if (document.body !== null) themeObserver.observe(document.body, { attributes: true, attributeFilter: ["data-ds-dark-theme"] });
      pushTheme();

      // 面板加载后, 把 host 端注入的 LAVATAR_API_KEY 经 postMessage 传给看板 (免人工输入)。
      iframe.addEventListener("load", () => {
        pushTheme();
        if (!apiKey) return;
        let target = "*";
        try {
          const u = new URL(iframe.src || DASHBOARD_URL);
          if (u && u.origin) target = u.origin;
        } catch (e) {}
        try {
          iframe.contentWindow.postMessage({ type: "lavatar-api-key", key: apiKey }, target);
        } catch (e) {}
      });

      const offlineHint = document.createElement("div");
      offlineHint.className = "lavatar-board-offline";
      offlineHint.style.display = "none";
      const hintTitle = document.createElement("div");
      hintTitle.style.fontWeight = "600";
      hintTitle.textContent = "l-avatar 后台服务未启动，记忆工作台无法显示。";
      const hintCmd = document.createElement("div");
      hintCmd.style.marginTop = "6px";
      hintCmd.textContent = "请先启动后台服务：";
      const hintCode = document.createElement("code");
      hintCode.textContent = "python -m lavatar web（或 lavatar serve start 后台常驻）";
      const hintRemote = document.createElement("div");
      hintRemote.style.marginTop = "6px";
      hintRemote.textContent = "部署在服务器上时，用 LAVATAR_WEB_URL 指向后台地址。";
      const docsLinkEl = document.createElement("a");
      docsLinkEl.href = DOCS_URL;
      docsLinkEl.target = "_blank";
      docsLinkEl.rel = "noopener noreferrer";
      docsLinkEl.textContent = "查看使用文档 →";
      docsLinkEl.style.display = "inline-block";
      docsLinkEl.style.marginTop = "8px";
      docsLinkEl.style.color = "var(--dsw-alias-state-business-primary,#4f8cff)";
      offlineHint.appendChild(hintTitle);
      offlineHint.appendChild(hintCmd);
      offlineHint.appendChild(hintCode);
      offlineHint.appendChild(hintRemote);
      offlineHint.appendChild(docsLinkEl);

      const skillHint = document.createElement("div");
      skillHint.className = "lavatar-board-offline";
      skillHint.style.display = "none";
      const skillText = document.createElement("span");
      skillText.textContent = "记忆 skill 未安装，自动记忆(读侧 bootstrap)不生效。请运行：";
      const skillCode = document.createElement("code");
      skillCode.textContent = "lavatar integrate --target skill";
      skillHint.appendChild(skillText);
      skillHint.appendChild(skillCode);

      const setupHint = document.createElement("div");
      setupHint.className = "lavatar-board-offline";
      setupHint.style.display = "none";

      host.appendChild(bar);
      host.appendChild(offlineHint);
      host.appendChild(skillHint);
      host.appendChild(setupHint);
      host.appendChild(iframe);

      // 健康探测: 同源 host 路由 (host 端 index.js 注册), 无 CORS 问题
      const refreshHealth = () => {
        fetch(HEALTH_ENDPOINT, { headers: { accept: "application/json" } })
          .then((response) => {
            if (!response.ok) throw new Error("bad status " + response.status);
            return response.json();
          })
          .then((body) => {
            const online = body && body.ok === true;
            const skillOk = body && body.skill !== false;
            if (body && typeof body.apiKey === "string") apiKey = body.apiKey;
            if (body && typeof body.boardUrl === "string" && body.boardUrl) DASHBOARD_URL = body.boardUrl;
            if (body && typeof body.docsUrl === "string" && body.docsUrl) DOCS_URL = body.docsUrl;
            statusDot.dataset.state = online ? "online" : "offline";
            statusText.textContent = online ? "在线" : "离线";
            offlineHint.style.display = online ? "none" : "flex";
            skillHint.style.display = skillOk ? "none" : "flex";
            iframe.style.display = online ? "block" : "none";
            if (online && iframe.getAttribute("src") !== DASHBOARD_URL) iframe.src = DASHBOARD_URL;
            docsLinkEl.href = DOCS_URL;
            const setup = body && Array.isArray(body.setup) ? body.setup : [];
            if (setup.length) {
              setupHint.textContent = "";
              const t = document.createElement("div");
              t.style.fontWeight = "600";
              t.style.marginBottom = "4px";
              t.textContent = "要跑起来还差这几步：";
              setupHint.appendChild(t);
              for (const s of setup) {
                const row = document.createElement("div");
                row.style.marginTop = "4px";
                row.textContent = "• " + s;
                setupHint.appendChild(row);
              }
              setupHint.style.display = "flex";
            } else {
              setupHint.style.display = "none";
            }
          })
          .catch(() => {
            statusDot.dataset.state = "offline";
            statusText.textContent = "离线";
            offlineHint.style.display = "flex";
            iframe.style.display = "none";
          });
      };

      refresh.addEventListener("click", () => {
        iframe.src = DASHBOARD_URL; // 重新赋值同一 src 也会让 iframe 重新加载
        refreshHealth();
      });

      const healthTimer = setInterval(refreshHealth, HEALTH_POLL_MS);
      refreshHealth();

      return () => {
        clearInterval(healthTimer);
        themeObserver.disconnect();
        iframe.src = "about:blank";
      };
    }

    // ---- 决策确认: 轮询待确认决策 → 角标 + 弹窗, 不进主 agent ----
    function mountDecisionConfirm() {
      // seen: 用户已处理(保留/删除)或「稍后」消失的决策 id, 避免重复提醒同一批
      const seen = new Set();
      let timer;

      const review = async (id, action) => {
        let ok = false;
        try {
          const r = await fetch(REVIEW_ENDPOINT, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ id, action }),
          });
          const body = await r.json().catch(() => ({}));
          ok = r.ok && body.ok === true;
        } catch (e) {
          ok = false;
        }
        // 仅在后端确认成功时才标记已处理; 失败则留在 seen 之外, 下一轮 poll 重新弹窗
        if (ok) seen.add(id);
        await poll();
      };

      const later = (id) => {
        seen.add(id);
        void poll();
      };

      async function poll() {
        try {
          const r = await fetch(DECISIONS_ENDPOINT, { headers: { accept: "application/json" } });
          if (!r.ok) throw new Error("bad status " + r.status);
          const body = await r.json();
          const items = (body && body.items) || [];
          pendingStore.set(items);
          toastStore.set(items.filter((it) => !seen.has(it.id)));
        } catch (e) {
          // web 服务离线: 无法读取待确认, 清角标 + 关弹窗, 轮询继续
          pendingStore.set([]);
          toastStore.set([]);
        }
      }

      // 页面隐藏时暂停轮询(省资源且避免后台无意义刷新), 可见后再启动
      const onVisibility = () => {
        if (timer !== undefined) clearInterval(timer);
        if (!document.hidden) {
          timer = setInterval(poll, DECISION_POLL_MS);
          void poll();
        }
      };
      document.addEventListener("visibilitychange", onVisibility);

      decisionApi = { review, later };
      timer = setInterval(poll, DECISION_POLL_MS);
      void poll();

      return () => {
        if (timer !== undefined) clearInterval(timer);
        document.removeEventListener("visibilitychange", onVisibility);
        pendingStore.set([]);
        toastStore.set([]);
      };
    }

    // ---- 决策弹窗: shell.overlay 槽位条目 (框架开启 pointer-events, 主题随作用域解析) ----
    function LavatarDecisionToast() {
      const items = useSyncExternalStore(toastStore.subscribe, toastStore.get);
      const [promote, setPromote] = useState({});
      if (items.length === 0) return null;
      const setPromoteFor = (id, checked) => setPromote((prev) => Object.assign({}, prev, { [id]: checked }));
      const head = h(
        "div",
        { className: "dsh-lavatar-dt-head" },
        h("span", { className: "dot" }),
        h("span", null, "新增 " + items.length + " 条待确认决策"),
      );
      const rows = items.map((it) => {
        const projectScoped = Boolean(it.project_id);
        return h(
          "div",
          { className: "dsh-lavatar-dt-item", key: it.id },
          h("div", { className: "dsh-lavatar-dt-body" }, it.content || "(无内容)"),
          // 勾选「提升至全局记忆」(仅项目级, 位于按钮上方): 勾选后点「保留」→ 提升到全局层并落地。
          projectScoped
            ? h(
                "label",
                { className: "dsh-lavatar-dt-promote", style: { display: "flex", alignItems: "center", gap: 6, fontSize: 12, opacity: 0.9, userSelect: "none" } },
                h("input", {
                  type: "checkbox",
                  checked: promote[it.id] === true,
                  onChange: (event) => setPromoteFor(it.id, event.target.checked),
                }),
                "提升至全局记忆",
              )
            : null,
          h(
            "div",
            { className: "dsh-lavatar-dt-actions" },
            h(
              "button",
              {
                type: "button",
                className: "dsh-lavatar-dt-keep",
                onClick: () => void decisionApi.review(it.id, promote[it.id] === true ? "promote" : "keep"),
              },
              "保留",
            ),
            h("button", { type: "button", onClick: () => void decisionApi.review(it.id, "delete") }, "删除"),
            h("button", { type: "button", onClick: () => decisionApi.later(it.id) }, "稍后"),
          ),
        );
      });
      return h(
        "div",
        { "data-dsh-lavatar-decision-toast": "", "data-dsh-plugin": "lavatar-memory-dsh", role: "status", "aria-live": "polite" },
        [head].concat(rows),
      );
    }

    // ---- apply: 注册槽位条目 (HMR 重载时通过 ctx.effect 释放后可重新挂) ----
    const APPLIED_FLAG = "lavatarMemoryDashboardApplied";

    function apply(ctx) {
      // 同一页面内防重复挂载 (热重载 bundle 会重新 apply, 靠 effect 释放标记)
      if (globalThis[APPLIED_FLAG] === true) return;
      globalThis[APPLIED_FLAG] = true;
      ctx.effect(() => {
        const disposers = [];
        try {
          disposers.push(mountDecisionConfirm());
          // 侧边栏入口: 与「插件」「自动化任务」同属顶部面板区, 排序由 order 决定。
          ctx.slots.inject("sidebar.panellist", () =>
            ctx.slots.register(
              { name: "sidebar.panellist", id: PANEL_ID, order: PANEL_ORDER, label: PANEL_LABEL },
              LavatarPanelIcon,
            ),
          );
          // 中心列看板: 选中该面板才渲染; 「返回会话」= 清空全局面板选择。
          ctx.slots.inject("main", () =>
            ctx.slots.register(
              {
                name: "main",
                key: PANEL_ID,
                inject: () => ({ close: () => { ctx.layout.selectPanel(null); } }),
              },
              LavatarBoardPanel,
            ),
          );
          // 待确认弹窗: 全局浮动层, 不随中心列面板切换而消失。
          ctx.slots.inject("shell.overlay", () =>
            ctx.slots.register({ name: "shell.overlay", id: "lavatar-decisions" }, LavatarDecisionToast),
          );
        } catch (error) {
          console.error("[lavatar-memory-dsh] mount failed:", error);
          for (const dispose of disposers.splice(0)) {
            try {
              dispose();
            } catch (e) {}
          }
          globalThis[APPLIED_FLAG] = void 0;
          return () => {};
        }
        return () => {
          for (const dispose of disposers.splice(0)) {
            try {
              dispose();
            } catch (e) {}
          }
          globalThis[APPLIED_FLAG] = void 0;
        };
      }, "lavatar-memory-dsh: dashboard mount");
    }

    exports.apply = apply;
    exports.inject = ["slots", "layout"];
    return module.exports;
  },
});
