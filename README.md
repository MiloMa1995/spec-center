# Spec Center · SYSTEM-C
仅 Stage 1 本地 MVP。Node 26.14.0/SQLite 3.54.1 已测试；代码使用 Node22 公共 API，Node22 容器仍待 Stage2 实测。
运行 npm ci，然后显式配置 AUTH_MODE=local_dev、HOST=127.0.0.1、PORT=3300，执行 npm start。默认不选择鉴权模式，缺配置拒启。请仅使用不含敏感信息的通用示例文档。
导入：npm run import -- "<只读来源.html>" DEMO V1.2.0 "Example document" "Example"。DATA_DIR 可指定本地数据目录。原文件只读，版本重复拒绝，不把输入脚本/CSS/HTML直接渲染。
已发布轮次的身份与元信息不可修改；metadata 命令返回 IMMUTABLE_REVISION。修改内容或标题须发布新轮次并保留旧轮次。
人类入口：首页 /、审阅 /review?id=1、历史 /archives；状态为待审/已定稿/已上线。选中文字点 +修改意见；图片右键定位或 +图片批注（默认中心）；抽屉可定位、改本人 open、确认后删除错标。归档冻结并导出 JSON/MD，历史不混入审阅页。
AI 本地端接口见 docs 交付说明；生产模式远程 AI 显式拒绝，启用前须补服务断言独审。
八项命令：test:import/docs/auth/ai/archive/xss/ui/deploy。浏览器测试需已安装的 Playwright Chromium。截图和日志在被 Git 忽略的 .ai-evidence/。这些是研发自测，不代替独测/设计复核/独审。
备份：node scripts/backup.mjs create <新建仓外目录>；验证：node scripts/backup.mjs verify <备份目录>。不删除已有数据，不提供删库 API。
禁止提交 data、数据库、环境密钥和日志；部署草案在 deploy/，没有任何远端操作授权。
