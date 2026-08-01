# 更新日志

## 1.0.0 — 2026-07-31

首个正式版本。此前的 Express + Gemini 原型被整体重写为部署在 Cloudflare Workers 上的
全球宠物互动游戏，域名 `https://petclicker.app`。

### 架构

- 应用迁移到 Cloudflare Workers：Durable Object 保存精确的全局点击数，并通过可休眠
  WebSocket 广播实时事件；前端改为 Vite 多页面构建，由 Workers Assets 提供。
- 数据面接入 D1（匿名所有者、宠物资料、审核任务、举报）、R2（重新编码后的 WebP 图片）、
  Cloudflare Images（解码与尺寸限制）、Queue（审核与死信队列）和 Email Service（审核通知）。
- Cron Trigger 每天清理过期内容，每周发送内部产品指标报告。

### 社区宠物

- 无需注册即可投稿宠物：匿名所有权由浏览器生成的 256-bit 密钥实现，D1 只保存 SHA-256 摘要。
- 每份投稿和举报经 Queue 转入人工审核，审核链接的令牌放在 URL fragment 中、七天过期、
  决策后立即失效。Workers AI 预筛由 `AI_MODERATION_ENABLED` 控制，首发保持关闭，全部人工审核。
- 上传前在浏览器内裁剪照片，提交的是与圆形展示一致的正方形构图。
- 审核通过的宠物拥有不被搜索引擎收录的分享页，可通过系统分享面板或复制链接发送。
- 宠物公开 90 天后过期；主人可随时替换或永久删除，旧图片在新版本通过后才移除。

### 隐私安全的位置

- 可选的位置授权：浏览器先把坐标舍入到 0.5° 网格，再由随包提交的 GeoNames 本地索引
  解析为近似城市，运行时没有第三方请求。
- 首页地图按公开城市聚合展示，`PET_LOCATIONS_ENABLED` 可独立开关该入口。

### 界面

- 全站 English / 中文切换，以及跟随系统的浅色 / 深色主题；语言、主题、声音和本机
  Level/Affection 进度只保存在 `localStorage`。
- 主题切换与其他偏好收进统一的页头设置菜单，并从菜单进入产品介绍页 `/about/`。
- 抚摸反馈重做：非语言音效、偶发的小把戏动画、双语进度文案，以及宽屏下分两栏的上传弹窗。
- 新增隐私政策、服务条款、私密人工审核页和 404 页。

### 安全与稳定性

- Turnstile 保护上传与举报接口；Workers Rate Limiting 在进入 Durable Object、D1、R2 和
  Queue 之前拦截点击、上传、举报、位置解析、指标、随机取宠物、地图和分享卡片图等入口，
  超限返回 `429` 与 `Retry-After`。
- 数据层加固：补齐外键与清理索引，删除单只宠物不再全表扫描。
- Workers Analytics Engine 记录不含访客或 owner 标识的产品事件。
- `Permissions-Policy` 放行同源定位（`geolocation=(self)`），其余摄像头、麦克风、支付和
  USB 权限保持关闭；发布门禁会校验这份响应头。

### 性能

- 点击广播按 200ms 合流，不再每次点击发一帧。
- 抚摸反馈元素用完即回收，长时间连点不再堆积 DOM 节点。
