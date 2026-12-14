# CHANGELOG · سجل النسخ

Every version of المحفظة in chronological order (newest first). Each entry lists
what changed, why, and what you need to run after updating (migrations are
one-time functions in the Apps Script editor, see `docs/DEPLOYMENT.md`).

The same announcements users receive on Telegram live in `src/Changelog.js`
(one condensed message per version). This file is the full engineering record.

> Testing rule for every version: **all tests green, deploy green, then the next
> stage starts.** All changes are additive: old rows are never broken, and every
> new column has a default.

---

## v71 · الأمانة ترجع لصاحبها — 2026-12-14

The 14/12 log, part two (01:41, three minutes after v70's first answer):
the owner sent «انا برضو كنت رديت امانات عبدالرحمن الي هما 3000» and v70
wrote a `hold_out` under **عبدالرحمن — who holds NOTHING** — while the
real money sat inside تيتة's open hold whose reason says «لعبد الرحمن»
(the money is تيتة's, given FOR عبد الرحمن). The sheet gained a phantom
-3,000 under a name with no hold, and تيتة's 5,000 stayed open. Twenty-three
minutes later (02:04) the owner said «جمعية هي هي نفس جمعية معايا» —
the two hold reasons («جمعية معايا» 27/11, «جمعية» 12/12) are the same
gam'eya — and the bot nodded «تمام، فهمت» while the link died: nothing
was saved. A fix release on both fronts, one prompt migration, +27 tests
(551 total), +3 selftest samples (44), menu 56 (no new command - the
fixes live inside the existing doors).

### 🤝 the hold-return gate (every door, one truth)

- `guardHoldReturns(all, rows)` (pure, `/selftest` runs the incident itself
  dry): a `hold_out` may only close an OPEN hold. The rules, in order, per
  return row: (1) the named person's open balance covers the amount → the
  write passes as-is; (2) a holder, but not enough → the precise ask
  (`holdsAskBig`), never a phantom negative; (3) no open hold under the
  name → `findHoldReturnTarget` walks every OTHER holder's open queue and
  collects the entries whose REASON mentions the name (`reasonOverlap`:
  containment, a shared 4+ letter word, or a learned link) — a UNIQUE
  owner with enough matched money → the row is REROUTED to the owner
  (category = the owner, note = «رد أمانة <reason>») and the save card
  TELLS the story (`holdsReturnRerouted`: who holds nothing, whose hold it
  is, what remains); (4) two candidate owners (`holdsReturnAskWho` with the
  list), a unique owner without enough matched money (`holdsReturnAskBig`),
  or nothing anywhere (`holdsReturnNoOpen` with the open-holders list and
  the debt-settlement hint) → ONE precise ask and NOTHING of the batch is
  written — atomic: all rows or none, the expense riding with the bad
  return never lands either.
- Every door shares the same gate: `finance.save()` (the AI text/voice/
  photo/CSV path, `/unhold`, the boards, `/import`, `/history` all write
  through it) and the edit engine calls `guardHoldReturns` directly BEFORE
  any deletion — a corrected group is measured against the book WITHOUT
  the group being replaced, so the reply door can never bypass what every
  other door respects. A corrected phantom is healed by the same reroute:
  reply on the wrong card with the right sentence and the return finds
  its owner.
- `holdsLedger` grew reasoned FIFO: a return whose note names the reason
  consumes THOSE holds first («رد أمانة لعبد الرحمن» closes the
  «لعبد الرحمن» entry, not the oldest gam'eya that happens to sit before
  it); plain note-less returns keep v70's pure FIFO. The open queues ride
  along on the ledger result (`queues`), which is what the target search
  reads — the board ask and the save gate ask the same question of the
  same book, so the answer can never fork.
- The talking holds board understands the recipient's name too:
  «سلمت لعبد الرحمن» on تيتة's card resolves the unique owner through the
  same `findHoldReturnTarget` and hands back the MATCHED money (the holds
  FOR عبد الرحمن whole, never the owner's whole ledger — the card says
  the remaining balance, not «اتقفلت»).

### 🔗 the hold reason links («جمعية هي نفس جمعية معايا»)

- `HOLD_REASON_LINKS` (Script Properties, capped at 40, cached, removable):
  a learned truth — two spellings, one reason. Saved on a holds card
  reply («جمعية هي هي نفس جمعية معايا», parsed by `parseHoldReasonLink`:
  the LAST connector wins so the «هي هي» cluster folds off the left side,
  a digit or a movement verb disqualifies the sentence — a real movement
  always wins) or from the AI (`holdreasonlink` rule → root `hold_links`
  pairs, absorbed by `absorbHoldLinks` with or without rows, idempotent),
  removed with «امسح ربط جمعية». The link card proves itself: the merged
  ledger line arrives with the confirmation.
- `canonHoldReason` follows the link chain (max 5 hops); two rows whose
  canon matches are ONE reason everywhere: the `/holds <name>` ledger
  folds them into one line carrying every date and amount
  (`holdLedgerLines`: «2,000 EGP · جمعية معايا: 1,000 من 11-27 + 1,000
  من 12-12»), the AI context shows them merged, and the learned links
  ride along («Linked hold reasons: جمعية معايا = جمعية») — the answer to
  «اي هي امانات تيتة؟» finally reads like the owner counts them: one
  gam'eya, two payments.

### 🧠 the AI sees the ledger for hold sentences

- `mentionsHolds` (امانة/امانات/وديعة, normalized): a hold sentence
  carries digits AND these words — the digits alone used to drop the whole
  AI context, so the return landed on the money's recipient instead of its
  owner. Hold words keep the ledger riding; plain expenses keep dropping
  the context as before. The prompt's `holdreturn` rule says it out loud:
  the person of a hold return is the hold's OWNER, never the money's
  recipient — تيتة +3,000 «لعبد الرحمن» means a return is `hold_out`
  تيتة with «رد أمانة لعبد الرحمن» in the note; when no open hold's
  reason mentions the name, the AI asks ONE question (مين صاحب
  الأمانة؟), it never guesses. The gate is the safety net under the rule.

### Fixes under the new tests

- A note-less hold row never folds and never collides: two holds in one
  message («ساب ٥٠٠ و ٣٠٠ امانة») each keep their own line in the AI
  context (the grouping key used to swallow the second one).
- `migrateToV71` clears the stored prompt (the v51/v67/v69/v70 move);
  the doctor's board check watches for the `holdreturn` marker, the gate
  and link wiring, `absorbHoldLinks`, and the migration.

---

## v70 · الأمانة ليها سجل — 2026-12-14

The 14/12 incident (1 AM, minutes after v69 shipped): the owner asked
«امتى خدت كل امانة وكل امانة كانت عمال اي؟» and the bot answered
«البيانات المسجلة مش موضحة تاريخ استلامها أو سببها» — while EVERY hold
row in the sheet carries its date and its reason («لعبد الرحمن» ·
«جمعية»). The data was never missing; it had no door. Ten minutes later
`/search تيتة` printed one mixed total — 7,720 = the three holds (5,000) +
the settled عبدالرحمن debt (2,000) + income (100) + transport (120) + a
returned loan (200) + a borrowed 100 — and the owner read «تيتة عندها 7».
A fix release, one prompt migration, +18 tests (524 total), +4 selftest
samples (41).

### 🤝 /holds <name> — the per-person hold ledger

- `holdsLedger(all, person)` (pure, `/selftest` exercises it dry): the
  person's every hold_in/hold_out row oldest first, the live net per
  currency, and the OPEN أمانات with FIFO aging — a return closes the
  OLDEST أمانة first, a partial return shrinks it, so «3 أمانات» is
  three movements with dates still open and «since» is the oldest of them.
- `/holds تيتة` renders it: the rows (each with its date and reason as
  written), the balance per currency, «3 أمانات · أقدمها من 11-27», and
  the reply hint. An unknown name answers with the names on record
  (`resolveHoldPerson`: exact/canonical, then a UNIQUE containment — two
  hits ask, never a coin toss).

### 💬 the talking holds board

- The `/holds` card registers in `BOARD_LINKS` as `holds` (the person
  ledger registers as `holds:<name>`, so a reply on it needs no name at
  all) and `routeText`'s board branch dispatches to
  `handleHoldsBoardReply`.
- Plain Egyptian, parsed by `parseHoldsBoardReply` (the debt board's
  sibling): «سلمتها ٥٠٠ج» a partial `hold_out` with the honest rest,
  «سلمتها» the whole balance (every currency whole), «سلمت نصها» half,
  «سابت عندي كمان ٣٠٠» a new `hold_in`, «امسح تيتة» voids ONLY the hold
  rows through the same void engine (debts are the `/debts` board's
  business), «لسه ما سلمتها» is a promise and never records.
- Every ambiguity is ONE precise question: an unknown name gets the list,
  a number above the balance gets the real number, an EGP number against
  a USD-only hold gets the currency ask, a no-name reply with two open
  holders asks which one. The recording reply dedups by message id and
  its confirmation card is itself a reply target (the v69 contract).

### 💰 /search — totals by kind, never a cross-kind sum

- A single kind keeps the one total line. Mixed kinds get one line per
  kind with the kind's own icon and label — an income can never be
  summed with a hold again. More than 10 rows show «+n older».

### 📄 /statement and the position card

- Hold movements finally ride in `/statement <name>` with their own
  «🤝 أمانات معاك ليها» balance line (the empty-state string always
  promised «ديون أو أمانات» but the filter only knew debts).
- The position card's holds line points at the ledger: «الأمانات: أساميها
  وسجلها (امتى وليه؟) من دفتر الأمانات: /holds الاسم».

### 🧠 the AI finally sees the rows

- `compactContextForAi` gains the holds ledger (oldest first, capped at
  12): `2026-11-27 تيتة +3,000 EGP (لعبد الرحمن)` — date, person, signed
  amount, the reason as written.
- The prompt's new `holdquestions` rule: WHEN/WHY/WHO questions about
  holds are answered from those real rows, never «البيانات مش موضحة»
  while the ledger is in the Context — and a debt settlement (سددت/قفلت
  دين) is repay_out, NEVER called a «رد أمانة».

### 🔧 shared board fixes + migration

- «منها» joined the filler words and «نصها/نصفها» became half markers in
  BOTH boards («جمعت منها ٣٠٠» and «خدت منها كمان» are grammar, «سددت له
  نصها» used to leak them into the name).
- `migrateToV70` clears the stored prompt (the v51/v67/v69 move); the
  doctor's board check watches for the `holdquestions` marker, the holds
  board wiring, and the statement's hold line.

---

## v69 · اللوحة اللي بتتكلم + كارت مركزك — 2026-12-14

The 12/12 incident: the owner replied «عبدالرحمن ملهوش حاجة عندي» and the
bot answered a lip-service «تمام» while nothing was written. v69 made that
outcome impossible on three fronts, +44 tests (506 total), +5 selftest
samples (37), menu 56. (This entry was back-filled in v70 - the v70 notes
below follow the same record.)

### 💬 the talking board (/debts)

- The book card registers itself in a new `BOARD_LINKS` registry (Script
  Properties JSON, pruned to `BOARD.LINKS_MAX=30`) and `routeText` checks
  it before the group resolution, so a reply on the card enters
  `handleDebtBoardReply` instead of the edit engine. The reply is plain
  Egyptian, parsed by pure engines (`normBoardText`,
  `parseDebtBoardReply`, `resolveBoardPerson`, `resolveNameInList`,
  `boardOpenRows` - zero sheet access): «سددت عبدالرحمن ٥٠٠ج» writes a
  `repay_out` and answers with the rest, «جمعت منه ٣٠٠» collects, «سددت له
  نص الحساب» computes half, «عبدالرحمن ملهوش حاجة عندي» settles every
  currency whole, «سابها عندي أمانة» converts what he owes you into a hold
  (`repay_in` + `hold_in`, the counter stays honest), «امسح عبدالرحمن»
  cancels his whole live history through the void engine.
- Every ambiguous reply asks ONE precise question (unknown name with the
  list, both sides, amount above the balance, wrong currency); «لسه» (a
  promise) records nothing by design. Names resolve by unique containment
  and two hits are never a coin toss. A board reply is a recording message:
  deduped by message id, retry-safe, its own card a reply target.

### 💬 the bot's own cards are reply targets

- The save/edit/void/«عادي» cards and every family command's card register
  through `saveAuditLink(cardMid, rootMid)`: the owner answers the card in
  front of him - a fix edits the group, «امسح» cancels it, a recording
  command replaces it, «عادي» blesses it.

### ♻️ the tolerant debt parser

- «/repaid عبدالرحمن ٥٠٠ج» came back as a usage error; now the amount may
  sit anywhere with any unit (ج · جنيه · EGP · LE), the Arabic thousands
  separator and decimals parse, the date token is honored wherever it
  sits, a leading من/ل is dropped, and the person resolves against every
  live book.

### 📊 the position card

- `/status` became «كارت المركز» (cycle available + allowance + days, the
  reserved breakdown, both debt sides, the card bill, investments,
  commitments; flag `status_board`) and the system report moved to
  `/system`.

---

## v68 · مراجعة بتفهم المعاد + سويتش بيتكلم لغتك — 2026-12-14

The 12/9 log, line by line: the review board flagged 52 «مكرر» on a
253-row ledger (most of them the owner's daily 30-EGP commute — every honest
repeat was crying wolf), a false card could never be dismissed, and
`/features invest off` fell on deaf ears (the switchboard only knew internal
keys). A fix release, no sheet migration, +6 tests (462 total), menu 55.

### 👌 «عادي» — the blessing

- A REPLY saying «عادي» (or «تمام», «مظبوط», «مش مكرر», `ok` …) on any review
  card — or the original message — retires the group from every future review,
  for any reason: its message id lands in the `AUDIT_ACKED` registry (Script
  Properties, newest 200) and the scan skips its rows.
- The check is stricter than the delete words: the WHOLE text must be the
  word, no digits, short — «عادي ده كان اكل» stays a correction and
  reaches the edit engine untouched.
- The blessing never outlives the data: a later fix (`applyEdit`) or
  «امسح» (`applyVoidReply`) clears it automatically, so corrected rows
  deserve — and get — a fresh review.

### 🔁 the honest duplicate rules

- The signature now carries the normalized original text (`normDupText`:
  diacritics, hamza forms, digits, currency words folded away), so
  «اوبر ملعب البادل ٣٠» no longer pairs with «مواصلات ٣٠» just
  for sharing the category and the amount.
- A settled routine never asks: the same signature seen the day before
  (`DUP_ROUTINE_DAYS=14`) is a habit — only the FIRST repeat of a brand-new
  pattern ever asks, and «عادي» retires even that one.
- The classic double-send always fires: the same signature re-sent minutes
  apart on the same day (`DUP_FAST_HOURS=3`) is flagged even mid-routine. The
  same-day gate also keeps a history-import batch (minutes apart in
  `createdAt`, different real dates) from ever reading as a double-send.

### 🎛️ the switchboard speaks the board's language

- `/features invest off` finally lands: `FeatureFlags.resolve()` maps a
  command name (`invest`, `card`), an Arabic label («استثمار», «كريديت»)
  or the internal key (`investments`, `credit_card`) to the same switch,
  honoring diacritics and the definite article. `set()` resolves through it
  too, and the confirmation uses the board's own label.

### 🔢 the honest board

- The review title now counts FLAGGED ROWS (the ⚠️ carriers) and names the
  CARDS count separately — the old title counted message groups while saying
  «حركة», and «+N كامان» read like transactions while it meant cards.
- The `AUDIT_<KEY>` Script Property overrides the docs always promised are
  finally honored by `auditScan()` (SPIKE_*, DUP_*, OLD_DAYS, BEFORE_GAP_DAYS,
  MAX_CARDS — 0 disables a rule, e.g. `AUDIT_DUP_FAST_HOURS=0`).

### Also in this release

- The doctor's review check now verifies the v68 wiring (the ack registry,
  the new config keys, the resolver); `/selftest` gained 4 samples (32 total);
  the stale v68/v69 labels the v67 code carried in three comments were
  corrected to v67.

**Update:** nothing to run — deploy and check `/doctor`, `/selftest`,
`/features invest off` (then back `on` if you want it).

---

## v67 · باقي الخطة: الأرشفة السنوية + الكريديت والكاش باك + الاستثمار — 2026-12-10

The rest of the v62 roadmap board in one release (the agreed order was
installments, credit card, investment — v66 landed the installments), plus the
answer to the doctor's only red line: the daily-summary read crossed the 10s
alarm (14,956ms in the 12/8 log), and ARCHITECTURE.md's prescribed fix is the
yearly archive. Three families, one release, +36 tests (456 total), menu 55.

### 🗄️ The annual archive `/archive` (the doctor's perf alarm's prescribed fix)

- The Transactions tab grows forever and every report reads it whole, so at
  some point the read gets slow and the doctor says so. `/archive` moves the
  sealed years out of the live tab and into a new append-only **Archive tab**
  (same 11 columns plus an *Archived At* stamp): **nothing is deleted, the
  rows only change address** — the daily/weekly snapshot still copies the
  whole file, and `transactions.jsonl.gz` now reads BOTH tabs so the audit
  reference stays complete.
- `/archive` alone seals everything before January 1 of the current year (the
  yearly rite); `/archive 2026-06-01` takes an explicit cutoff; `/archive
  status` is the dry preview (counts + the current perf reading, zero writes).
- **Safety rails**: the cutoff may never be newer than `ARCHIVE.MIN_KEEP_DAYS`
  (30), may never sit inside the active runway (the live cycle is never
  split), a full snapshot of the whole file is taken before the first move,
  and a void mirror always travels with its original (it carries the same
  date).
- **The ghost-row trim**: `getLastRow()` believes formatting, not data — stray
  paint or a far-away space inflates the range every read pulls, which is the
  classic slow-sheet trap. `trimGhostRows()` finds the true last row with real
  values and deletes everything below it. The reply reports the ghost count.
- After the move the command **re-measures the digest's own read path**
  (getAll + `today()`) and records it in `PERF_LAST`, so the doctor's red perf
  line heals with a real measurement, not a reset. The doctor's failure message
  now points at `/archive` instead of just the doc.

### 💳 The credit card family `/card` `/cardpay` `/cashback` (flag: `credit_card`)

- Buying on the credit card is not spending yet — it is money you owe the
  bank. A card purchase (`/card موبايل 3500`) lands in the **same reserved
  pocket as a preauth**: the available cash drops immediately (so you cannot
  overspend), the burn rate stays untouched, and the real expense lands only
  when the statement settles.
- `/cardpay` settles the bill: every covered purchase releases its reservation
  in full (`card_out`) and the real expense lands in its category
  (`source=card:<purpose>`, the category through the same purpose dictionary
  the captures use), **oldest first, each purchase whole** — a partial payment
  (`/cardpay 5000`) leaves the rest open, an amount below the oldest purchase
  is refused (a purchase is never half-settled), and an overpayment warns with
  the difference.
- The expense takes the **settlement day** (the capture precedent): a bill
  landing in the next cycle is charged to that cycle — the reservation already
  protected the old one, and the money leaves the pocket once, never twice.
- `/cashback 250` records the card program's money back: real cash in, **never
  income** (it never opens a runway, never inflates the salary received).
- The pairing engine (`cardOpenRows`) is a pure FIFO per purpose+currency:
  every `card_out` pops the oldest purchase of the pair. `/card` alone is the
  open-bill board (ages, the total the next statement will debit, the cashback
  inside the cycle); the nightly digest gains one open-bill line behind the
  flag.
- Zakat: the open bill shows as a card-due transparency line (the reserved
  pocket already took it out of the zakat cash — no double deduction, locked
  by a test).
- The whatif mirror (`rowsCashDelta`) knows the card kinds, so a simulation can
  never disagree with the recording engines (the v65 rule).
- **fix (the v63 incident's twin)**: `linkEarmarks` was silently stripping
  `source=card:*` on the save path (an unknown "envelope"), which would have
  eaten the badge and mislabeled settled purchases. Foreign sources (`loan`,
  `preauth:*`, `card:*`) are never rewritten now, locked by a regression test.

### 💰 The investments family `/invest` `/sell` `/value` (flag: `investments`)

- Money moved into an asset you still own (gold, a fund, a certificate):
  `/invest ذهب 5000` takes the cash out of the available pocket **like
  lending, never consumption** (the burn rate stays honest), `/sell ذهب 3000`
  brings it back. New kinds `invest`/`divest` with their own pockets
  (`investNet` on the counter, its own line in the /runway report).
- `/value ذهب 8000` records the asset's current market value — an append-only
  **Investments tab** (Date | Asset | Value | Note | Message ID), the latest
  value per asset wins the fold, tab self-creates on first use like Snapshots.
- `/invest` alone is the board: every asset at cost, the latest value when
  recorded, the honest P/L (amount + %), and a closed position shows its
  realized result. Asset names normalize like people names (diacritics, alef
  forms, ta-marbuta, the leading «ال») but stay literal by design — a truly
  different spelling is a different asset.
- **Deliberate scope**: the zakat base stays with its manual inputs
  (ZAKAT_GOLD × price and ZAKAT_ASSETS) — recording an asset value in both the
  investment board and the zakat inputs would count it twice, so the board's
  hint line points at the zakat inputs instead.
- Reply-edit: `/card`, `/invest`, `/sell` joined `TX_EDIT_CMDS` (a reply with
  one replaces the old group); `/cardpay` and `/value` are settlements and
  valuations, never group recorders.

### 🧠 The AI knows the new kinds (run `migrateToV67` once)

- One strict line in the extraction prompt (`cardkind`): card ONLY on an
  explicit credit word («شريته بالكريديت/بكارت السحد»), cashback when the bank
  returns money, invest/divest ONLY on explicit saving/investing words — when
  unsure, a normal expense with the right category, never these kinds (a debit
  purchase is an expense, a gift of gold is Gifts).
- The stored prompt lives in the Prompts tab, so **`migrateToV67`** (the v51
  move) clears it for regeneration — the doctor's investments check watches
  for the `cardkind` marker and names the function.

### 🩺 Doctor and selftest

- Three new wiring checks (the archive, the credit card, the investments) —
  the same pattern as v63/v64/v66.
- `/selftest` gains 5 samples (28 total): the pure archive partition (the
  void travels with its original), the card FIFO pairing, the
  oldest-first-whole settlement, the counter mirror, and the asset fold with a
  closed position. +36 tests in `test-archive.js`, `test-card.js`,
  `test-invest.js` (456 total, all green).

---

## v66 · الأقساط والالتزامات الشهرية /install — 2026-12-10

The roadmap's next item (the agreed order: installments, credit card,
investment). The monthly obligations the owner carries — a laptop on 8
payments, the internet bill, the gym — now have their own board, their own
append-only tab, and one line in the nightly digest. +14 tests (420 total),
menu 48.

### 📅 The board and its writers (flag: `installments`)

- **`/install لابتوب 1500 8`** — a finite commitment (1,500 × 8 = 12,000);
  **`/install انترنت 550`** — an open-ended one (every month until closed);
  **`/install موبايل 1000 6 5`** — the last number is the due day each month
  (1-28, clamped so it exists in February too). The parser takes every word
  before the first number as the name, so multi-word names work; Arabic
  digits and thousands commas land as plain numbers.
- **`/install` alone** is the board: every open commitment with its monthly
  amount, the installments left and the remaining total, the next due with
  its countdown (a 🔔 when due within `INSTALLMENTS.DUE_SOON_DAYS` = 5),
  and the ✅/⏳ paid-this-month mark; the two totals close the board (the
  monthly burden, the remaining on the finite ones). A finite commitment
  whose months all passed asks for its close instead of counting forever.
- **`/uninstall لابتوب`** closes one (paid off or cancelled): out of the
  monthly total, with what it was and what was still remaining at close
  time. An unknown name is refused with the open list.

### 🧮 The design

- **The schedule is an append-only event log**, not transaction rows: a new
  `Installments` tab (`Date | Action | Name | Monthly | Months | Due Day |
  Note | Message ID`), `InstallmentsRepository` reads the fold — the latest
  add per name wins, a close takes the name out, nothing is ever edited or
  deleted (the same philosophy as Snapshots and the void ledger). A second
  `/install` with the same name is a replace: a new add event on top of the
  old one, so edits need no reply engine and the audit trail keeps both.
  The tab self-creates on first use (no migration); the daily/weekly Drive
  snapshot covers it automatically (it copies the whole file).
- **Payments are plain expenses.** The counter already burns «دفعت قسط
  اللابتوب 1500» like any spend; the board only joins at display time:
  `installmentPaidMatch` normalizes both sides (diacritics, alef forms,
  ta-marbuta) and looks for the commitment name in this month's EGP expense
  texts. No write path, no double counting.
- **`installmentSchedule(c, todayIso)` is pure** (file scope, like
  `auditFlagRows`): due dates are monthly at the due day, starting from the
  add month when its due day was still ahead, otherwise next month — so a
  fresh installment's first payment is NEXT month, the honest Egyptian
  reading of buying it today; a due exactly today is still open; months = 0
  is open-ended (null counts). `/selftest` exercises it with fixed dates
  (+2 samples, 23 total).
- **Deliberate scope**: the schedule never touches the cash counter, the
  debt book or zakat — a commitment is a calendar, not money that moved
  (whether remaining installments should count as zakat payables is the
  owner's call, a future ask). The nightly digest gains one line
  (`digestInstall`): the monthly total, the count, the nearest due.
- **Backward compatible wiring**: `FinanceService` takes the repo as an
  optional 5th constructor dep, so every pre-v66 sandbox and test keeps
  working; without the repo the board is empty, never an error. The doctor
  gained an installments wiring check (tab config, repo, registry, engine,
  flag real).

---

## v65 · المحاكاة بتفهم كلامك /whatif — 2026-12-10

The 9/12 log fixes: the owner typed «/whatif اشتريت مساحة تخزين وماوس ب
5000ج» and got the usage board (no pattern matched a plain sentence), then
the manual `-5000` shock printed as «لو --5,000 ج». Both are fixed. +9 tests
(406 total), menu 46.

### 🧪 The free-text simulation (flag: `whatif`)

A fourth mode after ±N / `salary N` / `day N`: any text carrying a digit
that matches no pattern now runs through the same recording engines, **dry**:

- The local `quickEntry` first (zero tokens); if it passes (too free a
  sentence, say) the one AI call answers (`processText` — pure by
  construction, the write lives in `persistAndReply`, never here). Nothing
  touches the sheet: `txRepo` is never written, no reply target is
  registered, and the log entry is `WHATIF_TEXT`.
- The reply lists the **heard rows first** (the exact `displayLine` the save
  reply would show, review marks included — an unknown category still maps
  to «Other» ⚠️ through the closed gate), then the same cash-shock card with
  the net effect, then honest notes.
- `FinanceService.rowsCashDelta(rows)` is a new pure function: the net EGP
  counter movement of a hypothetical batch, mirroring `runwayStatus()` per
  kind exactly (NOT the `KINDS.cash` pocket map — a `hold_in` enters the
  reserved bucket and drops the available). So the simulation can never
  disagree with what recording the batch would really do.
- `linkEarmarks` runs dry too (it reads a fresh marks copy each call): a
  purchase from an earmarked purpose releases the reservation first, and
  its `earmark_out` release row joins the heard list and the net.
- Loans and loan-funded purchases stay outside the counter by design (v49)
  → the card says **zero effect**, never a fake shock. Other currencies
  stay outside the EGP counter with an explicit note. Both are honest
  Egyptian-Arabic strings (`whatifHeard`, `whatifForeign`, `whatifOutside`).
- Texts with no digit never reach the AI (an extraction needs an amount) —
  the usage board answers, same as before. A text the engines can't turn
  into transactions also falls back to the board.
- `whatifUsage` gains the new example line; the menu description says
  «بالكلام».

### 🐛 The doubled minus

`whatifCash`'s `{sign}{v}` was fed the raw sign plus `fmt(sim.delta)`
where the delta is already negative, so `-5000` printed «لو --5,000 ج».
The card now gets `Math.abs(sim.delta)` — the sign is supplied once.

---

## v64 · المراجعة /audit — 2026-12-09

The Sheet-correction ask: a review mechanism for wrong entries. `/audit`
lines up the suspicious — «غيره» needing review, abnormal amounts, distant
dates, duplicates — and you fix them by reply. +19 tests (397 total), menu 46.

### 🔍 The review board (flag: `audit`)

Pure statistics, zero AI, zero sheet writes: the scan only reads. Four rules
on the live ledger (cancelled rows excluded like every report):

- **«Other» needing review** — expenses and income the extraction was not
  sure about. Debts and holds never fire here (their category is a person
  or a purpose, not a classification).
- **Abnormal amounts** — an expense ≥ `SPIKE_X` (3) times its category's
  median over the last `SPIKE_WINDOW_DAYS` (120) days, with a gap of at
  least `SPIKE_MIN_DIFF` (500 EGP) and at least `SPIKE_MIN_SAMPLES` (4)
  peers before it. The card names the median it lost against. A 2.8× spike
  or a 350-vs-100 gap stays quiet on purpose: the rule hunts typos
  (5000-instead-of-50), not lifestyle.
- **Distant dates** — future dates always; and for non-off kinds, the LONE
  oldest row isolated from the rest of the ledger by more than
  `BEFORE_GAP_DAYS` (30) days (a stray date from before the ledger began —
  the oldest day can never flag itself, so the rule hunts the isolated
  stray: a cluster anchors the ledger instead), or a row older than
  `OLD_DAYS` (365) (a year typo). `_off` kinds are exempt: old money is old
  by design.
- **Duplicates** — the same kind + category + currency + amount recorded
  from ANOTHER message within `DUP_DAYS` (2) days: the classic double-send.
  Identical rows inside one message are a deliberate split (2× coffee) and
  never fire.

### 🃏 Cards are reply targets

The board (counts by reason) arrives first, then one card per suspicious
group — the whole group, because a reply replaces the whole group — with
the flagged rows carrying ⚠️ and the reason line naming the median or the
original of a duplicate. `TelegramClient.send` now returns the sent
message id, and `/audit` registers each card's id against the group's
original message id in the `AUDIT_LINKS` registry (Script Properties,
newest 100). The router's reply resolution (`resolveReplyRoot`) accepts
both targets — the user's own recorded message (the classic path) and the
card — so a reply to a card reaches the exact same engine: a quick-format
fix, a free-text AI correction, «امسح» (void ledger, money returns), or a
recording command (the v49.1 replacement). Rows with no message reference
(pre-reply-era imports) are listed but marked fix-in-sheet.

The engine itself is a pure function (`auditFlagRows(all, today)`) so
`/selftest` exercises it dry-run with in-memory rows (2 new samples), and
the thresholds ride in `CONFIG.AUDIT` — every key overridable from Script
Properties like `ADAPTIVE_*`.

### What to run after updating

Nothing: no migration, no new columns. `/doctor` gains the audit wiring
check; the menu re-registers itself with `/audit` (46 commands).

## v63 · الحجز المسبق PreAuth — 2026-12-09

The owner's next request on the switchboard, plus a funding-badge fix found on
the way. +14 tests (378 total), menu 45.

### 🅿️ The pre-authorization family (flag: `preauth`)

A merchant's hold on your money — the card deposit at a hotel, the gas-station
pre-charge, the online order waiting to ship. The cash-honest philosophy says
the available cash drops the moment the hold lands, but nothing is *spent*
until settlement. Two new kinds: `preauth` (the hold) and `preauth_out` (the
release), both cash-neutral rows that move the runway's `reserved` line like
holds and earmarks do.

- `/preauth فندق 5000` — the hold: `reserved` grows by 5,000, the remainder
  and the daily allowance drop today. The reply carries the capture/release
  hint so the follow-up command is one tap away.
- `/preauth` — the board: every open hold with its age (`محجوز من …`) and the
  total held on the counter.
- `/capture فندق 4320` — the real bill: the hold is released **in full**
  (`preauth_out` of the whole balance) and a real expense of 4,320 lands in
  its category (the purpose → category dictionary: فندق → Home) with
  `source=preauth:فندق`. The difference returns to the available cash by
  itself (hold 5,000, bill 4,320 → +680 back). No amount = the whole hold
  becomes the bill. A bill above the hold warns that the extra went on the
  counter directly.
- `/release فندق` — the hold is cancelled: everything returns, nothing was
  spent. `/release فندق 1000` releases part of it (1,000 back, 4,000 held).
- The zakat base puts an open hold back inside the cash (the merchant owes
  you the service or the money back — like earmarks, it is still yours).
- `/undo`, «امسح» and the reply-edit engine work on hold groups like any
  other group; a reply with `/preauth` onto an old hold replaces it, and the
  whole family refuses politely when the flag is off (the edit path included).

### 🛡️ The loan-badge fix

`linkEarmarks` was silently rewriting `source='loan'` to `''` on the normal
save path (it treated any non-earmark source as a purpose name to look up).
A loan-funded expense therefore entered `spentSince` and the salary counter —
the exact opposite of the v49 design. Foreign sources (`loan`, `preauth:*`)
are now left untouched, and the regression test locks it.

### 🧩 Also

- `I18n.t` now replaces **every** occurrence of a placeholder, not just the
  first (strings that mention the same purpose twice, like the preauth hint).
- The purpose dictionary (QUICK_MAP) learned فندق/اوتيل/شقه → Home, so a
  captured hotel hold files itself under Home.
- The doctor gained a preauth wiring check (kinds, book, commands, edit list).

### Files

`Config.js` (VERSION, kinds, PREAUTH_KINDS, flag on, menu +3, dictionary),
`FinanceService.js` (preauthNet in runwayStatus, preauthBook, preauthReport,
the linkEarmarks guard, zakatPosition), `Commands.js` (preauthCommand,
captureCommand, releaseCommand, parsePreauthEntry, the edit-path gate),
`Models.js` (the preauth badge), `Router.js` (TX_EDIT_CMDS), `Strings.js`,
`Changelog.js`, `App.js` (doctor), `tests/test-preauth.js`, docs.

---

## v62 · المحاكاة وحاسبة الزكاة — 2026-12-09

The roadmap's second stage (simulation + zakat), plus the owner's 9/12 request
on the switchboard. +14 tests (364 total), menu 42.

### 🧪 `/whatif` (flag: `whatif`)

Three modes, all pure math on top of `runwayStatus()` / `PlanService` /
`BudgetService`, nothing written: `±N` (a cash shock: new remainder, new
allowance, days-to-zero at the current burn, the projected cycle end),
`salary N` (the adaptive plan and the six hybrid envelopes at a hypothetical
salary, plus months-to-clear for the debts) and `day N` (how long the money
lasts at a chosen daily allowance). Every reply opens with the current
reality line.

### 🕌 `/zakat` (flag: `zakat`)

Zakat al-mal: the base is the sheet's cash (the cash-honest counter with
earmarks back in — they are your money; holds never count) + gold value
(grams × the owner's gram price) + other assets + what people owe you −
what you owe. Nisab = 85 g × price; the due is 2.5% once the base reaches
it. Inputs live in Script Properties (`ZAKAT_PRICE/GOLD/ASSETS/CASH`),
`/zakat كاش N` overrides the sheet's cash estimate, `/zakat reset` clears
everything. The reply marks itself an accounting estimate, not a fatwa, and
notes the hawl condition. A `num()` fix landed here: an empty string is null,
not 0 (the missing-price prompt could never fire otherwise).

### 🎛️ The switchboard

`whatif` and `zakat` moved from «soon» to on-by-default; the owner's next
requests joined the board as soon-flags: `preauth`, `installments`,
`credit_card`.

### Files

`Config.js` (VERSION, ZAKAT constants, flags, menu), `FinanceService.js`
(holdNet/markNet in runwayStatus, simulateCash, simulateDaily, zakatPosition),
`Commands.js` (whatifCommand, zakatCommand, the num() guard), `Strings.js`,
`Changelog.js`, `tests/test-whatif.js`, `tests/test-zakat.js`, docs.

---

## v61 · قفل الشهر — 2026-12-09

The roadmap's "monthly snapshot" request: seal each month's official numbers
so they stop drifting, and make late edits visible instead of silent. +9 tests
(350 total), menu 40.

### 🕯️ What shipped (`/close`, flag: `monthly_close`)

- **The seal**: `/close` writes one row into a new **Snapshots** tab — month,
  seal number, closed-at, income, spending, debt cash, net, saving %, live-row
  count, top categories. The numbers come from `FinanceService.monthFigures()`,
  which is the exact cash-honest math of `/runway` and the period reports
  (loans taken and loan-funded purchases stay outside, void rows excluded).
- **Re-close never blocks**: late logging is life. A re-close appends a new
  seal and the reply diffs every changed figure (old → new with the delta);
  a no-change re-close says exactly that. Old seals are never edited — the
  audit trail is append-only, the same philosophy as the void ledger (v51).
- **`/close list`**: every sealed month with its latest seal at a glance.
- A month with no recorded movement refuses to close; a named month
  (`/close 2026-11`) works at any time; the feature is flag-gated.

### Files

`Config.js` (tab + headers + flag + menu), `Repositories.js`
(SnapshotRepository), `FinanceService.js` (monthFigures), `Commands.js`
(closeCommand + registration), `Strings.js`, `AppContext.js`, `Changelog.js`,
`tests/test-close.js`, docs. Nothing to run after updating — the tab is
created on the first `/close`.

---

## v60 · الميزانية الهجينة — 2026-12-05

The owner's own budgeting system, requested with his 5/12 table: four classic
methods welded into one command. One commit for the engine and one for the
records, +17 tests (341 total).

### 🧮 The system (`/budget`, flag: `hybrid_budget`)

- **Zero-Based**: every pound of the window's income (the active salary cycle,
  or the calendar month with no cycle) gets a job the moment it is counted.
- **Pay Yourself First**: the protected 60% leads the report — emergency 20%,
  short-term goals 10%, wealth building 10%, debt repayment 20% — and living
  gets the remaining 40% (needs & obligations 35%, luxury 5%).
- **Envelopes**: six independent envelopes, each with allocation, actual
  movement and consumption %. Spending envelopes warn at 80% (⚠️) and breach
  at 100% (🚨). The debt envelope deliberately never turns red for overpaying:
  repaying more than allocated earns 💪, because acceleration is a win. The
  three savings envelopes share one honest actual: net earmarks of the window
  (`/aside` minus `/unaside`, so a `/spend` release never double-counts).
- **Debt Avalanche**: `/budget rate فلان 10` sets a debt's monthly cost %
  (stored in the `DEBT_RATES` Script Property, `off` clears it). The report
  ranks EGP debts costliest-first with «ابدأ بيه» on the target; `/debts`
  carries a pointer once any cost exists.
- Category mapping is a total partition: needs = Food, Groceries, Utilities,
  Home, Transport, Health, Education, Other; luxury = Outings, Entertainment,
  Clothes, Gifts, Personal. EGP only; loan-funded purchases stay outside (v49).

### 🖨️ The surfaces

- `/budget 35 5 20 20 10 10` edits the ratios in the owner's table order
  (zeros allowed, sum exactly 100; `BUDGET_RATIOS` property), `/budget reset`
  returns the default table. Junk in the property falls back to defaults.
- The report ends with the reality line — «فاضل معاك في العداد فعلاً» — the
  same cash-honest number `/runway` shows, and a hint line.
- The nightly digest gains one compact budget state line (flag-gated).
- `/budget` returns to the Telegram menu (39 commands) next to `/cycle`; the
  old per-category caps (Budgets tab) keep firing on every save and appear
  under the hybrid report when limits exist.

### After updating

Nothing to run. `/budget` works immediately on the live cycle; set debt costs
with `/budget rate` whenever you want the avalanche order. `/doctor` and
`/selftest` stay green.

---

## v59 · التقارير والتحكم — 2026-12-05

The reports stage of the roadmap (its "v54"), delivered after v58 by the owner's
ordering. Three commits (59.0 statements+report+search / 59.1 the Live column /
59.2 feature flags), +12 tests.

### 📄 59.0 · `/statement`, `/report`, `/search` modes

- `/statement <name>`: the last 15 debt/hold movements with one person, the balance
  per currency on each side, and the **aging of the oldest unreturned portion**:
  the earliest movement from which today's balance still nets out (`sum(i..end) ==
  balance` with an increasing movement at `i`). Family words unify through
  `canonicalPerson`. Every listed movement stays reply-editable.
- `/report`: this month vs last month — totals with the percentage change,
  category by category with the delta, the top 5 single expenses, and the burn
  rate. All base-currency.
- `/search`: a number searches by exact amount, `d/m` (or `d/m/yyyy`) by day;
  words keep the old behavior.

### 🧹 59.1 · the Live column

- The v51 cancellation ledger left cancelled originals in the sheet, and the
  dashboard formulas (SUMIFS by kind/category/currency/date) happily counted
  them. The bot's reads filtered; the sheet's formulas did not.
- `ensureLiveColumn()` (DashboardService): a `Live` header at column L and one
  `=COUNTIF($K$2:$K$<last>,H<row>)=0` formula per row (TRUE when no void row
  points at the row's message id). Refreshed on every build, so appended rows are
  always covered. Every dashboard SUMIFS (monthly, categories, debt book, cycle
  health, FX) now carries `Transactions!$L:$L,TRUE`.
- `tidySheets` preserves column L; `migrateToV54()` snapshots, builds once and
  announces. Run `/dashboard` once after updating.

### 🎛️ 59.2 · feature flags

- `CONFIG.FEATURES`: nine **core** features welded on (parsing, saving, dedup,
  edit/cancel, undo, polling, backups, doctor, selftest) and an OPTIONAL registry
  where each entry carries a label, a default, and a `soon` marker for the
  not-yet-built (investments, zakat, whatif).
- `FeatureFlags` (Core.js): overrides persist in the `FEATURES` Script Property;
  `/features` lists and toggles; core and soon entries refuse politely; unknown
  keys are rejected. `/statement` and `/report` are the first gated commands.
- The nightly digest gained an **anomaly line** (flag `anomaly_alert`): today's
  EGP spending at 3× or more of the two-week average (at least 3 history days) —
  pure statistics, zero AI.

### After updating

1. `/dashboard` once (the Live column + rebuilt formulas).
2. `/features` to see the switchboard; everything ships on its defaults.
3. `/doctor` and `/selftest` stay green; nothing else to run.

---

## v58 · كود موثّق بالإنجليزي — 2026-12-05

Owner decision (5/12): comments in the code are English from now on; the Egyptian
dialect stays where the user sees it (bot replies, strings, samples). Four
commits by layer (58.0 Entry/Ops, 58.1 Routing/Intelligence, 58.2 Domain/Data,
58.3 Presentation/Config), 601 comment lines across 23 files, same line count,
zero logic change: the suite stayed at 312 green between every two commits.

The guard (`tests/test-english-comments.js`, landing with 58.3): every `src/`
line is stripped of string literals, and Arabic found in a comment part fails
CI. Three exemptions, each deliberate: Arabic **string literals** (STR,
CHANGELOG, sample names: they are the product), Arabic inside **regex
patterns** (matching rules), and Arabic **quoted inside «»** in an English
comment (always a reference to a user-facing string).

### After updating

Nothing to run; comments only. `/doctor` and `/selftest` stay green.

---

## v53.4 · صافي متطابق ومنيو مرتب — 2026-12-05

Follow-up to v53.3, same hour: the owner's `/cycle` still showed
«صافي: +21,810» next to an honest 38% saving rate. The report net is now the
runway's exact formula (income − spending + repay_in − repay_out − loan_out;
loans taken and loan-funded purchases stay outside, like the runway). The nine
rarely-used commands left the menu by owner decision (week/budget/top/category/
import/debug/lang/getprompt/setprompt): handlers stay, so typing them still
works. Menu: 35 commands.

---

## v53.3 · عداد صادق وردود أهدأ — 2026-12-05

The owner read `/cycle` on 5/12 and did the arithmetic himself: 25,500 received,
3,690 spent, 12,050 repaid, and the bot said 21,810 left and 838/day. He was
right and the counter was wrong. Three changes, one commit, +8 tests.

### 💵 The counter is cash-honest

- **Cause:** `runwayStatus()` summed `income` in and `expense` out (plus EGP
  holds/earmarks). `repay_out`, `loan_out` and `repay_in` have a `cash` sign in
  `CONFIG.KINDS` but were never part of the runway. Debt service and lending
  silently left the counter overstated.
- **Fix:** `remaining = inSince + debtNet − spentSince − reserved`, where
  `debtNet = repay_in − repay_out − loan_out`. Loans taken (`loan_in`) and the
  purchases paid with them (`source=loan`) stay outside by design (v49): the
  pair nets to zero, and borrowed money is not spendable runway. `spentSince`
  (burn, «الصرف») and the plan buckets remain consumption-only so a one-off
  debt payment does not read as daily over-burn. Income now also requires the
  base currency (a USD income no longer inflates the EGP counter).
- **Owner's cycle after the fix:** remaining 9,760, allowance 375/day (26 days),
  burn 615/day → 🔴 (an honest signal: the debt payments ate the buffer).
- **Reports:** `/runway` lists debt movements before «الباقي» so the figure
  reconciles by eye; the saving rate became `income − expenses − repay_out`
  (a 12,050 debt payment is not 86% savings). The Dashboard cycle block got
  `Debt Net`, `Reserved` and `From Loan` columns and the same `Left` formula.

### 🤫 No «✈️ باقي…» line on replies (owner request)

- Removed from save, edit, cancel, `/undo` and `/cycle`. The figure still lives
  in `/runway`, in `/cycle`'s health line («الباقي 9,760») and in the nightly
  digest. `runwayLine()` is kept for callers that want it.
- `/month` confusion answered in USAGE: it is the calendar month, so the
  30/11 salary half is November's; `/cycle` is the salary lens.

### 📋 Menu ordered by real usage

- `COMMAND_MENU` reordered from the Log tab (typed commands + button presses,
  Oct 10 - Dec 5): debts 32, undo 29, month 16, stats 15, dashboard 14, today 6,
  lent 6, doctor 5, then the long tail. Nothing removed in this commit.
- `VersionNotifier.syncMenu()` now compares Telegram's actual order with
  CONFIG's and re-registers silently when they differ; a short menu still gets
  the loud «اتصلح» message. A reorder therefore ships itself.

### After updating

1. `/runway` and `/cycle`: expect the debt line and the honest remaining.
2. The menu re-registers on your next message; `/doctor` stays 36/36.

---

## v53 · الشبكة الأمانية — 2026-12-05

Batch 1 of the roadmap: before any new feature, lock the current behaviour with
tests, close the cheap security holes, and turn performance into a number. Three
commits (53.0 / 53.1 / 53.2), +9 tests.

### 🧪 53.0 · `/selftest`: regression samples for the deterministic brain

- **Why a second command next to `/doctor`:** the doctor checks the *wiring*
  (sheet, Telegram, triggers, menu, services); the self-test checks the *logic*.
  The 4/12 incident showed the gap: every doctor check was green while the parser
  silently failed on real messages.
- **Design** (`src/SelfTest.js`): 19 samples, each a real message shape with the
  result it must produce, grouped by layer: date resolving (iOS metadata without
  a year, «امبارح» from the send date, inline dates that carry to the next line,
  Android metadata, future yearless dates, decimals never read as dates), the
  local brain («٥٠ج اكل», «مواصلات ٤٠ج», «قهوة 20ج», «اكل ب ٣٠٠ج»), the salary
  top-up and its repayment exclusion, paste routing (`looksLikeHistoryPaste` both
  ways), model rules (closed category list → «غيره» + review flag, 28.66 stays
  28.66, family names canonicalise), the truncation salvage, and the history
  prompt (dated lines, `HISTORY MODE`, no metadata leaked).
- **Dry-run:** no sheet writes, no AI call. Relative samples compute their
  expected dates from `DateUtils.today(-n)` so the suite never rots.
- **In the doctor:** `doctor()` runs the samples too, so a red sample blocks the
  «كله سليم» verdict the owner relies on after a deploy. `IntelligenceService`
  gained `buildHistoryPrompt(items)` so the prompt can be asserted without a call.
- **Growing spec rule:** every new real-world parsing bug becomes a new sample.

### 🔐 53.1 · Security audit in `/doctor`

- `src/SecurityChecks.js`: four pure helpers plus a guarded collector.
  - Secrets: `BOT_TOKEN`, `GEMINI_API_KEY`, `MY_CHAT_ID` must exist in Script Properties.
  - Logs: no bot-token shape (`<id>:<30-60 chars>`) anywhere in the Log tab. On the
    owner's real sheet this check was **red on first run**: October POLL-error rows
    predate `TOKEN_SCRUB` and carry the full getUpdates URL. `scrubLogTokens()`
    (Migrations.js) rewrites those cells in place, keeps the rows, idempotent.
    Rotating the token afterwards is the careful move (the Drive log archives of
    that era still hold the old value).
  - Sharing: `DriveApp.getFileById(ss.getId()).getSharingAccess()` must not be
    `ANYONE` / `ANYONE_WITH_LINK`; the level is printed in the check name.
  - Web app: if `doPost` is deployed (the CI watcher needs it), `WEBHOOK_SECRET`
    must be set; disabled counts as green. Unavailable services read as unknown,
    never as a crash.
- Every failure carries the problem and the fix in one line.

### ⏱ 53.2 · Performance meter

- `src/PerfMeter.js`: `dailySummary` times its sheet read and stores the result in
  Script Properties (`PERF_LAST`). A footer line appears in the nightly digest only
  when the read exceeds 1.5s, so the digest stays clean; `/doctor` prints the exact
  number and fails at 10s with the pointer to the yearly-archive section. Growth is
  now a measured fact before any archiving work starts.

### After updating

1. `/doctor` on Telegram: expect the four security lines and the perf line.
2. `/selftest`: 19 green samples (the doctor runs the same set).
3. Nothing to migrate.

---

## v52.1 · إصلاح الهستوري — 2026-12-05

Hotfix for the first real use of `/history` on 4/12. The owner pasted his WhatsApp
log as a plain message four times and got «مش متأكد قصدك» every time; one hold
message (money a relative left with him, plus a gam'eya share) was lost entirely.
Three independent causes, each with its own fix and tests (+12).

### 📜 A pasted chat log takes the /history path on its own

- **Cause:** `/history` only ran when typed as a command. A plain-text paste went
  down `handleText` → the free-text AI call, which is not built for a multi-date
  log. The user did what the feature promised («لزّق زي ما هو») and it failed.
- **Fix:** `looksLikeHistoryPaste(text)` (Commands.js) detects a chat log from its
  shape: WhatsApp metadata lines, pure date headers, explicit dates inside lines,
  and several lines carrying numbers. `handleText` routes a match to the history
  command (same engine: real dates, sheet-wide dedup, salary top-up). Quick
  multi-line entries («٥٠ج اكل» + «٣٠ج مواصلات») carry no dates and keep their path.
- **Retry-queue reservation:** `needsSlowAi` now returns true for `/history` and
  for a raw paste. `/history` was excluded by mistake (only `/import` was listed),
  so if the AI call died the whole paste was lost with no retry.

### 🧹 WhatsApp metadata without a year

- **Cause:** the real export looks like `[12/1, 11:05 AM] SA7: ...` (no year). The
  iOS pattern required four digits, so the metadata stayed inside the line and the
  `12/4` in it was read as the line's date («امبارح 3/12» became 4/12).
- **Fix:** metadata parsing in `resolveHistoryDates` accepts an optional year for
  iOS (`[12/1, 11:05 AM]`, `[12/1/26, 11:05 AM]`, `[11:05 AM, 12/1/2026]`) and for
  Android (`12/1/26, 9:33 PM - SA7:` and the time-only form). A yearless date uses
  the current year and rolls back one year when it would be in the future
  (`isoFromMonthDay`). A bracket without a time inside is not metadata.

### ✂️ The truncation guard (GeminiClient)

- **Cause:** `GEMINI_TRUNCATED` + `AI_EMPTY_RESULT` in the Log at 14:47 on 4/12.
  Flash models spend part of `maxOutputTokens` on hidden thinking; with the old
  budget of 1500 the JSON reply was cut mid-object, parsed as `{}`, and the user
  saw the fallback «مش متأكد قصدك» for a valid message.
- **Fix:**
  - `MAX_OUTPUT_TOKENS` 1500 → 8192, `MAX_OUTPUT_TOKENS_RETRY` 16384.
  - `salvageTruncatedJson(text)` recovers every whole `{...}` element of the
    `transactions` array from a cut reply and drops the partial trailing object.
  - Nothing whole → the same model is retried once with the wide budget → still
    cut → `TruncatedError` (a `HighDemandError`, so the fallback models and the
    retry queue get another chance). A cut reply never becomes a silent «مش متأكد».

### 🧹 `tidySheets()`

- One-time formatting pass, run from the editor (and by `setup()` for fresh
  installs): bold frozen headers, column widths, `yyyy-mm-dd` / `#,##0.##` number
  formats on Transactions, and the empty columns right of the real ones cleared
  (old formatting and stray rules live there and inflate every read). Idempotent,
  never touches values.

### After updating

1. Run `tidySheets` once from the editor.
2. The lost hold message was never saved. Re-send it as plain text (it now takes
   the history path) or record each part with `/hold <name> <amount> <date>`.
3. Audit rule for the next day's summary: a «Personal» figure you do not remember
   is usually an earmark spend (`earmark_out` rows sit beside it in Transactions).
   Check the rows before calling it a ghost.

---

## v52 · الهستوري والتقارير — 2026-12-04

Design plan §8 (التقارير) + §6 (التسجيل التاريخي), the final stage of the
implementation roadmap (جدول 12), plus three owner requests: WhatsApp history
import, weekly deep backups, and a documentation professionalization pass.

### 📜 WhatsApp history import: `/history` (owner request)

- **Paste an old chat log as-is.** The user kept a spending log in a WhatsApp
  chat with himself; `/history` reads that paste directly instead of forcing
  one-dated-line-per-movement like `/import`.
- **The date resolver** (`resolveHistoryDates` + `extractHistoryDate` in
  `Commands.js`) understands the layered context of a chat log:
  - WhatsApp message metadata is stripped and remembered: iOS `[11:05 AM, 12/1/2026] SA7:` and Android `11:05 PM - SA7:` (single-word sender names; the meta date is parsed month/day, swapped when day>12).
  - A new WhatsApp message resets the date context to its send date, because each message usually logs that day's spending.
  - Pure date headers («٣٠/١١», «١/١٢», «الجمعة ٢٧/11», «امبارح 3/12») set the context for every line below them until the next header. Day/month order (Egyptian convention), Arabic-Indic digits, optional year; yearless future dates fall back to the previous year.
  - «امبارح» resolves from the *message's own send date* minus one day, not from today — «امبارح» in a message sent Dec 1 means Nov 30 even if you import it on Dec 20.
  - An explicit date inside a line («عم حسن يوم الجمعة ٢٧/11») dates that line *and* becomes the context for the lines after it.
  - `.` is deliberately not a date separator, so «استلفت 2.5 دولار» never turns into a date.
- **Salary top-up** (`matchSalaryTopup`): a line like «نزلي باقي مرتبي (اجمعه
  على المرتب القديم ف نفس ال runway) 12750» is recorded locally (zero tokens)
  as a `Salary` income dated from the history context. The parenthetical
  instruction executes itself: `maybeOpenFromIncome` never reopens a running
  cycle, and `refreshAmount` grows the cycle's `Amount` column by the remainder.
  The cycle stays open; the counter simply gets bigger. Repayment lines
  («سددت باقي المرتب...») are excluded and go to the AI.
- **Local-first parsing:** simple lines («مواصلات ٤٠ج», «اكل ب ٣٠٠ج», «قهوة
  20ج») parse through the local brain with the resolved date; everything else
  (names, multi-part lines, half sentences like «قبضت») goes to the AI in ONE
  call via `IntelligenceService.processHistory` — each numbered line prefixed
  with its resolved `[YYYY-MM-DD]` and a HISTORY MODE rulebook.
- **Sheet-wide dedup:** before saving, every parsed row is checked against the
  live sheet by (date, amount, kind, category). Matches are skipped **and
  listed in the reply** — nothing disappears silently, and re-pasting the same
  history a second time records zero duplicates. Repeats *inside* one batch
  (two real coffees, same day, same price) are kept.
- **Budget continuation mid-month:** rows dated inside the running cycle fire
  the v49 late-log warning and refresh the runway immediately; rows dated
  before the cycle start get the «مش هيتأثر» reassurance. The whole batch is
  one reply-editable group (void-by-reply works on it, v51 engine).
- Dictionary additions: صدقة/زكاة → Gifts, قسط → Home, اشتراك → Utilities;
  «طلعت» and «نزلت» joined the local spend verbs.

### 🗓️ Weekly deep backups (owner request)

- `BackupService.weeklySnapshot()`: a full copy of the whole spreadsheet file
  under `wallet-weekly-YYYY-MM-DD`, retention of the last 12 weeks, fully
  independent from the daily `wallet-snapshot-` series (last 30 days).
  `pruneSnapshots` was generalized into `pruneByPrefix(prefix, keep)`.
- New `weeklyBackup()` entry point in `App.js`: syncs transactions + takes the
  weekly snapshot. `installPolling` now creates the weekly trigger
  automatically (Saturday 5 AM), and `/doctor` **self-heals it** like it
  already does for `dailySummary` — after updating, one `/doctor` run is the
  whole post-update ritual. The manual GAS-UI path (Triggers → Add Trigger →
  `weeklyBackup` → Week timer) is documented in SETUP.md for custom
  day/hour.
- So the backup answer to "فين الباكاب؟": every change → compressed `transactions.jsonl.gz`;
  daily at 4 AM → full file snapshot (30 kept); weekly (Saturday 5 AM) →
  deep snapshot (12 kept); log archive monthly, 12 months kept.

### 🩺 Cycle health and dashboard (design plan §8.3)

- `/cycle` now ends with health metrics computed from the *live* cycle:
  burn vs daily allowance, projected cycle-end balance
  (`remaining − max(0, burn − allowance) × daysLeft`), and debt service (DTI)
  as repayments ÷ cycle income (target < 25%).
- The Dashboard sheet grew two blocks: **Current Cycle** extended with Days
  Left / Allow-Day / Burn-Day / Projected End (live formulas) plus a Debt
  Service + DTI row, and a new **Foreign Currencies** block (income / expense
  / net per currency with an estimated EGP value from the `FX_<CUR>` Script
  Property, e.g. `FX_USD`).

### 📚 Documentation pass (owner request: professional but Egyptian)

- README rewritten: accurate counts (43 commands, 265 tests, 52 versions), a
  بالديالك المصري intro, complete v48–v52 feature table and version history,
  updated repository map (PlanService, 21 test suites).
- USAGE.md: full `/history` walkthrough with a realistic WhatsApp paste,
  the weekly-backup trigger how-to, cycle health reading.
- SETUP.md: weekly backup trigger section (code path and GAS-UI path).
- ARCHITECTURE.md: the history date resolver, backup layers, new blocks.
- TESTING.md and the docs index updated; CHANGELOG.md added to the index.

### Numbers

- Tests: 235 → **266** (two new suites: `test-history.js` 23 tests,
  `test-backup-weekly.js` 8 tests, plus registry/health checks), all green.
- Files touched: `Config.js`, `Commands.js`, `IntelligenceService.js`,
  `FinanceService.js`, `BackupService.js`, `DashboardService.js`, `App.js`,
  `Strings.js`, `Changelog.js`, plus all docs.
- No schema change, no migration needed. After updating: just run `/doctor`
  from Telegram — it registers `/history` in the menu and creates the weekly
  backup trigger if missing (or `setupMenuCommands()` + `installPolling()`
  from the editor, same effect).

---

## v51 · الإلغاء والتصنيف — 2026-12-04

Design plan §5 (التصنيف) + three owner decisions: deletion becomes a recorded
cancellation, messages get real formatting, and docs get a chronological record.

### ❌ Cancellation instead of deletion (owner request)

- **«امسح» by reply no longer deletes rows.** It records a *cancellation*: the
  original rows stay in the sheet and a mirror `void` row is appended for each
  one, linked through a new **`Void Ref`** column (column K) carrying the
  original group's message id. Both movements — the action and its
  cancellation — stay in the sheet for audit, exactly like a ledger.
- Money returns in **every** account: a cancelled deduction goes back to the
  remaining runway, a cancelled deposit is removed from the received cash
  (`refreshAmount`), a cancelled debt repayment restores the debt-book balance,
  and a cancelled `/spend` group restores the envelope to its full balance
  (both the expense row and the generated `earmark_out` are voided together).
- **How it works:** `TransactionRepository.getAll()` now returns *live* rows
  only — rows of kind `void` are skipped, and rows whose message id is
  referenced by any void row are skipped. Since every report, counter, ledger,
  plan and AI context reads through `getAll()`, nothing else had to change:
  voided movements are simply invisible to the money math while remaining in
  the sheet.
- **`/undo`** cancels the last *live* group the same way (it used to delete
  the last physical row).
- Guards: cancelling an already-cancelled group answers «دي ملغاة خلاص» and
  writes nothing; editing (reviving) a cancelled group removes its stale void
  rows with it, so the new group cannot be voided by an old cancellation;
  `findByMessageId`/`existsByMessageId` skip void rows, so replying to a
  cancellation message is a fresh entry, not a duplicate.
- **Fixed the 4:45 AM incident:** the real message «امسح كل العملية سواء كانت
  ايداع ف مظروف او سحب منه او من خارجه» (58 chars) exceeded the old 40-char
  delete-intent cap, went to the AI, and the bot answered «🤔 تم مسح العملية
  بالكامل» while **nothing was actually deleted**. The cap is now 80 chars,
  and CORRECTION MODE learned a `delete` flag: when the AI understands a
  free-form reply as a deletion request, it returns `{"delete":true,
  "transactions":[]}` and the same void engine executes it. Deletion now
  works in every phrasing.
- **Backups carry the full audit:** `BackupService.syncTransactions()` switched
  to `getAllRaw()` (originals + voids + `void_ref` field in each record).
  `/export` CSV intentionally carries live movements only (it is the re-import
  format; the audit trail lives in the sheet and the Drive snapshots).
- `/status` now shows `N (M ملغاة في السجل)` when cancellations exist.
- Migration: `migrateToV51()` — adds the `Void Ref` column (additive), clears
  legacy validations on A:K, regenerates the prompt, snapshots first.

### 🧠 Classification: rules first, then AI (design plan §5)

- **Wider built-in dictionary** (appendix A of the design plan), all local and
  zero-token: مولد/عيد/هدية/هدايا → Gifts, جزمة → Clothes, مية/ماية → Food,
  تحاليل/استشارة → Health, امتحان → Education, فرابية/قعدة → Outings,
  حلاقة → Personal (on top of the v49 additions).
- **Closed category list for the AI** (§5.3): expense/income categories are
  validated at the AI boundary (`Transaction.fromGemini`) against
  `CONFIG.DEFAULT_CATEGORIES` + the Categories tab. An invented category
  becomes `Other` **with a visible ⚠️ مراجعة badge** and a save-reply hint,
  instead of silently entering the sheet. Historical rows are never touched
  (`fromRow` does no validation by design).
- **Learning from corrections** (§5.4): a reply correction that changes only
  the category of a single-expense group saves a personal rule
  `CATEGORY_HINTS {word → category}` in Script Properties (trigger word
  extracted from the original raw text; only when exactly one clear candidate
  exists — ambiguity learns nothing). Learned rules **override** the built-in
  dictionary in the local brain, `purposeCategory()` (envelope purposes), and
  are sent to the AI as `userhints` that override the built-in prompt hints.
- **Person-name learning:** a correction that fixes an unknown spelling of a
  *known* person (already in the debt book, same kind, same amount) saves a
  `PERSON_ALIASES` entry, so the spelling unifies itself from the next
  execution — same storage `canonicalPerson()` already reads.
- **`/hints`** (new command, 42nd in the menu): inspect the learned dictionary
  (words → categories, name spellings) and `/hints reset` to clear it. Max 60
  category rules; everything is inspectable, editable, deletable — a small
  dictionary, not a model.
- Prompt: `closedlist` rule (never invent categories), the wider hints line,
  and the `{HINTS}` placeholder filled live from `CATEGORY_HINTS`.

### ✨ Message formatting (owner request)

- Transaction lines are now HTML: **bold amounts** with escaped user text
  (`displayLine` escapes notes/categories/purposes, so HTML can never break).
- Save / edit / cancel / undo replies send with `parse_mode: 'HTML'`: bold
  headers («✅ **اتسجلت 2 حركات**», «❌ **تم الإلغاء**»), bold runway numbers
  («✈️ باقي **4,575** · سماحك **183** ج/يوم»).
- `/last` and every command that can carry transaction lines now sends HTML.

### 📚 Docs

- This `CHANGELOG.md` (new): the full chronological record, one place to see
  every version in order.
- `USAGE.md`: new sections for cancellation, the learning dictionary, and the
  closed list; the old "delete" wording updated everywhere.
- `ARCHITECTURE.md`: void engine, live/raw reads, learning pipeline, category
  gate. `TESTING.md`: 233 tests, new files. `README.md`: counts and the
  delete/cancel wording.

### Tests

235 (was 215). New `tests/test-void.js` (11 tests: counter return, deposit
removal, envelope restoration, double-cancel guard, revival cleans stale voids,
`/undo`, backup completeness, live filter, mirror-row shape, the real
long-sentence deletion, the AI `delete` flag) and
`tests/test-classify.js` (8 tests: dictionary words, closed-list demotion +
badge, historical rows untouched, category learning + priority + prompt line,
ambiguous-no-learning, person alias learning, `/hints`). Updated
`test-edit/test-import/test-person` to cancellation semantics; `test-config`
guards the new STR keys.

---

## v50 · الخطة التكيفية — 2026-12-04

Design plan §7: the plan learns from your real cycles.

- `PlanService` (new, `src/PlanService.js`): `/plan auto` builds the plan from
  the average of the last 3 closed salary cycles + 15% reserve (basics, health,
  treats & outings), instead of fixed percentages. No history yet → sane
  defaults (45/10/7/8) that improve every cycle.
- Debt payoff = max(minimum, 25% of salary) when you owe money; savings 5%;
  whatever reserve survives the cycle becomes extra payoff. Projected
  debt-free date («بتتقفل في حوالي 6 شهر»).
- Health metrics (§7.4): safe daily allowance, projected cycle end, debt
  service ratio (DTI, target < 25%), savings rate (target ≥ 5%).
- Deficit handled in order: payoff down to the minimum → entertainment to zero
  → basics/health proportionally with a 30% basics floor, each step with a
  clear warning. Percentages round to 5% steps and always sum to 100.
- Every number tunable from Script Properties (`ADAPTIVE_*`) without touching
  code. USD debts never enter the EGP plan.
- Tests: 215. `tests/test-plan.js`. Doctor check «الخطة التكيفية».

---

## v49.1 · التعديل بالأمر — 2026-12-04

- Replying to a recorded group with a **recording command** (`/spend`,
  `/aside`, `/unaside`, `/hold`, `/unhold`, `/lent`, `/borrowed`, `/repaid`,
  `/collected`, `/lentold`, `/borrowedold`) now **replaces** that group
  (previously it recorded a second group on top — the 3:31 AM موبايل incident:
  1,300 total with a fake «300 on the counter» warning).
- The old rows (including the generated `earmark_out`) are removed first, so
  the envelope balance is restored before the new amount is deducted — exactly
  one deduction, no fake shortfall. Original date kept unless explicit.
- Quick free-text corrections of a `/spend` group inherit the envelope link
  when about the same purpose.
- Tests: `tests/test-funding.js` extended; doctor check «التعديل بالأمر».

## v49 · التمويل — 2026-12-04

Design plan §4.5: every expense has a funding source.

- New optional **`Source`** column (J): `""` = your own money (the counter),
  `earmark:<purpose>` = paid from a reserved earmark, `loan` = paid with
  borrowed money.
- **`/spend موبايل 3000`**: spending from an earmark releases the reservation
  by the same amount — the deduction happens exactly once (the old
  double-deduction phone bug: counted as reserved AND as spending). Missing
  envelope → the bot shows your envelopes instead of guessing. Over-envelope →
  covered part released, difference counts on the counter with a warning.
- Buying with borrowed money never touches the salary counter (`source=loan`):
  the borrowed cash was never income. The AI tags the source by itself
  («اشتريته بفلوس امي اللي استلفتها» → loan, «من المخصص» → the purpose).
- **`/envelopes`**: every envelope with set-aside / spent / remaining per
  purpose and currency.
- **Late-logging warning:** an expense dated ≥2 days back inside the active
  cycle warns immediately that the daily allowance was overstated (the November
  phone incident: the counter looked fine for 7 days, then collapsed). The
  counter recalculates by itself; out-of-cycle dates get a calm note.
- Migration `migrateToV49()` adds the Source column (additive, snapshot first).
  Tests: `tests/test-funding.js`. Doctor check «التمويل».

---

## v48.1 · حماية الميجرايشن — 2026-12-04

- Production incident E195: a hand-made closed validation list on the Category
  column (E) rejected the migration's writes and threw. Migrations now clear
  data validations from all write columns (A:K) before writing;
  `txValidationCount()` + a doctor check + 3 tests guard it.
  `clearLegacyValidations()` is the manual recovery function.

## v48 · دورة المرتب والاستيراد — 2026-12-03

Design plan §4.4 + §8: the salary cycle is the unit of measure.

- **`/salary 8400 [date]`**: records the (variable) salary, closes the old
  cycle, opens the new one from the pay date. **`/cycle`**: the current
  salary-cycle report (income/spent/net/plan) instead of the misleading
  calendar month («دخل 0 وصافي −9,910» while the cycle was balanced).
- Currency separation everywhere: EGP in the main numbers, every other
  currency on its own line — no merging, no rounding (28.66 stays 28.66).
- **`/import`**: paste an old notebook — one movement per line with its date
  («20/11 موبايل 3000»); simple lines parse locally (zero tokens), the rest in
  one AI call. Forwarded messages keep their original dates. CSV files (same
  format as `/export`) import as one editable group.
- **`/backup`** now snapshots the entire spreadsheet file (every tab) to
  Drive, daily, keeping the last 30.
- عزومة/ضيافة/وليمة reclassified from Food to Gifts (owner decision), with
  `migrateToV48()` moving old rows and regenerating the prompt. Dashboard
  fixes: currency-separated debt book, off-book debts, current-cycle block.
- Tests: 178. `tests/test-salary.js`, `tests/test-import.js`,
  `tests/test-currency.js`, `tests/test-backup-snapshot.js`.

---

## v47 (privacy pass) — 2026-12-02

- Privacy pass over the v47 additions; no behavior change.

## v47 · الأمانات والمرتب والخطة — 2026-12-02

Design plan gap-closers (before the design plan itself was written).

- **Holds** (`/hold`, `/unhold`): money others left with you — not income, not
  debt, not in your daily budget. **Earmarks** (`/aside`, `/unaside`): your own
  money reserved for a purpose, deducted from spendable until released.
  `/holds` is the full book.
- Multi-currency debt book: each person's balance per currency
  («2,150 EGP + 28.66 USD»), no conversion, no merging.
- Salary runway auto-open: first income with no active runway opens a fresh
  monthly runway from the pay date (instead of computing negative forever);
  an expired runway waits for salary with a calm message.
- Spending plan with every new runway: the income splits by
  55/5/10/15/15 (editable via `/plan 55 5 10 15 15`, stored in
  `RUNWAY_PLAN`), tracked in `/runway` and `/cycle`.
- Telegram report moved from Actions to the Watcher (`reportSuccess` on GAS).
- Tests: +27. `tests/test-holds.js`, `tests/test-runway2.js`.

## v46 · الويب هوك والخصوصية — 2026-12-02

- The GitHub Watcher calls the bot via webhook when `src/` changes; CI
  efficiency pass; privacy pass.

## v45 · عين الـ Watcher — 2026-12-01

- GitHub notifies the bot on `src/` changes; after 20 minutes the bot verifies
  the deploy actually happened. If Actions failed, the bot deploys the code
  itself from GitHub after a Drive snapshot of the old version. Calm daily
  heartbeat: one nudge per undeployed commit. Red tests stop everything.
- Tests: +16. `tests/test-watcher.js`. Explicit OAuth scopes, docs.

## v44 · خط نشر أهدأ — 2026-12-01

- License holder to 0xSA7; neutral example names; the deploy report confirms
  Telegram delivery before claiming success; transient network failures retry;
  docs/README edits no longer waste deploys.

## v43 · الخصوصيات — 2026-11-04

- Friends' names removed from the code entirely: read at runtime from Script
  Properties (`PERSON_ALIASES` via `setPersonAliases()`). No real name or
  number in any file; test data anonymized.

## v42 · هيكل مهندس — 2026-11-03

- Code reorganized into `src/` with one responsibility per file (Config,
  Strings, Changelog, Commands, Router...). Old migrations moved to
  `Migrations.js`. 78 tests green, zero behavior change.

## v41 · دفتر ديون موحّد — 2026-11-03

- Repayment to a friend no longer creates a new person on spelling drift:
  names unify automatically (any Arabic spelling = the canonical English).
  The AI sees the debt-book names with every message and reuses the exact
  spelling. `/debts` self-heals old balances. Calm runway line without the
  received amount; yearless dates («لحد 11-30»); em dashes removed from every
  bot text (guarded by a test).

## v40 · التعديل بالريبلاي — 2026-10-31

- Reply to your own old message with the fix («كشف امي كان ب ٦٠٠ مش ٢٠٠»):
  the old rows are removed and the corrected ones recorded in their place —
  the original message stays the group's reference. «امسح» by reply deletes
  the group and returns the money in every total. Runway `Amount` column is
  recomputed from actual received cash on every change. `/runway` without
  arguments = the full report.

---

## v39 · الحجز قبل النداء — 2026-10-30

- Write-ahead queue reservation: every message that will call the AI is
  reserved in the retry queue *before* the call, so the 6-minute GAS limit can
  no longer silently lose a message. Honest queue texts («١٢ ساعة» not
  «١٥ دقيقة»). Global pull lock.

## v37/38 · نهاية التكرار + المنيو — 2026-10-29 → 10-30

- Global pull lock: one message processed exactly once no matter how slow the
  AI. Save-side dedupe on message id — the same message can never enter the
  sheet twice. `COMMAND_MENU` moved inside CONFIG (it used to wipe the menu);
  29 commands registered; `/doctor` became a real Telegram command that
  self-heals the menu and triggers.

## v34 · العداد + صيانة الشبكة — 2026-10-2x

- `/runway`: money until a date + a daily allowance after every transaction.
  Network errors retry automatically; half-processed messages are re-pulled;
  the token never reaches the logs.

## v30–v33 · الأساس — 2026-10-13 → 10-17

- Full architecture (the current layering), prompt V30 rules, the local brain
  (greetings/quick entry/debt questions at zero tokens), person map, CI deploy
  pipeline, category command, AI context with transaction summaries.

---

## Pre-history (v1–v29, October 2026)

The bot grew from a single-file script into the current system: Sheets
persistence, Telegram polling, Gemini extraction, budgets, dashboard, retries,
logging with rotation, and the first debt book. v27 introduced the accounting
kinds (`loan_in/loan_out/repay_*`), v28 the compressed prompt, v29 the
hardened prompt rules. These versions predate the repo's public history.
