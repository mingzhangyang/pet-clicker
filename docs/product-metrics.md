# Product Metrics Runbook

Pet Clicker 使用 Workers Analytics Engine 记录方向性产品指标。指标不是计费账本，不用于
承诺曝光或结算。数据保留三个月。

## 隐私边界

数据点只包含事件名、来源、结果、固定 schema 版本、计数 `1`，以及在宠物相关事件中
使用的公开随机 `petId`。禁止写入：

- visitor ID 或 owner ID；
- owner token、邮箱、IP 或网络摘要；
- User-Agent、精确位置或城市；
- 宠物图片、昵称、简介或审核理由。

删除宠物会立即删除业务数据库和图片中的资料；历史产品事件中的随机 `petId` 最多保留
三个月后由 Analytics Engine 自动过期。

## 数据结构

Dataset：`pet_clicker_product_events`

| 字段 | 含义 |
| --- | --- |
| `index1` | 公开 `petId`；无宠物的事件为 `global` |
| `blob1` | 事件名 |
| `blob2` | 来源，没有则为空字符串 |
| `blob3` | 结果，没有则为空字符串 |
| `blob4` | schema 版本 `v1` |
| `double1` | 固定为 `1` |

客户端事件：`app_loaded`、`map_viewed`、`meet_another_clicked`、
`publish_dialog_opened`、`owned_pet_viewed`、`pet_impression`、
`pet_page_viewed`、`pet_share_landing`、`pet_share_started`、`pet_share_completed`、
`first_pet_interaction`、`level_completed`、`empty_state_viewed`、
`empty_state_publish_clicked`、`publish_form_started`、
`publish_form_submit_attempted`、`publish_form_failed`、`campaign_landing`、
`fact_card_unlocked`、`fact_collection_opened`、`fact_source_opened`、
`streak_milestone_reached`。

`campaign_landing` 仅在首页 URL 带有受支持的 `utm_source` 时记录。来源是代码中的固定白名单，
不保存任意参数值、完整 URL 或 Referrer；周报按渠道汇总，用于比较零预算推广效果。

`share_dialog_opened` 是 `publish_dialog_opened` 上线前使用的旧名称。周报会把两者合并，
但新客户端不得继续发送旧事件。

服务端事件：`pet_click_accepted`、`upload_accepted`、`pet_published`、
`pet_rejected`、`pet_sent_to_review`、`report_accepted`、`stream_connections`（并发 WebSocket 连接量表，读数位于 `double2`，按 `MAX`/`AVG` 查询，见 `docs/click-object-capacity.md`）。

`pet_impression` 仅在公开宠物图片加载完成后记录，来源为 `initial`、
`meet_another`、`map_location`、`pet_page` 或 `shared_link`。专属页若带固定
`?ref=share` 则记为 `shared_link`，否则记为 `pet_page`。地图至少 50% 可见并持续一秒才记录
`map_viewed`，每次页面加载最多一次。

分享事件携带公开随机 `petId` 和来源 `home` 或 `pet_page`。
`pet_share_completed` 的结果只能是 `native` 或 `clipboard`。用户取消系统分享以及手动
复制链接不会记录为完成，指标不得解释为收件人实际打开了链接。

宠物分享链接统一附带固定白名单参数 `?ref=share`。成功打开仍公开的宠物专属页时，
额外记录 `pet_share_landing`，只保存公开 `petId` 和固定来源 `share`；任意其他
`ref` 值、完整 URL、Referrer、visitor / owner 标识都不会进入指标。该事件用于区分
“普通专属页访问”和“带分享标记的回流”，但不是对某一次分享或某个收件人的一对一归因。

`first_pet_interaction` 每次页面加载最多记录一次；`level_completed` 每完成一级记录一次。
`fact_card_unlocked` 只记录本次升级实际获得的新卡，不记录上线时按已有等级补发的卡；
`fact_collection_opened` 和 `fact_source_opened` 每次页面加载最多各记录一次，且不包含卡片 ID、
等级或访客标识。`streak_milestone_reached` 仅在达到连续到访里程碑（3/7/14/30/60/100 天）时记录，
不包含具体天数、日期或访客标识。

全球里程碑使用 `global_milestone_viewed`、`global_milestone_share_started` 和
`global_milestone_share_completed`。展示按本次页面中的已达阈值去重；只有系统分享成功或
剪贴板写入成功才算完成，取消和手动选择不算完成。这些事件不包含阈值、访客标识或分享正文，
也不能证明收件人实际打开链接。产品实施及实验顺序见 `docs/trust-retention-growth.md`。
空状态展示与其中的发布按钮分别记录 `empty_state_viewed` 和
`empty_state_publish_clicked`。`publish_form_started` 在每次打开表单后的第一次编辑时记录，
`publish_form_submit_attempted` 每次提交记录。`publish_form_failed` 的结果严格限制为
`validation`、`image_processing`、`turnstile`、`rate_limited`、`network` 或
`server`，不包含字段值、宠物资料、语言或浏览器标识。`image_processing` 表示浏览器
在本地裁剪或编码照片时失败，与服务端拒绝无关。

## 查询

本地只读报告：

```bash
ANALYTICS_ACCOUNT_ID=d7eff6e2aeb583f893a249d84d6e700a \
ANALYTICS_READ_TOKEN=... \
npm run metrics:report -- --days 7 --format text
```

`--days` 允许 1–90，`--format` 允许 `text` 或 `json`。Token 只需要
`Account Analytics: Read` 权限，不得提交到仓库。

所有计数查询必须使用：

```sql
SUM(_sample_interval * double1)
```

直接使用 `COUNT(*)` 会在 Analytics Engine 采样后低估事件量。

## 每周邮件

- Cron：`0 13 * * MON`，即每周一 13:00 UTC。
- 收件人与发件人：`report@petclicker.app`。
- 范围：过去 7 天，与此前 7 天比较。
- 内容：活动量、推广渠道到达、首次互动、升级与知识卡参与度、空状态投稿、发布表单开始/提交/失败漏斗、地图到达、
  宠物分享完成率、分享标记回流、专属页访问、曝光来源、点击/曝光、审核结果、Top 10 宠物和曝光集中度。
- 指标为空时仍发送零数据报告，便于确认调度正常。
- 任一 SQL 查询失败时不发送残缺报告，只记录结构化错误。

生产部署前：

1. 在 Email Routing / Email Service 中验证 `report@petclicker.app` 的收发能力。
2. 创建仅含 `Account Analytics: Read` 的 API token。
3. 运行 `npx wrangler secret put ANALYTICS_READ_TOKEN`。
4. 部署后触发若干真实事件，等待 dataset 可查询，再用本地脚本验证。

## 解释限制

- `app_loaded` 是页面加载事件，不是去重访客。
- `owned_pet_viewed` 是查看次数，不是独立回访 owner。
- 客户端事件可能因离线、页面关闭或拦截而丢失。
- 服务端事件比客户端事件可靠，但仍是方向性分析，不是财务账本。
- Top 10 曝光占比用于发现不均衡，不代表宠物质量。
