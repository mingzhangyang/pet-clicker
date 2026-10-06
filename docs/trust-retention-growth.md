# Trust, return visits and growth experiments

Updated: 2026-10-01. Baseline: main `8427dd6`.

## Shipped in this change

- Map pulses have an explicit visible starting frame and fade out. Pink means
  this browser's tap; amber means another browser's tap. Connecting and
  reconnecting are shown explicitly. Location-less taps use a randomized visual
  position, never a visitor location.
- The global affection total is live. City pet counts and affection deliberately
  come only from the minute-bucketed aggregate snapshot, so they may lag by
  about a minute. WebSocket city events remain visible as pulses but do not
  mutate the snapshot total. The map explains that distinction and shows
  refresh failures rather than claiming the community is empty. Returning to a
  visible tab refreshes the snapshot; overlapping requests and updates after
  disposal are avoided.
- Optional geolocation allows 30 seconds and distinguishes permission denial,
  timeout, unsupported browsers, insufficient accuracy, network failure and
  rate limiting. Retry and skip are available; skipping or closing invalidates
  outstanding callbacks. Coordinates are still coarsened before transmission.
- The progress panel shows the next level reward and the next return reward.
  Locked cards explain level and visit-streak alternatives. Existing rewards
  remain earned when a streak lapses; the existing one-day grace remains.
- 50 and 100 rapid taps trigger a small inline celebration, including a static
  message for reduced-motion users. They do not alter score or server limits.
- Global milestone cards use confirmed global totals only, beginning at 1,000
  interactions and continuing through powers of ten. Historical milestones are
  shown quietly; only a threshold crossed during the visit is announced.
  Sharing uses the system share sheet, clipboard or manual selection. Clipboard
  milestone shares include both the achievement text and the site link.
- Existing pet URLs and server-rendered Open Graph photos are reused. Sound
  remains enabled by default and respects the saved preference.

## Release checks

- [ ] In two independent browsers, tap in one and observe the amber pulse in
  the other; repeat after a disconnect/reconnect and with reduced motion.
- [ ] Check mobile and desktop layouts, both languages and both themes.
- [ ] Check location denial, timeout, poor accuracy, retry, skip and closing
  the dialog while a lookup is pending. Exact coordinates must not leave the
  device; a successful location still requires explicit publishing consent.
- [ ] Verify city pet counts and city affection as snapshot values that may lag
  by about a minute, live clicks as pulses only, and the global counter as live.
  A map request failure must not be shown as an empty community.
- [ ] Open an approved `/pet/:id/` URL and its share-image URL in a signed-out
  browser; check that a removed pet returns unavailable. Use the target
  platform's preview validator with an operator-authorized pet before launch.
- [ ] Check native sharing, cancellation, clipboard fallback and manual
  selection. A completed-share event is not proof of recipient delivery.
- [ ] Run `npm run verify` once locally, then push the complete change once.
  Inspect CI results without triggering redundant reruns.

Browser test coverage is automated locally. Production previews and live
deployment checks remain explicit release checks, not claims inferred from
source code. The original review's other “six small issues” were not provided;
they must be recorded with a URL, version and reproduction before being closed.

## Measurement

Use the existing aggregate event schema. No new visitor, owner or network
identifier is introduced. `app_loaded` counts page loads, not DAU; aggregate
events cannot produce user-level D1/D7 retention.

| Question | Current measure | Limitation |
| --- | --- | --- |
| Do visitors start playing? | `first_pet_interaction / app_loaded` | Page-load activation, not unique-user activation |
| Do they discover cards? | Card unlocks and collection opens | Upgrade depth and discovery, not retention |
| Does sharing work? | Pet and global milestone share starts/completions; pet-page visits; share-tagged pet landings | Completion is a browser outcome, not delivery; aggregate `ref=share` landings can be separated from other visits but cannot be attributed to an individual share or recipient |
| Can people publish pets? | Form start → submit → accepted upload → publication, with failure categories | Cohort conversion cannot be reconstructed without identifiers |

New global milestone events count views (once per reached threshold per page),
share starts and completed native/clipboard shares. They carry no threshold,
visitor identifier or arbitrary share text. Manual selection is not completion.

If D1/D7 retention becomes necessary, first document a separate privacy-compatible
cohort measurement design, its accuracy limits and required policy changes.
Do not relabel the existing activity totals as retention.

## Small channel experiments

Reuse `docs/marketing/launch-kit.md` and its fixed attribution labels. Record a
seven-day baseline, then try one suitable feedback community at a time with
at least 24 hours between experiments. The maker checks current posting rules
and publishes personally. No outreach, posting or launch scheduling is part of
this implementation.

Compare directionally after enough arrivals to avoid judging a channel from a
handful of visits. Inspect activation, card discovery, publishing friction,
share outcomes and written feedback. Do not call a short traffic spike growth.
Show HN is suitable for direct, signup-free trials and architecture discussion;
Product Hunt is a later launch experiment after product and moderation checks.
Pet subreddits are not assumed to permit promotional links.

## Shelter pilot before institution features

Start with one willing shelter and a small explicitly authorized set of photos.
Agree on an operator-managed refresh/removal process and a verified adoption
destination. Measure useful adoption-page visits and shelter workload rather
than affection totals. Do not imply that a tap donates money or helps an animal
in the real world. Do not claim partnership without the institution's agreement.

The current one-public-pet-per-anonymous-owner model is not an institution
dashboard. Before adding multiple animals or adoption links, design institution
verification, allowlisted external destinations, photo permissions, adoption
status, withdrawal, moderation and ownership recovery. Implement that as a
separate reviewed change only after the pilot shows value.

## Deferred experiments

- Ranking follows `docs/popular-pets-ranking.md`: a weekly small Top 5 after
  stable community data, with windowed interaction/exposure aggregates and
  anti-abuse/fairness design. Lifetime totals are not a daily ranking.
- Build a few substantive sourced articles in the existing static journal,
  each addressing a clear reader question and linking to relevant play. Do
  not mechanically split all 24 cards into thin search pages. Choose subjects
  using audience questions and check the underlying scientific sources.
- Review whether users understand return rewards before adding new currencies,
  daily tasks, notification prompts or streak pressure.

References checked on 2026-10-01:

- https://news.ycombinator.com/showhn.html
- https://news.ycombinator.com/newsguidelines.html
- https://support.reddithelp.com/hc/en-us/articles/28012014962580-How-do-I-keep-spam-out-of-my-community
- https://developers.google.com/search/docs/fundamentals/creating-helpful-content
