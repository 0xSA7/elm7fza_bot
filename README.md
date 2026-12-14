# elm7fza (المحفظة)
### · an Egyptian-Arabic Telegram money bot

> A personal finance bot you talk to in Egyptian Arabic. It lives in your Telegram
> chat, thinks with Gemini, keeps its books in Google Sheets, and runs for $0/month
> on Google Apps Script.

**Bot:** @elm7fza_bot · **Stack:** Google Apps Script + Google Sheets + Gemini + Telegram Bot API + GitHub Actions · **Tests:** 551, all green · **Released versions:** 71 · **License:** MIT

**بالمصري، لو مش حابب تقرا الإنجليزي:** ده بوت محاسبة شخصية بتكلمه بالعامية
المصرية زي ما بتتكلم مع صاحبك: «صرفت ٣٥ مواصلات»، «استلفت ٥٠٠ من أمي»،
ولزقة الواتساب القديمة تبعتها زي ما هي من غير أي أمر وهو بيعرف إنها هستوري
ويسجّلها بتواريخها الحقيقية. هو بيفهم، بيسجل في شيت جوجل، بيحسبلك باقي
فلوسك لحد آخر الشهر، بيفتكر مين عليك ومين لك، وبيتعلم من تصحيحاتك. ولو
الموديل قطع الرد في نصه، الحركات الكاملة بتتنقذ بدل ما الرسالة تضيع.
وفيه `/selftest` بيجرّب رسايلك الحقيقية جاف (من غير كتابة ولا AI)،
و`/doctor` بيفحص الأمان كمان: التوكنات، اللوق، مشاركة الشيت، والويب اب.
كل حاجة مفتوحة المصدر هنا، وبتشتغل ببلاش ضمن حصص جوجل الشخصية.

This repo is fully documented: what the system is, how to use it, how every
piece works, and how to build your own from zero.

## Why it exists

- Expense apps want forms and categories. My brain at the kiosk speaks Egyptian
  Arabic: «صرفت ٣٥ مواصلات». Typing that into a chat window is the lowest-friction
  accounting that exists.
- A finance bot must never lie, never lose a message, and never double-count.
  Everything in this repo is in service of those three promises.
- Money data should live somewhere I can actually open and audit: a plain
  Google Sheet, one row per transaction, no vendor lock-in.

## Feature highlights

| Area | What you get |
| --- | --- |
| Input | Quick text («50 مواصلات»), free-form narrative, voice notes, receipt photos |
| Local brain | Common phrases and simple expenses parse instantly with zero AI calls |
| AI parsing | Gemini turns messy Egyptian Arabic into structured transactions; it may only pick categories from a closed list, never invent one. A reply cut by the token budget is salvaged (whole transactions recovered, wide-budget retry, then fallback) instead of dying as «مش متأكد قصدك» (v52.1) |
| History import | Send an old WhatsApp log as-is, with or without `/history` (a paste is recognised on its own, v52.1): metadata `[12/1, 11:05 AM] SA7:` is stripped with or without a year, date headers («٣٠/١١») carry to the lines below, «امبارح» resolves from the message's own send date, and «نزلي باقي مرتبي 12750» tops up the current salary cycle without reopening it. Already-recorded movements are skipped, so re-pasting never double-counts; the paste is reserved in the retry queue before its AI call |
| Bulk import | `/import`: one dated line per movement (local-first, one AI call for the batch), CSV files, or forwarded old messages (original dates kept) |
| Correction | Reply to any old message to edit it, or say «امسح» to cancel it: the original stays in the sheet with a void row next to it, and the money returns in every total. v69: replying to **the bot's own cards** (the ✅ save, the ♻️ edit, the ❌ cancellation) reaches the same engine — the card in front of you is the reply target, no scrolling for your old message |
| The talking board | `/debts` (v69): the debt book card understands plain Egyptian — reply on it with «سددت عبدالرحمن ٥٠٠», «جمعت منه ٣٠٠», «عبدالرحمن ملهوش حاجة عندي» (settles the whole account), «سابها عندي أمانة» (what he owes you becomes a hold with you) or «امسح عبدالرحمن» (it was all a mistake). Every reply is a real write or ONE precise question (unknown name, both sides, amount above balance, wrong currency) — a lip-service «تمام» with nothing recorded is now impossible. The 12/12 incident's fix, with tolerant debt parsing («/repaid عبدالرحمن ٥٠٠ج», amount anywhere, ج/جنيه/EGP/LE units) and unique-containment name resolution («عبد» = «عبدالرحمن» when he is the only one). `/holds` (v70) is the same idea for holds: the board card shows each person's open-أمانات count, and a reply hands a hold back («سلمتها ٥٠٠», «سلمتها» for the whole balance, «نصها» = half), records a fresh one («سابت عندي كمان ٣٠٠») or voids it («امسح تيتة»), never touching debt rows |
| The hold ledger | `/holds <name>` (v70, the 14/12 incident: «امتى خدت كل امانة وكل امانة كانت عمال اي؟» got «البيانات المسجلة مش موضحة» while every hold row in the sheet HAS its date and reason): one person's full ledger — every hold_in/hold_out with its date and reason, the live balance per currency, the open count with FIFO aging (a return closes the oldest أمانة first). The AI sees the same ledger rows in its context (holdquestions rule), `/statement <name>` finally includes hold movements with their own balance line, and `/search` totals by KIND (one kind → one total; several kinds → one line per kind, never a cross-kind sum — the incident's 7,720 mixed total is impossible now). v71: a hold return only closes an OPEN hold — the recipient's name finds the true owner through the hold's reason (guardHoldReturns on every door: saves, boards, imports and the edit engine; a unique owner reroutes with the story note, everything else asks ONE precise question and writes nothing), a reasoned return consumes the matching holds first, and «جمعية هي نفس جمعية معايا» becomes a saved link that folds the ledger into one line carrying every date |
| Salary cycle | `/salary 8400` opens a cycle from the pay date; the runway is salary-anchored, reopens itself on income and is cash-honest (debt repayments, lending and collections move it; borrowed money stays outside); `/cycle` reports on the cycle (not the misleading calendar month) with health metrics: burn vs allowance, remaining, projected cycle end, debt service (DTI) |
| Adaptive plan | `/plan auto`: a plan that learns from your last three closed cycles — basics, health and treats from real averages + reserve, 25% debt payoff with a floor, 5% savings; every number editable from Script Properties |
| Hybrid budget | `/budget` (v60): the owner's four-method system — Zero-Based (every pound of the cycle's income gets a job), Pay Yourself First (60% protected before living: emergency 20% + goals 10% + wealth 10% + debt 20%; living gets 40%: needs 35% + luxury 5%), six independent envelopes with an 80% warning line (overpaying debt earns 💪, never 🚨), and a Debt Avalanche (set each debt's monthly cost with `/budget rate`, extra payments attack the costliest first). Ratios editable with `/budget 35 5 20 20 10 10`; the reality line shows what the counter actually holds |
| Funding sources | Every expense knows where its money came from: your counter, an earmark envelope (`/spend`), or borrowed money (never touches the salary counter); late logging triggers an immediate honest warning |
| Debt book | What I owe, what I'm owed, repayments that actually reduce balances, every currency on its own line (EGP + USD never mixed) |
| Holds & earmarks | «حد ساب عندي فلوس» or «خصصت للموبايل»: money in your pocket the daily allowance never touches (`/hold`, `/aside`, `/envelopes`) |
| Learning | Correct a category once and the rule is learned, saved, and applied locally at zero tokens from then on (`/hints`) |
| Reports | today, month, 3-month stats, budgets, dashboard with charts (monthly trend, categories, debt book per currency, cycle health, foreign currencies with FX estimate), `/report` month-over-month with top items and burn rate, `/statement` per-person account with aging of the oldest unreturned money, `/search` by word, amount or date |
| Monthly close | `/close` (v61): seals the month's official numbers (income, spending, debt cash, net, saving rate) into the Snapshots tab; re-closing is never blocked — a new seal is appended and the reply diffs every changed figure old → new; `/close list` shows every sealed month. The audit trail is append-only, like the void ledger |
| Simulation | `/whatif` (v62): hypothetical numbers, nothing written — `+2000`/`-500` (a cash shock: new remainder, allowance, days to zero, projected cycle end), `salary 30000` (the adaptive plan + the six envelopes at a hypothetical salary), `day 300` (how long the money lasts at a chosen daily rate), and since v65 free text in plain Egyptian («/whatif اشتريت مساحة تخزين وماوس ب 5000ج»): the same local-then-AI brains that record a message simulate it dry — the heard rows are listed first, the net rides into the cash-shock card (earmark linking dry too), loans stay outside the counter by design, foreign currencies get a note, and nothing touches the sheet |
| Zakat | `/zakat` (v62): zakat al-mal on the sheet's numbers — cash (the cash-honest counter with earmarks back in) + gold (grams × your gram price) + other assets + what people owe you − what you owe; nisab = 85 g × price, due = 2.5% above it; inputs live in Script Properties, `/zakat reset` clears them |
| PreAuth | `/preauth فندق 5000` (v63): a merchant's hold on your card — the available cash drops the moment the hold lands, nothing is spent yet; `/capture فندق 4320` settles the real bill (the hold is released in full, the expense lands in its category, the difference returns by itself), `/release فندق` cancels the hold entirely (or partially with an amount); `/preauth` alone is the board of open holds with their ages and the reserved total; the zakat base puts an open hold back inside your cash |
| Audit | `/audit` (v64): the review of suspicious entries, pure statistics zero AI — «Other» categories needing review, amounts far above their category's median, distant dates (future / a lone stray older than the ledger / a year typo) and honest duplicates (v68: the signature carries the normalized text, a settled routine never asks — only the first repeat of a brand-new pattern — while a minutes-apart same-day resend always fires); each suspicious group arrives as its own card, and a reply to the card fixes it with the same reply-edit engine, «امسح» cancels it, or «عادي» (v68) retires it from every future review; flag-gated (`audit`) |
| Installments | `/install لابتوب 1500 8` (v66): the monthly obligations board — the schedule lives in its own append-only Installments tab (add/close events, the fold takes the latest add per name), payments stay plain expenses and the board matches them by name for the paid-this-month mark; finite or open-ended commitments (`/install انترنت 550`), a due day each month, the nearest due countdown with a bell, the monthly total and the remaining total, the finished ones ask for `/uninstall`; the nightly digest gains one commitments line; flag-gated (`installments`) |
| Credit card | `/card موبايل 3500` (v67): a credit purchase reserves your available cash immediately (the preauth pocket — the bill is coming), nothing is spent yet; `/cardpay` settles the statement — each purchase releases its reservation and lands as a real expense in its category, oldest first, each whole, partial payments leave the rest open; `/cashback 250` is money in that is never income; `/card` alone is the open-bill board and the digest carries an open-bill line; flag-gated (`credit_card`) |
| Investments | `/invest ذهب 5000` (v67): money into an asset you still own — leaves the available cash like lending, never counted as burn; `/sell ذهب 3000` brings it back; `/value ذهب 8000` records the market value (an append-only Investments tab, latest per asset wins) and `/invest` shows every asset at cost, value and honest P/L, closed positions with their realized result; flag-gated (`investments`) |
| The archive | `/archive` (v67): the doctor's 10s-read alarm's prescribed fix — sealed years move verbatim from the live Transactions tab to an append-only Archive tab (nothing is ever deleted, the jsonl backup reads both tabs), ghost rows that inflate every read get trimmed, the read is re-measured honestly so the doctor's perf line heals; cutoffs never newer than 30 days and never inside the live cycle; `/archive status` is the dry preview |
| Reliability | Global poll lock, ack-before-process, write-ahead retry queue (12h), dedup by update id |
| Backups | Every change syncs a compressed JSONL to Drive; a full copy of the whole spreadsheet (all tabs) lands daily (last 30 kept) **and weekly** (last 12 weeks kept, `weeklyBackup` trigger); `/export` gives you CSV anytime |
| Ops | `/doctor` self-heals triggers and menus, runs a security audit (secrets, logs, Drive sharing, web app) and the regression samples, and prints the measured sheet-read time; `/selftest` runs the 44 samples on its own (dry-run, zero tokens); `/features` toggles optional features on and off (core features are welded on; upcoming ones sit on the switchboard until they exist); `/status` is the position card (v69: available, reserved, both debt sides, card bill, investments, commitments; v70: the holds line points at `/holds <name>`) and `/system` is the system report · `/debug` |
| Deploy | One command: tests, version bump, commit, push, CI ships to Google and reports on Telegram |
| Watcher | GitHub webhook + one-shot check: if Actions never ran or failed after green tests, GAS deploys the code itself (snapshot first); daily heartbeat alerts once per undeployed commit |

## Documentation index

| File | Contents |
| --- | --- |
| [docs/SETUP.md](docs/SETUP.md) | Build your own instance from zero: Telegram, Gemini, Sheet, clasp, CI, triggers (incl. the weekly backup) |
| [docs/USAGE.md](docs/USAGE.md) | The full user manual with Egyptian Arabic examples for every command, including the WhatsApp-history import |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Every file, the message lifecycle, idempotency design, data model, runway math, the history date resolver |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | deploy.sh gates, the GitHub Actions pipeline, secrets, rollback, the backup-and-restore runbook (two scenarios, the drill) |
| [docs/TESTING.md](docs/TESTING.md) | The vm-based test harness, the 420 tests, how to add your own, how to add a /selftest sample |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | The full engineering record, version by version |
| [docs/SECURITY.md](docs/SECURITY.md) | Threat model, what is secret and where it lives, going-public checklist |

## Repository map

```
elm7fza_bot/
├── src/                       the bot: 25 modules + manifest, exactly what lands on Google
│   ├── App.js                 entry points: pollUpdates, doPost, setup, doctor, dailySync, weeklyBackup
│   ├── GitHubWatcher.js       deploy safety net: webhook, one-shot check, fallback deploy, heartbeat
│   ├── Migrations.js          one-time data migrations, run manually from the editor
│   ├── AppContext.js          composition root: lazy singletons, secrets()
│   ├── Router.js              message gateway + reply-to-edit/cancel engine
│   ├── Commands.js            the 44 Telegram commands, /import + /history parsers, paste detection, debt/hold entry
│   ├── FinanceService.js      reports, runway math, cycle health, debt book, budget warnings
│   ├── PlanService.js         the adaptive spending plan (v50): history averages, debt payoff, metrics
│   ├── IntentRouter.js        the local brain: quick parse, zero AI calls
│   ├── IntelligenceService.js Gemini prompt building, extraction, corrections, IMPORT/HISTORY modes
│   ├── GeminiClient.js        Gemini API wrapper: fallback models + truncation guard (v52.1)
│   ├── TelegramClient.js      Bot API wrapper
│   ├── PollingEngine.js       locked poll loop, offset ack, error triage
│   ├── RetryQueue.js          write-ahead retry sheet (12h, 60s interval)
│   ├── Repositories.js        sheet access layer for all 9 tabs
│   ├── BackupService.js       Drive backups: jsonl sync, daily snapshots, weekly deep snapshots
│   ├── DashboardService.js    builds the Dashboard sheet with charts (5 blocks)
│   ├── Core.js                kernel: errors, date/text utils, dedup, notifier
│   ├── Models.js              Transaction, ExtractionResult
│   ├── Config.js              runtime constants: sheets, categories, intents, kinds, plan
│   ├── Strings.js             every sentence the bot says: STR, MESSAGES, KEYBOARD, I18n
│   ├── Changelog.js           per-version welcome messages
│   ├── SelfTest.js             v53: 19 regression samples for the deterministic layers (dry-run)
│   ├── SecurityChecks.js       v53: the /doctor security audit (secrets, logs, sharing, web app)
│   ├── PerfMeter.js            v53: measured sheet-read time (daily summary footer, /doctor)
│   └── appsscript.json        the manifest (Africa/Cairo, V8, explicit oauth scopes)
├── deploy.sh                  TESTS → BUMP → COMMIT → PUSH gate script
├── docs/                      this documentation set
├── tests/                     run.js harness + 27 suites (302 tests)
├── .ci/                       auth.sh, build-payload.py, push.sh, verify.sh
└── .github/workflows/         deploy.yml: the pipeline (paths-filtered, least-privilege;
                              the Telegram report lives in the Watcher, src/GitHubWatcher.js)
```

The layout note: GAS itself has no folders, so CI sends each file to Google by
its bare name (`src/App.js` becomes `App`). The folder structure is the repo's
to keep the engineering sane; the runtime stays flat. `src/` holds exactly
what ships to Google: the modules plus `appsscript.json`, nothing else.
Every code file in `src/` carries a two-line header declaring its layer and
single responsibility.

## Quick facts

| Fact | Value |
| --- | --- |
| Source files | 25 JavaScript modules + appsscript.json in src/ (Apps Script V8, flat on GAS) |
| Storage | Google Sheets, 11 tabs: Transactions, Categories, Budgets, Log, Prompts, Dashboard, RetryQueue, Runway, Snapshots (v61), Installments (v66), Archive (v67), Investments (v67) |
| AI model | gemini-3.8-flash (temperature 0.2, fallbacks: gemini-flash-latest, gemini-3.5-flash; output budget 8192 tokens, 16384 on the truncation retry, cut replies salvaged) |
| Polling | 1-minute time trigger, 20s long-poll hot session, capped at 50s per run |
| Retry budget | 12 hours, 60s between attempts, 5 per cycle |
| Backups | jsonl sync on every change + daily full-file snapshot (30 kept) + weekly deep snapshot (12 kept) |
| Monthly cost | $0 within personal-use quotas |
| Language of the UI | Egyptian Arabic (with English strings available via /lang) |

## Version history highlights

| Version | The story |
| --- | --- |
| v30 baseline | Text, voice and photo input, sheets storage, reports, dashboard, backups |
| v33 | Canonical person names + case folding for the debt book |
| v34 | Runway: set an end date, get a daily allowance, live line after each save |
| v35–v36 | Honest retry texts, 12h queue, menu fixes, runway sheet config |
| v37 | Global poll lock + save dedup + `/doctor` + menu self-heal (no double processing) |
| v39 | Write-ahead queue reservation before AI calls (no more silent message loss) |
| v40 | Reply-to-edit, delete-by-reply with money-back, live Runway amount column |
| v41 | Unified debt-book names (any spelling of a person = one entry), calm runway line, yearless dates, zero em dashes |
| v42 | Repository restructure: src/ layout, single-responsibility modules. Zero behavior change |
| v43 | Privacy pass: friend names live in the `PERSON_ALIASES` Script Property instead of code, all fixtures and doc examples are synthetic |
| v44–v46 | Calmer deploy line: license neutralized, verified Telegram reports, retrying transient network blips, docs edits never trigger a deploy |
| v47 | Holds & earmarks (`/hold`, `/aside`), per-currency debt book, salary-anchored runway that reopens itself on income, spending plan with `/plan`, the Watcher (webhook + fallback deploy + heartbeat) |
| v48 | Salary cycle (`/salary`, `/cycle`), currency-separated reports, bulk import (`/import`, CSV, forwarded messages), full-Drive daily snapshots, treats merged into Gifts (owner decision) |
| v48.1 | Migration clears legacy sheet validation that blocked writing (the E195 incident) |
| v49 | Funding sources (Source column), `/spend` from earmark envelopes, purchases with borrowed money stay off the salary counter, late-log warning, `/envelopes` |
| v49.1 | Command replies edit recorded groups (replace, not duplicate), envelope rebinding on edit |
| v50 | Adaptive plan (`/plan auto`, PlanService): learns from closed cycles, 25% debt payoff with a floor, health metrics, everything tunable from Script Properties |
| v51 | Cancellation ledger: «امسح» records a void row instead of deleting, money returns in every account; closed category list + personal dictionary learned from corrections (`/hints`); formatted messages; the 4:45 AM incident fixed |
| v52 | Reports stage: WhatsApp history import (`/history`) with date-header/امبارح resolution and salary top-up into the live cycle, sheet-wide dedup on import, cycle health metrics (burn, projection, DTI), dashboard cycle-health + foreign-currency blocks, weekly deep backups (`weeklyBackup`), docs professionalized |
| v52.1 | History hotfix (the 4/12 incident): a pasted chat log takes the /history path on its own, WhatsApp metadata parses without a year, a cut AI reply is salvaged instead of becoming «مش متأكد قصدك», /history and raw pastes reserve a retry-queue row, `tidySheets` |
| v53 | Safety net: `/selftest` (19 regression samples, dry-run, run by the doctor too), security audit in `/doctor` (secrets, logs, Drive sharing, web app), performance meter for the sheet read, restore runbook in the docs |
| v53.3 | Cash-honest counter: debt repayments, lending and collections now move the runway (the owner's 5/12 arithmetic was right: 9,760 left, not 21,810); `/runway` lists debt movements; saving rate = income − spending − debt service; no «✈️ باقي» line on replies; menu ordered by real usage and self-reordering |
| v53.4 | The report net line matches the runway exactly; nine rarely-used commands off the menu (handlers stay) |
| v58 | All 601 code comments translated to English with a CI guard (string literals, regex patterns and «quoted UI strings» exempt) |
| v59 | The reports stage: `/statement`, `/report`, `/search` amount/date modes, the Live column (dashboard formulas count only live rows), feature flags with `/features`, the nightly anomaly line |
| v60 | The hybrid budget: `/budget` back on the menu with Zero-Based + Pay Yourself First + six envelopes (owner's 5/12 table: 35/5/20/20/10/10) + Debt Avalanche (`/budget rate`), the nightly digest budget line, flag-gated (`hybrid_budget`) |
| v61 | The monthly close: `/close` seals the official numbers into an append-only Snapshots tab; re-close warns with an old→new diff but never blocks; `/close list`; flag-gated (`monthly_close`) |
| v62 | The simulation and the zakat calculator: `/whatif` (±N cash shock, `salary N` plan+envelopes, `day N` allowance) and `/zakat` (cash + gold + assets + receivables − payables, nisab 85 g, 2.5%); both flag-gated; the upcoming PreAuth/installments/credit-card switches appear on `/features` |
| v63 | The pre-authorization family: `/preauth فندق 5000` (a merchant hold reserves the money, available drops now), `/capture فندق 4320` (the real bill is recorded, the difference returns), `/release فندق` (cancelled holds return everything); zakat counts an open hold as yours; the loan funding badge is no longer stripped on the normal save path |
| v64 | The review: `/audit` lines up suspicious entries («Other» needing review, abnormal amounts vs the category median, distant dates, duplicates), one card per group, fixed by replying to the card; the send path returns message ids so cards become reply targets; flag-gated (`audit`) |
| v65 | The whatif fixes from the 9/12 log: free text («/whatif اشتريت مساحة تخزين وماوس ب 5000ج») now simulates through the same local-then-AI recording path (dry, zero writes, the heard rows listed first, `rowsCashDelta` mirroring the cash-honest counter per kind, loans and foreign currencies outside by design with notes), and the doubled minus on negative shock cards («لو --5,000 ج») is fixed |
| v66 | The monthly commitments: `/install لابتوب 1500 8` (finite) or `/install انترنت 550` (open-ended) with a due day, `/uninstall لابتوب` closes; an append-only Installments tab (add/close events, latest add per name wins), payments are plain expenses matched by name for the paid-this-month mark, the board shows months left, remaining total, the nearest due with a bell, and the monthly/remaining totals; the nightly digest gains a commitments line; the flag is real on /features |
| v67 | The rest of the roadmap board in one release: `/archive` (the yearly archive answering the doctor's perf alarm — rows move verbatim to an append-only Archive tab, ghost rows trimmed, the read re-measured so the red line heals), the credit card family `/card` `/cardpay` `/cashback` (purchases reserve the preauth pocket, the statement settles them into real expenses oldest-first, cashback is never income; the v63 linkEarmarks incident's twin found and locked by a test), the investments family `/invest` `/sell` `/value` (an append-only valuations tab, cost/value/P/L board, closed positions with realized results), the AI prompt's strict `cardkind` rules with `migrateToV67`, three doctor wiring checks and +36 tests (456) |
| v68 | The 12/9 log's fixes: `«عادي»` by reply retires a false review card forever (an `AUDIT_ACKED` registry in Script Properties, cleared automatically when the group is edited or cancelled), the duplicate rule learns the difference between a settled routine and a double-send (the normalized text joins the signature, only the first repeat of a brand-new pattern ever asks, a minutes-apart same-day resend always fires), `/features` understands command names and Arabic labels (`invest`, `«كريديت»`) through `FeatureFlags.resolve`, the review board counts flagged rows and cards honestly (the old title counted groups while saying «حركة»), and the `AUDIT_*` Script Property overrides the docs always promised are finally honored · no sheet migration · +6 tests (462) |
| v69 | The talking board (the 12/12 incident: «عبدالرحمن ملهوش حاجة عندي» answered «تمام» while nothing was written): a reply on the `/debts` card is plain Egyptian — `repaid`/`collected`/`settled`/`tohold` («سابها عندي أمانة» = collected and left with you: `repay_in` + `hold_in`, the counter stays honest)/`void` (his whole live history cancels through the void engine) — and every ambiguous reply asks ONE precise question (unknown name with the list, both sides, amount above the balance, wrong currency); the board cards register in a new `BOARD_LINKS` registry (pruned to 30) and route through `routeText`'s new board branch; every bot confirmation card (save/edit/void/ack and all the family commands) is now a reply target through the `AUDIT_LINKS` registry; the debt commands' parser went tolerant (amount anywhere, ج/جنيه/EGP/LE units, Arabic thousands separators, date anywhere, من/ل stripped) with unique-containment name resolution against every live book; `/status` became the position card (cycle + reserved breakdown + both debt sides + card bill + investments + commitments; flag `status_board`) and the system report moved to `/system`; the AI prompt gained the honesty rule (a debt-settling sentence returns rows, never a bare acknowledgment) and the kind-change correction rule («دي أمانة مش سلفة» changes the kind) with `migrateToV69` clearing the stored prompt; doctor board wiring check, +5 selftest samples (37) · +44 tests (506) |
| v71 | The hold returns to its owner (the 14/12 log, part two, 01:41: «انا برضو كنت رديت امانات عبدالرحمن الي هما 3000» wrote a phantom hold_out under عبدالرحمن who holds NOTHING while تيتة's 3,000 «لعبد الرحمن» sat open): the hold-return gate — guardHoldReturns (pure, /selftest runs the incident dry) is wired into finance.save (AI, /unhold, boards, /import, /history) AND the edit engine (measured without the group being replaced, before any deletion), a hold_out only ever closes an open hold: the holder with balance passes, too-big asks, a unique other holder whose open hold's reason mentions the name REROUTES the return to the owner with the story note «رد أمانة <reason>» and the card names the owner and the remainder, two owners or not-enough or nothing-anywhere ask ONE precise question and NOTHING of the batch is written (atomic); findHoldReturnTarget walks every other holder's open queue (holdsLedger returns the live queues), reasonOverlap matches containment, a shared 4+ letter word, or a learned link; the board's «سلمت لعبد الرحمن» reroutes too (the matched money whole, never «اتقفلت» while a gam'eya remains); holdsLedger grew reasoned FIFO; the reason links: «جمعية هي هي نفس جمعية معايا» saves a learned truth (HOLD_REASON_LINKS, capped 40, idempotent; parseHoldReasonLink takes the LAST connector so the «هي هي» cluster folds off the left, digits and movement verbs disqualify), «امسح ربط جمعية» removes it, the AI may return hold_links pairs (holdreasonlink rule, absorbHoldLinks), canonHoldReason folds the ledger into ONE line per reason carrying every date, and the links ride in the AI context; mentionsHolds keeps the ledger in the context for hold sentences that carry digits; the holdreturn prompt rule (the person of a return is the hold's OWNER, never the money's recipient; unknown → ask, never guess); a note-less hold never folds and two in one message never collide; migrateToV71 clears the stored prompt; doctor wiring checks, +3 selftest samples (44) · +27 tests (551) |
| v70 | The hold ledger (the 14/12 incident, 1 AM: «امتى خدت كل امانة وكل امانة كانت عمال اي؟» answered «البيانات المسجلة مش موضحة» while every hold row in the sheet carries its date and reason, and `/search تيتة` printed one mixed 7,720 total that read as «she has 7»): `/holds <name>` is the per-person ledger — every hold movement with its date and reason, the live balance per currency, the open count with FIFO aging (holdsLedger, pure; a return closes the oldest أمانة first, a partial return shrinks it); the `/holds` board card shows each person's open count and became a talking card (`BOARD_LINKS` value `holds`, the person ledger registers as `holds:<name>` so a reply on it needs no name): «سلمتها ٥٠٠» partial, «سلمتها» every currency whole, «نصها» half, «سابت عندي كمان ٣٠٠» a new hold, «امسح تيتة» voids ONLY hold rows (debts stay), «لسه ما سلمتها» never records a promise — every ambiguity is ONE precise question (parseHoldsBoardReply + resolveHoldPerson, unique containment); `/search` totals by kind (a single kind keeps one total; mixed kinds get one line per kind with the kind's own label and never a cross-kind sum; more than 10 rows show «+n older»); `/statement <name>` finally includes hold movements with their own «🤝 أمانات معاك ليها» balance line (the empty-state string always promised them); the position card's holds line points at the ledger; the AI context carries the holds ledger rows (date + person ± amount + reason, capped at 12) and the prompt's holdquestions rule makes it answer WHEN/WHY/WHO from the real rows and never call a debt settlement a «رد أمانة»; shared board fixes: «منها» is filler and «نصها/نصفها» are half markers in BOTH boards; `migrateToV70` clears the stored prompt; doctor wiring check for the holds board, +4 selftest samples (41) · +18 tests (524) |

## Quick start

Want your own? Open [docs/SETUP.md](docs/SETUP.md) and follow it top to bottom:
about an hour of clicking spread over Telegram, Google AI Studio, one Sheet,
and one GitHub repo. MIT licensed: copy it, bend it, ship your own. A link
back is appreciated but not required.
