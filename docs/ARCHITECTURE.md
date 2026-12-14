# ARCHITECTURE · how المحفظة works inside

## Bird's eye view

```mermaid
flowchart TB
    telegram["You<br/>Telegram, Egyptian Arabic"]

    subgraph apps_script["Apps Script (V8, Africa/Cairo)"]
        polling["PollingEngine<br/>1-min trigger - locked poll loop<br/>Offset ack before processing; write-ahead reservation"]
        dispatcher["UpdateDispatcher<br/>Chat-ID gate - dedup - dispatch"]
        intent["IntentRouter<br/>Local brain: quick parse, no AI"]
        commands["Router commands<br/>/today /runway /debts and 30 more"]
        quick["Router text<br/>FinanceService.save for quick formats"]
        intelligence["IntelligenceService<br/>Free text, voice, photo, and edits"]
        gemini["GeminiClient<br/>Structured JSON"]
        repositories["Repositories"]
        sheets["Google Sheets<br/>11 tabs: single source of truth"]
        telegram_client["TelegramClient<br/>Replies, runway line, reports"]
        backup["BackupService<br/>Drive: WalletBot DB, daily 4am sync"]

        polling --> dispatcher
        dispatcher --> intent
        dispatcher --> commands
        dispatcher --> quick
        dispatcher --> intelligence
        intelligence --> gemini
        intent --> repositories
        commands --> repositories
        quick --> repositories
        gemini --> repositories
        repositories --> sheets
        repositories --> telegram_client
        repositories --> backup
    end

    telegram --> polling
    sheets --> actions["GitHub Actions on push<br/>tests - auth - payload - push - verify - health - report"]
```

## The repository layout

The runtime box above is organized on disk as 25 single-responsibility modules
plus the `appsscript.json` manifest, all under `src/`: **`src/` is exactly what
lands on Google, nothing more**. CI (`.ci/build-payload.py`) sends each file
by its bare name (`src/App.js` becomes `App`), so the GAS project stays flat
while the repo stays organized. Every module carries a two-line header
declaring its layer and its one responsibility:

| Module | Layer | Responsibility |
| --- | --- | --- |
| App.js | Entry | entry points: `pollUpdates`, `doPost`, `setup`, `doctor` (wiring + security audit + self-test + perf), `dailySummary`, `weeklyBackup` |
| Migrations.js | Entry · one-time | old-data migrations, run manually from the editor |
| AppContext.js | Composition | composition root: lazy singletons, `secrets()` |
| Router.js | Routing | message gateway + reply-to-edit engine + cancellation (void) replies + the v64 reply-root resolver (a recorded message, a card or — v69 — a talking board card through the new board branch) + the v69 debt-board reply engine (`handleDebtBoardReply`: a real write or one precise ask) |
| Commands.js | Routing | the 64 registered handlers (56 on the menu) + the v69 position card (/status) and system report (/system) + the tolerant v69 debt-entry parser + manual debt entry + /hints + the /import and /history parsers + `looksLikeHistoryPaste` + the v63 preauth/capture/release family + the v64 /audit board and cards + the v67 card/cardpay/cashback + invest/sell/value + /archive families + the v69 card-linked save sites (`sendGroupCard`) |
| IntentRouter.js | Intelligence | the local brain: quick parse, zero AI calls |
| IntelligenceService.js | Intelligence | extraction prompt (v69 adds the honesty rule: a debt-settling sentence returns rows, never a bare acknowledgment) + CORRECTION MODE (v69 adds the kind-change rule: «دي أمانة مش سلفة» changes the kind) for reply edits |
| GeminiClient.js | Client | Gemini API wrapper: fallback models + the truncation guard (`salvageTruncatedJson`) |
| TelegramClient.js | Client | Bot API wrapper (send returns the message id, so /audit cards can register as reply targets) |
| FinanceService.js | Domain | reports, runway math, debt book, budget warnings, the v61 month figures (the /close seal numbers), the v62 simulations and zakat position (v65 adds `rowsCashDelta`, the pure per-kind cash mirror behind the free-text whatif), the v63 preauth book and report, the v64 audit scan/report/card (with `auditFlagRows`, the pure engine), the v66 installments board/writers/digest (with `installmentSchedule` + `installmentPaidMatch`, both pure), the v67 card book/report/digest (with `cardOpenRows` + `settleCardRows`, pure) and the investments board (with `planArchiveRows` pure beside them), the v69 position card (`positionReport`) and the talking-board engines (`normBoardText`, `parseDebtBoardReply`, `resolveBoardPerson`, `resolveNameInList`, `boardOpenRows`, all pure), the v70 holds ledger (`holdsLedger`, pure: rows, net per currency, FIFO aging with the live queues) and the v71 hold-return gate (`guardHoldReturns` + `findHoldReturnTarget` + `reasonOverlap`, pure: a hold_out only closes an open hold, the recipient's name reroutes to the owner or asks) with the reason links (`canonHoldReason` + `holdLedgerLines`: linked reasons fold into one line carrying every date) |
| PlanService.js | Domain | v50 adaptive plan engine: cycle history, 8-step algorithm, health metrics |
| BudgetService.js | Domain | v60 hybrid budget engine: the owner's ratio table (BUDGET_RATIOS property), the cycle/month window, zero-based allocation, per-envelope actuals (categories / repay_out / net earmarks), the debt avalanche (DEBT_RATES property) and the digest line |
| Models.js | Domain | Transaction, ExtractionResult; AI category gate (closed list) |
| DashboardService.js | Reports | builds the Dashboard tab with charts |
| Repositories.js | Data | sheet access layer for all 11 tabs; live/raw reads; the void engine; the ghost-row trim (`trimGhostRows`); the v61 SnapshotRepository (append-only monthly seals); the v66 InstallmentsRepository (append-only add/close events, the fold takes the latest add per name); the v67 ArchiveRepository (verbatim rows + the archival stamp) and InvestmentValuesRepository (append-only market values, latest per asset) |
| BackupService.js | Data | Drive folder backup: jsonl (full audit incl. voids and, since v67, archived rows — both tabs), meta, log archives |
| GitHubWatcher.js | Ops | deploy safety net: GitHub webhook (`?token=`), one-shot check after 20 min, fallback deploy with Drive snapshot, daily heartbeat |
| PollingEngine.js | Engine | locked poll loop, offset ack, error triage |
| RetryQueue.js | Reliability | write-ahead reservation + retries up to 12h |
| Core.js | Kernel | errors, date/text utils, language, dedup, version notice, personal dictionaries (hints/aliases), category gate, FeatureFlags (v68: `resolve()` maps command names and Arabic labels to internal keys, plus the `AUDIT_ACKED` «عادي» registry; v69: the `BOARD_LINKS` registry behind the talking board) |
| Config.js | Config | runtime constants: sheets, categories, intents, kinds |
| Strings.js | Presentation | STR, MESSAGES, KEYBOARD, BUTTONS, I18n: every sentence |
| Changelog.js | Presentation | per-version welcome messages |
| SelfTest.js | Diagnostics | v53: the regression samples (`SELFTEST_SAMPLES`, `runSelfTest`), dry-run |
| SecurityChecks.js | Diagnostics | v53: the /doctor security audit, pure helpers + guarded collector |
| PerfMeter.js | Diagnostics | v53: sheet-read timings in Script Properties; digest footer + /doctor line |

The v42 restructure split three files that had grown two jobs each: the old
`Config.js` became Config (settings) + Strings (everything the bot says) +
Changelog (welcome messages); the old `Router.js` became Router (the gateway
and edit engine) + Commands (the handlers it dispatches to); the old `App.js`
became App (entry points) + Migrations (one-time data fixes). Zero behavior
change: the same globals land in the same single GAS scope, just from 20
focused files instead of 16 mixed ones.

Everything else in the repo never reaches Google: `tests/` (the vm harness
and its 27 suites), `.ci/` (the five pipeline scripts), `docs/` (this set),
`deploy.sh` (the local gate), `.github/workflows/deploy.yml` (the pipeline).

## The three brains

The bot never calls Gemini when it does not have to. A message takes one of
three paths:

1. **Reflexes (zero AI):** greetings, question phrases («كام صرفت النهارده؟»),
   slash commands, and quick expense formats («50 مواصلات») are handled by
   `IntentRouter` with pure string matching. Reply in milliseconds.
2. **Quick save (zero AI):** `50 مواصلات` = number + known shortcut
   (`QUICK_MAP`: اكل → Food, مواصلات → Transport, كهربا → Utilities, ...).
   Saved directly, confirmed, runway line attached.
3. **Gemini (the slow brain):** narrative messages («اتغدت انا وصاحبي ودفعت
   350 وبعدين شريت حاجة 80»), voice notes, receipt photos, and correction
   replies. `IntelligenceService` builds a strict extraction prompt (plus your
   known-people list so names stay consistent), `GeminiClient` calls the model
   at temperature 0.2, and the JSON comes back as validated `Transaction`
   objects. Fallback models kick in if the primary one is unavailable.

`needsSlowAi()` is the switch: it also decides whether the message gets a
**write-ahead reservation** before the call (see below). Since v52.1 a plain-text
paste that *looks* like a chat log (`looksLikeHistoryPaste`: metadata lines, date
headers, several dated lines) bypasses the free-text call entirely and takes the
`/history` engine; `/history` and such pastes are reserved in the retry queue too.

## The truncation guard (v52.1)

Flash models spend part of `maxOutputTokens` on hidden thinking. With the old
budget of 1500 a long JSON reply was cut mid-object, `safeJson` returned `{}`, and
the user saw the fallback «مش متأكد قصدك» for a valid message (a hold was lost on
4/12). `GeminiClient` now: budget 8192 → on `finishReason === MAX_TOKENS` with an
unusable parse, `salvageTruncatedJson` recovers every whole `{...}` element of
`transactions` and drops the partial trailing object → nothing whole: the same
model is retried once at 16384 → still cut: `TruncatedError`, a `HighDemandError`
subclass, so the fallback models and the retry queue get another chance. A cut
reply can still lose the *last* movement of a long batch; the reply lists what
was saved, and re-pasting is safe thanks to the dedup.

## The history date resolver (v52)

`/history` accepts a pasted WhatsApp log where the date lives in the
conversation's structure, not on every line. `resolveHistoryDates()` +
`extractHistoryDate()` (in `Commands.js`) walk the paste once and attach a date
to every line, following three rules in priority order:

1. **A new WhatsApp message resets the context.** iOS `[12/1, 11:05 AM] SA7:`
   (year optional since v52.1; `[11:05 AM, 12/1/2026]` also works), Android
   `12/1/26, 11:05 PM - SA7:` and the time-only `11:05 PM - SA7:` metadata are
   stripped; the message's own send date becomes the context for its lines. A
   yearless date uses the current year and rolls back one year when it would land
   in the future (`isoFromMonthDay`). A bracket without a clock time inside is
   not metadata. That is why «امبارح» in a
   message sent Dec 1 means Nov 30 even when the log is imported weeks later —
   relative words resolve against the send date, never today.
2. **A pure date header sets the context.** A line that is nothing but a date
   («٣٠/١١», «١/١٢», «الجمعة ٢٧/11», optional year, Arabic-Indic or Western
   digits, day/month Egyptian order) applies to every line below until the
   next header. A yearless date that would land in the future falls back to
   the previous year (old logs, not plans). `.` is never a date separator, so
   «استلفت 2.5 دولار» stays a decimal.
3. **An explicit date inside a line dates that line** («... يوم الجمعة ٢٧/11»)
   and becomes the context for the lines after it.

The dated lines then split in two: simple ones («مواصلات ٤٠ج») parse through
the local brain at zero tokens, and «نزلي باقي مرتبي 12750» is recognized by
`matchSalaryTopup()` as a Salary income that tops up the **running** cycle
(`maybeOpenFromIncome` never reopens a live cycle; `refreshAmount` grows the
Amount column). Everything else goes to the AI in ONE call
(`IntelligenceService.processHistory`), each line prefixed with its resolved
`[YYYY-MM-DD]` and a HISTORY MODE rulebook. Before saving, every parsed row is
checked against the live sheet by (date, amount, kind, category): matches are
skipped and listed in the reply, so re-pasting a log records zero duplicates.

## The message lifecycle (happy path)

1. Trigger fires `pollUpdates()` every minute (`src/App.js`).
2. `PollingEngine.poll()` takes the **global script lock** (`tryLock(0)`: if
   another cycle is running, this one walks away silently). One cycle at a
   time, ever.
3. `getUpdates(offset)` long-polls Telegram (20s once warm, up to 50s per run).
4. **Ack before process:** for each update, `POLL_OFFSET` is persisted
   immediately, so even a crash mid-processing can never re-fetch the message
   and double-count it.
5. If the update needs slow AI: `RetryQueue.ensureRow()` writes a reservation
   row **before** processing. If execution gets guillotined (Apps Script kills
   at ~6 minutes, and a busy Gemini can hold the line), the next cycle finds
   the row and retries: no message can die silently.
6. `UpdateDispatcher.process()`: drop if `chat.id != MY_CHAT_ID`, drop if
   `deduper.seen(update_id)`, otherwise dispatch and only then
   `deduper.mark()`.
7. Routing: button → command → text → voice → photo. Language is auto-detected
   per message (`/lang` overrides).
8. Save path: `FinanceService.save(transactions)` first passes every
   hold_out through the gate (`guardHoldReturns`: only an open hold closes,
   the recipient's name reroutes to the owner with the story note, anything
   unclear asks and writes nothing — the edit engine calls the same gate
   before deleting the group being replaced), then appends rows (with the
   original message text and message id!), refreshes the Runway amount
   column, and replies: confirmation lines + the calm runway line + budget
   warnings.
9. On success, the reservation row is removed. On a transient error (Gemini
   overloaded, network), the update is enqueued with backoff: 60s intervals,
   up to 12 hours, 5 attempts per cycle, with an honest heads-up message.
10. End of cycle, still under the lock: due retries run, one Drive backup
    flush happens, then the lock releases.

## Idempotency: four layers

| Layer | Mechanism | Kills |
| --- | --- | --- |
| Concurrency | global `LockService` lock, one poll cycle at a time | parallel double-processing |
| Redelivery | `POLL_OFFSET` persisted before processing | crash → re-fetch → double count |
| Repeats | `Deduper` on `update_id`, mark-after-success | Telegram retries of the same update |
| Crashes mid-AI | write-ahead reservation row + retry queue | silent message loss |

The same update can therefore be retried any number of times and still land
exactly once in the Transactions tab.

## Edit and cancel by reply (v40; cancellation reworked in v51)

Every saved row carries the Telegram `message_id`. When you reply to one of
your old messages:

```
reply to "كشف امي 200"  +  "كشف امي كان ب 600 مش 200"
```

1. `handleEditReply` loads the original rows by `message_id` (void rows are
   skipped, so replying to a cancellation message is a fresh entry).
2. Delete intent («امسح», «احذف» ...)? → `applyVoidReply` (v51): **nothing is
   deleted from the sheet**. For each original row a mirror `void` row is
   appended, carrying the group's message id in the `Void Ref` column. The
   reply confirms «تم الإلغاء · الفلوس رجعت في كل الحسابات» — totals
   recompute from live rows, so the money genuinely returns while the audit
   trail (the action and its cancellation) stays in the sheet. `/undo` voids
   the last live group the same way. Cancelling twice answers «دي ملغاة
   خلاص» and writes nothing.
3. Quick-format correction → deterministic re-write: delete old rows (plus any
   stale void rows referencing them), insert the new one. Idempotent by
   construction (delete-then-insert under the lock). A correction on a
   cancelled group revives it.
4. Anything wordier → Gemini **CORRECTION MODE** with the original rows in the
   prompt, so it edits rather than appends.
5. Either way the Runway amount column is refreshed, the runway line is
   attached to the reply, and `learnFromCorrection` (v51) may save a personal
   rule from the correction — a category word (CATEGORY_HINTS) or a person
   spelling (PERSON_ALIASES), both visible in `/hints`.

## The data model

Nine tabs, one row per transaction (source of truth is always the sheet):

```
Transactions: Date | Amount | Currency | Type | Category | Note | Original Message | Message ID | Created At | Source | Void Ref
Runway:       Status | Start | End | Amount | Updated At
Snapshots:    Month | Seal # | Closed At | Income | Spending | Debt Cash | Net | Saving % | Live Rows | Top Categories   (v61, append-only seals)
Installments: Date | Action | Name | Monthly | Months | Due Day | Note | Message ID   (v66, append-only events: add/close; the fold takes the latest add per name)
RetryQueue:   Update ID | Message JSON | Attempts | First Try At | Next Try At
Log:          Timestamp | Level | Event | Status | Update ID | Lang | Details | Raw   (capped 2000 rows, trimmed to 1500)
Prompts:      Key | Prompt          ← the AI prompt, editable live via /setprompt
Budgets:      Category | Monthly Limit
Categories:   Category              ← 16 seeded defaults; with CONFIG they form the closed list
Dashboard:    charts, rebuilt by /dashboard
```

`Source` (v49) is the funding source of an expense; `Void Ref` (v51) exists
only on `void` rows and carries the message id of the group they cancel. The
transaction repository exposes two read paths: `getAll()` returns **live**
rows only (every report, counter, ledger, plan and AI context reads through
it, which is exactly why cancellation needs no ledger changes), while
`getAllRaw()` returns everything for backups and audit. `findByMessageId` /
`existsByMessageId` skip void rows; `isVoided(mid)` answers whether a group
is cancelled; `voidGroup()` writes the mirror rows.

**The audit reply links (v64):** `/audit` cards are bot messages, not the
user's recorded messages, so their ids live in a small registry instead of
the sheet: `saveAuditLink(botMid, rootMid)` writes `AUDIT_LINKS` (Script
Properties JSON, newest 100) and the dispatcher's `resolveReplyRoot(mid)`
answers "what does a reply to this message edit?" for both kinds of target —
a recorded message id found in the sheet, or a card id found in the
registry. The edit engine (`handleEditReply`, `applyEdit`, `applyVoidReply`)
takes the resolved root id as a parameter, so both paths share one engine.

**The «عادي» ack registry (v68):** a reply saying «عادي» (it's fine) retires
a group from every future review: `saveAuditAck(rootMid)` writes `AUDIT_ACKED`
(Script Properties JSON, newest ACK_MAX=200) and the scan's `flag()` skips the
group's rows for any reason. The blessing is stale the moment the data changes
— `clearAuditAck` rides both `applyEdit` and `applyVoidReply`. The ack check
itself is strict: the WHOLE reply text must be the word (never just the first
word, never with digits), so a real correction can never be swallowed.

**The talking board (v69):** the `/debts` card is not a group, so it never
fits `AUDIT_LINKS` (which maps a card to a group's root id). Boards carry
their own registry: `saveBoardLink(botMid, 'debts')` writes `BOARD_LINKS`
(Script Properties JSON, pruned to `BOARD.LINKS_MAX=30`) and `routeText`
checks it **before** the group resolution — a reply on a board card enters
`handleDebtBoardReply` instead of the edit engine. The pure engines live in
FinanceService.js (`normBoardText`, `parseDebtBoardReply`,
`resolveBoardPerson`, `boardOpenRows`) so `/selftest` exercises them dry. The
contract is the 12/12 incident's lesson: a board reply either performs a
**real write** (`repaid`/`collected`/`settled`/`tohold` = collected and left
as a hold, `repay_in` + `hold_in` so the counter stays honest/`void` through
the same void engine as «امسح») or asks **one precise question** (unknown
name with the list, two-sided person, amount above the balance, wrong
currency, «لسه» = a promise is not a movement). The write itself is one
recording message (dedup by message id, retry-safe) and its confirmation
card is a reply target like every card.

**The confirmation cards are reply targets (v69):** the ✅ save card, the ♻️
edit card, the ❌ cancellation card and every family command's card
register through `saveAuditLink(cardMid, rootMid)` — the same registry the
audit cards use, because they ARE groups. The owner answers the card in
front of him; the dispatcher resolves the card id to the group's root and
the normal edit engine takes over (fix, «امسح», «عادي» or a recording
command replacing the group).

### Transaction kinds (the debt book)

| Kind | Sign | Cash | Meaning |
| --- | --- | --- | --- |
| `income` | + | +1 | real income |
| `expense` | − | −1 | spending |
| `loan_in` | + | +1 | borrowed, must repay |
| `repay_out` | − | −1 | debt repayment (reduces what I owe) |
| `loan_out` | − | −1 | lent out, owed to me |
| `repay_in` | + | +1 | collected a loan back |
| `loan_in_off` / `loan_out_off` | (none) | 0 | old off-book debt, tracked but excluded from cash |
| `hold_in` / `hold_out` | (none) | 0 | v47: someone's money kept safe with me, handed back as-is (not a loan, not income) |
| `earmark` / `earmark_out` | (none) | 0 | v47: my own money reserved for a purpose, released when done |
| `void` | (none) | 0 | v51: a cancellation row mirroring an original, linked by `Void Ref`; excluded from every ledger, kept for audit |

`/debts` groups `loan_in − repay_out` per person (what I owe), `loan_out −
repay_in` (what I'm owed), and prints the net position. Since v47 every
balance is **per currency**: `owed[person][currency]`, so a 28.66 USD loan
and an EGP loan to the same person are two separate figures, displayed side
by side and never converted or mixed (the real bug: the USD loan used to be
added into the EGP total). Person names are
normalized through `PERSON_MAP` (generic family vocabulary in Config.js)
plus `PERSON_ALIASES` (your real friends' names, a Script Property JSON
merged at runtime) plus a known-people line injected into every AI prompt,
so «حسن», «Hassan» and «HASSAN» are one person (v41, v43). No real name
ships in the repository. Holds and earmarks never enter the debt book:
`holdsBook()` keeps them in their own per-currency ledger (`/holds`).

### Classification and learning (v51)

Design plan §5: rules first, then AI. The local brain consults the built-in
`QUICK_MAP` dictionary — widened with the design plan's appendix A — but the
user's own corrections win: `CATEGORY_HINTS` (a Script Property JSON, max 60
rules) is checked **before** the built-ins in the brain, in `/spend` purpose
resolution, and is injected into the AI prompt as `userhints` that override
the built-in hint line. At the AI boundary, `Transaction.fromGemini` validates
expense/income categories against `knownCategories()` (the built-ins plus the
Categories tab): an invented category becomes `Other` with a `needsReview`
badge shown in the save reply. `fromRow` never re-validates — historical rows
are immutable. Learning happens in `learnFromCorrection` (Router.js) after a
successful reply edit: same amount + same kind + changed category (or changed
person, with the new name already known in the debt book) and an unambiguous
trigger word extracted from the original raw text.

### Runway math

With `Start`, `End`, `Amount` (income actually received in the period, refreshed
after every save) and today's date:

```
inSince    = income since Start (EGP only)
spentSince = expenses since Start, excluding source=loan purchases   ← consumption only (burn + «الصرف»)
loanFunded = expenses paid with borrowed money (reported, never counted)
debtNet    = repay_in − repay_out − loan_out          ← loan_in stays outside (v49)
reserved   = max(0, hold_in − hold_out) + max(0, earmark − earmark_out)   ← EGP only (v47)
remaining  = inSince + debtNet − spentSince − reserved
daysLeft   = max(End − today, 0)
allowed    = remaining / max(daysLeft, 1)      ← "سماح يومي"
burn       = spentSince / elapsed days         ← pace, not cash
icon       = 🟢 if burn ≤ allowed else 🔴
```

v53.3 made the counter cash-honest. Until then `debtNet` did not exist: debt
repayments and money lent out never left the counter, so a cycle with 25,500
in, 3,690 spent and 12,050 repaid reported 21,810 left and 838/day while
9,760 and 375/day were true. Borrowed money and the purchases paid with it stay
outside by design (they net to zero whether or not the loan row sits inside
the cycle). The Dashboard's cycle block uses the same formula (`Left =
Income + Debt Net − Spent − Reserved`), and the reports' saving rate became
`income − expenses − repay_out`. The «✈️ باقي» one-liner no longer rides on
save/edit/cancel replies (owner request); `runwayLine()` still exists for the
digest-style callers.

Since v47 a runway whose `End` has passed is **not active** anymore
(`RunwayRepository._rowActive` filters it), so the daily digest says
«⏳ العداد القديم خلص؛ أول ما ينزل دخل أو مرتب هيتفتح لوحده» instead of
dividing stale money by zero days.

Auto-open (v47): every `income` save passes through
`maybeOpenFromIncome()`. No active runway → a fresh one-month runway opens
from the income date to the same day next month (`DateUtils.addMonthsIso`,
month-end clamped: 01-31 + 1 month = 02-28), with the income as its anchor,
plus a banner and the spending plan. Active runway → the income simply
tops the window up (existing behavior).

Spending plan (v47): `CONFIG.RUNWAY_PLAN` splits the runway income over five
buckets (أساسيات / صحة / مواصلات / شخصي / خروجات, default 55/5/10/15/15,
overridable via the `RUNWAY_PLAN` Script Property set by `/plan`).
`runwayPlanStatus()` maps each expense category to its bucket and tracks
budget vs spent; `/runway` prints the full table, the digest only warns on
over-plan buckets.

Until v53.3 every save/edit/delete carried one calm line (now removed from
replies; `/runway`, `/cycle` and the digest still show the figures):

```
✈️ باقي 4,575 · سماحك 183 ج/يوم لحد 11-30 🔴
```

`/runway` with no arguments prints the full report: income in period, spent,
left, daily allowance, days left. Dates render without the year (the sheet
always stores full `yyyy-MM-dd`).

## Backup layers (v48; weekly archive since v52)

Everything lands in one Drive folder (`WalletBot DB`, its id cached in the
`DB_FOLDER_ID` Script Property), in three independent layers:

| Layer | Trigger | File(s) | Pruning |
| --- | --- | --- | --- |
| Continuous sync | after every recorded change | `transactions.jsonl.gz` (compressed, **raw read** incl. cancelled rows — the audit reference) + `meta.json` | replaced, 1 kept |
| Daily snapshot | 4am trigger | `wallet-snapshot-YYYY-MM-DD` — `DriveApp.makeCopy` of the entire spreadsheet file, every tab | last 30 (`pruneByPrefix`) |
| Weekly deep snapshot | Saturday 5am (`weeklyBackup`) | `wallet-weekly-YYYY-MM-DD` — same full copy, separate prefix | last 12 weeks |

`pruneByPrefix(prefix, keep)` made the pruner generic in v52: the weekly and
daily archives never touch each other's files. The monthly log archive
(`log_*`, 12 months) is a fourth, slower layer for ERROR/WARN history.

🗄️ **The yearly archive (v67)** is the fifth layer, inside the sheet itself:
`/archive` moves the sealed years from the live Transactions tab into the
append-only **Archive tab** (rows verbatim + an *Archived At* stamp), so the
daily reads stay fast. Nothing is ever deleted — the jsonl sync reads BOTH
tabs (the audit reference stays complete) and the daily/weekly snapshots copy
the whole file anyway. The doctor's 10s read alarm is the trigger, and the
command re-measures the read so the alarm heals with a real number.

The Dashboard sheet (rebuilt by `/dashboard`) carries five blocks: monthly
trend + categories charts, the debt book per currency, the current-cycle block
with live health formulas (Days Left / Allow-Day / Burn-Day / Projected End +
debt service and DTI, v52), and a Foreign Currencies block estimating EGP via
the `FX_<CUR>` Script Property (v52).

### Restoring from a copy

Backups are only real once a restore has been walked end to end. The runbook
(two scenarios: data damaged with the file alive vs. the file gone; what a
container-bound script does and does not take along; the drill and its log)
lives in [DEPLOYMENT.md](DEPLOYMENT.md#backup-and-restore-runbook-v53).

## Polling vs webhook

The primary transport is polling (a 1-minute trigger + 20s long polls), because
webhooks need a public HTTPS endpoint and Apps Script web apps are a poor fit
for that here. A `doPost` entry point exists, is gated by `WEBHOOK_SECRET`,
and `PollingEngine.install()` actively deletes any conflicting webhook so
Telegram never queues messages away from the poller.

## Apps Script constraints the design works around

| Constraint | The design answer |
| --- | --- |
| ~6 min max execution | poll sessions capped at 50s; AI calls are the only long step, protected by the write-ahead queue |
| Triggers are minute-granular at best | 20s long-poll keeps a hot session close to real-time |
| No real concurrency primitives | global script lock + sheet as the single source of truth |
| UrlFetchApp quotas | free-tier friendly: one getUpdates call per cycle, batched reads/writes |
| Cache is best-effort | nothing critical relies on CacheService |

## Diagnostics: doctor, self-test, security, performance (v53)

| Command / module | Checks | Cost |
| --- | --- | --- |
| `/doctor` (App.js) | the wiring: config, services, sheet, dedup, queue reservation, triggers, menu, Telegram send; self-heals triggers and menu | one Telegram call |
| `/selftest` (SelfTest.js) | the logic: 28 regression samples for date resolving, the local brain, salary top-up, paste routing, model rules, truncation salvage, the history prompt, the audit rules, the installments schedule, the archive partition, the card engines, the asset fold | zero tokens, no writes |
| security audit (SecurityChecks.js) | inside `/doctor`: secrets in Script Properties, no token shape in the Log tab, Drive sharing not public, doPost disabled or protected by `WEBHOOK_SECRET` | a few reads |
| performance (PerfMeter.js) | `dailySummary` times its read → `PERF_LAST`; footer in the digest above 1.5s, exact number in `/doctor`, alarm at 10s — the alarm's fix is `/archive` (v67: the command re-measures the same path and records it) | negligible |

The doctor runs the self-test as well, so a red sample blocks the «كله سليم»
verdict. Rule: every new real-world parsing bug becomes a new sample in
`SELFTEST_SAMPLES` (push one object with a `name` and a `check()` that throws).

## Extension points

- New command: `Router.register('name', handler)` + a `COMMAND_MENU` entry;
  `/doctor` self-heals the Telegram menu from that list.
- New regression sample: push `{ kind, name, check }` into `SELFTEST_SAMPLES`
  (SelfTest.js); the check throws with the detail when the expectation fails.
- New optional feature: register it in `CONFIG.FEATURES.OPTIONAL` (with `def` and,
  until built, `soon: true`), gate the command with `FeatureFlags.isEnabled(key)`,
resolve user-facing names through `FeatureFlags.resolve()` (v68),
  and it appears on the `/features` switchboard automatically.
- New category: `DEFAULT_CATEGORIES` + `CATEGORY_AR_EN` + `QUICK_MAP` entries.
- New report: a method on `FinanceService` reading through the repositories,
  plus strings in `STR` (ar/en).
- New language: every user-facing string lives in `Strings.js` (`STR`,
  `MESSAGES`, `KEYBOARD`) as `{ar, en}` pairs, rendered through
  `I18n.t(key, lang, params)`.
