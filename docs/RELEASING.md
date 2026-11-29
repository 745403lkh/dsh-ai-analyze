# 发布步骤 / Releasing

1. 修改版本号：
   - `package.json`：`version`
   - `CHANGELOG.md`：新增对应版本条目
   - `docs/RELEASE-<version>.md`：GitHub Release 正文
   - README 若提到版本号一并更新
2. 自检：
   - `node --check` 全部 JS 文件
   - 客户端渲染冒烟测试（桩 React）
   - `npm.cmd pack --dry-run` 检查包内文件清单
3. 打包：
   - `dsh-ai-analyze.v<version>.zip`（含包根目录）
4. npm：
   - 确认 `dsh-ai-analyze` 未被占用：
     `Invoke-WebRequest https://registry.npmjs.org/dsh-ai-analyze` → 404
   - `npm.cmd login`（需要先登录，当前 `whoami` 为 401）
   - `npm.cmd publish --dry-run` 再看一次清单
   - `npm.cmd publish`
5. GitHub：
   - 仓库：`745403lkh/dsh-ai-analyze`（已创建，public）
   - About：中英双语 description、homepage 指向仓库、topics 见下方「参考约定」
   - tag：同时打 `1.0.0` 与 `v1.0.0`（指向同一个发布提交，参考 ai-browser）
   - Release：tag 用 `1.0.0`，标题 `dsh-ai-analyze v1.0.0`
   - Release 正文：`docs/RELEASE-1.0.0.md`
   - 上传：`dsh-ai-analyze.v1.0.0.zip`；不要上传 `node_modules`、`.tmp-*`、npm 缓存、日志或本机 profile
6. 不提交：
   - `node_modules/`、`*.zip`、`.tmp-*/`、`npm-cache/`、`*.log`
   - 本机 profile 路径、token、日志
7. 发布后核对：
   - `npm view dsh-ai-analyze version` 等于 `1.0.0`
   - GitHub Release 的 tag、标题、正文、附件齐全（附件名 `dsh-ai-analyze.v1.0.0.zip`）
   - 仓库 About 的 description / homepage / topics 正确
   - 从干净 profile 安装一次 `dsh plugin --profile <profile> add dsh-ai-analyze`，确认刷新后页签出现

## 参考约定（从现有仓库学到的）

- **提交信息**：`release: 1.4.6 (selection search, DSH 0.2 adapt, MIT license)`、`dev: 1.4.6-beta.3 (...)`、`docs: ...`、`chore: ...`（dsh-ai-search）。
- **tag**：dsh-ai-search 用裸版本号（`1.4.4`）；dsh-ai-browser 同时有 `1.0.0` 和 `v1.0.0`（同一提交）；dsh-external-tools 用 `v` 前缀。本仓库两者都打。
- **Release**：标题 `<repo> v<version>`（如 `dsh-ai-search v1.4.4`）；正文以 `## v<version> — 中文 / English` 开头，分 `### 中文` / `### English`，内部分新增 / 改进 / 修复 / 测试；附件命名 `<pkg>.v<version>.zip`。
- **About**：中英双语 description（参考 `about-verify-1.1.0.txt`），homepage 指向仓库，topics 用 kebab-case，例如：`deepseek-harness,dsh-plugin,dsh-better-sidebar,ai-analysis,session-observer,progress,sidebar`。
- **npm**：`files` 白名单包含 `index.js`、`client.js`、`lib`、`locale/*.json`、`icon.svg`、`cordis.patch.yml`、README/CHANGELOG/LICENSE、docs（dsh-ai-search 的 package.json 结构）。
- **仓库克隆参考**：`github/dsh-ai-search` 是实际发布用的 git 克隆，提交历史就是发布节奏（beta → release）。

## 从外部工具项目学到的坑

- **发布物只放最终产物**：dsh-external-tools 明确「只上传 EXE，不再重复打 ZIP」；插件这里对应「只上传插件 zip，不要把整个工作目录或 node_modules 打进去」。
- **README 不写预发布历史**：正式版 README 只描述当前能力；beta 过程留在 CHANGELOG，避免用户把 beta 当正式版下载。
- **预览图放对语言段**：双语 README 里中文预览放中文段、英文预览放英文段；没有真实截图就标注「示意图」。
- **README 顶部标注当前版本/开发线**：避免仓库根目录和已发布的版本混淆。
- **版本号多处同步**：external-tools 需要同步 Program.cs、package.json、脚本、README；插件这里至少同步 `package.json`、`CHANGELOG`、`RELEASE` 文档。
- **构建/自检通过 ≠ 可发布**：external-tools 要求自检 `ok/writeTest/safeModeTest/patchTest` 全绿才发；插件这里至少跑语法检查、渲染冒烟、`npm pack --dry-run` 和一次真实安装验证。
- **许可与 NOTICE 随包保留**：external-tools 带 `LICENSE`、`LICENSE-MIT.txt`、第三方 NOTICE；插件只用 MIT，保留 `LICENSE`。
- **tag 与版本一致**：`v1.0.0` 对应 `1.0.0`。
- **未签名/权限提示写进 README**：external-tools 明说 SmartScreen 与 UAC；插件对应的是「需要安装 dsh-better-sidebar」「分析会消耗模型额度」。
- **已知限制写清楚**：external-tools 用一整节列限制，减少发布后的误报；插件 README 同样保留「前提与限制」。

## 备注

- 插件是软链接安装（`link:`）时，修改文件后 Host 半侧可能需要禁用/启用一次插件行才会加载新代码；发布前用真实安装包验证一次。
- 发布前刷新页面再验收页签，避免旧客户端模块造成假象。
