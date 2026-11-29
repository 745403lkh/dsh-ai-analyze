# dsh-ai-analyze：AI 思考分析

在 [dsh-better-sidebar](https://github.com/omdsh-dev/DSH-better-sidebar) 里用第二个**旁观的 AI** 看住当前会话：把「它正在做什么」和「它大概在盘算什么」融成一段连贯旁白，配上大致进度，并按时间点留下每一次判断。

[更新日志](CHANGELOG.md) · [1.0.0 发布说明](docs/RELEASE-1.0.0.md) · [English](#english) · [MIT](LICENSE)

## 预览

![AI 思考分析侧边栏页签示意](docs/preview.svg)

> 示意图；实际界面跟随 DSH 的浅色 / 深色主题。

## 它能做什么

- **一段融合旁白**：观察员把动作和心思写在同一段话里，不拆成「做什么 / 想什么」，也不标注「推断」。
- **大致进度**：0–100 的完成度估计，配当前阶段（调研 / 规划 / 实现 / 调试 / 验证 / 收尾 / 受阻 / 闲聊）。
- **分析记录**：每次分析追加一条，带时间点、进度、阶段和完整叙述；默认折叠只显示最新一条，点「展开」查看全部，展开后列表可在卡片内用滚轮滚动（最多保留 20 条）。
- **输出风格**：普通 / 专业，直接作用于观察员的措辞。
- **监视频率**：页签可见时按自定义毫秒间隔自动刷新；填 `0` 表示只在你点「立即分析」时更新。

## 安装

### 前提

- 已安装并启用 **dsh-better-sidebar ≥ 0.32**（页签注册走它的 `ctx.betterSidebar.registerTab`）。
- 当前 Harness 至少有一个可用的模型路由（优先跟随会话自己的 provider/model，其次跟随默认模型）。

未安装 better-sidebar 时，Host 半侧仍会加载但不会显示入口，控制台会提示安装。

### 方法

从 npm：

```powershell
dsh plugin --profile <profile> add dsh-ai-analyze
```

本地目录：**插件** → **添加插件** → 选择本包目录。

安装后**刷新一次页面**（Ctrl+R），让新的客户端模块加载。

### 打开

侧边栏「+」菜单 → **AI 思考分析**。每个会话独立一个页签。

## 设置（设置 → 侧边栏卡片）

| 设置 | 说明 |
| --- | --- |
| 输出风格 | 普通 / 专业；切换后下一次分析采用新风格 |
| 监视频率 | 自动刷新的毫秒间隔（1500–60000）；`0` = 仅手动更新 |
| 显示最近动态 | 是否展示观察员实际读到的摘要列表 |

设置存在 dsh-better-sidebar 的偏好文档里（`pluginSettings['dsh-ai-analyze']`），所有会话共用。

页签条右侧还有一个刷新按钮，可以立即触发一次分析。

## 本机数据与接口

判断结果**只存在 Host 内存**里，不落盘；Harness / 插件进程重启即清空。

页签通过同源接口读取：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/.dsh-ai-analyze/health` | 依赖、配置与追踪状态 |
| GET | `/.dsh-ai-analyze/sessions` | 已追踪会话及最新判断摘要 |
| GET | `/.dsh-ai-analyze/state?sessionId=…` | 单个会话快照；`watch=1&gap=…` 标记被观察与频率，`style=plain\|professional` 指定风格 |
| POST | `/.dsh-ai-analyze/analyze` | `{ sessionId, style?, force? }` 立即分析 |

所有接口都要求本地客户端请求头 `x-dsh-ai-analyze: 1`，且只接受本机回环来源（`Host` 必须是 `localhost` / `127.0.0.1` / `[::1]`；带 `Origin` 时必须是同源或桌面壳协议）。接口从不返回 CORS 头，第三方网页无法用简单请求触发。

## 前提与限制

- 判断是模型推断，**可能出错**，只能当参考，不是会话的真实意图或验收结论。
- 自动分析只在页签可见期间进行（`config.alwaysOn: true` 可后台常驻，但会持续消耗模型额度）。
- 切换输出风格会触发一次新的分析，因为判断文本由模型重新生成；监视频率为 `0` 时需要手动点一次才会应用新风格。
- 界面已验证注册、渲染结构与折叠/展开逻辑；不同主题、DPI 和窗口宽度下仍建议实际打开确认。

## 配置（`cordis.patch.yml` 的 `config`）

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关 |
| `minIntervalMs` | `8000` | 同一会话两次分析的兜底最小间隔（页签频率优先） |
| `minNewLines` | `2` | 至少新增多少条摘要才再次分析 |
| `alwaysOn` | `false` | 页签关闭后仍持续分析 |
| `watchWindowMs` | `20000` | 一次轮询把会话视为「被观察」的时长 |
| `maxDigestLines` | `80` | 交给观察员的摘要条数 |
| `language` | `zh` | 判断输出语言（`zh` / `en`） |
| `style` | `plain` | 默认输出风格，页签设置会覆盖 |
| `provider` / `model` | 空 | 固定观察员路由；留空跟随会话 |
| `maxTokens` | `900` | 单次分析输出上限 |
| `timeoutMs` | `60000` | 单次分析超时 |

## 结构

| 文件 | 作用 |
| --- | --- |
| `index.js` | Host 入口：注册会话观察、调度器与 HTTP 路由 |
| `lib/engine.js` | 观察引擎：摘要、历史、频率与风格状态 |
| `lib/analyze.js` | 观察员提示词、模型调用与 `verdict` 解析 |
| `lib/digest.js` | 会话事件 → 摘要行 |
| `lib/routes.js` | 同源接口与本地请求守卫 |
| `lib/config.js` | 配置归一化 |
| `client.js` | 浏览器半侧：better-sidebar 页签、分析记录时间线、设置行 |
| `locale/*.json` | 插件管理器展示的标题、描述与详情 |

## 依赖

不依赖任何第三方 npm 包：Host 只用 Harness 的 `ctx.sessions` / `ctx.llm` / `ctx.sessionTitle` / `ctx.webServer` 与 Node 内置能力；Client 通过 `window.__ModuleLoader__` 使用平台自带的 React，并通过 `ctx.betterSidebar` 注册页签。

## 许可证 / License

[MIT](LICENSE) © 2026 Akivelli

## English

### Preview

![AI thought analysis sidebar tab illustration](docs/preview.svg)

> Illustration only; the real UI follows the DSH light/dark theme.

### What it does

- **One fused narration**: the observer writes the action and the thinking in the same paragraph — no split "doing / thinking", no "inferred" labels.
- **Rough progress**: a 0–100 completion estimate plus the current phase (research / planning / implementation / debugging / verification / wrapping up / blocked / idle).
- **Analysis log**: every analysis appends an entry with its timestamp, progress, phase and full text; collapsed by default to the latest entry, expandable into a scrollable card, up to 20 entries per session.
- **Output style**: plain / professional, applied directly to the observer's wording.
- **Monitoring frequency**: refreshes at a configurable millisecond interval while the tab is visible; `0` means manual only via "Analyze now".

### Install

#### Requirements

- **dsh-better-sidebar ≥ 0.32**, installed and enabled (the tab is registered through its `ctx.betterSidebar.registerTab`).
- At least one working model route (the observer follows the session's provider/model first, then the default model).

Without dsh-better-sidebar the Host half still loads but no entry appears; the console explains the requirement.

#### Method

From npm:

```powershell
dsh plugin --profile <profile> add dsh-ai-analyze
```

Local directory: **Plugins → Add plugin** and pick this directory.

Refresh the page (Ctrl+R) after installing so the Client module loads.

#### Open

Sidebar "+" menu → **AI thought analysis**. Each conversation gets its own tab.

### Settings (Settings → Side card)

| Setting | Description |
| --- | --- |
| Output style | Plain / Professional; the next analysis uses the new style |
| Monitoring frequency | Auto-refresh interval in milliseconds (1500–60000); `0` = manual only |
| Show recent activity | Whether to show the digest the observer actually reads |

Settings live in dsh-better-sidebar's preference document (`pluginSettings['dsh-ai-analyze']`) and are shared by all conversations.

The tab strip also has a refresh button that triggers an analysis immediately.

### Local data and API

Verdicts live **only in Host memory**; nothing is written to disk, and a Harness or plugin restart clears them.

The tab reads them through the same-origin API:

| Method | Path | Description |
| --- | --- | --- |
| GET | `/.dsh-ai-analyze/health` | Dependencies, config and tracking state |
| GET | `/.dsh-ai-analyze/sessions` | Tracked sessions with the latest verdict summary |
| GET | `/.dsh-ai-analyze/state?sessionId=…` | One snapshot; `watch=1&gap=…` marks it watched with a cadence, `style=plain\|professional` selects the style |
| POST | `/.dsh-ai-analyze/analyze` | `{ sessionId, style?, force? }` runs an analysis now |

Every request needs the local `x-dsh-ai-analyze: 1` header and a loopback origin (`Host` must be `localhost` / `127.0.0.1` / `[::1]`; when `Origin` is present it must be the same origin or the desktop shell protocol). The API never returns CORS headers, so third-party pages cannot trigger it with simple requests.

### Requirements and limitations

- Verdicts are model inferences and **may be wrong**; use them as reference, not as the session's real intent or an acceptance result.
- Automatic analysis only runs while the tab is visible (`config.alwaysOn: true` keeps it running in the background at the cost of model quota).
- Switching output style triggers a new analysis because the text is regenerated by the model; with monitoring at `0`, click **Analyze now** once to apply it.
- Tab registration, render structure and collapse/expand logic are verified; still confirm the actual theme, DPI and window width in your GUI.

### Configuration (`config` in `cordis.patch.yml`)

| Field | Default | Description |
| --- | --- | --- |
| `enabled` | `true` | Master switch |
| `minIntervalMs` | `8000` | Fallback minimum gap between analyses (the tab cadence wins) |
| `minNewLines` | `2` | Minimum new digest lines before another analysis |
| `alwaysOn` | `false` | Keep analysing when the tab is closed |
| `watchWindowMs` | `20000` | How long one poll keeps a session watched |
| `maxDigestLines` | `80` | Digest lines handed to the observer |
| `language` | `zh` | Verdict language (`zh` / `en`) |
| `style` | `plain` | Default output style; the tab setting overrides it |
| `provider` / `model` | empty | Fixed observer route; empty follows the session |
| `maxTokens` | `900` | Per-analysis output budget |
| `timeoutMs` | `60000` | Per-analysis timeout |

### Structure

| File | Purpose |
| --- | --- |
| `index.js` | Host entry: session observation, scheduler and HTTP routes |
| `lib/engine.js` | Observation engine: digest, history, cadence and style state |
| `lib/analyze.js` | Observer prompt, model call and `verdict` parsing |
| `lib/digest.js` | Session events → digest lines |
| `lib/routes.js` | Same-origin API and local-request guard |
| `lib/config.js` | Config normalization |
| `client.js` | Browser half: better-sidebar tab, analysis timeline, settings |
| `locale/*.json` | Plugin Manager title, description and detail |

### Dependencies

No third-party npm packages: the Host half only uses Harness `ctx.sessions` / `ctx.llm` / `ctx.sessionTitle` / `ctx.webServer` and Node built-ins; the Client half uses the platform React via `window.__ModuleLoader__` and registers its tab through `ctx.betterSidebar`.

### License

[MIT](LICENSE) © 2026 Akivelli
