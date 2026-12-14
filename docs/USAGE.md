# USAGE · talking to المحفظة

Everything below is how you actually use the bot day to day. The examples are
real Egyptian Arabic; English works too (`/lang en`).

## The one habit

Send money events as you'd say them out loud. That's the whole product:

```
صرفت ٣٥ مواصلات
اكل 120
كشك 15 وب-extension بيبسي 20
قبضت 5000
سلفت حسن 200
```

The bot answers with what it saved, plus a live runway line (if one is active):

```
✅ اتسجلت:
🔴 35 · مواصلات (TRANSPORT)

✈️ باقي 4,575 · سماحك 183 ج/يوم لحد 11-30 🔴
```

## Input modes

| Mode | Example | Path |
| --- | --- | --- |
| Quick text | «50 مواصلات», «اكل 120» | local brain, instant, zero AI |
| Narrative text | «اتغدت انا وصاحبي ودفعت 350 وبعدين شريت حاجة 80» | Gemini |
| Voice note | any length, Egyptian Arabic | Gemini (transcription + extraction) |
| Receipt photo | snap the receipt | Gemini (vision) |
| Correction | reply to an old message (below) | local or Gemini CORRECTION MODE |

Quick grammar for instant saves:

```
[number] [shortcut]          50 مواصلات
[verb] [number] [shortcut]   صرفت 120 اكل
[income verb] [number]       قبضت 5000
```

Shortcuts are configurable (`QUICK_MAP` in Config.js): اكل/غدا/فطار/سناكس →
Food, قهوة/شيشة/خروجة → Outings, سوق/بقالة → Groceries, مواصلات/ميكروباص/
اوبر/تاكسي/بنزين → Transport, كهربا/فاتورة/نت/غاز → Utilities, دوا/دكتور →
Health, دراسة/كتب → Education, هدوم → Clothes, ايجار → Home, and a few more.

Asking works in plain Arabic too, no slash needed: «كام صرفت النهارده؟» routes
to today's report; «وريني الديون» routes to `/debts`.

## Fixing mistakes: reply, don't retype

Every save remembers its Telegram message id, so you can reply to it:

**Edit:**

```
(you reply to the old "كشف امي 200" message)
كشف امي كان ب 600 مش 200
```

→ old row removed, corrected row written in its place, money totals move
accordingly, runway recomputed. «اتعدلت بدل القديم: 1 حركة دلوقتي الصح».

**Delete → it is a cancellation now (v51):**

```
(you reply to any old expense message)
امسح
```

→ «❌ **تم الإلغاء · الفلوس رجعت في كل الحسابات**». Nothing is removed from
the sheet: the original rows stay, and a mirror `void` row is written next to
each of them, linked by the `Void Ref` column. Every report, counter, ledger
and envelope computes from live rows only, so the money genuinely returns —
a cancelled deduction goes back to the remaining runway, a cancelled deposit
is removed from the received cash, a cancelled `/spend` group restores the
envelope to its full balance. Both movements (the action and its
cancellation) stay in the sheet for audit, and the Drive backup carries them
both.

`/undo` cancels the last live group the same way. Cancelling an already
cancelled group answers «دي ملغاة خلاص» and writes nothing. Editing a
cancelled group revives it (and removes its stale cancellation rows with it).

**v69: the bot's own cards are reply targets too.** The ✅ save card, the
♻️ edit card, the ❌ cancellation card — replying to any of them reaches the
same engine as replying to your original message. The card in front of you is
the one you answer; no scrolling for the old message. A recording command
replied onto a card (`/lent عبدالرحمن ٧٠٠`) replaces the group, «امسح»
cancels it, a free-text fix edits it.

If the correction is unclear, the bot says so and touches nothing (safe
default: never guess with money).

## The runway (العداد)

The feature for «الفلوس دي لازم تكفيني لحد آخر الشهر».

```
/runway 2026-11-05 2026-11-30        ← set it (start end)
/runway                             ← full report
```

Report (v53.3: every movement that touched the pocket gets its own line, so the
figure reconciles by eye):

```
✈️ العداد · من 11-30 لحد 12-30

💵 القبض في الفترة: 25,500ج
💸 الصرف: 3,690ج
💳 الديون في الفترة (سداد − / استلاف +): −12,050ج
💰 الباقي: 9,760ج
🎯 سماح يومي: 375ج (لسه 26 يوم) 🔴
```

**What the counter counts (v53.3).** It is cash-honest: income, plus debts
repaid *to* you, minus expenses, minus debt repayments, minus money you lent
out, minus EGP holds and earmarks. Before v53.3 it only saw salary in and
expenses out, so after repaying 12,050 in a cycle it still claimed 21,810 left
and 838/day. Two things stay outside by design (v49): money you borrowed
(`loan_in`) and purchases paid with it (`source=loan`) — the pair nets to
nothing and borrowed money is not spendable runway. Other currencies never
touch the EGP counter. «الصرف» and the burn rate are consumption only; debt
service shows on its own line.

The saving rate in `/month`, `/cycle` and the other reports is **income −
spending − debt service**, so paying 12,050 of debts no longer reads as 86%
savings.

**No more one-liner.** Save, edit, cancel, `/undo` and `/cycle` replies carry
no «✈️ باقي…» line anymore (owner request); the figure lives in `/runway`,
in `/cycle`'s health line and in the nightly digest. `/month` is the calendar
month: the 30/11 salary half belongs to November there — the salary-cycle lens
for "how much of this salary is left" is `/cycle` and `/runway`.

The menu order follows real usage (v53.3, from the Log tab): debts, undo,
month, stats, dashboard first. If the order on Telegram ever drifts, the
notifier re-registers it silently on the next message.
Saying «الفلوس دي لحد آخر الشهر» in a sentence also sets it via AI. Dates show
without the year; the sheet keeps full dates. `/runway cancel` ends it.

## The debt book (دفتر الديون)

Deterministic commands, no AI, optional date at the end:

```
/lent حسن 200 [2026-08-28]      سلفت لحد
/borrowed اسم 500                 استلفت
/repaid اسم 200                   سددت دين
/collected اسم 200                استردت سلفة
/lentold اسم 200                  سلفة قديمة (خارج التتبع)
/borrowedold اسم 500              دين قديم (من قبل التتبع)
```

**v69: the parser is tolerant now.** The amount may sit anywhere in the
sentence and carry a unit — «/repaid عبدالرحمن ٥٠٠ج», «/lent 500 EGP
لعبدالرحمن», «/borrowed اسم ١٬٥٠٠» all record. The date token is honored
wherever it sits, a leading من/ل before the name is dropped, and the name
itself resolves against every live book: «/repaid عبد 200» records عبدالرحمن
when he is the only match (two matches are never a coin toss — the typed name
stays exactly as you wrote it).

In free text these work too: «سددت 500 لحسن» is parsed and applied to the
existing balance. `/debts` prints both books:

```
🟠 اللي عليا (لازم أرد):
حسن: 2,000ج

🔵 اللي ليا (عندهم لي):
...

⚖️ مركزك من الديون متوازن
```

Repayments reduce the person's balance (they're `repay_out` rows, not new
people). Names unify automatically: «حسن», «Hassan», «HASSAN» are one
entry, and the AI is shown your known-people list on every message so it
reuses spellings instead of inventing new ones.

### Where your people's names live (v43)

Real names are data, not code. Family words (امي/ابويا/اخويا) are built-in
vocabulary; your friends' names live in one Script Property:

```
PERSON_ALIASES = {"حسن":"Hassan","حسني":"Hassan"}
```

Set it once via `setPersonAliases()` in the Apps Script editor (edit the
example inside first, or set the property by hand in Project Settings →
Script Properties). Beyond that the bot learns on its own: every name the
debt book already has is shown to the AI on every message, so it reuses your
exact spelling. Nothing about your actual friends ever lands in the repo.

Debts keep their currency (v47): borrow 28.66 USD from someone who also
lent you EGP and `/debts` shows «2,150 EGP + 28.66 USD» side by side, never
mixed into one number and never converted.

### The talking board (v69)

The `/debts` card is not a printout anymore — it listens. **Reply on the
card itself, in plain Egyptian:**

```
سددت عبدالرحمن ٥٠٠        → a repay_out of 500, the reply says what's still owed
جمعت منه ٣٠٠              → a repay_in of 300
سددت له نص الحساب         → half the balance, computed exactly
عبدالرحمن ملهوش حاجة عندي  → the whole account settles (every currency whole)
سابها عندي أمانة           → what he owed you becomes a hold with you
                             (repay_in + hold_in: the counter stays honest)
امسح عبدالرحمن            → his whole live history cancels through the void
                             engine, the money returns everywhere
```

Every reply is a **real write or ONE precise question** — never a silent
«تمام» (that is the 12/12 incident this version fixes):

- a name that is not in the book → the ask, with the names on record listed
- «مالوش عليك حاجة» while he owes you → the ask: did you mean «جمعت منه»?
- a two-sided person (you owe him AND he owes you) with «خلاص بيننا» → the
  ask: which side are you settling?
- an amount above the balance → the ask with the real number
- a number in pounds while the balance is in dollars → the ask with the
  currency
- «لسه ما سددتش له» → a promise is not a movement; nothing records, the hint
  card answers

The reply's own confirmation card is a reply target too, so the fix is one
reply away.

### The position card (v69)

`/status` is now the position: what do I have, what is reserved, who owes me,
whom do I owe, what is coming —

```
📊 كارت المركز · كل حاجة في مكان واحد

✈️ المتاح في الدورة: 6,250 ج · السماح 297ج/يوم · فاضل 21 يوم
✋ محجوز: 500 ج (أمانات 500 · مخصصات 0 · حجوزات 0 · كارت 0)
🟠 اللي عليا: 400 EGP
🔵 اللي ليا: 250 EGP
💳 فاتورة كارت مفتوحة: 3,500 ج
💰 استثمارات: تكلفة 5,000 ج · القيمة دلوقتي 5,800 ج
📅 التزامات شهرية: 2,050 ج
```

Empty boards leave no line, and the card shows totals (names live in
`/debts`). The old system report moved to `/system`; flag-gated
(`status_board`).

## Holds and earmarks (أمانات ومخصصات) (v47)

Money in your pocket that your daily allowance must not touch:

- **Someone left money with you** (not a loan! you owe nothing, you just keep
  it safe): `/hold حسن 500`, or simply say «حسن ساب عندي ٥٠٠ج امانة».
  Hand it back with `/unhold حسن 500` or «سلمت حسن الأمانة ٥٠٠».
- **Your own money reserved for a purpose**: `/aside موبايل 1000` (or
  «خصصت ١٠٠٠ للموبايل»). Spend on the purpose as a normal expense, then
  release what's left with `/unaside موبايل 700`.

`/holds` shows both books, per person and per purpose, each currency on its
own. Holds are never income, never debt; EGP holds and earmarks are
subtracted from the runway's spendable money (visible in `/runway` as
«✋ محجوز»).

**The per-person hold ledger (v70).** The 14/12 incident: the owner asked
«امتى خدت كل امانة وكل امانة كانت عمال اي؟» and the bot answered from the
total alone («البيانات المسجلة مش موضحة») while every hold row in the
sheet carries its date and reason. `/holds تيتة` is the fix — one person's
full ledger: every hold movement with its date and reason («لعبد الرحمن» ·
«جمعية»), the live balance per currency, and the open count with the oldest
open date (FIFO: a return closes the oldest أمانة first). An unknown name
asks with the names on record, never a guess.

**The talking holds board (v70).** Like `/debts`, the `/holds` card is a
reply target: «سلمتها ٥٠٠» hands part of the hold back (an explicit number,
«نصها» for half, no number = the whole balance, every currency whole),
«سابت عندي كمان ٣٠٠» records a fresh hold, «امسح تيتة» cancels the hold
rows only (debts are the `/debts` board's business). A reply on a person's
ledger card needs no name at all. Every ambiguous reply asks ONE precise
question (unknown name, amount above the balance, wrong currency,
«لسه ما سلمتها» is a promise, never recorded).

**Ask the bot directly.** The AI sees the open holds ledger rows (date +
person ± amount + reason) in its context, so «امتى خدت امانة تيتة؟» and
«الأمانة دي كانت عمال اي؟» are answered from the real rows — and a debt
settlement (سددت دين) is never called a «رد أمانة» again.

**A return only closes an OPEN hold (v71).** The 14/12 log, 01:41: «انا
برضو كنت رديت امانات عبدالرحمن الي هما 3000» used to write a phantom
hold_out under عبدالرحمن (who holds nothing) while تيتة's 3,000
«لعبد الرحمن» sat open. Now every door (messages, the boards, `/import`,
`/history`, even the reply-edit engine) shares one gate: a `hold_out` may
only close an open hold. When the name you typed holds nothing but the
money rides inside someone else's hold (the reason mentions the name), the
return finds its true owner — it is recorded under تيتة with «رد أمانة
لعبد الرحمن» in the note, and the card tells the story with the remaining
balance. Two candidate owners, not enough matched money, or nothing
anywhere: ONE precise question («مين صاحب الأمانة؟» with the open-holders
list) and nothing is written. On تيتة's card you can also say «سلمت لعبد
الرحمن» — the holds FOR عبد الرحمن close whole, and a reasoned return
consumes the matching holds first (not the oldest gam'eya).

**Two reasons, one line (v71).** The 02:04 hint «جمعية هي هي نفس جمعية
معايا» used to die as a nod. Now it is a learned truth: reply with it on
the holds card (or just say it in chat) and the two spellings become ONE
reason everywhere — the ledger folds them into a single line carrying
every date («2,000 EGP · جمعية معايا: 1,000 من 11-27 + 1,000 من 12-12»),
and the AI counts them as one gam'eya. Remove it with «امسح ربط جمعية».

## The salary runway and the spending plan (v47)

When income lands and no runway is active (or the old one expired), a fresh
one-month runway opens automatically from the income date: no more stale
November numbers in December, no more counting as if you were never paid.
Income inside a live runway simply tops it up.

Each new runway also splits the income into a **spending plan** over five
buckets (أساسيات / صحة / مواصلات / شخصي / خروجات), default 55/5/10/15/15.
`/plan` shows live plan vs actual, `/plan 55 5 10 15 15` changes the split
(stored in the `RUNWAY_PLAN` Script Property), `/plan reset` returns the
default. The daily digest stays calm and only warns when a bucket goes over
its share.

## The salary cycle, imports and full backups (v48)

**The salary cycle.** `/salary 8400` records the actual pay (amounts vary by
cycle) and rotates the cycle: the old runway closes, a new one opens from the
pay date (add a date for a back-dated pay: `/salary 8400 2026-11-28`).
`/cycle` reports on the salary cycle (pay date to pay date) instead of the
misleading calendar month: income, spending, net, saving rate, plan adherence,
each currency on its own line.

**Currency discipline everywhere.** EGP is the base currency of the counter,
the plan and every report's headline numbers. Any other currency (USD etc.)
gets its own separate line and never gets merged or converted: 100 EGP +
28.66 USD never become 128.66. The AI is also instructed to never round
amounts.

**Bulk import (the old notebook).** Three ways in:

- `/import` followed by one movement per line with its date: `20/11 موبايل 3000`.
  Simple dated lines are parsed locally (zero AI tokens); free-text lines go
  to the AI together in ONE call. Dates without a year resolve to the current
  year, or the previous year if that would be future (an old notebook).
  The whole batch is one group: reply to it with a fix, or «امسح» to drop it.
- Forward old messages from any chat: relative words like «امبارح» are
  resolved against the original send date, not today.
- Send a CSV file (same format as `/export`): it is parsed, validated and
  recorded as one editable batch. Bad rows are skipped and reported.

**Full Drive snapshots.** `/backup` now also makes a full copy of the whole
spreadsheet (every tab, not just transactions). The 4am daily trigger keeps
one snapshot per day and prunes to the last 30.

**Treats merge into Gifts.** عزومة / ضيافة / وليمة are classified as Gifts
(they were hiding inside Food). Run `migrateToV48()` once after updating to
move the old rows and regenerate the prompt.

## Funding sources: earmarks, loans and late logging (v49)

**Every expense has a source** (a new optional `Source` column, empty for old
rows = your own money):

- `""` (empty) - paid from your own money: counts against the salary counter.
- `earmark:<purpose>` - paid from a reserved earmark: the reservation is
  released by the same amount, so the money is deducted exactly once (the old
  double-deduction bug: the phone was counted as reserved AND as spending).
- `loan` - paid with borrowed money: never touches the salary counter. The
  borrowed cash was never income, so buying with it is none of the counter's
  business; the debt itself lives in the debt book.

**Spending from an earmark:** `/spend موبايل 3000` (a date is optional, like
the other manual commands). The purpose must have an envelope
(`/aside موبايل 7000` first); if it doesn't, the bot shows your envelopes
instead of guessing. If the amount exceeds the envelope, the covered part is
released from the envelope and the difference simply counts on the counter
(with a warning). The generated expense + release rows are one group: reply
to fix, «امسح» to undo both.

The AI tags the source by itself when you say it: «اشتريته بفلوس امي اللي
استلفتها» → `loan`, «من المخصص» → the earmark purpose.

**`/envelopes`** lists every envelope: earmarks with set-aside / spent /
remaining per purpose and currency, and holds with their balances.

**Late-logging warning.** An expense dated more than 2 days back inside the
active cycle triggers an immediate warning: your daily allowance was
overstated the whole time (the November phone incident: the counter looked
fine for 7 days, then collapsed). The counter recalculates by itself; the
warning is so you know it happened. Movements dated before the cycle start
get a calm note that the counter is unaffected.

Run `migrateToV49()` once after updating: it adds the `Source` column (safe
and additive) and regenerates the prompt with the source rules.

## Editing with a command reply (v49.1)

Before v49.1, replying to a recorded group with a **recording command**
registered a SECOND group on top (the 3:31 AM test: `/aside موبايل 1000` →
`/spend موبايل 300` → reply `/spend موبايل 1000` recorded موبايل twice, 1300
total, with a fake "300 on the counter" warning).

Now a reply with one of the recording commands — `/spend`, `/aside`,
`/unaside`, `/hold`, `/unhold`, `/lent`, `/borrowed`, `/repaid`,
`/collected`, `/lentold`, `/borrowedold` — **replaces** that group exactly
like a free-text correction:

- the old rows are removed first (including the generated `earmark_out`),
  so the envelope balance is restored before the new amount is deducted:
  the deduction happens exactly once, no fake shortfall;
- the original message stays the group's reference (you can reply again);
- without an explicit date, the original group's date is kept;
- if the new amount exceeds the envelope, the warning shows in the edit
  reply too;
- bad usage or a missing envelope replies with the error and touches
  nothing;
- every other command (reports, `/salary`, `/import`...) runs normally
  even when sent as a reply.

Quick free-text corrections of a `/spend` group (like «موبايل 1000») now
inherit the envelope link when they are about the same purpose, so the
expense keeps coming out of the envelope instead of hitting the counter
while the envelope stays reserved.

## The adaptive plan (v50)

`/plan auto` builds the plan from your REAL history instead of fixed
percentages (design plan §7):

- **Debt payoff** = max(minimum, 25% of salary) when you owe money;
  **savings** = 5%.
- **Basics, health, treats & outings** = your average over the last 3
  closed cycles + 15% reserve; with no history yet, sane defaults
  (45/10/7/8) are used and improve every cycle.
- Everything left is **reserve**, and whatever reserve survives the
  cycle becomes extra debt payoff.
- Percentages round to 5% steps and always sum to 100. Under deficit the
  engine cuts in order: payoff down to the minimum, entertainment to
  zero, then basics/health proportionally with a 30% basics floor, with
  clear warnings.
- Health metrics: safe daily allowance, projected cycle end, debt
  service ratio (target < 25%) and savings rate (target ≥ 5%).
- `/plan auto 15920` simulates on an explicit salary.

Every number is tunable from Script Properties without touching code:
`ADAPTIVE_DEBT_PCT`, `ADAPTIVE_DEBT_MIN_EGP`, `ADAPTIVE_SAVINGS_PCT`,
`ADAPTIVE_RESERVE_PCT`, `ADAPTIVE_HISTORY_CYCLES`, ... (defaults in
`CONFIG.ADAPTIVE`). USD debts never enter the EGP plan; each currency
keeps its own line.

## Cancellation ledger and the learning dictionary (v51)

**Cancellation is a ledger entry, not a deletion.** The `Void Ref` column
(links a `void` row to the group it cancels) is what makes «امسح» auditable:
the sheet always keeps both the action and its cancellation, `/status` shows
how many cancelled movements exist (`N (M ملغاة في السجل)`), the Drive
backup carries everything, and `/export` CSV carries live movements only
(it is the re-import format — cancelled entries should not come back alive
on import).

**The bot learns from your corrections** (design plan §5.4). Two kinds of
rules, both stored in Script Properties (your account only), both visible in
`/hints`, both running before the AI at zero tokens:

- **Category rules** (`CATEGORY_HINTS`): reply-correct a single expense's
  category with the amount unchanged — e.g. «قهوة 50» was Outings, you reply
  «50 اكل» — and the word «قهوة» becomes a personal rule pointing to Food.
  Learned rules **override** the built-in dictionary locally, in `/spend`
  purpose resolution, and in the AI prompt (`userhints`). Learning only
  happens when the trigger word is unambiguous; ambiguity learns nothing.
- **Name spellings** (`PERSON_ALIASES`): correct an unknown spelling of a
  person already in your debt book («استلفت من حسني» → «/borrowed حسن 200»)
  and the spelling unifies itself from the next execution.

`/hints` lists everything learned; `/hints reset` clears the category rules
(name aliases stay — they are your data, not a classification guess).

**Closed category list for the AI.** Expense/income categories are validated
at the AI boundary against the built-in list plus your Categories tab.
An invented category is recorded as `Other` with a visible «⚠️ مراجعة» badge
and a hint in the save reply — never a made-up name in the sheet. Historical
rows are never re-validated.

**Wider local dictionary** (appendix A of the design plan): مولد، عيد، هدية،
هدايا → Gifts · جزمة → Clothes · مية، ماية → Food · تحاليل، استشارة →
Health · امتحان → Education · فرابية، قعدة → Outings · حلاقة → Personal —
all instant, zero-token, before any AI call.

Run `migrateToV51()` once after updating: it adds the `Void Ref` column
(safe and additive) and regenerates the prompt with the closed-list rules.

## WhatsApp history, cycle health and weekly backups (v52)

**`/history` — paste the old chat, dates and all.** You kept your spending log
in a WhatsApp chat with yourself? Don't retype it and don't bend it into
one-dated-line-per-movement (`/import`'s format). Paste it as-is after
`/history` and the date resolver does the reading. Since v52.1 you can also
just **send the paste as a plain message, no command**: the bot recognises a
chat log from its shape (metadata lines, date headers, several dated lines)
and takes the same path. Quick multi-line entries («٥٠ج اكل» + «٣٠ج مواصلات»)
have no dates and keep their normal path. Real shape it handles:

```
/history
[11:05 AM, 12/1/2026] SA7: ٣٠/١١
قبضت
 ١٣٠ج فطار وغدا
٦٥٠٠ج ل farry
عزمت صاحبين ٣٨٠ج
مواصلات ٤٠ج
 ١/١٢ 
مواصلات ٣٥ج
[11:55 AM, 12/1/2026] SA7: سددت فلان ٣٠٥٠ ج
[11:56 AM, 12/1/2026] SA7: عم حسن يوم الجمعة ٢٧/11
ادتني ٣٠٠٠ج لعبد الله 
و ١٠٠٠ج جمعية معايا
[11:57 AM, 12/1/2026] SA7: دفعت قسط الشقة بتاعت عبدالرحمن 1015ج يوم 30/11
[6:00 PM, 12/1/2026] SA7: ٥٠ج اكل
[8:49 PM, 12/1/2026] SA7: ٣٠ ج مواصلات
[10:53 AM, 12/2/2026] SA7: ١٣٥ج اوبر للشغل
[9:33 PM, 12/2/2026] SA7: 145 اكل
٣٠ج مواصلات
[10:52 PM, 12/2/2026] SA7: سددت دين ابي ٢٥٠٠ج
وطلعت صدقة ٥٠ج ف لجنة الزكاة
[1:31 AM, 12/4/2026] SA7: امبارح 3/12
 نزلي باقي مرتبي (اجمعه على المرتب القديم ف نفس ال runway) 12750
اكل ب 300ج
مواصلات 30 ج
قهوة 20ج
```

How it reads this:

- **WhatsApp metadata is stripped** (`[12/1, 11:05 AM] SA7:` or
  `[11:05 AM, 12/1/2026] SA7:` iOS style, `12/1/26, 11:05 PM - SA7:` and
  `11:05 PM - SA7:` Android style; the year is optional since v52.1) and the
  message's own send date becomes the context for its lines.
- **Date headers** — a line that is just «٣٠/١١» or «١/١٢» (also «الجمعة ٢٧/11»,
  with Arabic-Indic or Western digits, with or without a year) — set the date
  for every line below until the next header. A yearless date that would land
  in the future resolves to the previous year (it's an old log, not a plan).
- **«امبارح» resolves from the message's send date**, not from today: the
  message sent 12/4 saying «امبارح 3/12» really means 12/3, even if you import
  the whole log three weeks later.
- **An explicit date inside a line** («... يوم الجمعة ٢٧/11», «... يوم 30/11»)
  dates that line and carries to the lines after it. A decimal point is never
  a date separator, so «استلفت 2.5 دولار» stays money.
- **Simple lines parse locally** (zero AI tokens): «مواصلات ٤٠ج», «٥٠ج اكل», «١٣٥ج اوبر»
  (→ Transport), «صدقة ٥٠ج» (→ Gifts), «قهوة 20ج». Lines carrying extra context —
  «١٣٥ج اوبر للشغل», «وطلعت صدقة ٥٠ج ف لجنة الزكاة», «قبضت» alone, «عزمت صاحبين
  ٣٨٠ج», repayments like «سددت فلان ٣٠٥٠ ج» — go to the AI in ONE call, each
  line prefixed with its resolved date.
- **«نزلي باقي مرتبي ... 12750» is a salary top-up, recorded locally:** a
  `Salary` income dated from the context that **adds to the running cycle** —
  the cycle stays open, no new cycle opens, and the runway's actual-received
  amount grows by the remainder. The parenthetical «اجمعه على المرتب القديم ف
  نفس ال runway» executes itself; it is treated as an instruction to the
  system, not a transaction. (سداد lines never match the top-up rule.)
- **Already-recorded movements are skipped by (date, amount, kind, category),
  and listed in the reply** — re-pasting the same log a second time records
  zero duplicates. Repeats inside one batch (two real coffees, same day, same
  price) are kept: they're real.
- **The budget continues mid-cycle.** Rows dated inside the running cycle fire
  the late-logging warning and refresh the counter immediately (your mid-month
  paste makes the runway honest about the whole month); rows dated before the
  cycle start get the calm «العداد مش هيتأثر» note and land in history only.
- The whole batch is **one reply-editable group**: reply with a fix, or «امسح»
  to cancel the entire paste (void rows, money returns — the v51 ledger).

Limit: 40 lines per paste (same as `/import`); bigger logs split into two
pastes. Same Telegram message pasted twice (a queue retry) never double-writes.

**What changed in v52.1 (the 4/12 incident).** The first real paste was sent as
a plain message four times and got «مش متأكد قصدك» each time; one hold line was
lost. Three causes, three fixes: (1) a paste now takes the `/history` path on
its own; (2) the real export's metadata `[12/1, 11:05 AM] SA7:` has **no year**
and used to stay inside the line, so «12/4» in it was read as the date; it now
parses with or without a year; (3) the AI reply was **cut by the token budget**
(the model spends part of it on hidden thinking), parsed as nothing, and the
bot answered «مش متأكد». Now whole transactions are salvaged from a cut reply,
the model is retried once with a wider budget, and only then the fallback
models and the retry queue step in. `/history` and raw pastes are also
reserved in the retry queue before the AI call, so a crash no longer loses
the paste. If a movement from a pasted batch is still missing, re-send just
that line, or `/hold <name> <amount> <date>` for money left with you.

**Cycle health (design plan §8.3).** `/cycle` now ends with 🩺 health metrics
computed from the live cycle: your burn rate vs the daily allowance, the
projected end-of-cycle balance if you keep your current pace, and debt service
(DTI: repayments ÷ cycle income, target under 25%). The Dashboard sheet grew a
cycle-health row (Days Left / Allow-Day / Burn-Day / Projected End, live
formulas) and a Foreign Currencies block (per-currency income/expense/net with
an estimated EGP value if you set an `FX_USD` Script Property).

**Weekly deep backups.** On top of the continuous sync and the 4am daily
snapshot, the `weeklyBackup` trigger (Saturday 5am) takes a full copy of the
whole spreadsheet file into its own archive: `wallet-weekly-YYYY-MM-DD`, last
12 weeks kept, independent from the daily series. The trigger is created by
`installPolling()` and self-healed by `/doctor` (default Saturday 5am); the
manual GAS-UI path for a custom day/hour is in
[SETUP.md](SETUP.md#weekly-backups-the-deep-copy).

Run `/doctor` once from Telegram after updating: it registers `/history` in
the menu and creates the weekly backup trigger if missing. No migration
needed — no schema changed.

## The reports stage (v59): statement, month review, search modes, features

**`/statement <name>`** — one person's full account: the last 15 debt/hold movements
with them, the current balance per currency on each side, and the age of the oldest
unreturned portion (the earliest movement from which today's balance still nets out).
Family words unify automatically (`/statement ماما` = Mother). Every movement in the
list is reply-editable like any other. v70: hold movements finally ride too, with
their own «🤝 أمانات معاك ليها» balance line — the empty-state string always said
«مفيش أي حركة ديون أو أمانات» but the filter only knew debts (the 14/12 incident:
`/statement تيتة` said «مفيش» while she had 5,000 EGP of open holds).

**`/report`** — this month vs last month: totals with the percentage change, category
by category (`this month ← last` with the delta), the top 5 single expenses of the
month, and your burn rate (month spend ÷ days elapsed).

**`/search`** got two new modes: a number searches by exact amount
(`/search 300`), and `d/m` or `d/m/yyyy` searches by day (`/search 30/11`). Words
still search notes, categories and original messages. v70: totals are honest by
kind — a single kind keeps one total, and mixed kinds get one line per kind with
the kind's own label (an income can never be summed with a hold again; the 14/12
incident's one mixed 7,720 total — three holds + a settled debt + income +
transport — read as «she has 7»). More than 10 rows show «+n older».

**Feature flags (`/features`)** — the owner's remote control. The list shows every
optional feature with its state; `/features anomaly_alert off` toggles. Since
v68 the switch understands the board's own language: a command name
(`/features invest off`), an Arabic label (`/features كريديت off`), or the
internal key (`/features investments off`) all land on the same switch. Core features
(parsing, saving, dedup, edit/cancel, undo, polling, backups, doctor, selftest) are
welded on and cannot be turned off. Upcoming features (investments, installments,
credit card) sit on the switchboard marked «لسه ما اتبنى» and refuse toggling until
they exist. `/whatif` (v62), `/zakat` (v62) and `/preauth` (v63) are on the
switchboard and on by default.
The nightly digest carries an anomaly line (today's spending at 3× or more of your
two-week average) when `anomaly_alert` is on.

**The Live column (v59)** — after updating, run `/dashboard` once: a `Live` formula
column lands on the Transactions tab and every dashboard formula (monthly trend,
categories, debt book, cycle health, FX) starts counting only live rows, exactly
like the bot's own reads. Cancelled originals no longer inflate the sheet numbers.

## The hybrid budget (v60)

`/budget` is the owner's own system, four classic methods welded into one
report:

- **Zero-Based Budgeting**: every pound of the cycle's income gets a job the
  moment it is counted. The report starts from «الدخل: 25,500ج · كل جنيه له
  وظيفة».
- **Pay Yourself First**: the protected block is allocated before living —
  emergency 20%, short-term goals 10%, wealth building 10%, debt repayment 20%
  (60% total). Only then comes living: needs & obligations 35% and luxury 5%
  (40%). The protected block leads the report because that IS the method.
- **Envelope budgeting**: six independent envelopes, each with its allocation,
  its actual movement and its consumption percentage. A spending envelope that
  crosses 80% gets ⚠️ and one that crosses 100% gets 🚨. The debt envelope is
  different on purpose: repaying MORE than allocated is acceleration, not a
  breach — it earns 💪. The three savings envelopes share one honest measure:
  «اتحجز فعلياً من المخصصات» is the net of your `/aside` and `/unaside` in the
  window (an earmark released by `/spend` never double-counts: the expense
  lands in its category envelope, the release walks the savings back).
- **Debt Avalanche**: give each debt its monthly cost with
  `/budget rate فلان 10` (a percentage per month; `off` clears it) and the
  report ranks your EGP debts costliest-first, with «ابدأ بيه» on the target.
  `/debts` carries a pointer to the order once any cost is set.

The window is the active salary cycle; with no cycle it falls back to the
calendar month. The last line is the reality check: «فاضل معاك في العداد
فعلاً» — the cash-honest counter, the same number `/runway` shows.

The ratios are yours, not the bot's: `/budget 35 5 20 20 10 10` (in the
owner's table order: needs, luxury, debt, emergency, goals, wealth; zeros
allowed, sum must be 100) and `/budget reset` returns the default table.
The whole feature sits behind the `hybrid_budget` flag (`/features`), and the
nightly digest gains one compact state line. Per-category caps in the Budgets
tab keep working on every save and still appear under the hybrid report.

## The monthly close (v61)

`/close` seals the month's official numbers into a new **Snapshots** tab:
income, spending, debt cash, the net (the cash-honest formula, the same one
`/runway` uses), the saving rate, the live-row count and the top categories.

- `/close` — seals the current month. `/close 2026-11` seals a named month.
- `/close list` — every sealed month with its latest seal.

The close is **append-only**: re-closing a month is never blocked (late
logging is life) — a new seal row is written and the reply diffs every figure
that moved since the previous seal (old → new with the delta), so a month
edited after closing can never lie quietly. Old seals stay in the tab exactly
as they were, like the void ledger. A month with no recorded movement refuses
to close (there is nothing to seal), and the whole feature sits behind the
`monthly_close` flag (`/features`).

## The simulation and the zakat calculator (v62)

**`/whatif`** — hypothetical numbers, nothing is written. Every reply opens
with the current reality line (remainder, allowance, burn, days left).

- `/whatif -2000` or `/whatif +5000` — a cash shock: the new remainder, the
  new daily allowance, how many days the money lasts at the current burn, and
  the projected end-of-cycle position.
- `/whatif salary 30000` — next cycle at a different salary: the adaptive
  plan (`/plan auto`'s engine) and the six hybrid envelopes at your ratios,
  plus months-to-clear for the debts.
- `/whatif day 300` — if the daily allowance became 300: how many days the
  money actually lasts.
- `/whatif اشتريت مساحة تخزين وماوس ب 5000ج` (v65) — say it in plain
  Egyptian: the same brains that record a message simulate it instead. The
  local parser answers first (zero tokens); if the sentence is too free it
  goes to the one AI call — but everything runs dry, the sheet never moves.
  The reply lists the rows the bot understood first (so you see exactly what
  is being simulated), then the same cash-shock card with the net effect.
  The math is the cash-honest counter's own per-kind bookkeeping (`rowsCashDelta`):
  a purchase from an earmark releases the reservation first (dry `linkEarmarks`),
  borrowed money and loan-funded purchases stay outside the counter by design
  (the card says zero, not a fake shock), and other currencies stay outside
  the EGP counter with an explicit note. Texts with no digit never reach the
  AI (an extraction needs an amount) — the usage board answers instead.

## The installments and monthly commitments (v66)

**`/install`** — the monthly obligations board and its writers. The schedule
lives in its own append-only `Installments` tab (a `Date | Action | Name |
Monthly | Months | Due Day | Note | Message ID` event log: an add, a close,
and a re-add that replaces — the fold takes the latest add per name, the
history stays forever like the snapshots and the void ledger). The PAYMENTS
themselves stay plain expenses the counter already burns; the board only
joins them by name at display time.

- `/install لابتوب 1500 8` — a finite commitment: 1,500 EGP monthly × 8
  (12,000 total). The reply names the first due date; bought today, the first
  payment is next month (the honest Egyptian reading of a fresh installment).
- `/install انترنت 550` — an open-ended commitment: every month until you
  close it, no end count.
- `/install موبايل 1000 6 5` — the last number is the due day each month
  (1-28, clamped so the date exists in every month).
- `/install` alone — the board: every open commitment with the monthly
  amount, how many installments are left and the remaining total, the next
  due date with its countdown (a bell when it is due within
  `INSTALLMENTS.DUE_SOON_DAYS` = 5 days), and the ✅/⏳ paid-this-month
  mark (matched from this month's EGP expense texts: «دفعت قسط اللابتوب»
  marks the laptop as paid). The two totals close the board: the monthly
  burden and the remaining on the finite ones. A finite commitment whose
  months all passed asks for its close instead of counting forever.
- `/uninstall لابتوب` — closed (paid off or cancelled): it leaves the
  monthly total; the reply says what it was and what was still remaining at
  close time. An unknown name is refused politely with the open list.
- A second `/install` with the same name replaces the schedule (a new event
  row on top of the old one — edits need no reply engine, and the audit trail
  keeps both).
- The nightly digest gains one line: the monthly total, the count, and the
  nearest due with its countdown (`digestInstall`).
- Deliberate scope: the schedule never touches the cash counter, the debt
  book or zakat — a commitment is a calendar, not money that moved. The flag
  is `installments` on `/features`; the tab self-creates on first use.

**`/zakat`** — zakat al-mal on the sheet's own numbers plus your inputs:

- `/zakat سعر 4200` sets the gold gram price (the one input without a
  default), `/zakat دهب 50` the grams, `/zakat أصول 12000` other zakatable
  assets, `/zakat كاش 8000` overrides the sheet's cash estimate.
- The base: cash (the cash-honest counter with earmarks back in — they are
  your money; holds never count) + gold value + other assets + what people
  owe you − what you owe. Nisab = 85 g × price; the due is 2.5% once the base
  reaches it. The reply is an accounting estimate, not a fatwa — it notes the
  hawl condition.
- `/zakat reset` clears the inputs. Everything sits behind the `zakat` flag.

## The pre-authorization family (v63)

**`/preauth فندق 5000`** — a merchant's hold on your card (the hotel
deposit, the gas-station pre-charge, the online order waiting to ship).
The hold reserves your money: the available cash and the daily allowance
drop the moment you record it, but nothing is *spent* yet — the cash-honest
philosophy extended to holds. `/preauth` alone is the board: every open hold,
its age (`محجوز من …`) and the total held on the counter.

- `/capture فندق 4320` — the real bill arrived: the hold is released in full
  and a real expense of 4,320 is recorded in its category (فندق → سكن/Home,
  from the purpose dictionary) with the «من حجز مسبق» badge. The difference
  returns to your available cash by itself — hold 5,000, bill 4,320, and
  680 comes back. No amount (`/capture فندق`) = the whole hold is the bill.
  A bill above the hold warns you the extra went on the counter directly.
- `/release فندق` — the hold is cancelled (expired, refused, mistaken):
  everything returns, nothing was spent. `/release فندق 1000` releases part
  of it: 1,000 back, 4,000 still held.

The zakat calculator counts an open hold back inside your cash (the merchant
owes you the service or the money — like earmarks, it is still yours).
`/undo`, «امسح» and the reply-edit engine work on hold groups like any other
group, and everything sits behind the `preauth` flag on `/features`.

## The review (v64)

**`/audit`** — the review of suspicious entries, pure statistics with zero AI.
The bot lines up what looks wrong in your ledger, one card at a time, and you
fix it by replying to the card. Four rules:

- 🗂️ **«غيره» needing review** — any expense or income categorized «Other»:
  the extraction was not sure about it, and it deserves a look.
- 📈 **Abnormal amounts** — an expense at 3× (or more) its category's median
  over the last 120 days, with a gap of at least 500 EGP, so steady small
  categories (a 40 EGP bus ride) never fire. The card shows the median it was
  compared against.
- 📅 **Distant dates** — a future date (always wrong), a lone stray dated more
  than 30 days before everything else in the ledger (a date from before the
  ledger began), or a non-off row older than a year (a 2025-vs-2026 typo).
  Old-money rows (`loan_out_off`) are exempt: they are old by design.
- 🔁 **Duplicates** — the same kind + category + amount + normalized text
  (v68: the same signature) recorded from another message within 2 days.
  The rule now tells a habit from a mistake: a settled routine (the same
  signature seen the day before) never asks — only the FIRST repeat of a
  brand-new pattern ever asks — and a resend minutes apart on the same day
  (the classic double-send) always fires, habit or not. Two identical rows
  inside ONE message (2× coffee) are a deliberate split and never fire.

The board arrives first with the counts by reason — the title counts the
flagged rows and names the cards separately (v68: the counts are honest
units now) — then one card per suspicious group (first 8; the board says
how many more cards are waiting). Each card shows the reason, the group's
rows with ⚠️ marks, and the fix hint:

- **Reply to the card with the correction** — `اكل 50` or any free text —
  and the whole group is replaced by the corrected rows with the same engine
  as a reply to the original message. The card is linked to the group's
  original message id (a registry in Script Properties keeps the newest 100
  card links).
- **Reply with «امسح»** — the group is cancelled, the money returns to every
  account, the original stays in the sheet with a void row.
- **Reply with «عادي»** (v68) — “it is fine, keep it”: the group is retired
  from every future review, for any reason, so a false card never comes
  back. Change your mind later? reply with the fix (the blessing clears
  itself when the data changes), or «امسح» (it clears with the void).
- **Reply with a recording command** — `/hold اسم 500`, `/spend غرض 300` —
  and the group is replaced by the new movement (the v49.1 behavior, now on
  cards too).
- Rows older than reply-editing (no message reference) are still listed, with
  a note to fix them in the sheet directly.

A clean ledger gets «الدفتر نضيف» — nothing suspicious in N entries. The
thresholds live in the `AUDIT` block of the config and every one is editable
from Script Properties (`AUDIT_SPIKE_X`, `AUDIT_DUP_DAYS`, …) with zero code
changes. Everything sits behind the `audit` flag on `/features`.

## The credit card and cashback (v67)

Buying on the credit card is not spending yet — it is money you owe the
bank. The bot treats it exactly like a merchant's hold: the available cash
drops the moment you buy (so you cannot spend the same money twice), the
burn rate stays honest, and the real expense is recorded only when the
statement settles.

- «`/card موبايل 3500`» — bought on the credit card. The available cash
  drops by 3,500 now; the bill is coming.
- «`/card`» — the open-bill board: every unsettled purchase with its age, the
  total the next statement will debit, and the cashback earned this cycle.
- «`/cardpay`» — the statement settled: every open purchase is released and
  becomes a real expense **in its own category** (موبايل lands in Personal
  through the purpose dictionary), oldest first. Nothing is ever counted
  twice: the reservation was already off your available cash.
- «`/cardpay 5000`» — a partial payment: whole purchases settle oldest-first,
  the rest stay open for the next bill.
- «`/cashback 250`» — the program's money back: real cash in, never income
  (it never opens a runway and never inflates your salary received).

Zakat: the open bill appears as a card-due line (the reservation already
took it out of the zakat cash — no double deduction). Free text knows the
rules too: say «شريته بالكريديت» and the AI records a card row (run
`migrateToV67` once after updating). Reply to an old `/card` message with a
new one to replace it. The whole family sits behind the `credit_card` flag
on `/features`.

## The investments (v67)

Money moved into an asset you still own — gold, a fund, a certificate. It
leaves the available cash like lending money to a friend (never counted as
consumption, so your burn rate stays honest) and comes back when you sell.

- «`/invest ذهب 5000`» — money into the asset.
- «`/sell ذهب 3000`» — sold part of it: the cash returns to the available.
- «`/value ذهب 8000`» — record its current market value (an append-only
  log; the latest value per asset wins).
- «`/invest`» — the board: every asset at cost, the latest value when
  recorded, the honest profit/loss with its percentage, and a closed
  position with its realized result.

Asset names normalize like people names («الدهب» and «دهب» are one asset)
but stay literal by design — a genuinely different spelling is a different
asset. Zakat keeps its manual inputs (`/zakat سعر` and `/zakat أصول`) —
recording a value in both the board and the zakat inputs would count it
twice, so the board's hint points at the zakat inputs instead. The family
sits behind the `investments` flag on `/features`.

## The yearly archive (v67)

The Transactions tab grows forever and every report reads it whole. When the
daily summary's read crosses the 10-second alarm, `/doctor` says so — and
`/archive` is the prescribed fix:

- «`/archive`» — move everything before January 1 of this year into the
  append-only **Archive tab**: the rows only change address, nothing is ever
  deleted, the daily snapshot still copies the whole file, and the Drive
  jsonl keeps both tabs so the audit reference stays complete.
- «`/archive 2026-06-01`» — an explicit cutoff.
- «`/archive status`» — the dry preview: how many rows would move, how many
  stay, the empty ghost rows, and the current measured read time.

Safety rails: the cutoff is never newer than 30 days, never inside the
active cycle, and a full copy of the whole file is taken before the first
move. The command also trims the ghost rows (stray formatting that inflates
every read) and re-measures the digest's own read path, so the doctor's red
perf line heals with a real number. Archived rows stay out of the live
reports by design (the sheet's Archive tab and the Drive backup keep them);
reply-editing a pre-archive message is no longer possible — reply-fix the
last 30 days and archive after that.

## Commands reference

**Money views**

| Command | What it does |
| --- | --- |
| `/today` | today's spending + income |
| `/week` | last 7 days |
| `/month` | this month |
| `/stats` | statistics and 3-month comparison |
| `/top` | highest spending items this month |
| `/budget` | 🧮 the hybrid budget: every pound of the cycle's income allocated across the six envelopes, actual spending vs allocation, the avalanche order, and the reality line (v60) |
| `/last` | last 5 transactions |
| `/search كلمة\|300\|30/11` | search by word, exact amount, or day (totals by kind, v70) |
| `/statement اسم` | 📄 one person's full account: debts AND holds (v70) with the oldest unreturned portion's age |
| `/report` | 📊 this month vs last month, top 5 items, burn rate |
| `/close` | 🕯️ seal the month's official numbers into Snapshots; re-close diffs old → new, never blocks (v61) |
| `/whatif +2000\|salary 30000\|day 300\|بالكلام` | 🧪 the simulation: a cash shock, a hypothetical salary, a chosen daily allowance, or a plain Egyptian sentence simulated dry (v62/v65) |
| `/zakat سعر 4200` | 🕌 the zakat calculator: cash + gold + assets + receivables − payables, nisab 85 g, 2.5% (v62) |
| `/preauth فندق 5000` | 🅿️ a merchant's hold: the amount leaves the available cash now, spent only at capture; `/preauth` alone = the board (v63) |
| `/card موبايل 3500` | 💳 a credit purchase: reserves the available cash now, the bill settles it later; `/card` alone = the open-bill board (v67) |
| `/cardpay [5000]` | 🧾 settle the statement: each purchase becomes a real expense in its category, oldest first; a partial amount leaves the rest open (v67) |
| `/cashback 250` | 💵 the card program's money back: cash in, never income (v67) |
| `/invest ذهب 5000` | 💰 money into an asset (gold, a fund, a certificate): out of the available, never counted as burn; `/invest` alone = the cost/value/P-L board (v67) |
| `/sell ذهب 3000` | 💰 sold part of an asset: the cash returns to the available (v67) |
| `/value ذهب 8000` | 📈 record the asset's current market value; the latest per asset wins the fold (v67) |
| `/archive [2026-06-01\|status]` | 🗄️ the yearly archive: sealed years move verbatim to the Archive tab, ghost rows trim, the read is re-measured (v67) |
| `/capture فندق 4320` | 💳 settle the real bill: the hold is released, the expense is recorded, the difference returns (v63) |
| `/release فندق` | ↩️ cancel the hold: everything returns, nothing was spent; with an amount = a partial release (v63) |
| `/audit` | 🔍 the review: lines up the suspicious entries («Other» needing review, abnormal amounts, distant dates, duplicates) and sends one card per group · reply to a card to fix it or cancel it (v64) |
| `/category مواصلات` | all transactions of one category |
| `/dashboard` | rebuilds and links the charts sheet |
| `/export` | CSV of every live movement (cancelled ones stay in the sheet and the Drive backup) |

**Runway, debts, holds and plan**

| Command | What it does |
| --- | --- |
| `/runway [start] [end]` | full report (with reserved money + spending plan), or set the counter |
| `/debts` | the debt book, each currency on its own line — and a talking board (v69): reply on the card in plain Egyptian («سددت فلان ٥٠٠», «فلان ملهوش حاجة عندي», «امسح فلان») and the book updates |
| `/holds [اسم]` | 🤝 holds & earmarks book · with a name: that person's hold ledger — every أمانة with its date and reason, and the card is a talking board (v70) |
| `/hold اسم 500` | someone left money with you (not a loan, not income) |
| `/unhold اسم 200` | you handed held money back |
| `/aside غرض 1000` | earmark your own money for a purpose |
| `/unaside غرض 300` | release an earmark back to spendable |
| `/spend غرض 3000 [date]` | 💰 spend from an earmark envelope (released once, never double-counted) |
| `/envelopes` | 💰 every envelope: set aside / spent / remaining |
| `/plan [55 5 10 15 15]` | view the spending plan, change the percentages (`reset` for default), or `/plan auto` / `/plan auto 15920` for the adaptive plan |
| `/budget 35 5 20 20 10 10` | 🧮 the six hybrid ratios in the table order (zeros allowed, sum 100) · `/budget reset` for the default table |
| `/budget rate فلان 10` | ⚔️ a debt's monthly cost % for the avalanche (`/budget rate فلان off` clears it) |
| `/salary 8400 [date]` | 💼 record salary (varies each cycle), rotate the cycle |
| `/cycle` | 🔁 the current salary-cycle report (pay date to pay date) |
| `/import` + lines | 📥 bulk import: one movement per line with its date, or send a CSV file |
| `/history` + paste | 📜 paste an old WhatsApp log as-is (or send the paste with no command, v52.1): metadata stripped with or without a year, date headers («٣٠/١١») and «امبارح» resolved, salary remainder tops up the live cycle, duplicates skipped |
| `/hold اسم 3000 2026-11-27` | 🤝 record a hold with an explicit date (the form to use for a movement a paste lost) |

**Editing**

| Command | What it does |
| --- | --- |
| reply + correction text | edit that transaction |
| reply + «امسح» | cancel it: original stays in the sheet + a void row is written, money returns |
| `/undo` | cancel the most recent live group (same cancellation ledger) |

**Ops and health**

| Command | What it does |
| --- | --- |
| `/status` | 📊 the position card (v69): cycle available + allowance, the reserved breakdown (holds/earmarks/preauths/card), both debt sides, the open card bill, investments at cost and value, the monthly commitments — totals only, names live in `/debts` · flag-gated (`status_board`) |
| `/system` | ⚙️ the system report: version, model, counts (the old /status, moved in v69) |
| `/debug` | deep diagnostic dump |
| `/doctor` | 🩺 full self-check: heals triggers, menu, prompts; runs the security audit (secrets in Script Properties, no token shape in the Log tab, Sheet not shared publicly, doPost disabled or protected) and the regression samples; prints the measured sheet-read time (v53) |
| `/selftest` | 🧪 the 37 regression samples on their own: date resolving, local brain, salary top-up, paste routing, model rules, truncation salvage, the history prompt, the archive/card/invest engines, the tolerant debt parser, the board talk, the links registry, the position card · dry-run, zero tokens, nothing written (v53) |
| `/install لابتوب 1500 8` | 📅 the installments board: finite or open-ended monthly commitments, the next due countdown, the paid-this-month mark, the totals (v66) |
| `/uninstall لابتوب` | ✅ close a commitment: paid off or cancelled, it leaves the monthly total (v66) |
| `/features` | 🎛️ list and toggle optional features (`/features anomaly_alert off`); core features stay on |
| `/ping` | is the bot alive |
| `/backup` | force a Drive sync + a full snapshot of every tab now |

**Config**

| Command | What it does |
| --- | --- |
| `/lang ar` or `/lang en` | interface language |
| `/hints` | 🧠 the personal dictionary learned from your corrections (`/hints reset` clears category rules) |
| `/getprompt`, `/setprompt` | view / replace the AI extraction prompt live |
| `/start`, `/help` | onboarding and the manual |

## The daily digest

Every night at 23:30 you get a summary before bed: income, spending, whether
you're on pace for the runway, tomorrow's allowance, (v60) one compact
budget line, (v66) your monthly commitments with the nearest due, and (v67)
the open card bill when one exists. If AI servers were busy,
the queue message is honest about it and confirms on success (up to 12h later).
If reading the sheet ever takes longer than a second and a half, a small
«⏱» line reports the measured time (v53): growth is a number before it becomes
a problem; `/doctor` shows the exact figure, and `/archive` is the fix when
the doctor's alarm fires.

## Good habits

- Send events as they happen; the runway line is only as honest as the inputs.
- Fix mistakes by replying, never by deleting rows in the Sheet by hand (the
  bot can't know, though totals recompute anyway).
- When Gemini is slammed you'll see «⏳ سيرفرات الذكاء الاصطناعي عليها ضغط
  دلوقتي...». Do nothing. It will confirm when it lands.
- `/doctor` first when anything feels off; it fixes most things by itself.
- `/export` before any big experiment. The Drive backup runs daily at 4am
  (full snapshot, last 30 kept), and every Saturday at 5am a weekly deep
  snapshot lands in its own archive (last 12 weeks kept) — see
  [SETUP.md](SETUP.md#weekly-backups-the-deep-copy).
