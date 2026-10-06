# PetClicker 宠物专属页：传播、信任与转化实施计划

> 状态：Implementation plan v1.0  
> 更新：2026-10-06  
> 取代：2026-10-05《PetClicker 宠物专属页优化需求清单》v0.9  
> 基线：以当前 `main` 的真实实现为准，不把讨论稿中的假设当作既成事实。

## 1. 目标

把已经可分享的 `/pet/{uuid}/` 从“单次查看页”升级为一条可测量、可回访、可安全转化的产品链路：

**发现宠物 → 打开专属页 → 分享 → 外部落地 → 互动 → 在受控身份和审核边界内发生后续联系。**

本计划坚持两个顺序：

1. 先把传播链路、身份边界和审核底座做正确，再开放陌生人联系。
2. 先让每个阶段可观测、可验收，再叠加留存和增长实验。

## 2. 当前仓库基线

以下不是待开发需求，而是当前 `main` 已有能力；后续实现必须复用并保持兼容。

- `/pet/:id/` 已由 Worker 服务端解析，并在返回 HTML 时写入逐宠 Open Graph / Twitter metadata；抓取方不需要执行 JavaScript。
- `GET /api/pets/:id/share-image` 已生成 1200×630 JPEG 分享图，并在 Cache API 中缓存 5 分钟。
- 公开宠物页当前统一 `noindex,follow`；被移除或不存在的宠物返回不可用页并 `noindex,nofollow`。
- 专属页已有互动、分享、举报、语言/主题/声音和基础游戏进度。
- 分享指标已有 `pet_page_viewed`、`pet_share_started`、`pet_share_completed`；产品指标进入 Workers Analytics Engine，不保存 visitor / owner 标识。
- 匿名 Owner 已使用 capability secret：浏览器保存 256-bit 随机密钥，D1 只保存 SHA-256 摘要，请求通过 Bearer token 校验。
- `pets.pet_count` 是服务端“成功互动次数”，每次被接受的点击 **+1**；浏览器本地游戏进度中的 affection 每次互动 **+5**。这两个数值含义不同，任何文案、OG、统计都不得混用。
- 当前地图的城市宠物数/互动数是约一分钟的聚合快照；实时流负责全局计数和点击脉冲。后续不能为了“看起来实时”再次把两套口径混在一起。

### 2.1 对 v0.9 的直接修正

因此，原方案中的“从零建设逐宠 OG”“Owner key 只是一段 localStorage 状态”“一次摸一摸让宠物计数 +5”等描述不再成立。v1.0 统一以现有实现为基础：

- R-01 从“有没有逐宠 OG”改成“逐宠 OG 的内容质量、版本和刷新契约”。
- Owner secret 明确视为认证凭据，而不是普通前端状态。
- 服务端宠物互动计数 +1；本地 affection +5，仅用于本机游戏进度。

## 3. 核心原则

### 原则 A：机构永远不拿到申请人的原始联系方式

手机号、邮箱、微信号等原始联系方式不得进入公开 HTML、公开 API、Analytics、日志、分享卡片，**也不得返回给 organization member**。

Phase 3 的领养联系固定为 relay-only：申请人提供并验证一个私有通知邮箱，PetClicker 只用它发送“有新回复”等通知；机构只通过站内 relay 与申请人沟通。MVP 不向机构披露原始联系方式。

咨询正文和 relay 消息同样不得充当绕过通道。客户端给出明确提示，服务端在写入前对常见邮箱、电话号码、URL、社交账号/长数字串做 contact guard；高置信命中时拒绝该消息并要求使用站内 relay。这个 guard 是防误填和降低旁路风险的产品边界，不宣称能识别所有刻意混淆文本。

### 原则 B：机构与个人分开

- “领养咨询”只对已验证机构的宠物开放。
- 个人发布者默认不承担平台领养中介角色。
- 个人场景保留 Owner 管理、举报，以及后续可选的走失认领。

### 原则 C：不建立面向所有访客的通用账号体系

这里不是“不需要任何身份系统”，而是**不为普通浏览/互动强制注册**。

系统明确分成四种产品身份域：

1. **Anonymous visitor**：浏览、互动、分享、举报，不登录；可提交领养咨询，但提交前没有可用于后续授权的身份。
2. **Inquiry participant capability**：每条咨询由申请人客户端预先生成独立高熵 secret，用于该申请人后续读取/发送 relay 消息、查看状态和请求删除；它不是通用账号，也不能访问其他咨询。
3. **Owner capability**：沿用现有随机 secret，管理自己发布的宠物。
4. **Organization member**：仅机构工作台使用**高熵一次性 email magic link** 登录，建立短期安全会话；MVP 不使用短数字 OTP。

内部审核人员是第五个运维域。**新的 organization / inquiry moderation mutation 必须使用能提供稳定 operator identity 的命名认证**（优先 Cloudflare Access 或等价的内部会话），不复用 Inquiry / Owner / Organization 身份。现有一次性 pet review link 只保留给 legacy pet moderation 流程；它证明 case token 的持有，不代表某个具名 moderator，不能用于写入要求 `operator` 的新审核状态。

### 原则 D：Owner secret 是 credential

必须继续满足：

- 高熵随机值；
- 原文只在客户端保存；
- 服务端只持有摘要；
- 不出现在 URL、日志、Analytics、错误上报和 HTML；
- 所有 Owner mutation 都在服务端重新验证；
- 新的管理能力不得以“知道 pet UUID”作为权限判断。

如果后续增加邮箱找回，应绑定到 Owner 身份或 capability 轮换，不得把原 secret 明文恢复出来。

### 原则 E：先有审核和权限，再有陌生人联系

任何会把陌生人连接到 Owner / 机构的能力，开放顺序必须是：

**身份与权限 → 审核/举报 → 限流 → 灰度 → 联系入口。**

Turnstile 是 anti-bot，不是 authentication，也不能替代机构成员身份。

### 原则 F：URL 必须代表真实页面状态

不能只用 `history.pushState` 把首页地图的地址栏伪装成 `/pet/:id/`，却仍渲染首页地图。

允许的模式只有两种：

- 地图保持首页 URL，详情里提供明确的“打开专属页”；或
- 真正进入 route-backed pet detail，地址、刷新和后退都与所见页面一致。

### 原则 G：先测量再放大

分享能力上线时同时具备最小观测闭环。不能等到做完渠道增长后才补埋点。

### 原则 H：宠物管理权必须唯一且可转移

每只宠物在任意时刻只能有一个**可执行 mutation 的管理主体**：个人 Owner 或 Organization，不能同时存在两套独立写权限。

- `owner_id` / `organization_id` 是授权边界，不是两个可以并存的“归属标签”。
- 个人宠物转交机构必须走显式、原子的 authority transfer；提交成功后旧 Owner capability 立即失去对该宠物的编辑、替换、删除权限。
- 历史创建者/来源如需保留，只能作为不参与授权的 provenance/audit 记录；不能因为“曾经是 Owner”继续获得 mutation 权限。
- 任何批量 Owner 操作都只能作用于**当前仍由该 Owner 管理**的宠物；已经转交 Organization 的宠物不得再被旧 Owner 的删除/替换路径命中。
- MVP 不支持 Organization → 个人的反向转移。未来若增加，必须先建立新的 Owner authority，再原子切换；任何时刻都不允许双重主权窗口。

## 4. 身份与权限模型

| 身份 | 凭据 | 可做什么 | 不可做什么 |
| --- | --- | --- | --- |
| Anonymous visitor | 无 | 浏览、互动、分享、举报、提交领养咨询 | 读取既有咨询线程、管理宠物或机构 |
| Inquiry participant | 每条咨询独立的 256-bit capability secret | 读取/发送该咨询的 relay 消息、查看状态、请求删除 | 访问其他咨询、机构队列或 Owner 能力 |
| Owner | 现有 256-bit capability secret | 管理当前仍以该 Owner 为唯一管理主体的宠物；查看自己的状态、删除/替换、后续同宠物编辑 | 管理已转交机构的宠物、管理机构、查看其他人的咨询 |
| Organization member | 高熵 email magic link + HttpOnly 会话 | 按 endpoint 授权矩阵管理本机构资料；仅在 verified 后管理机构宠物、adoption 与咨询 | 访问其他机构、在未 verified 时使用 adoption/inquiry、读取申请人原始联系方式 |
| Internal moderator | 新审核流：Cloudflare Access / 可追溯内部会话；legacy pet review：现有一次性 case token | 具名 moderator 可审核机构、咨询和新审核对象；legacy token 仅处理现有 pet moderation case | 用匿名 legacy token 修改要求具名 operator 的新审核状态，或作为普通机构成员回复咨询 |

机构会话使用 **Secure + HttpOnly + SameSite=Lax** cookie（如部署条件允许可收紧为 Strict），不要把长期机构凭据放进 localStorage。SameSite 只是纵深防御，不作为唯一 CSRF 边界：所有 organization-side 状态变更请求必须是非 GET/HEAD，并验证可信的同源 `Origin`；无法可靠提供 `Origin` 的客户端必须额外使用服务端绑定会话的 CSRF token，否则拒绝 mutation。magic-link 交换会话也走同源 POST，成功后立即轮换/失效一次性 token。Inquiry capability 与 Owner capability 一样视为真正 credential：原文只保存在申请人客户端，服务端只保存摘要，不得放进 URL、日志、Analytics、错误上报或公开 HTML。

## 5. 需求总览

| 编号 | 需求 | 优先级 | 说明 |
| --- | --- | --- | --- |
| R-01 | 逐宠 OG 内容质量与版本契约 | P0 | 复用现有 SSR metadata / share-image，不再从零建设 |
| R-05a | 首页/地图显式“打开专属页”入口 | P0 | 先补传播入口，不和地图 history 重构绑在一起 |
| R-08a | 最小分享测量闭环 | P0 | 复用现有 share/page events，补受控 landing attribution |
| R-07 | 举报与审核底座 | P0 | 现有宠物举报继续复用，并为机构/咨询扩展状态模型 |
| R-03 | 机构身份、成员认证与验证 | P1 | 机构验证和 org member 权限先于领养咨询 |
| R-04b | Owner 管理扩展 | P1 | 在现有 capability 模型上扩展，不能重造弱认证 |
| R-02 | 领养咨询 relay | P1 | 只对已验证机构开放；relay-only，机构永远拿不到申请人原始联系方式 |
| R-06 | 专属页活跃动态 | P1 | 宠物实时感、最近互动、里程碑；失败时静态降级 |
| R-05b | 地图/历史一致性 | P1 | URL 变化时必须真的对应 route-backed detail |
| R-04a | 走失认领 | P2 | 高核验成本，待领养链路稳定后再开 |
| R-08b | 渠道级来源实验 | P2 | 只保存固定白名单渠道，不建立用户画像 |

## 6. 需求明细

### R-01 · 逐宠 OG 内容质量与版本契约 · P0

当前已经有逐宠 SSR metadata 和 1200×630 share image。P0 的工作是把它变成稳定、可版本化、可验收的传播契约。

**metadata**

- `og:title` / `twitter:title`：宠物名 + Pet Clicker；若城市公开且文案长度允许，可带城市。
- `og:description`：简介摘要 + 清晰的互动 CTA。
- 不把精确实时 `pet_count` 写进必须强一致的文案。
- 如需要社会证明，只用里程碑档位，例如 `100+`、`500+`、`1,000+`。
- canonical 始终指向真正的 `/pet/{uuid}/`。

**share image**

- 继续复用现有 `/api/pets/:id/share-image` 管线。
- P0 至少保证不同宠物的图片不同、尺寸正确、无鉴权参数、抓取方可匿名访问。
- 品牌边框/文字叠加可作为增强，但不得为了文字渲染额外引入高维护的截图服务；若现有 Cloudflare 图片管线不能低复杂度完成，metadata 先承载名字/城市。

**版本与刷新**

- 不承诺“微信/X/Telegram 10 分钟内一定刷新”，第三方缓存不在 PetClicker 控制范围内。
- 验收对象是 PetClicker 自己返回的新 metadata / 新 image URL。
- 如果未来允许同一 pet ID 原地编辑，新增 `content_revision`，让 `og:image` 带版本参数，例如 `?v=7`；里程碑参与卡片时再加入 milestone bucket。
- **版本 URL 上线前必须先收紧 share-image 的 cache-key 契约**。当前 handler 以完整 request URL 作为 Cache API key；因此不能直接接受任意 `?v=`。
- `v` 只能是服务端从当前 `content_revision` 生成并验证的规范整数；未知 query 参数不得形成新的 transform cache entry。缓存键由统一 helper 从 `petId + validated content_revision (+ validated milestone bucket)` 构造，而不是直接使用原始 URL。
- 编辑通过增加 `content_revision` 生成新的规范 image URL；旧 revision 可以自然过期，不要求跨 PoP 主动删除。只有 cache-key 规范化和 revision 校验具备后，metadata 才开始发出版本化 `og:image` URL。
- **删除/下架不把 `caches.default.delete` 当成全局 purge。** Workers Cache API 的删除只作用于执行请求的 PoP，因此 Phase 1 明确接受 PetClicker 自己的 share-image Cache API 最多继续命中当前 5 分钟 TTL；pet detail HTML/API 本身仍应立即不可用，TTL 到期后 share-image 必须重新检查 D1 并返回不可用。
- 如果未来产品要求 first-party share image 在所有 PoP 立即撤销，再单独引入 Cloudflare zone-level purge-by-URL/tag（受保护的 purge credential），或把 D1 可见性检查放到 cache hit 之前；不要在当前 PR 假装本地 Cache API delete 能提供全局保证。
- 同一 revision 的不同等价请求必须命中同一 transform cache；伪造 `v=999999` 或追加任意 query 不能制造新的付费图片变换。
- 不建议把 `og_image_url` 作为业务字段落库；它是可推导资源。

**SEO**

- OG 与是否被搜索引擎收录是两件事。
- P0 保持当前个人宠物 `noindex` 默认值，不让 SEO 决策阻塞分享。
- 后续可只对已验证机构且内容质量合格的宠物开放 index。

### R-05a · 显式打开专属页 · P0

首页宠物卡和地图详情增加明确的“打开专属页”次级动作。

- 照片仍负责“摸一摸”，不把同一点击热区同时用于导航。
- 专属页入口需要可识别文本或图标 + accessible label。
- 地图第一阶段不要求 marker 每切一次就修改地址栏。

目标是先打通：**发现 → 专属页 → 分享**。

### R-08a · 最小分享测量闭环 · P0

复用现有：

- `pet_page_viewed`
- `pet_share_started`
- `pet_share_completed`

增加一个受控 landing source，而不是保存任意 Referrer / URL。

推荐分享 URL 使用固定白名单参数，例如：

- `?ref=share`
- 后续 P2 再细分 `share_wechat` / `share_x` / `share_telegram` 等。

落地页只记录白名单 source + public petId，不记录 visitor ID、owner ID、完整 URL 或任意 ref 值。由于没有 per-link identifier，P0 **只能统计 share-attributed landing visits，不能统计“多少条不同分享链接产生了回流”**；后者不属于当前隐私模型下可测量的指标。

P0 需要能回答：

1. 有多少专属页访问？
2. 有多少分享开始/完成？
3. 带 `ref=share` 的分享落地访问有多少？

不把 `share_completed` 解释成“收件人已收到/已打开”。

### R-07 · 举报与审核底座 · P0

现有宠物举报已经存在，不重写。P0 先把后续联系类内容的审核状态模型设计好，并明确 legacy compatibility。

后续可举报目标至少包括：

- pet；
- organization；
- inquiry / claim（开放后）。

**状态兼容边界**

当前 `reports.status` 的既有约束是 `pending / reviewed / dismissed / actioned`，Worker 也会写入 `reviewed`。因此不能直接把现有表“统一”成另一套枚举。

- legacy pet report 保持现有 schema、状态和一次性 review-link 行为，不在 Phase 1 做破坏性迁移。
- 新增 organization / inquiry / claim 审核对象时，使用新的 moderation case/target 边界，状态为 `open → investigating → actioned / dismissed`。
- 如果内部工作台需要统一展示，可在 read model 做兼容映射：legacy `pending → open`；`reviewed` 是已经写入 `resolved_at` 的**终态 processed**，不能映射成 `investigating`；`dismissed/actioned` 保持各自终态。若 UI 还要展示“相关宠物是否仍在人工审核”，必须另外读取关联 `moderation_cases.status` / pet moderation state，不能从 `reports.status = reviewed` 推断。**这些都只是展示层映射，不回写 legacy `reports.status`**。
- legacy pet review token 没有 moderator identity，只允许继续完成当前 pet moderation case；不能借它修改新 moderation target。
- 新 moderation case 的每个 mutation 必须由具名 moderator 会话完成，并记录稳定 `operator_id`、时间、动作类型和目标；后台 job/自动策略则记录明确的 system actor，而不能伪装成人工 operator。

高风险诈骗/冒领优先级高于普通垃圾信息。内部审核界面放在受保护的运维域，不暴露成普通站点路由。

### R-03 · 机构身份与验证 · P1

新增 Organization 边界，而不是把机构也伪装成一个 Owner key。

最小模型：

- `organizations`：name、city、verification_status、verified_at、suspended_at；
- `organization_members`：organization_id、email identity、role、status；
- `pets`：Phase 2 把管理权改成互斥的 `owner_id` / `organization_id`；现有个人宠物保持 Owner 管理，转交机构后 `owner_id = NULL`。

机构验证状态：

`unsubmitted → pending → verified → suspended/revoked`

只有 `verified` 才能打开 adoption、接收宠物管理权和处理 inquiry；这个约束必须在服务端写接口校验，不能只靠前端隐藏按钮。

**机构会话只做 authentication，不缓存长期 authorization。** 每一次 organization-side 私有请求都先执行相同的基础授权：

1. session 有效且绑定明确 member / organization；
2. member 当前仍属于目标 organization 且 `status = active`；
3. 当前 endpoint 所需 role 仍满足；
4. 对 mutation 执行统一 CSRF 契约：非 GET/HEAD + 同源 `Origin` 校验；不能可靠校验 Origin 时必须验证会话绑定 CSRF token。

organization verification state **不是全局前置条件**，而是 endpoint-specific authorization。服务端按下表执行，避免“必须 verified 才能提交验证资料”的状态机死锁：

| Organization state | 允许 | 明确禁止 |
| --- | --- | --- |
| `unsubmitted` | 读取/更新基础机构资料、上传验证材料、提交 verification | adoption 开关、接收宠物管理权、咨询列表/详情/回复/状态变更 |
| `pending` | 查看审核状态；按审核要求补充/替换验证材料和允许修改的机构资料 | adoption、接收宠物管理权、咨询访问 |
| `verified` | 在 role 允许范围内使用机构宠物管理、adoption、咨询和资料管理 | 越权访问其他机构或绕过 role |
| `suspended/revoked` | 只允许最小账户/申诉/重新验证入口（若产品开放）和必要隐私操作 | adoption、宠物管理 mutation、咨询读取/回复/状态变更 |

成员被 disable/remove 后，旧 session 在下一次请求立即失去该成员权限。机构被 suspended/revoked 后，业务能力同样在下一次请求立即关闭；不能等 session 自然过期。对现有 inquiry，机构侧访问被阻断，但申请人 capability 的读取自身状态、请求删除和隐私权路径不因此失效。

**Phase 2 个人数据生命周期**

- organization member email identity 仅为登录、授权和安全审计使用，不进入公开 API/Analytics。membership active 时保留；成员移除后立即撤销 session/登录能力，email identity 默认在 90 天内删除或去标识化，除非存在有期限的安全/法律 hold。
- MVP 只使用高熵 email magic-link token：至少 128-bit 随机值，服务端只保存安全摘要，短 TTL、单次使用，成功交换会话后立即失效。邮件 URL 优先把 token 放在 fragment，由前端再 POST 交换，避免进入服务端访问日志/Referrer。
- **不使用 6 位等短数字 OTP。** 如果未来另行引入低熵 OTP，不能只保存普通 hash；必须使用服务端 keyed verifier（HMAC/pepper）、很短 TTL，并同时做 per-identity + per-network 的严格尝试次数限制和锁定。
- verification materials 放私有存储，不出现在公开 API；审核完成后默认最多保留 30 天用于申诉/纠错，随后删除原始材料，只保留 verification outcome、时间和最小具名审核审计。需要重新验证时重新收集，而不是永久保存旧证件/证明。
- suspended/revoked 机构不因为状态变化自动延长原始验证材料寿命；如因欺诈调查需要保留，必须建立有原因、有到期时间的 moderation/legal hold。

“已验证”只表示机构身份验证，不对单只宠物健康状况背书。**在 R-03 首次生产收集 member email 或 verification material 之前，必须先同步更新中英文隐私政策**，说明这些数据的用途、访问者、保留/删除周期和权利请求路径。

### R-04b · Owner 管理扩展 · P1

沿用现有 capability 模型，不新增弱密码或 UUID-based ownership。

Owner 管理需要明确区分两类操作：

1. **编辑同一只宠物**：名字、简介、城市、照片等；目标是保留稳定 pet ID。
2. **替换成另一只宠物**：继续沿用当前 replacement 语义，可以生成新的 pet ID。

为了让“编辑同一只宠物”保持 URL 稳定，建议引入 staged revision：

- Owner 提交 revision；
- 需要审核的字段先进入待审版本；
- 原公开版本继续服务；
- 审核通过后原子切换当前内容并增加 `content_revision`；
- 分享页 URL 不变，OG image 通过 revision 参数换 URL。

这样不会为了改一张照片让已分享出去的 `/pet/{uuid}/` 失效。

邮箱绑定是可选恢复能力，不改变普通访客匿名体验。恢复后应轮换 capability，而不是把旧 secret 发回邮箱。

**宠物管理权不变量与机构转移**

Phase 2 不采用“保留现有 Owner 写权限，再额外增加 `organization_id`”的双主模式。目标 schema 和迁移必须一起保证：

- `pets.owner_id` 与 `pets.organization_id` 都改为 nullable，但增加数据库约束：**恰好一个非 NULL**（XOR）。现有行回填为 `owner_id != NULL, organization_id = NULL`。
- 当前 `owner_id NOT NULL ... ON DELETE CASCADE` 的 legacy 结构必须在 Phase 2 migration 中重建；机构宠物完成转移后 `owner_id = NULL`，因此删除旧 Owner 不可能再级联删除机构宠物。
- Owner → Organization 转移需要：当前 Owner capability 有效、目标 organization 已 `verified`、有权限的 organization member 明确接受。三个条件满足后在同一事务内设置 `organization_id`、清空 `owner_id`、终止/拒绝尚未发布的 Owner revision，并记录最小 transfer audit。
- 事务提交后，所有 Owner mutation 都以当前 `pets.owner_id` 为授权条件；旧 capability 即使仍能管理 Owner 的其他宠物，也不能编辑、替换或删除已转交的 pet。
- 现有“删除 Owner 下全部宠物”路径在迁移后只能删除 `owner_id = current_owner` 的行；机构宠物天然不在集合中。
- 如需保留“谁最初创建了宠物”，使用 `pet_authority_transfers` / provenance 记录，不把 provenance 当 authorization。
- MVP 不提供 Organization → Owner 的反向转移；以后增加时必须通过同样的原子 handoff，不能临时让两边同时可写。

### R-02 · 领养咨询 relay · P1

只在以下条件同时满足时展示：

- 宠物属于 verified organization；
- 机构 adoption 开关开启；
- 举报/审核和机构成员认证已上线。

MVP 固定为 **relay-only**：机构永远看不到申请人的原始通知邮箱，不提供查看或下载申请人联系方式的能力，也不把自由文本当成联系方式通道。

**创建与验证流程**

1. 浏览器在发起网络请求**之前**生成并持久化：
   - 256-bit `inquiry capability secret`；
   - 独立的 `client_request_id`（随机 UUID/128-bit+）。
2. 访客填写称呼、私有通知邮箱、城市、300 字以内说明。说明字段明确禁止手机号、邮箱、URL、社交账号等联系方式。
3. POST 创建请求使用 `client_request_id` 做幂等键，并通过 Authorization header 携带 capability；Turnstile + network 限流 + contact dedupe 都在服务端执行。
4. 服务端先按 `client_request_id` 查幂等结果：
   - 已存在且 capability digest 相同：返回同一 inquiry ID/状态；
   - 已存在但 digest 不同：409；
   - 不存在：再执行 contact dedupe 和创建。
   这样即使数据库已 commit、HTTP 响应丢失，申请人仍持有原 capability，可以安全重试，不会产生一个自己无法访问/删除的孤儿 inquiry。
5. 新 inquiry 初始为 `pending_verification`，机构不可见。**创建 inquiry 的同一数据库事务**同时写入 verification token 摘要和一条带唯一业务键的 `notification_outbox` 记录（例如 `inquiry-verification:{inquiry_id}:{token_version}`）；只有 inquiry + token + outbox 全部成功才 commit。邮件发送器异步 drain outbox，失败使用有上限的指数退避重试，因此“数据库已提交但邮件发送失败”不会把 inquiry 永久卡死。
6. 幂等重放同一 `client_request_id + capability` 时返回同一 inquiry，并确保对应 verification outbox 仍存在；不能只返回 `pending_verification` 而不恢复投递。若 token 在成功投递/使用前过期，申请人可走 rate-limited resend：原子轮换 token version、失效旧 token、创建新的唯一 outbox 记录。
7. 申请人完成邮箱验证后，记录 `contact_verified_at` 并把 inquiry 转为 `open`，此时才进入机构队列。这一步证明申请人至少控制所提供的通知邮箱，避免拿第三方邮箱发起咨询。
8. 机构成员通过站内 relay 回复；申请人用 inquiry capability 读取/回复，PetClicker 可向已验证邮箱发送“有新回复”通知，但邮件正文不包含机构可借此获得的原始申请资料。
9. 机构标记 `contacted / adopted / not_suitable / archived`。原始邮箱始终不返回给机构。

**申请人 capability 与幂等性**

- capability 必须由客户端在创建前生成；不要由服务器在 commit 后第一次返回 secret。
- 原 secret 只保存在申请人客户端，服务端只存摘要；后续私有请求使用 Authorization header，不进入 query string、分享链接、Analytics 或公开 HTML。
- `client_request_id` 与 capability digest 的绑定在数据库中唯一；相同 request id + 相同 capability 是安全重试，相同 request id + 不同 capability 是冲突。
- contact dedupe 不能先于幂等重放判断，否则“第一次已成功但响应丢失”的重试会被误判成重复联系人。
- capability 只授权单条 inquiry；服务端每次读取消息、发送消息、查看状态、请求删除时都重新验证。
- 浏览器丢失 capability 时，不能用 visitor UUID 恢复。未来若用已验证邮箱提供恢复，必须使用新的高熵一次性 magic link 并轮换 capability，不得把旧 secret 发回。

**消息中的联系方式旁路**

- 初始说明和每条 `inquiry_messages` 在写入前都走同一个 server-side contact guard。
- 至少拦截常见 email、电话号码、URL、明显社交账号/handle、连续长数字串；高置信命中直接拒绝，不先存原文再“脱敏”。
- 客户端在输入区持续提示“不要填写电话、邮箱、微信/社交账号；请使用站内 relay”。
- 机构工作台只读取通过 guard 的正文。guard 失败属于 validation error，不把原始命中内容写进日志/Analytics。
- 对刻意混淆文本不宣称绝对识别；举报/审核仍是第二层控制。

**通知邮箱存储与加密**

- 通知邮箱必须先验证才能让 inquiry 进入机构队列；未验证记录使用短 TTL（例如 24 小时）自动清理。
- 去重使用 keyed HMAC，不使用裸 SHA。
- 原始邮箱使用 AES-256-GCM 等 AEAD 加密：
  - **每次加密生成新的 96-bit 随机 nonce**；同一 key 下绝不复用 nonce，更新邮箱也必须重新生成；
  - 数据库存储 `ciphertext + nonce + key_version`；
  - AAD 使用稳定、可重建的上下文，例如 `petclicker:inquiry-contact:v1 | inquiry_id | organization_id | field_name | key_version`，解密时必须完全一致，防止把一个 inquiry 的 ciphertext 搬到另一个 inquiry；
  - key material 不与 ciphertext 同表保存；key rotation 使用 `active → decrypt-only → retired`。
- 列表、日志和 Analytics 不记录明文邮箱、`contact_hmac`、nonce 或 capability secret。
- organization-side API 永远没有 decrypt 原始邮箱的能力；解密只允许受限的通知发送路径，以及经核验的隐私/删除运维路径。

**保留与删除**

申请人称呼、城市、正文、消息和通知邮箱都属于该 inquiry 的个人数据，使用**同一个生命周期**；不能只清理邮箱/正文却把称呼或城市长期留下。

- `pending_verification`：短 TTL（默认 24 小时），过期后删除 applicant name/city、正文、cipher/HMAC、capability digest、verification token，以及尚未完成的相关 outbox payload/引用。
- `open / contacted`：从验证通过起最多保留 90 天；达到 active expiry 时按同一清理策略删除 applicant name/city、正文、messages、contact cipher/HMAC 和 capability digest。
- `adopted / not_suitable / archived`：进入终态后最多保留 30 天，随后清除 applicant name/city、正文、messages、contact cipher/HMAC、capability digest 和 verification 状态。
- 申请人持有效 capability 请求删除，或经核验的隐私删除请求：立即停止机构读取/回复和通知发送，并进入优先清理队列，目标不超过 24 小时；清理范围同样包含 applicant name/city。
- 安全/滥用调查需要延长保留时，必须使用显式 moderation hold，记录原因和到期时间；不能用 `archived` 充当无限期保留。
- 清理后只允许留下不含称呼、城市、消息、邮箱、capability、自由文本的最小聚合/审计事实。
- key retirement 不能替代数据删除；已进入删除范围的数据直接删除 operational ciphertext/HMAC/messages/capability digest。

R-02 上线前必须同步更新中英文隐私政策，明确通知邮箱验证、relay-only 边界、消息 contact guard、通知用途、保留周期和删除请求路径。

### R-06 · 页面活跃动态 · P1

“活跃感”分三层，逐层上线，不需要 WebSocket-first。

#### 1. 宠物互动数

- 自己点击：继续使用 `/api/click` 返回的 `petClicks` 即时更新；这个值包含 Durable Object 中尚未 flush 到 D1 的 pending delta。
- 别人点击：页面停留期间每 20–30 秒轻量拉一次该宠物计数。**轮询结果不得直接覆盖屏幕上的较新值**，因为 D1 在 Durable Object 的 10 秒 flush 窗口内可能暂时落后。
- P1 的最低不变量是单调合并：对仍然有效的同一只宠物，`displayedPetCount = max(displayedPetCount, polledPetCount)`；任何 poll 都不能让 UI 计数倒退。
- 如果后续需要更低延迟或跨客户端更强一致性，再增加从同一 Durable Object authoritative state（`base_count + pending`）读取的轻量 endpoint；不要同时维护第二套可漂移的实时计数源。
- 服务端 `pet_count` 每次被接受点击 +1。
- 本地 affection 每次 +5，只影响本机等级进度，不显示成“被摸次数”。

#### 2. 最近互动

只展示匿名事件，例如：

- “刚刚有人摸了它”
- “2 分钟前又收到一次互动”

不显示 visitor、IP、城市或设备。无真实数据时整块隐藏，不生成假动态。

#### 3. 里程碑

例如 100 / 500 / 1,000 次。

- 页面可展示 milestone badge。
- OG 只使用 bucket，不追求精确实时数。
- 未来可给 Owner / organization 一条站内通知，作为回访钩子。

接口失败时必须渐进降级到当前静态页面；不能出现空白卡或持续错误条。

### R-05b · 地图与 history 一致性 · P1

不要机械实现“marker 一切换就 push `/pet/:id/`”。先保持 route semantics 正确。

推荐默认方案：

- marker 只改变地图选中状态；
- 详情面板提供“打开专属页”；
- 用户真正进入 `/pet/:id/` 后才改变 pathname。

如果未来把地图详情升级为 route-backed detail，则必须一起满足：

- 地址栏宠物 = 当前可见宠物；
- 刷新能还原当前详情；
- 后退能回到上一状态；
- 服务端直接访问该 URL 返回同一语义页面。

### R-04a · 走失认领 · P2

在领养 relay、审核人力和机构身份跑稳之前不做。

未来至少需要：

- 特征问答；
- 额外照片；
- 走失时间/地点；
- 人工比对；
- 线下见面安全提示；
- 全程不公开双方联系方式。

### R-08b · 渠道级来源实验 · P2

在 R-08a 基础上扩展固定白名单 source。

只做聚合渠道比较，不建立个人分享链路，不保存 recipient，也不生成跨会话 visitor profile。

## 7. 建议数据模型

以下是目标边界，不要求一次 migration 全部创建。

| 对象 | 建议 |
| --- | --- |
| `pets` | Phase 2 重建 authority 关系：nullable `owner_id` + nullable `organization_id`，数据库 CHECK 保证恰好一个非 NULL；机构宠物不再保留 legacy Owner 写权限；另有 adoption 状态、`content_revision` |
| `pet_authority_transfers` | 最小不可变 audit：pet、from principal、to principal、accepted_by、transferred_at；仅做 provenance/audit，不参与授权 |
| `organizations` | 机构公开信息 + verification 状态 |
| `organization_members` | 机构成员 email identity、角色、状态、created/disabled/purge 时间；每次私有请求按 endpoint 授权矩阵重新判断 |
| `organization_verification` | verification outcome + 私有材料引用 + review/hold/purge 时间；原始材料默认 decision 后 30 天删除 |
| `pet_revisions` | 同一 pet 的待审编辑，审核通过后原子发布；authority transfer 时未发布 Owner revision 必须终止 |
| `inquiries` | pet/org、client_request_id、状态、applicant_name、applicant_city、正文、contact_hmac、contact_cipher、contact_nonce、contact_key_version、contact_verified_at、inquiry capability 摘要、last_activity_at、terminal_at、purge_after |
| `notification_outbox` | verification/通知邮件的事务 outbox；唯一业务键、token/version 引用、attempt/next_attempt/status；发送失败可安全重试，cleanup 不保留已删除 inquiry 的个人 payload |
| `inquiry_messages` | capability-protected relay 消息线程；写入前统一 contact guard，随 inquiry 生命周期清理 |
| `reports` | 现有 pet report 继续保留；扩展时不要破坏现有审核和 FK 性能约束 |

### 不建议新增

- `og_image_url`：可从 pet ID + revision 推导。
- 可逆 owner secret。
- 公开手机号/邮箱字段。
- 为了“最近互动”长期存 visitor/IP/城市。

新增外键时继续遵守仓库现有约定：给外键子键补普通非 partial index；涉及 R2 的删除继续保持“先删对象，再删唯一指针行”。

## 8. 实施路线

### Phase 1 · Share Foundation · P0

包含：

- R-01 OG 内容质量与版本契约；
- R-05a 打开专属页入口；
- R-08a 最小分享测量；
- R-07 审核/举报数据边界；
- 明确 SEO 默认继续 noindex。

**退出条件**

从首页或地图能明确打开专属页；服务端 HTML 的 OG metadata 对不同宠物不同；分享落地可被现有 Analytics 观察；移除宠物后 pet page/API 立即不可用；PetClicker 自己的 share-image edge cache 只承诺最多现有 5 分钟 TTL，不宣称跨 PoP 即时 purge；不引入新的隐私标识。

### Phase 2 · Identity & Trust · P1

包含：

- R-03 Organization + Member auth + verification；
- R-04b Owner 管理扩展；
- 内部审核工作台/状态机。

**退出条件**

未验证机构可以完成资料维护和 verification 提交/补件，但即使直接调用 API 也无法打开 adoption、接收宠物管理权或访问 inquiry；verified 后这些能力才按 role 开放。机构一旦 suspended/revoked、或成员一旦 disabled/removed，即使持有尚未过期的旧 session，下一次相关业务请求也立即失去授权；所有 organization mutation 通过统一 CSRF 契约。Owner 不能越权修改其他宠物；个人宠物转交机构后旧 Owner capability 不能再编辑/替换/删除，删除旧 Owner 也不能级联删除机构宠物；同宠物编辑能保留稳定 URL；机构成员只能访问自己的机构；R-03 生产收集 email/verification material 前中英文隐私政策已上线，并有可测试的 member/verification retention cleanup。

### Phase 3 · Conversion & Activity · P1

包含：

- R-02 领养 relay；
- R-06 页面活跃动态；
- R-05b history / route 一致性。

**退出条件**

至少一家试点机构可以完整处理一条 relay-only 咨询；申请人后续读写线程必须通过单条 inquiry capability；创建请求丢响应后可用相同 client_request_id + capability 安全重试；inquiry 创建 commit 后即使首次邮件发送失败，verification outbox 也会重试/可受限 resend，不会永久卡在 pending；伪造 visitor UUID 或知道 inquiry ID 均不能越权；通知邮箱未验证前咨询不会进入机构队列；organization-side API 永远拿不到原始邮箱；初始说明和 relay 消息不能用常见联系方式绕过 relay；pending/active/terminal/删除请求都按同一生命周期清理 applicant name/city、正文、消息、邮箱和 capability；R-02 上线前隐私政策已同步；A 设备能在 30 秒量级看到 B 对同一宠物产生的计数变化，且任何 D1 poll 都不能把刚由 `/api/click` 得到的较新计数覆盖成更小值；接口故障时专属页仍可用。

### Phase 4 · Growth Extensions · P2

包含：

- R-04a 走失认领；
- R-08b 渠道归因；
- 留言墙或其他增长实验。

只有在审核容量和前面三期指标证明价值后再进入。

## 9. 验收标准

| 项 | 验收动作 | 通过标准 |
| --- | --- | --- |
| R-01 | 取 3 只宠物直接请求 HTML / share image，并对版本 URL 构造错误/任意 query；再删除一只宠物 | 无 JS 也能拿到正确且互不相同的 metadata；只有验证后的 revision 参与规范 cache key，等价/伪造 query 不产生重复 transform；pet page/API 删除后立即不可用；PetClicker 自己的 share-image Cache API 允许最多 5 分钟 first-party edge stale window，TTL 后必须回源检查并不可用；不把本地 Cache API delete 或第三方缓存当全局即时撤销 |
| R-05a | 从首页卡片和地图详情进入 | “摸一摸”和“打开专属页”热区分离；键盘/屏幕阅读器可访问 |
| R-08a | 分享并用带白名单 ref 的链接回流 | 可看到 page/share/landing-visit 聚合漏斗；明确指标是 share-attributed landing visits，不声称能识别不同分享链接；无 visitor/owner 标识 |
| R-07 compatibility | 用现有 pet report + legacy review link 跑完整流程，再创建新 moderation target | legacy `reports.status` 仍只写既有枚举；`reviewed + resolved_at` 在统一 UI 中是终态 processed，不显示成 investigating；需要显示仍在人工审核时另读 moderation case；legacy token 不能 mutation 新 target；新 target 的 mutation 有具名 `operator_id` 或明确 system actor |
| R-03 authorization | 用 `unsubmitted → pending → verified → suspended/revoked` 逐状态调用机构资料、verification、adoption、pet transfer、inquiry API；再 disable/remove member 并复用旧 session | unsubmitted/pending 可完成资料与 verification 流程但不能 adoption/transfer/inquiry；verified 按 role 开放；suspended/revoked 和 disabled/removed 在下一请求失去业务权限；无 stale-session 授权窗口 |
| R-03 CSRF | 登录机构会话后，从非本站 Origin 构造每个 organization mutation；再测试缺失/伪造 Origin 与有效同源请求 | 跨站/伪造请求被拒绝；同源 mutation 成功；若某客户端无可靠 Origin，只能通过会话绑定 CSRF token；GET/HEAD 无状态变更 |
| R-03 privacy | 创建成员身份与验证材料，模拟审核结束、成员移除和 cleanup | 隐私政策先于生产收集上线；member email 在移除后按策略 purge/去标识；原始 verification material 在 decision 后默认 30 天 purge；hold 必须有原因和到期时间 |
| R-04b edit | Owner 编辑同一宠物，再从旧链接访问 | pet ID 稳定；审核通过后内容更新；无 secret 泄漏 |
| R-04b authority transfer | 把 Owner pet 转交 verified org，然后分别用旧 Owner capability 编辑/替换/删除，并删除旧 Owner；再由 org 操作 pet | transfer 原子完成且任意时刻只有一个 principal；旧 Owner 全部 mutation 被拒绝/无法命中该 pet；删除旧 Owner 不级联删除机构 pet；org 按 role 可管理 |
| R-02 creation | 客户端生成 capability + client_request_id，模拟“DB commit 后响应丢失”再重试，并模拟创建 commit 后首次 verification 邮件发送失败 | 第二次请求返回同一 inquiry；不会创建孤儿记录；contact dedupe 不阻塞合法幂等重试；不同 capability 复用同一 request id 返回冲突；事务中已经存在唯一 verification outbox，发送失败可重试而不是永久 pending |
| R-02 auth | 分别用正确 capability、错误 capability、visitor UUID 读写线程/删除 | 只有正确的单条 inquiry capability 可成功；知道 inquiry ID、visitor UUID 或机构会话不能冒充申请人；secret 不出现在 URL/日志/Analytics |
| R-02 contact | 使用未验证邮箱、已验证邮箱、受害者邮箱和包含邮箱/电话/URL/handle 的正文/消息 | 未完成邮箱 magic-link 验证的 inquiry 不进入机构队列；验证只证明当前邮箱控制；organization-side API 永远没有原始邮箱字段；常见联系方式命中 contact guard 时在写入前拒绝 |
| R-02 delivery | 让 verification 邮件连续失败、重试成功、token 过期后 resend，并重复提交同一 client_request_id | outbox 唯一键防重复投递任务；失败按策略重试；resend 原子轮换 token 且旧 token 失效；幂等重放不会生成多个 inquiry，也不会丢失投递任务 |
| R-02 crypto | 对同一 inquiry 多次加密通知邮箱，并把 ciphertext/nonce 搬到另一 inquiry 尝试解密 | 每次 nonce 都不同；AAD 绑定 inquiry/org/field/key version，跨 inquiry 搬移或篡改解密失败；数据库只存 ciphertext + nonce + key version，密钥材料独立 |
| R-02 privacy | 模拟 pending verification 过期、active 到期、终态、申请人删除和 cleanup | 未验证默认 24h purge；终态按 30 天、活跃态按最多 90 天；每条路径都移除 applicant name/city、正文、消息、cipher/HMAC、capability 摘要及不应继续保留的 outbox payload；moderation hold 必须有显式到期时间 |
| R-06 | A 刚点击得到较新 `petClicks`，在 DO flush 前触发一次 D1-backed poll；同时让 B 连续互动 | A 的显示值从不下降，并在约 30 秒量级看到其他人的增长；一次服务端互动 +1；本地 affection +5 不混入该计数 |
| R-05b | 刷新/后退 | 只要 pathname 变化，就必须与实际 route 和刷新结果一致 |
| 回归 | 重跑现有 trust/retention 与 pet page e2e | 地图快照、定位、声音、分享、举报、Owner capability 等无回退 |

## 10. 决策门槛，不再“一次拍完 8 个”

每个决策只阻塞真正依赖它的阶段。

| 决策 | 最晚何时确定 | 默认建议 |
| --- | --- | --- |
| 个人宠物是否 index | R-01 上线前 | 继续 noindex；以后仅 verified org opt-in |
| 机构验证由谁审、SLA | R-03 灰度前 | 指定具名 operator；无审核人力就不开；legacy pet token 不可充当新审核 operator |
| 机构会话认证 | R-03 开发前 | 高熵 email magic link + Secure/HttpOnly/SameSite=Lax cookie；MVP 不用短数字 OTP；每个私有请求重新校验 current member/org authorization；每个 mutation 统一做同源 Origin/CSRF 校验 |
| 机构状态授权矩阵 | R-03 开发前 | unsubmitted/pending 可完成 profile + verification；只有 verified 才可 adoption、接收 pet authority、访问 inquiry；suspended/revoked 关闭业务能力 |
| 宠物转交机构后的管理权 | R-03/R-04b migration 前 | `owner_id XOR organization_id`；转移原子完成，旧 Owner authority 立即失效；provenance 与 authorization 分离 |
| 机构身份与验证材料保留 | R-03 生产收集前 | member removal 后 email 默认 90 天内 purge/去标识；原始 verification material decision 后默认 30 天 purge；先更新双语隐私政策 |
| 机构是否可查看申请人原始联系 | R-02 开发前 | **否**；MVP relay-only，邮箱只用于申请人通知，organization API 永不 decrypt |
| 咨询申请人如何授权后续操作 | R-02 开发前 | 客户端创建前生成每条 inquiry 独立 capability + client_request_id；服务端只存摘要；不使用 visitor UUID |
| 咨询敏感数据保留多久 | R-02 开发前 | active 最多 90 天；终态 +30 天；删除请求优先清理；显式 moderation hold 才可延长 |
| Owner 丢 key 如何恢复 | R-04b 开发前 | 可选邮箱绑定；恢复时 rotate capability |
| 同宠物编辑是否保留 URL | R-04b 开发前 | 保留 pet ID，使用 staged revision |
| 走失认领是否做 | Phase 4 前 | 延后 |
| 渠道 attribution 粒度 | R-08b 前 | 只允许固定白名单 source |

## 11. 明确不做

本计划不包含：

- 普通访客注册/密码账号；
- 公开电话、微信、邮箱；
- 无审核的个人送养中介；
- WebSocket-only 的宠物实时计数架构；
- 精确到每次点击的 OG 图重生成；
- 对第三方社交平台缓存刷新时间做无法控制的 SLA；
- 用 visitor ID 做跨会话用户画像；
- 把分享完成率解释成实际送达率；
- 在身份/审核未完成前开放陌生人联系。

## 12. 实施原则

这轮后续开发优先保持 PetClicker 已经形成的架构习惯：

- 服务端维护权限和业务不变量，前端隐藏不是安全边界；身份认证成功不等于授权永久有效，任何可撤销 role/status 必须在敏感请求时重新检查当前状态；organization verification 采用 endpoint 授权矩阵，不把 `verified` 粗暴做成所有私有 API 的全局门槛；
- cookie-authenticated mutation 必须同时有明确 CSRF 边界；SameSite 是纵深防御，不替代同源 Origin 校验/会话绑定 CSRF token；
- 每只宠物只有一个当前管理 principal；Owner ↔ Organization 的 authority 变化必须原子 handoff，provenance 不能继续赋予旧主体写权限；
- capability 必须按资源最小授权：Owner secret 只管当前仍由该 Owner 管理的资源，Inquiry secret 只管单条咨询，不能借 visitor UUID 或可猜 ID 跨域授权；需要“创建后继续访问”的 capability 必须由客户端在 commit 前持有，并配合幂等键避免响应丢失造成孤儿资源；
- 涉及个人数据的新表在 schema 设计时就必须有 retention owner、`purge_after` 和可重复 cleanup 验证，不能把删除生命周期留到功能上线后补；
- 派生数据尽量不落库；
- 公开读取可缓存，私有读取和 mutation 默认 no-store；
- 失败路径渐进降级，不把网络故障伪装成“没有数据”；
- 每个 Phase 先补可重复验证，再开始下一个 Phase；
- 一次 PR 以完整职责边界为单位，避免靠连续小补丁修同一根问题。

---

**下一步建议**：先把 Phase 1 拆成一个实现 PR，范围严格控制在传播入口、OG 契约和最小测量；Organization / adoption 数据表不要提前混入这个 PR。
