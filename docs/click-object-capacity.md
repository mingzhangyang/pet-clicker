# 全局 Durable Object 的容量上限

状态：已知限制，上线不改，按增长触发阈值再决策
最后更新：2026-07-31

## 结论

`worker/click-object.ts` 里的 `GLOBAL_OBJECT_NAME = 'global-v1'` 意味着**全站只有一个
`PetClicker` 实例**。它同时承担两件事：

1. 每一次 `/api/click` 都是对它的一次同步 RPC（`worker/index.ts:213-215`）；
2. 每一位在线访客都对它保持一条 WebSocket（`worker/index.ts:244`）。

Durable Object 是单线程的，并且只存在于一个地理位置。所以这个对象**既是全站的写入
串行点，也是全站的广播扇出点**。当前的点击量下这不是问题，本次上线不动它，但它是这个
架构里唯一一处会随用户数线性恶化、且无法靠加机器解决的地方。

## 已经做过的缓解

这些不是遗漏，代码里已经处理掉了：

- **广播已经和点击频率解耦**：`worker/pet-clicker.ts` 用 200ms 的合帧窗口
  （`BROADCAST_INTERVAL_MS`），一帧最多带 50 条 ping（`BROADCAST_MAX_CLICKS`）。所以
  广播频率是恒定的 5 帧/秒，不随点击量上涨。
- **点击不写 D1**：单只宠物的计数先缓冲在对象自己的 SQLite 里，由 alarm 每 10 秒
  批量刷回 D1（`FLUSH_INTERVAL_MS`、`FLUSH_BATCH`）。请求路径上没有 D1 写。
- **开 socket 本身被限流**：`STREAM_RATE_LIMITER`（60/分钟/IP），`wrangler.jsonc:111`
  的注释已经指出这是最容易压垮该对象的入口。

## 没有被摊薄的部分

**每次点击一趟 RPC**。这条路径无法通过合批解决，因为访客要在 HTTP 响应里立刻拿到自己
的计数（`worker/pet-clicker.ts:143-149` 的注释解释了这个取舍）。

**广播的扇出成本**。`broadcast()`（`worker/pet-clicker.ts:403`）在一个线程里循环
`ctx.getWebSockets()` 逐个 `send()`。成本是 `连接数 × 5 次/秒`：

| 并发连接数 | 每秒 send() 次数 |
|---|---|
| 100 | 500 |
| 1,000 | 5,000 |
| 10,000 | 50,000 |
| 50,000 | 250,000 |

到万级连接时，单个对象的一个线程要在每 200ms 的窗口里完成上万次 `send()`，同时还要
处理同一时间涌入的点击 RPC。这就是天花板所在。

## 监控

并发连接数已接入既有的 Analytics Engine 管线，事件名 `stream_connections`。

它是这套管线里**唯一一个量表（gauge）而不是计数**的指标：`double1` 仍然是 1（保证
所有既有的 `SUM(_sample_interval * double1)` 查询不受影响），真正的读数放在
**`double2`**。所以查询它必须用 `MAX` / `AVG`，**不能用 `SUM`**——把量表加起来得到的
是"采样次数乘以量级"，跟容量毫无关系。`test/product-report.test.ts` 里有一条用例专门
钉住这一点。

采样时机（`worker/pet-clicker.ts` 的 `sampleConnections`）：

| `blob2` | 时机 |
|---|---|
| `connect` | 每次 WebSocket 升级成功后 |
| `disconnect` | `webSocketClose` 里，在 `ws.close()` 之后取值，所以刚走的那条不计入 |
| `sample` | 对象本来就在广播时，每 60 秒补一次心跳 |

connect 和 disconnect 已经覆盖了连接数的**每一次变化**，是完整信号；`sample` 心跳是
为了让"这段时间没人连也没人断"和"查不到数据"这两种情况能区分开。心跳搭在
`flushClickBroadcast` 上，不额外持有定时器，所以空闲对象仍然是空闲的。

读数用 `getWebSockets().filter(readyState === OPEN)`，和 `broadcast()` 的口径完全一致
——也就是每一帧真正要付出扇出成本的那批连接。

临时查询：

```sql
SELECT
  toStartOfInterval(timestamp, INTERVAL '5' MINUTE) AS bucket,
  MAX(double2) AS peak_connections
FROM pet_clicker_product_events
WHERE timestamp >= NOW() - INTERVAL '24' HOUR
  AND blob1 = 'stream_connections'
  AND blob4 = 'v1'
GROUP BY bucket
ORDER BY bucket
```

每周报告（`0 13 * * MON` 的 cron）里已经有 **Stream capacity** 一节，给出本周峰值、
均值、与上周的环比，并在峰值触到阈值时直接在邮件里点名本文件。`npm run metrics:report`
也会打印同一节。

## 触发阈值

出现下面任意一条，就应该启动分片改造，而不是继续调参数：

- 峰值并发 WebSocket 连接数持续超过 **2,000**
  （`CONNECTION_SHARDING_THRESHOLD`，定义在 `shared/product-report.js`，改阈值请连同
  本文件一起改）；
- `/api/click` 的 p95 延迟持续超过 **300ms**（说明请求在对象前排队）；
- Durable Object 的 CPU 时间告警，或出现 overloaded 类错误。

## 分片方案（真要做时）

按地理分片，全局计数走汇总：

1. 把 `GLOBAL_OBJECT_NAME` 换成 `shard-${colo 或 大洲}`，让点击 RPC 和 WebSocket 都
   落到就近的分片对象上——顺带也降低了跨洋延迟。
2. 每个分片自己维护一个本地计数，并按固定间隔（比如 1 秒）把增量上报给一个
   **只做汇总、不接 socket** 的 rollup 对象。
3. rollup 把全局总数回推给各分片，分片在自己的广播帧里带上这个数。

代价是全局计数器会有约一秒的收敛延迟。考虑到它本来就是个装饰性的大数字，而且当前
`ClickResponse` 已经用 `Math.max` 来容忍乱序（`src/App.tsx` 与 `src/pet.tsx` 的
`setGlobalClicks`），这个代价是可以接受的。

**注意**：分片会改变 `pet_clicks` 缓冲表的归属——同一只宠物的点击会散落到多个分片。
`applyPetCountDeltas`（`worker/community.ts:1021`）本身是加法、天然可交换，所以多个
分片各自刷回 D1 是安全的；但 `invalidatePet` 需要广播到所有分片，而不是只调用一个。
