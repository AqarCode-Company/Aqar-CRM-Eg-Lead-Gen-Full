# The social media service

One client page, a month of content, the owner's approval, then the publishing, the replies and
the month's numbers. This document says what is built, what it needs from Meta before it can post,
and what it deliberately does not do.

## What it is

| Piece | Where | State |
|---|---|---|
| A client account (page or Instagram account) with its token and brand voice | `crm.social_accounts`, `api/_lib/socialAccounts.ts`, `AccountsPanel` | Built |
| A month of content: slots, formats, and the market pain each post answers | `crm.social_calendars`, `crm.social_posts`, `api/_lib/socialPlan.ts`, `CalendarPanel` | Built |
| The writing: caption, hashtags, design brief, video brief, in the brand voice | `api/_lib/socialContent.ts`, `social-generate-step` | Built |
| The approval queue: edit, approve, reject, one post or a whole month | `ApprovalPanel`, `social-post-approve` | Built |
| Scheduling and publishing to a Page and to Instagram | `api/_lib/socialPublish.ts`, `social-publish`, `social-tick` | Built, needs a connected account |
| Comments and DMs: read, draft, approve, send | `api/_lib/socialInbox.ts`, `InboxPanel`, `api/webhooks/meta.ts` | Built, needs a connected account |
| The month's report: reach, engagement, replies, reply time | `ReportPanel`, `social-report` | Built |
| Ads | `crm.social_ad_reads`, `social-ads-sync` | Read only, by design |

Every action goes through the existing `/api/db/<action>` function, so the deployment did not grow a
function per screen: there are two new functions in total (`api/social/oauth.ts` for the Meta
redirect, `api/webhooks/meta.ts` for the events), which keeps the deployment at 8 of Vercel
Hobby's 12.

## The content answers the workbook, not a mood

`api/_lib/socialMarket.ts` holds the market's pains and needs in the market's own words, each with
the page it was read from: the same rows as the workbook's `الآلام والمشاكل` and `احتياجات السوق`
tabs. Every pain slot in a month names one of them, and the writer is given that entry's quote, its
source and what the offer does about it. Three rules are enforced in code, not asked for in the
prompt:

- a post that comes back answering a different pain than the one it was given is refused;
- a post with no caption, no overlay line for an image, or no hook for a reel is refused;
- a price or a percentage that the owner did not supply is refused (`unlistedNumbers`).

Each entry is tagged `guest`, `owner` or `both`. A hotel's page may only use guest-facing entries; an
owner's complaint about monthly subscriptions is not content for a guest. AqarCode's own page may use
anything. The planner enforces that, and a test checks it.

## The Meta side

### Before anything: the app must be created as type Business

A Consumer app cannot generate access tokens, and Meta does not allow changing an app's type after
creation. If an app exists as Consumer, it cannot be rescued; create a new one:

1. `https://developers.facebook.com/apps/creation` → **Other** → **Business**.
2. Add the products **Facebook Login for Business**, **Webhooks**, and **Instagram** (Instagram API
   with Facebook Login).
3. Business verification: Business settings → Security Center → Start verification. Advanced Access
   requires a verified business.
4. Because this app posts on pages owned by other businesses (the hotels), it is a **Tech Provider**:
   App Dashboard → Become a Tech Provider, then App Review.

The app id, the app secret and the verify token are settings the code reads, so moving from the old
app to the new one is configuration, not a change:

```
META_APP_ID=            # the Business-type app
META_APP_SECRET=        # used for the OAuth state, the code exchange and webhook signatures
META_VERIFY_TOKEN=      # any string; the same one is typed into the Webhooks subscription
META_GRAPH_VERSION=v27.0
APP_URL=                # the public URL; the OAuth redirect is APP_URL/api/social/oauth
```

### The permissions this service asks for, and why

Read from Meta's Permissions Reference on 17 December 2026 (Graph API v27.0). Every one is here
because a screen calls it.

| Permission | What in this service needs it |
|---|---|
| `pages_show_list` | listing the pages the login administers, at connect time |
| `pages_read_engagement` | reading the page's own posts and metadata |
| `pages_manage_posts` | publishing to the page (`/feed`, `/photos`, `/videos`) |
| `pages_read_user_content` | reading comments written by visitors |
| `pages_manage_engagement` | answering a comment on a page post |
| `pages_messaging` | reading and answering Messenger conversations |
| `pages_manage_metadata` | subscribing the page to webhooks |
| `instagram_basic` | reading the Instagram professional account |
| `instagram_content_publish` | creating the media container and publishing it |
| `instagram_manage_comments` | reading and answering Instagram comments |
| `instagram_manage_messages` | reading and answering Instagram Direct |
| `instagram_manage_insights` | the account's daily reach and profile visits |
| `read_insights` | the page's insights |
| `ads_read` | reading campaign results (never writing to an ad account) |
| `business_management` | required by the Pages use case; managing the business assets |

### What the review needs from him

- A **Business-type app** with the products above added, and **Business Verification** completed.
- **Advanced Access** on each permission above. Standard Access only works for people who have a
  role on the app, which means it works for him and for nobody else.
- **App Review** with, per permission, the screencast Meta asks for in the Permissions Reference. The
  ones that will take real recording time: creating/editing/deleting a page post; publishing a photo
  post to an Instagram feed; answering a comment on the page; sending a message and showing the
  Messenger inbox receiving it; reading ads performance with impressions, clicks, spend and reach on
  screen.
- A **privacy policy URL** and a **data deletion URL** (or callback).
- At least one successful API call per permission **within the 30 days before submitting**.
- **Data Use Checkup**, which is annual once Advanced Access is granted.

### What is honest to say before the review passes

A page token minted for a page he administers works at Standard Access, so he can connect his own
pages today, publish to them and answer their comments. He cannot do that for a client's page until
Advanced Access and Tech Provider status are through. The screen says so: the account row shows
"مش متربط" until a token is checked, and every publish and send path refuses with the reason.

## What the connection does

- `GET /api/social/oauth` is where Meta returns the page owner. The workspace travels in a signed
  `state` (HMAC under `META_APP_SECRET`, ten-minute expiry), so the route needs no session.
- The code is traded for a short-lived token, then for a long-lived one; the pages it administers are
  listed, and each page's own token is sealed with AES-256-GCM (`secretBox`, the assistant's key) and
  stored. The browser never receives a token, only whether one exists.
- `POST /api/webhooks/meta` verifies `X-Hub-Signature-256` against the app secret before it reads
  anything. A comment or a message becomes an inbox row for whichever workspace connected that page.
  An event for a page nobody connected is acknowledged and dropped.

## What is not built, and why it is not

- **The picture itself.** The post carries a design brief (palette, layout, the line that goes on the
  image, the assets to shoot) and a video brief (hook, shots, on-screen text, voiceover). No image or
  video is generated: a stock-looking image on a hotel's page is worse than no post, and the person
  who will shoot it needs the brief, not a placeholder. Publishing a photo or a reel therefore needs
  a public file URL on the post; the publish step refuses without one and says which file is missing.
- **Per-post numbers.** The report is account-level, as Meta reports the account for a day. Per-post
  insights are a separate read that is not in this build, and the report lists that as a gap instead
  of guessing.
- **Bookings from a post.** The report says it does not have them: they come from the booking engine,
  not from Meta.
- **Anything that spends money.** `ads_read` reads campaign results into `crm.social_ad_reads`. There
  is no create, update or budget call anywhere in `socialGraph.ts`.
- **A cron.** `social-tick` publishes what is due when the screen calls it. A cron entry calling the
  same action is the only thing needed to make publishing independent of the screen.

## Tests

`api/_lib/socialPlan.test.ts`, `socialContent.test.ts`, `socialGraph.test.ts` and
`socialWebhooks.test.ts` cover the arithmetic, the refusals, the Graph request shapes and the
webhook signature: 43 tests. The database paths are covered by the type check and by the existing
integration suite's conventions, but no integration test was written for them because this
environment has no `TEST_DATABASE_URL`; that is the first thing to add where a database is available.
