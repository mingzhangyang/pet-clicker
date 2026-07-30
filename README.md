# Pet Clicker

一个运行在 Cloudflare Workers 上的 React 点击小游戏。静态页面和 API 由同一个 Worker 应用发布，全局点击数存储在 SQLite-backed Durable Object 中，并通过可休眠 WebSocket 实时同步给所有在线浏览器。

## 本地开发

需要 Bun 1.3 或更高版本。

```bash
bun install
bun run dev
```

本地 Durable Object 数据保存在 `.wrangler/`，不会提交到 Git。

## 验证与部署

```bash
# 生成 Cloudflare bindings 类型、类型检查、运行 Workers 测试并生产构建
bun run verify

# 在 Cloudflare Workers 运行时预览生产构建
bun run preview

# 登录 Cloudflare 后发布
bun run deploy
```

若只需要验证部署包而不发布：

```bash
bun run build
bunx wrangler deploy --dry-run --config dist/pet_clicker/wrangler.json
```

## API

- `POST /api/click`：接收 `{ eventId, count: 1, lat, lng }`，持久化点击并返回最新全局计数。
- `GET /api/stream`：WebSocket Upgrade；连接后发送当前计数，之后广播真实点击事件。

应用不会生成模拟用户或伪造全球点击。自定义宠物图片及其本地点击数只保存在当前页面内存中。

全局精确计数由固定的 `global-v1` Durable Object 串行协调，适合当前应用规模。若未来需要极高写入吞吐，应改用分片计数与周期聚合，并接受短时间内的近似总数。
