# 香港市场洞察站

完整团队网站的 GitHub 迁移版。包含 App 指标、小红书搜索指数、笔记与口碑统计、灵犀赛道报告、小红书洞察周报。保留历史数据、日历筛选、周新增与周均 DAU、趋势图、笔记好中差评筛选及 PDF 阅读。

## 数据与访问

- `site/data/` 仅保存 AES-256-GCM 加密的业务数据及 PDF。团队访问密钥不在仓库或网页源码里。
- 同事使用完整团队链接解锁，无需登录 GitHub 或 ChatGPT。持有链接的人可读取数据，应仅在公司内分享。
- 此机制是团队链接访问，不是逐人公司身份验证。取消某个人的访问需更换团队密钥并重新加密全部资料；公开仓库的历史密文会一直存在。
- 月狐密钥仅保存在 GitHub Actions Secrets，前端不请求月狐，也不接触月狐密钥。
- 未审阅草稿、桌面工作文件和飞书机器人凭据不在团队网站中。

## GitHub 设置

1. 仓库 Settings → Secrets and variables → Actions 设置 `TEAM_ACCESS_KEY`、`MOONFOX_DEV_KEY`、`MOONFOX_DEV_SECRET`。团队密钥须与导出时相同。
2. Settings → Pages → Source 选择 GitHub Actions。GitHub Free 的私有仓库不能启用 Pages；需确认采用公开的加密仓库，或升级支持私有仓库的方案。即使私有仓库发布，普通 Pages 网站仍不是公司身份登录站。
3. Actions → Update MoonFox and publish website → Run workflow。
4. 成功后使用 Pages 返回的地址，加原团队链接中 `#moonfox?team=...` 部分给同事。

## 自动更新

GitHub 云端直接连接月狐官方 API，不依赖本机或 ChatGPT，也不增加其他平台账号。主工作流在每小时第 17、47 分钟尝试触发，距离上次成功任务的开始不足 45 分钟时跳过，目标约每小时取数一次；失败后 10 分钟即可重试。另一个补查工作流在第 7、37 分钟检查：超过 90 分钟没有成功、10 分钟没有新尝试、且没有排队或运行中的主任务时，使用 GitHub 自带的临时授权发起主任务。两者都依赖 GitHub 调度，可能延迟或漏触发，不保证严格每小时完成。补查不是独立于 GitHub 的保障。

App 指标按月狐已发布的日度/月度记录显示，回查 35 天以覆盖后续修订，并保留完整历史。单次网络错误、429 和临时服务器错误最多重试两次。6 个 App 全部成功后才替换数据，失败保留旧数据、公开错误状态但不记录密钥或响应正文。网站分别显示日新增、DAU 最新日期、全部 App 同日齐全日期与最近成功检查时间。周维度仅显示已结束的完整自然周，日度已更新不代表周末日期同时推进；缺数保持缺失。

网页可见时每分钟检查发布版本，回到页面也会检查。新的 App 密文通过哈希校验和解密后自动更新图表、表格，保留当前筛选；只有状态变化时仅更新时间。小红书资料更新提示点击载入，避免打断阅读。刷新按钮和浏览器刷新均只读取已发布资料，不会直接调用月狐 API。立即取数的入口是「手动检查月狐」：维护人登录现有 GitHub 账号，在 Actions 页面点击 Run workflow；成功部署后网页自动载入。浏览者无需 GitHub 账号。月狐密钥、团队密钥、GitHub 临时授权均不进入前端。

小红书资料按用户提供并复核的材料更新，不由月狐更新。市场动态板块已按用户要求于 2026-11-30 从网站移除；旧 #feed 等入口转到 App 指标。历史市场资料保留为归档，不对外展示，也不再承诺每日更新。周报周一 15:00 自动任务已于 2026-11-23 取消。用户放好材料后明确要求出刊、更新，Agent 才开始；先待审，明确批准后归档，群发另需指令。本工作流仅自动检查月狐和部署已提交的网站文件，不生成或批准周报。

## 本地维护

要求 Node.js 22，无第三方运行依赖。

```text
node scripts/export-local.mjs <本地观察站文件夹> <公司团队链接.url文件>
npm test
npm run build
```

以上 export-local 仅用于首次迁移；日常周更新从最新 main 开始，用 merge-week 合并，不能用旧全量快照覆盖最新月狐和已归档资料。不要提交原始 Excel、PDF、`.env`、含团队密钥的链接或截图。网页目录为 `dist`。所有相对路径兼容 GitHub 项目子路径。

每周更新已核对的小红书笔记与搜索指数时，先取得现行版本的加密 catalog，再运行：

```text
node scripts/merge-week.mjs <现行catalog.enc> <本地本期资料.json> <公司团队链接.url> site/data/catalog.enc
```

本期资料须包含完整分类和原帖快照。此操作合并历史，保留现行月狐文件和团队周报归档；待审 PDF/HTML 不进入团队网站。仅提交生成的密文及不含资料的代码。私人待审站已关闭匿名访问，旧 hkbeat.abrdns.com 域名已解绑。

GitHub 内地可达性需要实际网络验收，部署成功不代表所有内地网络可访问。

## 用户确认后的归档

Agent 的 `weekly_delivery.py snapshot` 调用 merge-week.mjs，合并已复核笔记、搜索及可选的灵犀原刊摘要；archive-reports.mjs 为原刊和已批准周报生成密文。`weekly_delivery.py archive` 仅在收到具体版本的批准后调用，归档 PDF、HTML 和证据，并生成私有发布清单。

```text
node scripts/archive-reports.mjs <私有发布清单.json> <团队链接.url>
```

清单的 reports 项含 kind/start/end/pdf/sha256；weekly 要求 userConfirmed=true，lingxi 原刊要求 sourceReviewed=true。清单和原件保持在仓库外，只提交生成的 catalog.enc 和指定 PDF 密文。脚本不会发送消息或 push。提交前保留最新 main 的 app.enc/status.json，部署后核对线上 manifest 与密文哈希。公司完整流程见 Agent 根目录「交接给公司内部AI.md」。

