# Pet Clicker

Pet Clicker 是一个部署在 Cloudflare Workers 上的全球宠物互动小游戏。访问者可以随机
遇见其他用户公开分享的宠物、为它增加互动数，也可以不注册账号直接提交自己的宠物。
公开界面支持 English / 中文切换和浅色 / 深色主题切换；语言、主题、声音和本机
Level/Affection 进度只保存在当前浏览器的 `localStorage` 中。

正式域名为 `https://petclicker.app`，由 Lingming 以
[Orangely](https://orangely.xyz/) 品牌运营，隐私与内容处理邮箱为
`privacy@petclicker.app`。

## 架构

- React + Vite：多页面前端（游戏、产品介绍、隐私、条款、私密人工审核页）。
  产品介绍页 `/about/` 从页头设置菜单进入，与首页一样允许搜索引擎收录。
- 内容站 `/journal/`：构建期由 Markdown 生成的静态页，正文直接写进 HTML，
  只加载约 1 KB 的 JavaScript（引入样式表并应用已存的主题）。详见下面的「内容站」。
- 主题：`src/index.css` 的 `:root` 用 `light-dark()` 一次性声明浅色 / 深色两套语义色标
  （`--canvas`、`--surface`、`--ink-*`、`--accent-*` 等），再由 `@theme inline` 暴露成
  `bg-canvas`、`text-ink-muted` 这类 Tailwind 工具类。默认跟随系统；`src/lib/theme.ts`
  在用户手动切换后写入 `localStorage` 并给 `<html>` 加 `data-theme`，该属性只改
  `color-scheme`，调色板本身不重复定义。
- Durable Object：精确保存全局点击数，缓冲每只宠物的互动数，并通过可休眠 WebSocket
  广播实时事件。
- D1：保存匿名所有者、宠物资料、审核任务、举报记录，以及每月一次的社区规模
  汇总统计（只有计数，不含宠物或所有者标识，长期保留）。
- GeoNames 本地索引：把浏览器端已降精度的坐标解析为可公开的近似城市，无运行时第三方请求。
- R2：保存服务器移除元数据并重新编码后的 WebP 宠物图片。
- Cloudflare Images binding：解码、校验并限制图片最大边长为 1024px。
- Cloudflare Queue：把每份投稿和举报异步转交人工审核。Workers AI 预筛由
  `AI_MODERATION_ENABLED` 控制，当前为 `false`（全部人工审核）。
- Cloudflare Email Service：把待审的上传和举报发送给人工审核者。
- Workers Analytics Engine：保存不含访客或 owner 标识的产品事件和公开宠物曝光。
- Turnstile：保护上传和举报接口。
- Workers Rate Limiting binding：在业务处理前限制点击、上传、位置解析、举报、指标、
  随机取宠物、地图和分享卡片图入口。
- Cron Trigger：每天清除过期内容，每周发送内部产品指标报告，每月 1 日记录一次
  社区汇总统计。公开宠物 90 天后即被删除，这份统计是早于该窗口的唯一记录。

匿名所有权通过浏览器生成的 256-bit 随机密钥实现。原始密钥只保存在该浏览器的
`localStorage`，D1 仅保存 SHA-256 摘要。拥有密钥的浏览器可以查看审核状态、替换或
永久删除宠物。

## 内容站 `/journal/`

站点其余部分都是客户端渲染的，正文不出现在服务器返回的 HTML 里。这对游戏没有影响，
对文章却是致命的：Google 以外的搜索引擎、社交平台的抓取器，以及各家 AI 爬虫读的都是
HTML 而不是渲染后的 DOM。所以文章页在构建之前就生成好，正文已经在标记里。

- 写作：`content/journal/<slug>.md`，格式和字段见 `content/journal/_README.md`。
  文件名就是网址；下划线开头的文件是草稿，不发布。
- 生成：`npm run journal:build` 写出 `journal/<slug>/index.html`、`public/sitemap.xml`
  和 `public/journal/feed.xml`（Atom）。**产物需要一并提交**，这和
  `worker/location-data.generated.ts` 的做法一致：内容改动可审查，且 Tailwind 在
  构建开始前就能扫到生成的标记。
- 校验：`npm run verify` 里的 `generate-journal.mjs --check` 会在 Markdown 改了却忘了
  重新生成时失败。删掉某篇的 Markdown 再生成，对应的页面目录也会被清掉。
- 纯逻辑在 `shared/journal.js`（普通 JS，Node 脚本和 Vitest 都直接 import），
  页面模板复用法律页的 `.legal-document` 排版样式。
- 内容站只有英文，页面上没有语言 / 主题切换按钮（切换器是 React 组件，会把整个运行时
  拖进来）；主题仍然跟随系统和已存的手动选择。
- 一篇文章都没有时，`/journal/` 仍会生成，但标记为 `noindex` 且不进 sitemap——
  空页面不该被收录，而它的存在让整条构建链路从第一天起就被验证到。

## 内容生命周期

1. 浏览器上传 JPEG、PNG 或 WebP（最大 10 MB）以及昵称、简介和发布同意；
   也可主动授权定位，浏览器先把坐标舍入到 0.5° 网格，再由本地 GeoNames 索引解析城市。
2. Worker 验证 Turnstile 和输入，经 Images binding 解码并重新编码为静态 WebP，
   然后写入私有 R2 bucket；原文件不保留。
3. Queue 把投稿转入人工审核队列并发出审核邮件。若 `AI_MODERATION_ENABLED` 为
   `true`，则先由 Workers AI 预筛：明确安全的自动发布，明确违规的拒绝并删除图片，
   不确定的才进入人工审核。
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
不能用于生产。Images、Queue 和 Email 等托管绑定需要相应 Cloudflare
资源；不测试上传时可以在 `wrangler.jsonc` 临时把 `COMMUNITY_PETS_ENABLED` 设为
`false`，游戏全局点击功能仍可运行。

本地 Durable Object、D1 和 R2 数据位于 `.wrangler/`，不会提交到 Git。应用 D1
迁移：

```bash
npm run d1:migrations:apply:local
```

## 验证

地图可信度、奖励提示、全球里程碑及小规模推广实验的实施边界和发布检查见
[`docs/trust-retention-growth.md`](docs/trust-retention-growth.md)。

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
- 八个 Rate Limiting namespace，分别用于点击、上传、举报、位置解析、指标入口、
  随机取宠物、宠物地图和分享卡片图。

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

2. 启用 Cloudflare Images。仅在打算把 `AI_MODERATION_ENABLED` 设为 `true` 时才需要
   启用 Workers AI。
3. 为域名启用 Email Routing / Email Service，验证 `review@petclicker.app` 发件地址
   和 `privacy@petclicker.app` 收件地址。若使用其他地址，同时修改
   `REVIEW_SENDER`、`REVIEW_DESTINATION` 及 `send_email` allowlist。
4. 验证 `report@petclicker.app` 的收发能力，并创建只有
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
- 随机取宠物：每个网络摘要每分钟 120 次；
- 宠物地图：每个网络摘要每分钟 30 次（最重的 D1 聚合查询）；
- 分享卡片图：每个网络摘要每分钟 60 次（每次未命中缓存都是一次计费的 Images 变换）。
- 私有 owner / 审核读取：每个网络摘要每分钟 120 次；
- 公开宠物资料与分享页：每个网络摘要每分钟 180 次。

超限请求在进入 Durable Object、Turnstile、D1、R2 或 Queue 前返回 `429` 和
`Retry-After`。Rate Limiting API 是按 Cloudflare 数据中心本地、最终一致的防滥用
控制，不应被用于精确计费。所有 JSON 接口还会按流读取并执行独立的字节上限；即使客户端
省略 `Content-Length` 或使用 chunked body，也会在解析大对象前返回 `413`。

资源就绪后可预览和部署：

```bash
npm run preview
npm run deploy
```

## 数据读写约定

- **点击不写 D1。** `/api/click` 只写全局 Durable Object：它缓存宠物的公开状态与
  位置（TTL 30 秒），把互动数缓冲在自己的 SQLite 里，再由 alarm 每 10 秒批量写回
  D1。因此 `pets.pet_count` 最终一致，最多滞后一个刷新周期；受影响的是随机宠物、
  分享页和 `/api/pets/map` 的展示值，而 `/api/click` 的响应仍是实时值。缓冲量存在
  Durable Object 的持久化存储中，对象被驱逐后由 alarm 唤醒继续写回。
  写回是 at-least-once：若 alarm 已经写进 D1、但在扣减本地 `pending` 前崩溃，DO 会回滚
  本地写并重试，那一批 delta 会被重复计入。`pet_count` 是展示用计数器，这个偏差可以接受，
  换取的是崩溃时绝不丢失点击。
- **广播按 200ms 合流。** 单个 Durable Object 是单线程的、官方软上限 1000 请求/秒，
  而逐次广播的开销是「点击数 × 连接数」。`pet-clicker.ts` 把点击缓冲成帧再发，于是开销变成
  「连接数 × 固定频率」。缓冲只在内存里：每帧都带当前全局总数，丢一帧只丢几个装饰性的地图
  光点，计数不会漂移。合流用 `setTimeout` 而非 `setAlarm`——一个对象只有一个 alarm，
  已经归 D1 回写使用。
- **审核下架立即生效。** `approvePet` / `rejectPet` 会同时清掉 Durable Object 的
  点击缓存和当前数据中心的图片 Cache API 条目，不必等 TTL 过期。其他数据中心最多保留
  5 分钟，浏览器不再自行保存公开原图。
- **Worker 响应不会被 CDN 自动缓存。** 公开图片和分享卡片图都显式走 `caches.default`，
  否则每次浏览都是一次 D1 读加一次 R2 GET。边缘 TTL 都取 300 秒；公开原图对浏览器使用
  `private, no-store`，Cache API 内部另存共享响应，不把边缘 TTL 发给浏览器。
- **点击限流有两道。** 每访客那道的键取自客户端可自选的 `X-Pet-Visitor-Id`，单靠它换个
  UUID 就能绕过；`CLICK_NETWORK_RATE_LIMITER` 按 IP 兜底，是不能被轮换掉的那道。
- **R2 孤儿对象每日对账。** 上传先写 R2 再写 D1，两者之间进程若中断，对象会暂时没有
  数据库指针。每日清理会分页列出 `pets/` 对象，只删除上传已超过 24 小时且仍未被任何
  `pets.image_key` 引用的对象；24 小时宽限避免碰到尚未完成数据库批次的请求。
- **D1 每条语句最多 100 个绑定参数。** 任何按 id 列表批量读写的地方都必须分块，
  参见 `worker/storage-batches.ts` 中的 `D1_PARAM_LIMIT`。R2 单次 `delete()` 最多
  1000 个 key，对应 `worker/community/images.ts` 和维护任务中的批次上限。
- **外键子键必须有非 partial 索引。** D1 默认强制外键，而 SQLite 不会用 partial index
  执行 `ON DELETE` 动作——少一条索引，每删一行 `pets` 就会全表扫描一次子表。新增指向
  `pets` 或 `owners` 的外键时，务必在 migration 里补一条普通索引，参见
  `migrations/0004_fk_and_cleanup_indexes.sql`。
- **先删 R2 再删 D1 行。** 数据库行是找到 R2 key 的唯一指针，先删行会让对象永远
  无法回收。清理 cron 和 `DELETE /api/my-pet` 都遵循这个顺序。
- **分享卡片图缓存 5 分钟。** `/api/pets/{id}/share-image` 每次未命中都是一次计费的
  Cloudflare Images 变换，因此用 Cache API 缓存 300 秒。同一个 pet id 的卡片内容不变
  （替换宠物会产生新 id），代价是**被下架的宠物最多还能在社交预览里出现 5 分钟**——
  分享页本身会立刻停止解析。错误响应不缓存，所以新通过审核的宠物即时可见。
- **地图聚合缓存 60 秒。** `/api/pets/map` 对全部公开宠物分组，开销随社区规模增长；
  Worker 用按分钟归一化的 Cache API key，查询参数不能制造无限缓存变体，同一数据
  中心一分钟内只需执行一次 D1 聚合。城市宠物数和爱意数都只采用这份 snapshot，
  因此允许最多约一分钟延迟；WebSocket 只负责实时脉冲和全局计数，不再叠加城市总数。
  这样避免为展示级实时性引入额外的一致性协议；限流仍是缓存未命中时的后备保护。

## 上线前检查

```bash
npm run verify

# 确认生产库已应用全部 migrations
npx wrangler d1 migrations list pet-clicker-community --remote

# 0001 里的 PRAGMA 在 D1 中是 no-op，确认外键级联（删除所有者时连带删除宠物）生效
npx wrangler d1 execute pet-clicker-community --remote --command "PRAGMA foreign_keys"
```

同一套 `npm run verify` 由 `.github/workflows/verify.yml` 在每个 pull request 和
`main` push 上强制执行；失败时保留 Playwright trace 与截图供排查。

部署后观察一次每日清理 cron 的 `pet_cleanup_complete` 日志，以及首个刷新周期后
`pets.pet_count` 是否正常增长。

已知的后续扩容点：`/api/pets/map` 每个一分钟缓存窗口未命中都会对全部公开宠物做一次
聚合，开销随宠物数线性增长（2 万只时约 2.3 ms/次）。目前靠缓存和限流控制；如果地图
成为主要入口，下一步是把聚合结果定时物化。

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
