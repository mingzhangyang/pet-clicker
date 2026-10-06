# PetClicker 宠物专属页：产品与架构章程

> 状态：Product & Architecture Charter v1.1  
> 更新：2026-10-06  
> 取代：v1.0 implementation plan  
> 基线：以当前 `main` 的真实实现为准。本文定义产品方向、长期不变量、阶段边界和进入下一阶段前必须完成的设计门槛；**不承担未来多个阶段的完整系统规格设计。**

## 1. 这份文档负责什么

PetClicker 已经有可分享的 `/pet/{uuid}/`。接下来的目标是把它逐步扩展成：

**发现宠物 → 打开专属页 → 分享 → 外部落地 → 互动 → 在受控身份、审核和隐私边界内发生后续联系。**

本文只负责四件事：

1. 记录当前仓库已经成立的事实，避免重复建设或误解现有语义。
2. 定义后续实现不得破坏的长期产品/安全不变量。
3. 划分 Phase 1–4 的职责和退出条件。
4. 明确哪些复杂问题必须先通过独立 ADR，再允许进入实现。

本文**不**提前规定未来阶段的完整数据库 schema、状态机、token 格式、RBAC 表、异步投递协议或加密字段布局。那些设计必须在真正进入对应阶段时，结合当时仓库实现一次性完成并接受独立评审。

## 2. 当前仓库基线

以下能力已经存在，后续实现必须复用并保持兼容：

- `/pet/:id/` 已由 Worker 服务端解析，并写入逐宠 Open Graph / Twitter metadata；抓取方不需要执行 JavaScript。
- `GET /api/pets/:id/share-image` 已生成 1200×630 JPEG 分享图，并使用 Cache API。
- `GET /api/pets/:id/image` 也存在 first-party edge cache；两个图片端点都可能在宠物移除后保留当前约 5 分钟的 PoP-local stale window。
- 公开宠物页当前统一 `noindex,follow`；被移除或不存在的宠物返回不可用页并 `noindex,nofollow`。
- 专属页已有互动、分享、举报、语言/主题/声音和基础游戏进度。
- 产品分析已有 `pet_page_viewed`、`pet_share_started`、`pet_share_completed`；进入 Workers Analytics Engine，不保存 visitor / owner 标识。
- 匿名 Owner 已使用 capability secret：浏览器保存高熵随机 secret，服务端只保存摘要并在 mutation 时验证。
- `pets.pet_count` 是服务端成功互动次数，每次被接受的点击 **+1**；浏览器本地 affection 每次互动 **+5**。二者语义不同，任何 UI、OG 或分析不得混用。
- 地图城市宠物数/互动数是约一分钟聚合快照；实时点击流是另一条链路。后续不得为了“看起来实时”混淆两套口径。

因此，后续工作不是“从零建设 pet page sharing”，而是逐步增强已有链路。

## 3. 长期不变量

下面这些是产品和架构的稳定边界。后续 ADR 可以决定“怎么实现”，但不能绕过这些约束。

### A. 普通浏览保持匿名

普通访客浏览、互动、分享、举报不要求建立通用账号。

如果未来某个动作需要持续授权，应使用与该资源匹配的最小身份/能力，而不是把所有访客强制纳入统一账号体系。

### B. Owner secret 是 credential

Owner capability 必须继续满足：

- 高熵、不可猜测；
- 原文不写入服务端业务表；
- 不进入 URL、日志、Analytics、公开 HTML 或错误上报；
- 所有 Owner mutation 都由服务端重新验证；
- 知道 pet UUID 永远不能等价于拥有管理权。

### C. 每只宠物任意时刻只有一个可执行管理主体

如果未来同时存在个人 Owner 与 Organization，则一只宠物任意时刻只能有一个能执行 mutation 的 authority principal。

- authority 与 provenance 必须分开；
- authority 变化必须原子完成；
- 转移成功后旧主体立即失去该宠物写权限；
- 不允许为了迁移方便临时留下“双主写权限”。

具体 schema、pending offer、接受协议、过期/取消和审计模型不在本章程中提前规定，必须由 Phase 2 authority ADR 完整定义。

### D. 机构永远不拿到申请人的原始联系方式

如果未来开放领养咨询，MVP 固定为 relay-only：

- organization-side API 不返回申请人的原始邮箱、手机号、微信或其他直接联系方式；
- 私有联系方式不能进入公开 HTML、公开 API、Analytics 或分享卡片；
- 自由文本不能被设计成绕过 relay 的默认通道；
- 需要通知申请人时，由 PetClicker 自己完成通知。

具体 capability、验证邮件、outbox、加密、删除和 resend 协议由 Phase 3 relay ADR 定义。

### E. 先身份与审核，再开放陌生人联系

任何把陌生人连接到 Owner / Organization 的能力，顺序必须是：

**身份与权限 → 审核/举报 → 滥用防护 → 小规模灰度 → 联系入口。**

Turnstile 只能作为 anti-bot 层，不能替代 authentication / authorization。

### F. URL 必须代表真实页面状态

不能用 `history.pushState` 把地址栏伪装成 `/pet/:id/`，却继续展示与该 URL 不一致的首页状态。

只允许：

- 首页/地图保持首页 URL，并显式打开 pet page；或
- 真正进入 route-backed pet detail，使地址、刷新、后退与所见内容一致。

### G. 先测量，再放大

每个增长阶段必须同时具备与其范围匹配的最小测量闭环。

分析事件只记录完成产品判断所必需的最小字段；不为了归因建立跨会话 visitor profile。

### H. 失败时降级，不伪造

实时数据、通知或后端附加能力失败时，核心 pet page 仍应可用。

不能用假动态、旧身份、空值回写或“看起来成功”的 UI 掩盖失败。

## 4. Phase 1：Share Foundation

Phase 1 是当前下一步。范围必须严格收敛到**把已有 pet page 做成精良、身份优先的宠物专属页，并补齐传播入口与测量**，不引入 Organization、Inquiry 或 authority-transfer 数据模型。

### 4.1 OG / share contract

Phase 1 复用现有 SSR metadata 和分享图管线，只增强内容质量与可验证性：

- `og:title` / `twitter:title`：宠物名 + Pet Clicker；公开城市可在长度合适时加入。
- `og:description`：简介摘要 + 明确互动 CTA。
- canonical 指向真实 `/pet/{uuid}/`。
- 不把精确实时 `pet_count` 写进要求强一致的 metadata。
- 如需要社会证明，只使用稳定 bucket，例如 `100+`、`500+`、`1,000+`。

**Phase 1 不引入 `content_revision`、任意 `?v=` 版本协议或新的图片版本状态机。** 同宠物编辑和版本化分享图属于后续 Owner-edit 设计；等真正需要时再单独设计 cache key 与 revision contract。

### 4.2 删除/下架与图片缓存语义

当前 `/api/pets/:id/image` 和 `/api/pets/:id/share-image` 都存在约 5 分钟的 first-party Cache API window，而且 PoP-local cache delete 不是全局 purge。

Phase 1 明确接受这一现实边界：

- pet detail HTML / pet API 在删除或下架后应立即表现为不可用；
- 两个 first-party 图片端点都允许最多当前约 5 分钟的 stale edge window；
- TTL 到期后必须回源检查并停止提供已移除资源；
- 不宣称本地 `caches.default.delete` 能提供跨 PoP 即时撤销；
- 不对第三方社交平台缓存刷新时间提供 SLA。

如果未来产品要求所有 first-party 图片全局即时撤销，必须另行设计 visibility-before-cache 或 zone-level purge；不在 Phase 1 隐式承诺。

### 4.3 专属页成品化与显式“打开专属页”

Phase 1 的产品主体是宠物本身，不是分享按钮或埋点。已有 `/pet/:id/` 必须从“独立 URL 上的游戏界面”提升为真正值得打开、停留和分享的宠物主页：

- 宠物照片、名字和简介是第一视觉层级，不能被全局游戏信息抢走；
- 页面使用宠物自己的公开照片形成个体化视觉氛围，不制造不存在的性格、故事或实时数据；
- 城市与互动次数只作为真实公开事实出现，口径继续遵守第 2 节既有语义；
- 手机端优先保证名字、故事和大幅照片清晰成立；桌面端形成完整的身份信息 + 肖像双栏构图；
- “摸一摸”仍是页面核心互动；分享、举报、更多宠物属于围绕主页的次级动作；
- 游戏进度、连续访问与全球里程碑保留，但放在宠物身份内容之后，避免把专属页重新变成通用游戏面板；
- 深浅主题、中英文、键盘焦点、reduced-motion 与 WCAG 严重/关键项继续通过现有可访问性边界。

首页宠物卡和地图详情同时提供清晰的“打开专属页”动作：

- “摸一摸”和导航热区分离；
- 文本或图标必须有 accessible label；
- marker 切换本身不要求改 pathname；
- 用户真正进入 pet page 时才进入 `/pet/:id/`。

目标是完整闭合：

**发现 → 认识这只宠物 → 互动 → 分享。**

### 4.4 最小分享测量

继续使用现有：

- `pet_page_viewed`
- `pet_share_started`
- `pet_share_completed`

增加一个受控的 share landing attribution，例如分享 URL 使用白名单 `?ref=share`。

实现 PR 必须**显式更新 shared/client/server analytics contract**，让对应 page-view/landing 事件接受并验证白名单 `source`；不能只在调用点多传字段而让现有 schema 返回 400。

约束：

- 只记录白名单 source + public petId；
- 不记录 visitor ID、owner ID、任意 Referrer、完整 URL 或任意自定义 ref；
- P0 统计的是 share-attributed landing visits，不声称识别“多少条不同分享链接”。

Phase 1 需要能回答：

1. 有多少 pet page view？
2. 有多少 share started / completed？
3. 有多少 `ref=share` 的 landing visit？

`share_completed` 只表示客户端分享流程完成，不等价于“收件人收到或打开”。

### 4.5 现有举报兼容

Phase 1 不重构现有 pet moderation schema。

要求只有：

- 当前 pet report/review 行为继续工作；
- 不改变 legacy `reports.status` 的既有语义；
- 不让未来 Organization / Inquiry moderation 需求倒逼本阶段提前造新审核系统。

未来新增审核对象时，再由独立 moderation/identity ADR 定义新边界。

### 4.6 Phase 1 退出条件

Phase 1 完成时必须同时满足：

- 首页和地图都能显式打开 pet page；
- 专属页在 390px 手机与桌面宽度下都以宠物身份/照片为主视觉，并通过自动化可访问性检查；
- 名字、简介、公开城市和互动次数只展示真实 pet 数据；无数据时不伪造占位故事；
- 不执行 JS 也能得到逐宠正确 OG metadata；
- 至少 3 只不同宠物的 metadata/share image 可验证；
- share landing attribution 能进入现有 Analytics，且 schema 明确接受白名单 source；
- pet 删除/下架后 HTML/API 立即不可用；
- `/image` 与 `/share-image` 的 first-party stale 行为都符合已声明的最多约 5 分钟边界；
- 不新增 visitor/owner tracking identifier；
- 现有分享、举报、Owner capability、地图与互动语义无回归。

## 5. Phase 2：Identity & Trust

Phase 2 才引入 Organization、成员身份、机构验证、Owner 同宠物编辑和宠物 authority transfer。

### 进入 Phase 2 前必须先批准 ADR

至少需要一份 **Organization Identity & Pet Authority ADR**，一次性解决以下问题：

- 第一个 Organization / 第一个 privileged member 如何安全 bootstrap；
- organization uniqueness / claim 冲突怎么处理；
- member role 模型以及 role → action / endpoint 的完整授权矩阵；
- organization verification 状态以及每个状态能执行哪些动作；
- session 撤销、member disable/remove、organization suspended/revoked 后的即时授权行为；
- cookie-authenticated mutation 的 CSRF 边界；
- Owner → Organization authority transfer 的完整状态机；
- asynchronous handoff 是否需要 pending offer，以及 offer 的创建、过期、取消、重放和单次消费语义；
- 接受 transfer 时需要重新验证哪些 current state；
- authority 与 provenance / audit 如何分离；
- 同宠物编辑、审核与稳定 pet URL 的关系；
- member email / verification material 的收集、保留、删除与隐私政策变更。

**这些问题在 ADR 批准前不得通过“顺手加表/顺手加 endpoint”的方式进入实现。**

### Phase 2 的稳定退出条件

无论 ADR 最终选择什么实现，Phase 2 至少满足：

- 未验证机构不能启用 adoption、接收 pet authority 或访问未来 inquiry；
- 机构和成员状态撤销后，旧 session 不能继续获得已失效权限；
- 每个敏感 endpoint 有可测试的 role/organization authorization；
- Owner 不能越权修改其他宠物；
- authority transfer 后旧 Owner 对该 pet 的 mutation 全部失效；
- 删除旧 Owner 不会删除已转移给 Organization 的 pet；
- 任意时刻不存在双写 authority；
- 生产收集新的 member identity / verification material 前，隐私政策和 retention 机制已准备好。

## 6. Phase 3：Conversion & Activity

Phase 3 才开放领养 relay，并增强 pet page 活跃感和 route/history 一致性。

### 进入 Phase 3 前必须先批准 ADR

至少需要一份 **Inquiry Relay & Privacy ADR**，完整定义：

- inquiry participant 如何获得并持有最小授权；
- 创建请求丢响应时如何安全重试，如何避免 orphan resource；
- 通知邮箱如何验证；
- verification / notification 如何可靠投递；
- 如果使用 outbox，sender 实际需要什么可读取材料、如何限制与清理；
- token 的创建、过期、轮换、resend 和 replay 行为；
- organization 永不获得原始联系方式的技术边界；
- relay message 的 contact-bypass 防护；
- 私有数据的加密、key management 与最小解密面；
- pending / active / terminal / privacy-delete 的 retention 与 purge；
- moderation/legal hold 的边界；
- privacy policy 与用户删除路径。

ADR 必须把成功路径、失败路径、重试路径和删除路径一起设计；不能只描述 happy path。

### 页面活跃感的不变量

Phase 3 的实时增强不要求 WebSocket-first。

最低要求：

- 自己点击后使用 authoritative click response 即时更新；
- 后续 poll 不能让当前显示计数倒退；
- 别人的互动可以用轻量轮询逐步体现；
- 最近互动只能展示匿名事实，不展示 visitor/IP/设备/城市；
- 无真实数据时隐藏，不生成假动态；
- 服务端 pet count +1 与本地 affection +5 继续分离；
- 实时接口失败时 pet page 保持可用。

### Phase 3 的稳定退出条件

- 至少一家试点机构能在 relay-only 边界下完成一条咨询；
- organization-side API 不返回申请人的原始联系方式；
- inquiry 的授权、重试、投递失败、删除和数据清理均通过 ADR 定义的测试；
- route/pathname 与真实页面状态一致；
- A 设备不会因为落后的 poll 把较新的 pet count 覆盖成更小值；
- 附加实时能力失败时，基础 pet page 不失效。

## 7. Phase 4：Growth Extensions

只有在前面三期运行稳定并证明价值后，才评估：

- 走失认领；
- 更细渠道归因；
- 留言墙或其他社交/增长实验；
- verified organization pet 的可选 SEO index；
- 更强实时能力。

这些功能不应提前影响 Phase 1–3 的数据模型。

## 8. 设计门槛

后续开发遵守以下规则：

| 领域 | 什么时候必须完成设计 | 当前章程只固定什么 |
| --- | --- | --- |
| Share / OG / landing analytics | Phase 1 实现前 | 当前缓存现实、最小 source schema、隐私边界 |
| Organization identity / RBAC | Phase 2 实现前 | 普通访客不强制注册；机构能力必须服务端授权 |
| Pet authority transfer | Phase 2 migration 前 | 任意时刻只有一个 mutation principal |
| Inquiry relay | Phase 3 实现前 | relay-only；机构永不获得申请人原始联系方式 |
| Sensitive-data retention | 首次生产收集前 | 必须有明确用途、期限、删除路径和隐私政策 |
| Route-backed detail | pathname 行为改变前 | URL 必须与真实页面状态一致 |
| Global image revocation | 产品要求即时撤销前 | 当前两个图片端点只承诺约 5 分钟 first-party stale window |

ADR 不是把实现代码换成文字，而是要明确：

- 状态机；
- authority / trust boundary；
- 数据生命周期；
- 并发、重放、失败和撤销语义；
- 必须成立的不变量；
- 可重复的验收测试。

只有这些边界稳定后，才进入 schema / endpoint / UI 实现。

## 9. 明确不做

当前路线不包含：

- 普通访客密码账号；
- 公开电话、微信、邮箱；
- 无审核的个人送养中介；
- 为了“实时”建立第二套可漂移计数源；
- WebSocket-only 架构；
- 精确到每次点击的 OG 图重生成；
- 对第三方缓存提供不可控 SLA；
- 用 visitor ID 建立跨会话画像；
- 把分享完成解释成实际送达；
- 在身份/审核边界未完成前开放陌生人联系；
- 在 roadmap 文档里提前写完未来几个阶段的数据库/协议细节。

## 10. 实施原则

- 服务端维护权限和业务不变量，前端隐藏不是安全边界。
- capability 按资源最小授权；可猜 ID 不能成为权限凭据。
- authentication 成功不等于 authorization 永久有效；可撤销状态必须在敏感请求时重新检查。
- 派生数据尽量不落库。
- 公开读取可以缓存；私有读取和 mutation 默认 no-store。
- 涉及个人数据的新能力，设计时就同时定义 retention 和 deletion。
- 对分布式/异步流程，必须设计 retry、replay、expiry、cancel 和 partial-failure，而不是只写 happy path。
- 每个 Phase 先有可重复验证，再进入下一 Phase。
- 一次 PR 以完整职责边界为单位，避免连续小补丁修同一根问题。

---

## 下一步

PR #4 合并后直接进入 **PR #5 · Phase 1 Share Foundation**。

PR #5 只实现本章第 4 节：专属页成品化、传播入口、OG/share contract、受控 landing attribution 和现有举报兼容。

**Organization、pet authority transfer、adoption inquiry 及其数据表不得提前混入 PR #5。**
