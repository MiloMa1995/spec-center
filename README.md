# Spec Center

轻量级、自托管的 **PRD 审阅与批注中心**，专为「人机协作 / 多 Agent 研发工作流」设计。

A lightweight, self-hosted **PRD review & annotation hub** built for solo founders, small product teams, and multi-agent coding workflows. Zero runtime LLM cost, single-container Node.js + SQLite (WAL), protected by Cloudflare Access.

---

## 核心特性

- **知识库式首页卡片网格**：`3:4` 竖版纯 CSS 渐变封面卡片（零外链图片），桌面 5 列自适应 / 窄屏 2 列，封面右上角只读状态角标，支持项目筛选、状态筛选与搜索。
- **高保真左图右文审阅体验**：
  - 两层结构（页面级总览 + 模块详情），状态 Tab 与 `[预览 ↗]` 联动，双向 sticky 吸附；
  - 无损灯箱缩放与拖拽（`−` / `%` / `+` / `1:1 原尺寸` / `适应窗口`、滚轮 `50%–300%`、双击切换、拖拽平移不误关、`←`/`→`/`Esc`）；
  - 无边框极简折叠/展开导航图标 + 通用 Home 图标回首页，收起后宽屏主内容区弹性铺满；
  - 宽屏 3 列响应式决策确认卡片网格（`01` / `02` / … 推荐项高亮）。
- **划词与图片批注闭环（服务端直存）**：
  - 选中文本即弹出浮动 `+ 修改意见` 气泡，图片右键精准坐标批注，文内持久高亮与待改意见抽屉；
  - 零本地文件授权弹窗、零手动复制 JSON，所有操作统一 3 秒悬浮 Toast 反馈；
  - 详情页与抽屉提供一键 **`复制交接指令`**，无缝切换不同 AI Agent 平台续改。
- **不可变轮次与唯一编号**：
  - 采用 `<PROJECT>-<VERSION>-<SEQ>@R<REV>` 双层编号（如 `DEMO-V1.0.0-001@R1`）；
  - 禁止覆盖旧轮次，配合 `--base-rev` 乐观锁防多 Agent 并发互盖；
  - 批注全部 `resolve` 后自动冻结旧轮并生成不可变 JSON + Markdown 归档快照。
- **系统主导的动态规范（运行时零 LLM）**：
  - 内置单一规范源 `src/spec-contract.json` 与纯代码确定性校验器 `src/validator.mjs`（零 Token 消耗、毫秒级校验、向后兼容）；
  - 通过 `spec-cli` 跨平台脚本（SSH 通道）统一执行 `guide` / `list` / `pull` / `publish` / `resolve`，每次通信自动提示 `schema_version` 升级。
- **安全与隐私底线**：
  - 单进程零外链、严格 CSP、零 `innerHTML`、Base64 图片自动剥离按 SHA-256 去重静态托管；
  - 生产模式默认 `AUTH_MODE=cf_access` Fail-closed 校验 Cloudflare Access RS256 JWT（`aud` / `iss` / `exp` / `ALLOWED_EMAILS`）；
  - 生产模式显式禁用远程 `/api/ai/*` 接口，AI 发布与批注闭环仅走受控 SSH 通道，零额外公网攻击面。

---

## 技术栈

| 层 | 选型 |
| :--- | :--- |
| 运行时 | Node.js `>= 22.16`（Docker 固定 `node:22.24.0-bookworm-slim`，内置 SQLite `3.54.1`） |
| 存储 | SQLite（WAL 模式，单文件易备份，容器内存约 `15–26 MiB`） |
| 前端 | 原生 ESM JavaScript + 纯 CSS（零构建工具、零外部 CDN） |
| 鉴权 | Cloudflare Access JWT（`jose`）+ 严格 Origin/Host 校验 |
| HTML 解析 | `parse5`（安全结构化导入，绝不直接渲染原始脚本/HTML） |

---

## 快速开始（本地开发）

### 环境要求
- Node.js `>= 22.16`（含内置 `node:sqlite`，确保 bundled SQLite `>= 3.51.3`）

### 启动步骤
```bash
npm ci

# 显式开启本地开发模式（仅允许绑定 127.0.0.1）
AUTH_MODE=local_dev HOST=127.0.0.1 PORT=3300 npm start
```
打开浏览器访问 `http://127.0.0.1:3300`。

### 导入示例 PRD
```bash
npm run import -- "<source.html>" DEMO V1.0.0 "Example Spec" "Demo Project"
```
> 可通过 `DATA_DIR` 指定数据目录（默认 `./data`）。`data/`、`*.db`、`.env` 均已被 `.gitignore` 忽略，请勿提交真实业务数据或凭据。

---

## 生产部署（Docker + Cloudflare Access）

完整部署与备份恢复步骤见 [`deploy/DEPLOYMENT-RUNBOOK.md`](deploy/DEPLOYMENT-RUNBOOK.md)。

1. 复制 `deploy/.env.example` 为受控环境文件（权限 `0600`），填写：
   - `AUTH_MODE=cf_access`
   - `PUBLIC_ORIGIN=https://spec.example.com`
   - `CF_ACCESS_TEAM_DOMAIN=your-team.cloudflareaccess.com`
   - `CF_ACCESS_AUD=<你的独立 Access Application AUD>`
   - `ALLOWED_EMAILS=you@example.com`
   - （可选）`APP_NAME=Spec Center`、`SPEC_CLI_NAME=spec-cli`、`FAVICON_PATH`（通过只读挂载自定义图标，不混入源码仓）
2. 在 Cloudflare Zero Trust 为你的域名创建 **Tunnel Public Hostname**（指向 `HTTP 127.0.0.1:3300`）和**独立 Self-hosted Access 应用**（**严禁复用其他应用 AUD，严禁配置 Bypass**）。
3. 启动容器：
   ```bash
   cd deploy
   docker compose -p spec-center up -d --build
   ```

---

## 跨 Agent 协作工作流（`spec-cli`）

详尽指南见 [`AGENT-GUIDE.md`](AGENT-GUIDE.md)。在本地配置环境变量或私有 `.spec-cli.local.json`（不入库）：
```json
{
  "SPEC_SSH_TARGET": "your-ssh-alias",
  "SPEC_REMOTE_DIR": "/srv/spec-center",
  "SPEC_CONTAINER": "spec-center-spec-1",
  "SPEC_PUBLIC_URL": "https://spec.example.com"
}
```

常用 5 个命令（零 LLM、零公网 API 暴露）：
```bash
node scripts/spec-cli.mjs guide
node scripts/spec-cli.mjs list --project DEMO
node scripts/spec-cli.mjs pull DEMO-V1.0.0-001@R1 --out ./work
node scripts/spec-cli.mjs publish ./work/draft.json --base-rev R1
node scripts/spec-cli.mjs resolve DEMO-V1.0.0-001@R1 --ids 1,2 --note "Updated in R2"
```

---

## 备份与恢复

```bash
# 创建同快照校验备份（SQLite VACUUM INTO + docs/assets/archives 逐文件 SHA-256）
node scripts/backup.mjs create /absolute/path/to/new-backup

# 校验备份完整性
node scripts/backup.mjs verify /absolute/path/to/new-backup
```
> 切勿在服务运行中直接复制活动主库 `spec.db`。

---

## 目录结构

```text
src/
  server.mjs          HTTP 服务、严格 CSP/Host/Origin 与静态资源托管
  auth.mjs            Cloudflare Access JWT Fail-closed 校验中间件
  store.mjs           SQLite WAL 存储、幂等事务、并发互斥与自动归档
  spec-contract.json  系统唯一 PRD 结构规范与示例（动态下发给 Agent）
  validator.mjs       纯确定性 Schema 校验器（零 LLM）
  importer.mjs        只读 HTML 解析与 Base64 图片剥离去重
  structure.mjs       通用章节/模块/决策卡结构解析
  migration.mjs       幂等 Schema 迁移
  revisions.mjs       不可变轮次与乐观锁
  backup.mjs          同快照备份与逐文件哈希校验
  favicon.mjs         中性默认图标（支持 FAVICON_PATH 外部挂载覆写）
public/
  index.html / style.css / app.js / annotations.js / lightbox.js
scripts/
  spec-cli.mjs / spec-cli.ps1 / spec-remote.mjs / import-prd.mjs / backup.mjs
deploy/
  Dockerfile / docker-compose.yml / .env.example / backup.sh / DEPLOYMENT-RUNBOOK.md
tests/                单元测试、并发反例、XSS/鉴权/CLI/UI 回归测试
```

---

## 运行测试

```bash
npm test
```
> 浏览器 UI 测试依赖 Playwright Chromium；其余单测、鉴权、迁移、并发与脱敏测试可在 Node.js `>= 22.16` 环境直接运行。

---

## 安全提醒

- 本工具设计用于**内部非敏感产品规范资产**，请勿在 PRD 正文或批注中录入生产密码、私钥、Token 或客户明文 PII。
- 本开源仓库不含任何公司品牌图标、私有部署配置、真实域名或业务数据；部署时请务必通过环境变量和外部挂载注入自己的配置与品牌资产。

## License

[MIT](LICENSE)
