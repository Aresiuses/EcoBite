---
version: alpha
name: EcoBite USM
description: Campus surplus food for USM students, stalls and admins. Warm, fresh, friendly and quick to use.
colors:
  ground: "#EDF4E6"
  card: "#FFFFFF"
  ink: "#123B2E"
  inkSoft: "#4C6459"
  line: "#CFDDC6"
  field: "#7C9186"
  action: "#137A3B"
  leaf: "#199849"
  leafTint: "#D8EDCF"
  kunyit: "#F17E14"
  kunyitText: "#8A4300"
  kunyitTint: "#FFE0C7"
  tray: "#FFD966"
  trayTint: "#FFF6D9"
  cili: "#B3261E"
  ciliOnTray: "#8C1A14"
  ciliTint: "#FCE4E0"
typography:
  display: { fontFamily: Fredoka, fontWeight: 600, fontSize: 28, lineHeight: 34 }
  title: { fontFamily: Fredoka, fontWeight: 600, fontSize: 20, lineHeight: 26 }
  price: { fontFamily: Fredoka, fontWeight: 600, fontSize: 24, lineHeight: 30 }
  button: { fontFamily: Fredoka, fontWeight: 600, fontSize: 17, lineHeight: 22 }
  body: { fontFamily: EcoBite Text, fontWeight: 400, fontSize: 15, lineHeight: 22 }
  strong: { fontFamily: EcoBite Text, fontWeight: 700, fontSize: 15, lineHeight: 22 }
  small: { fontFamily: EcoBite Text, fontWeight: 400, fontSize: 13, lineHeight: 18 }
  code: { fontFamily: Atkinson Hyperlegible Next, fontWeight: 700, fontSize: 15, lineHeight: 22 }
  tab: { fontFamily: EcoBite Text, fontWeight: 600, fontSize: 12, lineHeight: 16 }
rounded: { tag: 6, control: 14, card: 18, sheet: 24, pill: 999 }
spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 }
---

# EcoBite design

Status: **approved**. Every screen is built from this file. If a screen needs a value that is not here, add it here first.

## 1. Where the look comes from

Our logo: a smiling lunchbox, a leaf with a bite taken out of it, a thick dark green outline and
a rounded wordmark. The colours below were sampled from `assets/ecobite-logo.png`, then darkened
only where text needed more contrast.

EcoBite is used standing up, hungry, between classes, or behind a counter at closing time. So:
the food's name is the biggest thing on a card, one main button per card, and few decorations.

We have no food photos and no original prices in the database. The design does not pretend to:
no stock photos, no crossed-out prices, no "60% off" on food.

## 2. The signature idea: the bite

The bite in the logo's leaf means **eaten**. It is the only decorative shape in the app, and it
always tells you something:

| Where | What it means |
|---|---|
| **Time strip**: a bar with a bitten end that gets shorter | This much of the pickup time has been eaten |
| **Bitten corner** on a card | This meal was collected |

Rules
- The time strip appears wherever food has a real deadline: Feed card, active pass, pass sheet,
  Tapau run, vendor Stock. Nowhere else. Other progress bars (points, demerits, ranks) are plain.
- The strip always has the time next to it in words. It is never the only signal.
- Strip length = time left ÷ (deadline − `created_at`). Both values are already loaded, so there
  is no new query. The current 30-minute "urgent" limit stays the same.
- The bitten corner is only for a collected meal, never for cancelled, expired or missed ones.
- No bites on buttons, headers, backgrounds or empty states.

## 3. Colours, one job each

| Token | Hex | Its only job |
|---|---|---|
| `ground` | `#EDF4E6` | Page background: a light banana-leaf green |
| `card` | `#FFFFFF` | Things you can read or act on; always behind QR codes |
| `ink` | `#123B2E` | Text, selected chips and segments, admin side menu |
| `inkSoft` | `#4C6459` | Secondary text, on `ground` or `card` only |
| `line` / `field` | `#CFDDC6` / `#7C9186` | Dividers / input borders |
| `action` | `#137A3B` | Buttons and links: "you can press this" |
| `leaf` | `#199849` | Time strip with plenty of time, good results in charts. Not for text |
| `leafTint` | `#D8EDCF` | Good news and safe tags (Halal, Active, Accepted), and the selected bottom tab |
| `kunyit` | `#F17E14` | Running out: time, waiting counts, unsold food in charts |
| `kunyitText` / `kunyitTint` | `#8A4300` / `#FFE0C7` | Warning text / warning background |
| `tray` / `trayTint` | `#FFD966` / `#FFF6D9` | A meal that is already yours: passes, and meals a buddy is bringing you |
| `cili` / `ciliTint` | `#B3261E` / `#FCE4E0` | Danger: allergens, blocked, suspended, cancel, delete |
| `ciliOnTray` | `#8C1A14` | The same red when it sits on `tray` |

Replaced: Tapau purple goes; a run is a white card with a dark outline and a bag (see section 4). Pay Forward pink becomes a white card with a heart icon.
Info blue becomes `inkSoft`. Slate greys become `inkSoft` and `line`.

Contrast, calculated with the WCAG formula (4.5 is the minimum for normal text):

| Pair | Ratio | Pair | Ratio |
|---|---|---|---|
| ink on ground | 11.05 | ink on tray | 9.09 |
| inkSoft on ground | 5.71 | kunyitText on kunyitTint | 5.81 |
| inkSoft on card | 6.41 | cili on ciliTint | 5.39 |
| white on action | 5.42 | ciliOnTray on tray | 6.76 |
| action on ground | 4.82 | ink on kunyit | 4.57 |

For comparison, today's white on `#16a34a` buttons is 3.30, which fails.

Not allowed because they fail: white on `kunyit`, `action` text on `tray`, `action`
text on `leafTint`, `leaf` as text.

Orange and yellow are kept apart on purpose. The yellow is more lemon and the orange is deeper than
in the logo, so they differ in lightness as well as hue. They also never do the same job: yellow is
a filled card, orange is only a bar, a count or a small warning.

## 4. Meaning is always written

Colour, the bite and icons only support the words. Take the colour away and every screen must
still make sense.

- Time is always written: "25 min left", "1 h 10 min left", "Expired".
- Every status has a text label: "Reserved by you", "Collected", "Not collected", "Cancelled".
- Food and Tapau runs each have a fixed label, icon and card style:

| What it is | Label | Icon | Card |
|---|---|---|---|
| Food anyone can reserve | none, the food name leads | none | White, no outline |
| A meal I reserved | "Your meal" with "Reserved by you" | Ticket | Filled `tray` yellow |
| Another student's run I can join | "Ali is collecting, 2 spots left" | Bag | White with a dark outline |
| A run I am carrying | "Your tapau run" | Bag | White with a dark outline |
| A meal a buddy is bringing me | "Your meal" with "Being collected for you" or "Ready for you" | Ticket, then bag | Filled `tray` yellow |

## 5. Type

- **Fredoka 600** for food names, titles, prices and buttons. It is close to the rounded wordmark
  in our logo. Never for paragraphs, never below 17.
- **Atkinson Hyperlegible Next** (400, 600, 700) for everything else. It was designed by the
  Braille Institute so similar characters are easy to tell apart. That matters here because people
  read out codes like `TH-1A2B3C` and `EB-1A2B3C` at a counter.
- **No slashed zeros in prices, points, dates or totals.** Normal text uses `assets/fonts/EcoBiteText-*.ttf`:
  the same Atkinson font with a plain 0 (its licence, kept beside it, allows this). The original font,
  with its slashed 0, is used only by the `code` style, for codes such as `TH-1A2B3C`.
- Nine styles only (see the top of this file). They replace the 16 font sizes used today.
  Smallest text is 12, for tab labels only. Today 52 styles are 11 or smaller.
- Sentence case. No all-caps labels above headings ("TAPAU BUDDY", "DEMO PAYMENT"): same words,
  normal case.
- Text may grow with the phone's font setting. Food names wrap to two lines before they are cut.
- Until the fonts load, the app shows the loading state. If they fail, it uses the system font.

## 6. Space, shape, depth

- Spacing: 4, 8, 12, 16, 24, 32. Screen edge 16 on phones, 28 on desktop.
- Corners by role: tag 6, button and input 14, card 18, sheet 24, chip fully round,
  selected bottom tab 16.
- Flat. White cards on the green ground need no border and no shadow. Only sheets and pop-ups
  sit above the page, using a dark backdrop. No gradients, glow or glass.
- The selected bottom tab is a light `leafTint` pill with a dark filled icon and a bold label. No heavy
  dark block.
- A button that is blocked for a reason (not just busy) looks unavailable: `ground` fill, grey outline and
  a lock. It can still be pressed, and pressing it says why.
- Every touch area is at least 44 × 44; main buttons are 48 high.

## 7. Icons and words

- **Ionicons only**; it is already installed. Outline normally, filled when selected.
- The 24 files with emoji or symbols used as icons (such as 🛍 💚 📍 ⚠ 🚩 🔍 ★ ✓) get Ionicons.
- Wording stays the same. No emoji in titles, pop-ups or phone notifications either.
- "A · B · C" lines are split: stall and cafeteria on their own lines, numbers in their own places.
- The bar mark is a simple lunchbox, smile and bitten leaf, drawn with `react-native-svg` (already
  installed). The full logo is used only on Login, from a copy about 512 px wide. The 6.7 MB
  original stays in `assets/`.

## 8. Shared components

They live in `src/ui/`, with the tokens in `src/ui/theme.ts`. The old `COLORS`, `T`, `ts` and `A`
objects are removed as their last screens move over.

| Component | Notes |
|---|---|
| `Button` | main, outline, quiet, danger, outlineDanger; built-in loading and disabled states. One main per card |
| `Card` | plain, `tray`, `warning`, `danger`; optional bitten corner |
| `Notice` | icon, title, text, optional tap. Replaces today's banner styles |
| `BannerHost` | dark banner at the top while the app is open: chat, Tapau and voucher reminders. 6 seconds, with a close button. Replaces the phone pop-up only while the app is open |
| `SegmentsHeader` | `Segments` fixed above a scrolling screen, with space and a line so cards never touch it |
| `AlertHost` | our own pop-up for every `Alert.alert` on Android: centred, up to 400 px wide, buttons in the order given. Cancel is an outline, punishing or deleting is red. The back button means Cancel. Several wait in line. If it can't be drawn, the system pop-up is used. iPhones keep the system one; browsers use `webAlert.ts` with the same look |
| `Field` | label, input, hint. Shows focus. Labels stay visible while typing |
| `Chip` | single or multi select; red tone for allergens |
| `Tag` / `Status` | small facts (Halal) / states (Active, Refunded). Always words, never colour alone |
| `TimeStrip` | the bite, with the time in words |
| `Sheet` | bottom sheet on phones, centred dialog from 820 px. Scrolls when tall; `top` stays in place |
| `FullSheet` | whole screen with a Back button: chat, legal pages, food report |
| `Result` | top of a sheet after a scan: 56 px tick or cross, a title in words, green or red background |
| `QrPanel` | dark QR on plain white with a 24 px white margin, 232 px (200 today), code in text below |
| `TopBar`, `TabBar`, `Segments` | app header, bottom tabs, tabs inside a screen |
| `Stepper`, `Checkbox`, `Radio`, `SwitchRow` | 44 px targets, with screen reader labels |
| `StatRow` | label on the left, number on the right. Replaces grids of small stat cards |
| `PlainBar` | progress and ranks (points, desasiswa); orange for demerits, red once suspended. Never the bite; the number is always written next to it |
| `CaseCard`, `Fact`, `Quote` | Admin: one case. Facts and people's own words on the left, the decision on the right; on a phone the decision comes below |
| `Table` | Admin: aligned columns from 1000 px, one small card per row below that |
| `AdminScroll`, `Columns`, `Section`, `NothingHere`, `LoadFailed` | Admin: page, side column, heading with a count, "nothing is waiting", and "could not load". The last two are never mixed up |
| `EmptyState` | says what will appear here and the one thing to do. No illustration |
| `Loading` | grey shapes of the real layout for lists; a spinner only inside buttons |

`src/lib/webAlert.ts` keeps its logic. Only its colours, corners and font change.

Motion: sheets slide, buttons dim when pressed, the time strip moves when the time updates.
Nothing loops. Reduced-motion settings are respected.

## 9. Layout by screen

**Login.** Logo, then the form directly on the ground. Role choice as two large options.

**Feed.** Search and price chips, then the campus row, then notices you must act on (voucher
expiring, subscribe, missed handover, money owed), then Tapau runs, then food. The campus row comes
before the notices so that it never needs scrolling.

When reserving is blocked, that comes first of all: "You can reserve again on 26 Dec, 4:27 pm" or "Your
account is suspended", opening the Pass tab. Every Reserve and Tapau button then looks unavailable and
explains why when pressed. While a meal is still unpaid the waiting days have not started, so the
"Pay Ali back" notice shows instead of a date.

The **campus row** is one slim row of two lines, visible without scrolling: my desasiswa's rank on the left and a
Pay Forward link on the right. It uses the leaderboard and pool data the Feed already loads. The
leaderboard has no points per desasiswa, so the row shows what the ranking is really based on:
"Restu is 2nd" with "0.42 kg CO₂e per resident". The full Desasiswa race and Pay Forward cards stay
below the food, except on Pay Forward Day, when the Pay Forward card moves above it. Card order: food name
and price, stall, cafeteria, tags, allergy warning, time strip and portions left, buttons.

**Pass.** Problems first, then active passes as `tray` cards, Tapau, history. The three totals
become one row above history. Opening a pass still works by tapping it.

**Tapau Buddy.** One card per run or meal, styled as in section 4, with the next step as its only main button.
Chat gets a proper header and keeps the quick replies.

**Impact, Store, History, Ranks.** One large CO₂e figure, then `StatRow`s. Rewards you can afford
stand out from those you cannot. Ranks are a table with plain bars; your desasiswa is marked in words.

**Plan, Pay Forward, Legal.** Plans side by side in one card for easy comparison. The demo payment
warning stays visible at the top of checkout. Legal wording is not touched.

**Vendor Drop.** Suspension or demerit notice first, then saved templates, then the form in the
order a vendor thinks: what, how many, price, how long, allergens. Publish stays at the bottom.

**Vendor Stock, Scan, Stats, Stall.** Stock shows the time strip and three counts. Scan gives the
camera most of the screen, and "Collect RM…" is the largest text on the confirm sheet. Stats puts
the advice before the chart. Stall separates the profile from the presets.

Nothing is drawn over the camera: its edge is the frame and the status is written below it. A scan opens one sheet,
and the result replaces the question in it. In the day chart rescued food is solid and unsold food is hollow.

**Admin.** From 820 px: 224 px side menu, content up to 1200 px wide. Overview has the decisions
waiting on the left and this month's figures on the right. Reports, disputes, appeals and refunds
show evidence on the left and the decision on the right. Long lists become rows with aligned
columns. Below 820 px everything becomes one column with a menu button.

In the Admin Panel a decision that punishes never looks like the one that approves, even in greyscale: approving is
filled green with a tick, punishing next to it is a red outline with an icon. Where neither is the "approve" choice
(Uphold or Dismiss a food report), Uphold is filled red and Dismiss is a plain outline. The pop-up that confirms a
punishment, or something that can't be undone such as Dismiss, has a red button.

## 10. Who reviews what

Each line gets its own commits.

| Part | Files | Reviewer |
|---|---|---|
| Theme, shared components, Login, student, Tapau, Plan, Admin shell | `src/ui`, `auth`, `student`, `tapau`, `membership`, `admin` | Arun |
| Vendor screens, scanner, app shell | `vendor`, `App.tsx` | Adel |
| Food safety and reports | `food-safety` | Matteus |
| Impact, rewards, partner stalls | `sustainability` | Heriss |

## 11. Do and don't

- Do reuse `src/ui`. Don't write a hex colour or font size inside a screen.
- Do keep every button, warning, status and message.
- Do check each screen in greyscale: it must still make sense.
- Don't touch queries, RPC calls, types, validation, notifications or QR contents.
- Don't use: purple, gradients, glow, glass, cream with terracotta, all-caps labels, stat card
  grids, icons in tinted squares, or the bite as decoration.
