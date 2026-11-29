## v1.0.0 — AI 思考分析 / AI thought analysis

### 中文

**会话旁白**
- 第二个 AI 读取当前会话已提交的事件，把「正在做什么」和「大概在盘算什么」融成一段连贯叙述，不拆分、不标注推断。
- 给出 0–100 的完成度估计和阶段（调研 / 规划 / 实现 / 调试 / 验证 / 收尾 / 受阻 / 闲聊）。

**分析记录**
- 每次分析一条记录：时间点、进度、阶段、完整叙述；默认折叠只显示最新一条，展开后可在卡片内滚动，每会话最多保留 20 条。
- 页签可见时按监视频率自动刷新；填 `0` 表示只在你点「立即分析」时更新。
- 输出风格：普通 / 专业，直接作用于观察员措辞。

**dsh-better-sidebar 适配**
- 通过 `ctx.betterSidebar.registerTab` 注册页签，每个会话独立。
- 侧卡设置页提供输出风格、监视频率、最近动态三个设置行。
- 页签条右侧有立即分析按钮；页签隐藏后自动暂停刷新。

**同源接口**
- `/.dsh-ai-analyze/health`、`/sessions`、`/state`、`/analyze`。
- 所有请求要求本地请求头 `x-dsh-ai-analyze: 1`，只接受本机回环来源，不返回 CORS 头。

## 安装

1. 先安装并启用 `dsh-better-sidebar`（≥ 0.32）。
2. 安装插件：

   ```powershell
   dsh plugin --profile <profile> add dsh-ai-analyze
   ```

   或在 **插件 → 添加插件** 里选择本包目录。
3. 刷新页面（Ctrl+R），侧边栏「+」菜单出现 **AI 思考分析**。
4. 设置位置：设置 → 侧边栏卡片 → AI 思考分析。

## 前提与限制

- 需要 dsh-better-sidebar；未安装时 Host 仍加载，但没有展示入口。
- 需要至少一个可用模型路由；判断会消耗模型额度。
- 自动分析只在页签可见期间进行（`config.alwaysOn: true` 可后台常驻）。
- 判断是模型推断，可能出错，只作参考。
- 界面已验证注册、渲染结构与折叠/展开逻辑；不同主题、DPI 和窗口宽度下仍建议实际打开确认。

## License

MIT. See [LICENSE](LICENSE).

### English

**Session narration**
- A second AI reads the current conversation's committed events and blends what it is doing with what it seems to be weighing into one flowing narration — no split sections, no "inferred" labels.
- A 0–100 progress estimate and a phase (research / planning / implementation / debugging / verification / wrapping up / blocked / idle).

**Analysis log**
- Every verdict appends an entry with its timestamp, progress, phase and full text; collapsed by default to the latest entry, expandable into a scrollable card, up to 20 entries per session.
- Refreshes at the configured monitoring frequency while the page is visible; `0` means manual only via "Analyze now".
- Output style: plain / professional, applied to the observer's wording.

**dsh-better-sidebar integration**
- Registers its tab through `ctx.betterSidebar.registerTab`, one tab per conversation.
- Adds output style, monitoring frequency and recent activity rows to the side card settings.
- A tab-strip refresh button triggers an immediate analysis; hiding the tab pauses automatic refreshes.

**Same-origin API**
- `/.dsh-ai-analyze/health`, `/sessions`, `/state`, `/analyze`.
- Every request needs the local `x-dsh-ai-analyze: 1` header, only loopback origins are accepted, and no CORS headers are returned.

## Install

1. Install and enable `dsh-better-sidebar` (≥ 0.32).
2. Install the plugin:

   ```powershell
   dsh plugin --profile <profile> add dsh-ai-analyze
   ```

   or use **Plugins → Add plugin** and pick this directory.
3. Refresh the page (Ctrl+R); **AI thought analysis** appears in the sidebar's + menu.
4. Settings: Settings → Side card → AI thought analysis.

## Requirements and limitations

- Requires dsh-better-sidebar; without it the Host half loads but no entry appears.
- Requires a working model route; analyses consume model quota.
- Automatic analysis only runs while the tab is visible (`config.alwaysOn: true` can keep it running).
- Verdicts are model inferences and may be wrong.
- Tab registration, render structure and collapse/expand logic are verified; still confirm the actual theme, DPI and window width in your GUI.

## License

MIT. See [LICENSE](LICENSE).
