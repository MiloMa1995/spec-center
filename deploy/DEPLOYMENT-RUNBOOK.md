# Stage 2 未授权草案
不得执行服务器、DNS、Tunnel 或 Access 变更。当前仅本地 Stage 1。
候选通过 reviewer/reviewer/reviewer/reviewer 门禁并由 reviewer 专批 Stage 2 后才实施。
使用固定 Node22 补丁镜像；实际镜像可用性、Node22 API 和 bundled SQLite >=3.51.3（或有证据的官方回移修复）必须验证。当前启动检测较严格，旧 SQLite 将拒启，不得绕过。
目标 /srv/spec-center/，端口仅 127.0.0.1:3300，不改 Caddyfile。复用 Tunnel，单独创建 Access 应用/AUD，只允许创始人邮箱；确认 JWT issuer/aud/email，不使用 Bypass。
生产 AI 默认无可到达公网入口：Tunnel/Access 不得给 /api/ai/* 公开放行。当前应用只接真实 socket 精确允许列表且 Bearer 独立校验；若经 Tunnel 代理，loopback 来源无法证明远端身份。因此远程 AI 启用前须另行实现并独审更具体 Service Auth 应用、独立受众的服务断言验证和 Bearer 双校验；本版不宣称支持远程 AI。
部署前填写环境键，凭据只通过获准机制注入；容器非 root，目录属主 UID1000，128m 限额，单副本。
备份执行 node scripts/backup.mjs create /absolute/new-backup；SQLite BEGIN IMMEDIATE 阻止写，另一连接 VACUUM INTO 取得同快照并复制 docs/assets/archives，逐文件哈希、完整性、外键核验通过才发布。异常释放锁且不发布。
恢复到隔离空目录，先 verify，再核行数、启动服务、读正文/图片/归档与写合成批注，确认可用后才切换。不要单拷活动 spec.db。备份仅本地制品，不代表异机同步。
撤回仅本次新增入口和容器，保留数据，使用已核验副本恢复。所有命令须在专项授权后由运维实施。
