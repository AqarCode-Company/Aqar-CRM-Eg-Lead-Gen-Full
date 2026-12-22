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
function per screen: there are three new functions in total (`api/social/oauth.ts` for the Meta
redirect, `api/webhooks/meta.ts` for the events, `api/cron/social.ts` for the timer), which keeps the
deployment at 9 of Vercel Hobby's 12.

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

### Before anything: create the app by use case, not by app type

The creation flow at `https://developers.facebook.com/apps/creation` now asks which **use cases** the
app needs, not which app type. "Other" is still on the screen but it is marked as going away soon, so
do not build on it.

Two things make a mistake here permanent:

- **Use cases cannot be removed after the app is created** (Meta's own words in the app-creation
  guide). A use case he ticked by accident stays on the app and has to be explained in review.
- **Extra use cases are a review rejection reason.** The reviewer reads the list and asks what each
  one is for. A use case with no screen behind it is an app asking for data it does not use.

So tick exactly two:

| Tick | Why |
|---|---|
| **إدارة كل شيء على صفحتك** (Manage everything on your Page) | the Page's posts, its comments, its Messenger inbox, its insights |
| **إدارة المراسلة والمحتوى على Instagram** (Instagram messaging and content) | publishing to the Instagram account, its comments, its Direct inbox, its insights |

Leave unticked: **Threads**, **live video**, **oEmbed**. Ads stay unticked for now — nothing in this
build spends, and `ads_read` is requested at review only when he actually wants the campaign read.
If he has already created the app with extra use cases, create another app: they cannot be taken off.

Then:

1. Products the use cases bring in: **Facebook Login for Business**, **Webhooks**, **Instagram**
   (Instagram API with Facebook Login). Confirm they are listed under the app.
2. **Business portfolio:** choose a verified one. Business Verification is what Advanced Access
   requires; Business settings → Security Center → Start verification.
3. Because this app posts on pages owned by other businesses (the hotels), it is a **Tech Provider**:
   App Dashboard → Become a Tech Provider, then App Review.

The app that already exists on his account (`aqar-code`, id 1301806715495416) is type **Consumer**:
it cannot generate access tokens, and an app's type cannot be changed after creation. It cannot be
rescued; the new app is the one to use.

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

Read from Meta's documentation on 17 December 2026 (Graph API v27.0). Every one is here because a
screen calls it, and every one is inside the use cases the app has enabled: Page content, Instagram
content, and business messaging.

| Permission | What in this service needs it |
|---|---|
| `pages_show_list` | listing the pages the login administers, at connect time |
| `pages_read_engagement` | reading the page's own posts, comments and metadata; page insights |
| `pages_manage_posts` | publishing to the page (`/feed`, `/photos`, `/videos`) |
| `pages_manage_engagement` | answering a comment on a page post |
| `pages_manage_metadata` | subscribing the page to webhooks |
| `pages_messaging` | reading and answering Messenger conversations |
| `publish_video` | uploading a video to the page (`/videos`) |
| `read_insights` | the page's insights (`/page/insights` needs `read_insights` + `pages_read_engagement`) |
| `instagram_basic` | reading the Instagram professional account |
| `instagram_content_publish` | creating the media container and publishing it |
| `instagram_manage_comments` | reading and answering Instagram comments |
| `instagram_manage_messages` | reading and answering Instagram Direct |
| `instagram_manage_insights` | the account's daily reach and profile visits |

#### Two scopes are deliberately not asked for yet

`ads_read` and `business_management` are out of the list until the ads work is real. A scope whose
use case is not enabled does not degrade: Meta fails the whole login dialog with `Invalid Scopes`
and nothing connects at all, for a permission whose only consumer is the read-only ads panel.

- **The ads panel** says it has no permission yet (`social.report.adsNotEnabled`) and does not offer
  the read button. `syncAds` answers `ads_not_enabled` rather than calling Meta.
- **When the ads work starts**, add the Ads use case in the app dashboard, put `ads_read` and
  `business_management` back into `REQUIRED_SCOPES` in `api/_lib/socialGraph.ts`, and `adsRequested()`
  turns the panel's read button back on by itself. The ads-reading code is already written and
  unchanged: `campaignInsights` reads only and never writes to an ad account.
- **If a scope is refused anyway**, the connect does not die: the return route drops the scopes Meta
  names and sends him back to the dialog for the rest (`oauthRetryUrl`), and the account row records
  the scopes actually granted. One wrong scope costs one feature, not the connection.
- **For a client's page later**: Meta's Instagram publishing docs note that when the Page role comes
  from Business Manager, `ads_management` and `ads_read` are also required. That belongs to the
  client-onboarding step, not to the first connect.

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

## The timer behind scheduled posts

`api/cron/social.ts` calls the same publish path the screen uses (`publishDueAcrossWorkspaces` in
`api/_lib/socialPublish.ts`), with no user in the request. It is guarded by `CRON_SECRET`: without
that variable set the route refuses everything with a 503, because an open endpoint that publishes
is worse than a late post.

`vercel.json` carries the schedule:

```json
"crons": [{ "path": "/api/cron/social", "schedule": "0 16 * * *" }]
```

What has to be configured, and what it costs:

- **`CRON_SECRET`** in the deployment's environment. Vercel then sends
  `Authorization: Bearer $CRON_SECRET` on each invocation.
- **On Hobby this is a floor, not a schedule.** Hobby allows one run per day, with per-hour
  scheduling precision (±59 minutes), and a more frequent expression fails the deployment. A 19:00
  post may therefore go out anywhere in the hour after the cron fires. The daily run is still worth
  having: it is what turns a missed evening into a next-morning publish instead of nothing.
- **For a post to go out at its own time**, either move the project to Pro (per-minute crons, then
  `*/5 * * * *`), or point any outside scheduler at the same URL every five minutes:
  `GET https://<app>/api/cron/social` with header `Authorization: Bearer <CRON_SECRET>`.
  The route takes no body and does one thing.
- The screen still calls `social-tick` while it is open, so posts go out on time when he is working
  in the app even with no cron at all.

## What the file must be

The publish step takes the file from the post's `mediaUrl`: a public HTTPS URL that Meta fetches
itself. Several URLs separated by spaces or commas are a carousel. Nothing is uploaded from this
server, so the file has to already be somewhere Meta can read:

- **Hosting:** public HTTPS, no login, no cookie, no signed URL that expires sooner than the publish
  window. A Google Drive "share" link is not that; a direct file URL on the app's own storage, S3,
  Cloudflare R2 or the client's site is.
- **Image (Instagram feed, carousel item, story):** JPEG only, 8 MB maximum, aspect ratio between 4:5
  and 1.91:1, maximum width 1440 px (larger is scaled down).
- **Reel video:** MOV or MP4, no edit lists, `moov` atom at the front, AAC audio at 48 kHz or less
  with one or two channels, maximum 1920 px wide, VBR at 25 Mbps or less, between 3 seconds and
  15 minutes, 300 MB maximum. 9:16 is the ratio to shoot; anything else is cropped.
- **Story video:** the same container and audio rules, 3 to 60 seconds, 100 MB maximum, 9:16
  recommended.
- **Page photo:** JPEG or PNG at the same sizes as above, because one file is used for both
  platforms when a post goes to both. A Page video takes the reel file.
- **Carousel:** two to ten items, each of them an image or a video that meets the rules above.

When image generation is added it fills this hole: it writes a file to a public bucket, puts that URL
on `mediaUrl`, and nothing else in the publish path changes. The design brief already carries the
line that goes on the image (`designBrief.overlayText`), the palette and the layout, which is what a
generator would need.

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
- **A precise scheduler on Hobby.** The cron exists and runs daily there; a post still cannot be
  promised to the minute without Pro or an outside scheduler (see above).

## Tests

`api/_lib/socialPlan.test.ts`, `socialContent.test.ts`, `socialGraph.test.ts`,
`socialWebhooks.test.ts` and `socialCron.test.ts` cover the arithmetic (including the zone offset
summer and winter), the refusals, the Graph request shapes, the webhook signature and the cron's
secret: 46 tests. The database paths are covered by the type check and by the existing
integration suite's conventions, but no integration test was written for them because this
environment has no `TEST_DATABASE_URL`; that is the first thing to add where a database is available.
