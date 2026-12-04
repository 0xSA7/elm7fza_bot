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
