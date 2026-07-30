# Pet Clicker

Pet Clicker 是一个部署在 Cloudflare Workers 上的全球宠物互动小游戏。访问者可以随机
遇见其他用户公开分享的宠物、为它增加互动数，也可以不注册账号直接提交自己的宠物。
公开界面支持 English / 中文切换；语言、声音和本机 Level/Affection 进度只保存在当前
浏览器的 `localStorage` 中。

正式域名为 `https://petclicker.app`，由 Lingming 以
[Orangely](https://orangely.xyz/) 品牌运营，隐私与内容处理邮箱为
`privacy@petclicker.app`。

## 架构

- React + Vite：多页面前端（游戏、隐私、条款、私密人工审核页）。
- Durable Object：精确保存全局点击数，并通过可休眠 WebSocket 广播实时事件。
- D1：保存匿名所有者、宠物资料、审核任务和举报记录。
- GeoNames 本地索引：把浏览器端已降精度的坐标解析为可公开的近似城市，无运行时第三方请求。
- R2：保存服务器移除元数据并重新编码后的 WebP 宠物图片。
- Cloudflare Images binding：解码、校验并限制图片最大边长为 1024px。
- Cloudflare Queue + Workers AI：异步执行多模态安全审核。
- Cloudflare Email Service：把不确定的上传或举报发送给人工审核者。
- Workers Analytics Engine：保存不含访客或 owner 标识的产品事件和公开宠物曝光。
- Turnstile：保护上传和举报接口。
- Workers Rate Limiting binding：在业务处理前分别限制点击、上传、位置解析、举报和指标入口。
- Cron Trigger：每天清除过期内容，每周发送内部产品指标报告。

匿名所有权通过浏览器生成的 256-bit 随机密钥实现。原始密钥只保存在该浏览器的
`localStorage`，D1 仅保存 SHA-256 摘要。拥有密钥的浏览器可以查看审核状态、替换或
永久删除宠物。

## 内容生命周期

1. 浏览器上传 JPEG、PNG、WebP 或 GIF（最大 10 MB）以及昵称、简介和发布同意；
   也可主动授权定位，浏览器先把坐标舍入到 0.5° 网格，再由本地 GeoNames 索引解析城市。
2. Worker 验证 Turnstile 和输入，经 Images binding 解码并重新编码为静态 WebP，
   然后写入私有 R2 bucket；原文件不保留。
3. Queue 调用 Workers AI 审核图片和文字。明确安全的内容自动发布，明确违规的内容
   拒绝并删除图片，不确定内容进入人工审核。
4. 人工审核邮件只包含一次性链接。令牌放在 URL fragment 中，不进入普通 HTTP
   请求日志；链接七天过期，决策后立即失效。
5. 审核通过的宠物拥有不被搜索引擎收录的公开分享页；主人或访客可以通过系统分享面板
   或复制链接发送给他人。
6. 公开宠物在 90 天后过期。提交者也可随时使用浏览器里的匿名密钥删除全部相关数据；
   替换、删除、移除或过期后，旧分享链接不再显示宠物资料。

一个匿名所有者同一时间最多有一个公开宠物和一个待审替换版本。替换版本通过审核前，
旧宠物继续公开；新版本批准后旧图片才会被移除。

## 本地开发

需要 Node.js 22+。

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

`worker/location-data.generated.ts` 是已提交的运行时城市索引。需要更新 GeoNames
快照时运行 `npm run locations:data`；普通构建与生产请求不会下载或调用 GeoNames。

`.dev.vars.example` 使用 Cloudflare 官方的测试 Turnstile 密钥。它只能用于本地测试，
不能用于生产。Images、Workers AI、Queue 和 Email 等托管绑定需要相应 Cloudflare
资源；不测试上传时可以在 `wrangler.jsonc` 临时把 `COMMUNITY_PETS_ENABLED` 设为
`false`，游戏全局点击功能仍可运行。

本地 Durable Object、D1 和 R2 数据位于 `.wrangler/`，不会提交到 Git。应用 D1
迁移：

```bash
npm run d1:migrations:apply:local
```

## 验证

```bash
# 生成 binding 类型、三套 TypeScript 检查、Workers 测试、生产构建和资产审计
npm run verify

# 单独执行测试
npm test

# Chromium 响应式、键盘、双语与 axe 无障碍回归
npm run test:e2e
```

测试使用 `wrangler.test.jsonc`，在隔离的 Workers 运行时中自动应用 D1 migrations，
不会调用远程 AI、Images 或邮件服务。

只读查询最近的产品指标：

```bash
ANALYTICS_ACCOUNT_ID=... ANALYTICS_READ_TOKEN=... \
  npm run metrics:report -- --days 7 --format text
```

完整口径和部署步骤见 [`docs/product-metrics.md`](docs/product-metrics.md)，盈利方向与
暂缓项见 [`docs/monetization-strategy.md`](docs/monetization-strategy.md)。

## Cloudflare 资源

当前 `wrangler.jsonc` 已绑定目标账号中的以下资源：

- D1 `pet-clicker-community`（已记录 `database_id`；部署前需应用全部 migrations）；
- R2 bucket `pet-clicker-pets`；
- Queues `pet-moderation` 和 `pet-moderation-dlq`；
- 正式 Turnstile site key；`TURNSTILE_SECRET` 以 Worker secret 保存。
- Analytics Engine dataset `pet_clicker_product_events`；
- 五个 Rate Limiting namespace，分别用于点击、上传、举报、位置解析和指标入口。

若要部署到另一个 Cloudflare 账号，先确认资源名称没有冲突，再重新创建：

```bash
npx wrangler login
npx wrangler d1 create pet-clicker-community
npx wrangler r2 bucket create pet-clicker-pets
npx wrangler queues create pet-moderation
npx wrangler queues create pet-moderation-dlq
```

把新账号中 `wrangler d1 create` 输出的 `database_id` 替换到 `wrangler.jsonc` 中
`COMMUNITY_DB` 对应项，然后执行：

```bash
npm run d1:migrations:apply:production
```

正式开放社区功能前还需在 Cloudflare 控制台确认：

1. Turnstile widget 允许 `petclicker.app`；若更换 widget，把新 site key 写入
   `TURNSTILE_SITE_KEY`，并安全更新 secret：

   ```bash
   npx wrangler secret put TURNSTILE_SECRET
   ```

2. 启用 Cloudflare Images 和 Workers AI。
3. 为域名启用 Email Routing / Email Service，验证 `review@petclicker.app` 发件地址
   和 `privacy@petclicker.app` 收件地址。若使用其他地址，同时修改
   `REVIEW_SENDER`、`REVIEW_DESTINATION` 及 `send_email` allowlist。
4. 验证 `reports@petclicker.app` 的收发能力，并创建只有
   `Account Analytics: Read` 权限的 token：

   ```bash
   npx wrangler secret put ANALYTICS_READ_TOKEN
   ```

5. 检查 `PUBLIC_BASE_URL`、`ANALYTICS_ACCOUNT_ID` 和报告邮箱配置。
6. 如果邮件或审核流程尚未就绪，先把 `COMMUNITY_PETS_ENABLED` 改为 `false`；
   完成部署冒烟测试后再切换为 `true` 开放社区上传。
7. `PET_LOCATIONS_ENABLED` 可独立控制新位置入口；迁移和法律页面部署完成前保持关闭。
8. 使用一条 Cloudflare WAF Rate Limiting 规则合并保护 `/api/pets` 和
   `/api/pets/*/report`，作为 Turnstile 与应用校验之外的边缘防护；高频
   `/api/click` 由 Worker binding 单独处理。

项目内的 Workers Rate Limiting 配置为：

- 点击：每个匿名浏览器 ID 每 10 秒 60 次；
- 上传：每个网络摘要每分钟 5 次；
- 举报：每个网络摘要每分钟 10 次；
- 位置解析：每个网络摘要每分钟 10 次。
- 产品指标：每个网络摘要每分钟 120 次。

超限请求在进入 Durable Object、Turnstile、D1、R2 或 Queue 前返回 `429` 和
`Retry-After`。Rate Limiting API 是按 Cloudflare 数据中心本地、最终一致的防滥用
控制，不应被用于精确计费。

资源就绪后可预览和部署：

```bash
npm run preview
npm run deploy
```

## API

- `GET /api/config`：返回社区开关和公开 Turnstile site key。
- `POST /api/locations/resolve`：把浏览器端 0.5° 网格坐标解析为本地城市 ID。
- `POST /api/click`：接收 `{eventId, count: 1, lat, lng, petId?}`；更新全局计数，
  若宠物仍公开则同时更新该宠物计数。
- `POST /api/metrics`：接收严格白名单的聚合产品事件；不接收 visitor 或 owner 标识。
- `GET /api/stream`：WebSocket；发送当前全局计数并广播真实点击事件。
- `GET /api/pets/random?exclude=<id>&location=<id>`：随机返回未过期的公开宠物，
  可按公开城市筛选。
- `GET /api/pets/map`：返回已发布宠物按公开城市聚合的地图数据。
- `GET /api/pets/:id`：返回一只未过期公开宠物的资料。
- `GET /api/pets/:id/image`：返回公开宠物的 WebP 图片。
- `GET /api/pets/:id/share-image`：返回用于社交预览的 1200×630 JPEG。
- `POST /api/pets`：multipart 上传；需要 Turnstile，可携带匿名 owner bearer token
  替换已有宠物。
- `GET|DELETE /api/my-pet`：使用 owner bearer token 查看状态或永久删除。
- `GET /api/my-pet/image`：使用 owner bearer token读取自己的待审或公开图片。
- `POST /api/pets/:id/report`：举报公开宠物，需要 Turnstile。
- `GET /pet/:id/`：宠物专属互动与分享页面，使用动态 Open Graph 元数据并禁止搜索收录。
- `/api/review/*`：一次性人工审核会话、私有图片和决策接口。

分享宠物时可选择城市级位置：精确浏览器坐标不会离开设备，D1 只保存规范化城市及城市点。
点击访客不会被定位；无位置宠物的实时脉冲仍使用随机坐标。
全局精确计数由固定的 `global-v1` Durable Object 串行协调。若未来需要极高写入吞吐，
可改为分片计数与周期聚合，并接受短时间内的近似总数。
