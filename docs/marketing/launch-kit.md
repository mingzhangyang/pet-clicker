# Pet Clicker zero-budget launch kit

Prepared: 2026-08-02

This is the working source of truth for the first public launch. Every post must
identify Lingming as the maker, follow the destination community's current
rules, and be approved by the owner before it is published. Do not ask for
upvotes, manufacture engagement, or reuse a community pet's photo in permanent
marketing material without the owner's separate permission.

## Positioning

### One-line English pitch

Pet animals shared from around the world and grow one live global affection
counter — no account required.

### 中文一句话

摸摸世界各地真实用户分享的宠物，一起推动同一个实时爱意计数；打开即玩，无需注册。

### Short English description

Pet Clicker is a free browser game where every tap sends affection to a
community pet and moves one counter shared by everyone. Meet another pet, browse
the optional city-level map, or publish your own after a human safety review.
There are no accounts and no advertising trackers.

### 中文短介绍

Pet Clicker 是一个免费的浏览器宠物互动小游戏。每次摸摸都会给社区宠物增加爱意，并推动所有人共享的实时计数。
你可以继续遇见另一只宠物、从只显示城市级位置的地图认识它们，也可以在人工安全审核后投稿自己的伙伴。
无需注册，也不使用广告追踪器。

### Hooks to test

1. **Emotional:** Pet an animal. Make their day.
2. **Social:** One tiny game, one live counter shared by the whole world.
3. **Community:** Meet real pets that other people chose to share.
4. **Privacy:** No account, no precise location, human-reviewed submissions.

Use the emotional hook for player communities and the technical/privacy hook
for maker communities. Do not call the project viral, popular, or a large
community unless production metrics support that claim.

## Approved first-party assets

- Product URL: <https://petclicker.app/>
- About page: <https://petclicker.app/about/>
- Social card: `public/og-card.png` (1200×630)
- Brand mark: `public/brand/pet-clicker-mark.svg`
- Wordmark: `public/brand/pet-clicker-wordmark.svg`

The social card is safe to retain and reuse. A screenshot containing a current
community pet is not a permanent campaign asset: that pet can be deleted or
expire after 90 days. Product Hunt gallery screenshots should use a pet photo
owned by the operator and explicitly approved for ongoing promotion, or a
purpose-made demo fixture.

## Tracked launch URLs

These labels are intentionally fixed in code. The app records only the listed
community label as an aggregate `campaign_landing`; it does not send the full
URL, arbitrary query parameters, or a referrer to product analytics.

| Channel | URL |
| --- | --- |
| r/playmygame | <https://petclicker.app/?utm_source=reddit_playmygame> |
| r/WebGames | <https://petclicker.app/?utm_source=reddit_webgames> |
| r/SideProject | <https://petclicker.app/?utm_source=reddit_sideproject> |
| r/IndieDev | <https://petclicker.app/?utm_source=reddit_indiedev> |
| V2EX | <https://petclicker.app/?utm_source=v2ex> |
| Product Hunt | <https://petclicker.app/?utm_source=product_hunt> |
| Hacker News | <https://petclicker.app/?utm_source=hacker_news> |
| Indie Hackers | <https://petclicker.app/?utm_source=indie_hackers> |

Do not use these links until the campaign-attribution change has been deployed.

## Recommended sequence

### Gate 0 — before any post

- Deploy and smoke-test the campaign-attribution change.
- Open the exact tracked URL in a private browser and confirm the game loads.
- Confirm the weekly product report shows `Campaign landing sources`.
- Test the link preview from the target platform or its official validator.
- Record the seven-day pre-launch baseline from the product report.
- Confirm moderation email and report handling are staffed for the next 48 hours.

### Wave 1 — feedback, not a coordinated launch

1. V2EX `分享创造`, after owner approval.
2. r/playmygame, only from an account that genuinely participates in the
   community and only after re-reading its rules on posting day.
3. Indie Hackers, if the maker already has an appropriate personal account.

Space posts at least 24 hours apart. Answer questions and fix serious friction
before sending a second community to the site. Do not cross-post identical copy.

### Wave 2 — formal launch

1. Product Hunt after the personal account is onboarded and gallery images are
   ready.
2. r/WebGames, r/SideProject, or r/IndieDev only where the current rules and the
   account's participation history allow the post.

### Wave 3 — technical story

Consider Show HN only if Lingming already uses Hacker News as a real community
member and can be present for the discussion. The direct product is eligible in
principle because it is live, non-trivial, immediately usable, and has no signup.
However, HN explicitly says not to post generated or AI-edited text. The maker
must write the final title and comments independently; the factual prompts below
are research notes, not copy to paste.

## Ready-to-review copy

### V2EX — 分享创造

Proposed title:

> 做了一个不用注册、可以摸到世界各地真实宠物的网页小游戏

Body:

> 大家好，我是 Pet Clicker 的独立开发者。
>
> 它是一个很小的浏览器游戏：打开页面就会遇见一只由社区用户分享的宠物，摸一下会增加爱意，并推动所有人看到的同一个实时计数。你也可以继续遇见另一只宠物，或者在人工审核后投稿自己的伙伴。
>
> 我刻意没有做账号系统。语言、主题、声音和本机等级只保存在浏览器里；宠物位置完全可选，而且只公开大致城市。投稿图片会移除元数据、重新编码并经过人工审核。
>
> 试玩：<https://petclicker.app/?utm_source=v2ex>
>
> 这一版最想听三个方面的反馈：第一次打开是否马上知道该做什么、摸摸的反馈是否有趣、投稿流程是否让人放心。手机和桌面端都可以玩，谢谢。

Publishing notes:

- Use `分享创造`, not `推广`, because this is the maker sharing a new work and
  asking for feedback. If the final post becomes marketing-heavy, use `推广`.
- Stay available to reply in Chinese; disclose the Cloudflare stack only when it
  helps answer a question.
- V2EX documents `分享创造` as the place for independent developers to release
  new work: <https://www.v2ex.com/help/node>.

### Reddit — r/playmygame

Proposed title:

> Pet Clicker — pet animals shared by the community and grow one live global counter (free browser game, no signup)

Body:

> Hi, I'm the developer of Pet Clicker. It's a small free browser game built around one action: pet the animal on screen.
>
> Every tap adds affection to the pet and moves the same live counter everyone else sees. You can meet another community-submitted pet, browse pets by optional city-level location, or submit your own for human review. There are no accounts and nothing to install.
>
> Play here: <https://petclicker.app/?utm_source=reddit_playmygame>
>
> I'd especially appreciate feedback on three things:
>
> 1. Is the first action obvious without instructions?
> 2. Does meeting another pet feel worth doing repeatedly?
> 3. If you opened the submission flow, did its privacy and moderation explanation feel clear?
>
> Desktop and mobile are both supported. I'll be here to answer questions and take criticism.

Publishing notes:

- The game satisfies the free-play requirement.
- Do not post from an account used only for self-promotion. Participate
  genuinely by playing and giving useful feedback to other developers first.
- Re-check posting frequency and media/flair requirements on the day of posting.
- The community's current guidance says games must be freely playable and
  low-effort promotional submissions can be removed:
  <https://www.reddit.com/r/playmygame/comments/1eg08dh/>.

### Product Hunt listing

Name:

> Pet Clicker

Tagline:

> Pet animals around the world, one tap at a time

Description (under 260 characters):

> A free browser game with one live global affection counter. Meet pets shared by the community, send them a little love, explore optional city-level locations, or publish your own after human review. No account required.

Maker first comment:

> Hi Product Hunt — I'm Lingming, the independent maker of Pet Clicker.
>
> I built it around the smallest possible shared game: no account, no inventory, and no leaderboard. You meet an animal, tap to send affection, and the same counter moves for everyone connected around the world.
>
> Community pets made the simple counter feel personal, but they also created the important design work. Every photo is stripped of metadata, re-encoded, and held for human review. Location is optional and rounded before it leaves the browser. Owners keep an anonymous key locally so they can replace or permanently delete their pet without creating a profile.
>
> I'd love to hear whether the first minute feels clear and delightful, and what would make you come back to meet another pet.

Submission checklist:

- Post from Lingming's personal account and add Lingming as Maker.
- Primary URL: <https://petclicker.app/?utm_source=product_hunt>.
- Gallery item 1: `public/og-card.png`.
- Gallery items 2–3: desktop and mobile UI using an operator-owned promotional
  pet photo, not a temporary community pet.
- Categories/tags: Web App, Games, Pets, Indie Games, Privacy where available.
- No promo code; the product is already free.
- Product Hunt recommends makers post their own live product and requires a
  personal account: <https://help.producthunt.com/en/articles/479557-how-to-post-a-product>.

### Indie Hackers

Proposed title:

> I built a no-account petting game around one global real-time counter

Body:

> I just launched Pet Clicker, a free browser game where people meet community-submitted pets and every tap moves one shared global counter.
>
> The product constraint was deliberately small: no account, no ads, no precise location, and no permanent public profile. Local progress stays in the browser. Submitted images are stripped of metadata, re-encoded, and human-reviewed; an anonymous browser key lets an owner replace or delete a pet.
>
> Under the hood it runs on Cloudflare Workers with a Durable Object for the live counter/WebSocket stream, D1 for moderated pet records, R2 for images, and Queue + Email for review.
>
> Try it: <https://petclicker.app/?utm_source=indie_hackers>
>
> I'm looking for candid feedback on the activation moment: does one tap create enough curiosity to meet another pet, or does the experience need a clearer short-term goal?

### Generic directory submission

Short description:

> A free, no-signup browser game where players pet community-shared animals and grow one live global affection counter.

Long description:

> Pet Clicker is a lightweight global petting game that runs directly in the browser. Meet real pets shared by the community, tap to send affection, watch one real-time counter grow, explore optional city-level pet locations, or submit your own pet after human safety review. No download or account is required. Local progress remains in the browser, precise location is never published, and uploaded photos are stripped of metadata and re-encoded before review.

Suggested tags:

`browser game`, `casual`, `pets`, `cozy`, `community`, `free`, `no signup`,
`mobile-friendly`

## Hacker News factual prompts — owner must write the final text

- The smallest visible concept: one pet, one action, one global counter.
- Why Durable Objects fit a single exact real-time counter and hibernating
  WebSocket broadcast.
- Why clicks are buffered before D1 write-back and what consistency trade-off
  that creates.
- Anonymous ownership: a 256-bit browser key, only its SHA-256 digest in D1.
- Location design: round in the browser before resolving a public city.
- Moderation design: image re-encoding, private R2, Queue, one-time review link.
- What was deliberately omitted: accounts, leaderboards, advertising trackers,
  and precise visitor location.
- A genuine question to the community about architecture or product simplicity.

Follow the official Show HN and general HN rules. Do not ask anyone to vote or
comment, and do not paste AI-generated or AI-edited prose:
<https://news.ycombinator.com/showhn.html> and
<https://news.ycombinator.com/newsguidelines.html>.

## Measurement and decisions

The first 14 days are a learning period, not a race for vanity metrics. Record:

- campaign landings by source;
- first interactions divided by app loads;
- pet impressions per app load;
- accepted clicks per pet impression;
- publish intent and form completion;
- completed shares;
- written feedback themes and reproducible bugs.

After a source reaches roughly 50 landings, compare its activation and depth
with the site baseline. Do not conclude that a channel failed from a handful of
visits. Pause a channel if it brings harassment, moderation load, or clearly
misaligned traffic even when raw visits look good.

## Submission log

| Date (UTC) | Channel | Account | Final URL | Status | Landings after 48h | Feedback / action |
| --- | --- | --- | --- | --- | ---: | --- |
| — | — | — | — | Draft | — | Awaiting owner approval |

Statuses: `Draft`, `Approved`, `Posted`, `Removed`, `Skipped`, `Follow-up done`.

## Actions that require owner authorization

- Signing into or creating any social/community account.
- Publishing, editing, deleting, or replying to a public post.
- Making the private GitHub repository public.
- Using an operator-owned pet photo as a durable campaign asset.
- Scheduling a Product Hunt launch date.

No action above is implied by approval of this document.
