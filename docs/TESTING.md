# TESTING · 551 tests against a fake Apps Script

## The problem

Apps Script has no local runtime. You can't `npm test` code that calls
`SpreadsheetApp`, `LockService` or `UrlFetchApp`, and shipping to Google to
find out if you broke something is a terrible feedback loop (minutes per
iteration, and production is your test bench).

## The trick

`tests/run.js` builds a Node `vm` context that impersonates the entire Apps
Script runtime, then loads the 25 source files **in dependency order** exactly
as the real runtime would:

```
vm.createContext({
  console (muted), Logger, Session, Utilities,
  SpreadsheetApp, PropertiesService, CacheService,
  LockService, ScriptApp, DriveApp, UrlFetchApp, ContentService
})

```mermaid
flowchart LR
    config["Config"] --> strings["Strings"] --> changelog["Changelog"]
    changelog --> core["Core"] --> models["Models"] --> repositories["Repositories"]
    repositories --> intent["IntentRouter"] --> finance["FinanceService"]
    finance --> intelligence["IntelligenceService"] --> telegram["TelegramClient"]
    telegram --> gemini["GeminiClient"] --> router["Router"] --> commands["Commands"]
    commands --> selftest["SelfTest"] --> security["SecurityChecks"] --> perf["PerfMeter"]
    perf --> retry["RetryQueue"] --> polling["PollingEngine"]
    polling --> dashboard["DashboardService"] --> backup["BackupService"]
    backup --> migrations["Migrations"] --> context["AppContext"] --> app["App"]
```

(order barely matters: GAS flattens every file into one global scope and
nothing executes top-level across files, but the harness keeps one canonical
order anyway)
```

The fakes are honest about behavior, not just shape: sheets store rows and
honor `deleteRow`; `Utilities.formatDate` formats real dates;
`LockService.tryLock` always succeeds (single-threaded by nature); properties
persist across calls within a run. UrlFetchApp returns canned Telegram/Gemini
responses, so tests never touch the network.

A tiny in-context framework (`test()`, `expect()` with `toBe/toEqual/toContain/
toBeTruthy/not`) runs the suites and exits 1 on any failure. That exit code is
the deploy gate, locally (`deploy.sh` Gate 1) and in CI (workflow stage 2).

## What the 551 tests cover

| Suite | Focus |
| --- | --- |
| `test-models.js` | Transaction sanitization, kind defaults, off-book loans, row round-trips, PERSON_MAP |
| `test-person.js` | name unification: `PERSON_ALIASES` from Script Properties (حسن = Hassan in any spelling) + family `PERSON_MAP`, old sheet rows normalize on read, repayment lands on the right balance, AI prompt carries the known-people line |
| `test-edit.js` | reply-to-edit idempotency, delete-by-reply money-back, runway line content (no income spam, yearless dates) |
| `test-queue.js` | write-ahead reservation, no duplicate rows, "execution killed" recovery, transient vs permanent error triage |
| `test-intent.js` | the local brain: quick formats, greetings, question routing |
| `test-config.js` | version parsing, i18n templates, `shortDate`, the **repo-wide guards** (em dash, Arabic comments), and v68 `FeatureFlags.resolve` (command name, Arabic label, internal key, unknown → empty, `set()` through an alias lands on the real switch) |
| `test-dedup.js` | update_id dedup, mark-after-success semantics |
| `test-watcher.js` | the deploy Watcher: bad token, docs-only push ignored, `src/` push schedules a one-shot check, check outcomes (success → Telegram report, no run → fallback deploy, failed-after-tests → fallback, red tests → alert only, still running → recheck), heartbeat (in sync, reported record, alert once, bootstrap), status text |
| `test-holds.js` | v47 holds & earmarks: kinds exist with zero cash, person unification on hold rows, per-currency `holdsBook` netting, never in the debt book, EGP reserves subtract from the runway (USD doesn't), manual commands `/hold` `/unhold` `/aside` `/unaside` with dedup, AI prompt carries the new kinds |
| `test-currency.js` | v47 multi-currency debts: EGP and USD are separate fields for the same person, USD repayment nets only USD, report shows both currencies side by side, per-currency net lines, decimal-aware `fmt` (28.66 stays 28.66) |
| `test-runway2.js` | v47 salary runway & plan: expired runways are not active (no divide-by-zero digests), auto-open from income with month clamping, income inside a live runway tops it up, save banner with the plan, bucket budgets and spend mapping, over-plan warnings, `/plan` set/reject/reset |
| `test-salary.js` | v48 salary cycle: `/salary` rotation, cycle report window, Amount = actual received cash, dup-guard on retries |
| `test-import.js` | v48 bulk import: dated lines parse locally (zero tokens) as one editable group, free lines go to the AI in one call, CSV files, batch limits, cancel-by-reply of a batch |
| `test-currency.js` (v48 part) | currency-separated reports: EGP main figures, other currencies on their own lines, no merging |
| `test-backup-snapshot.js` | v48 full Drive snapshots of the entire spreadsheet, daily cadence, keep-last-30 pruning |
| `test-migrations.js` | v48.1 the E195 incident: a hand-made closed validation list rejects writes with Google's exact message; migrations clear validations first; `txValidationCount()` |
| `test-funding.js` | v49 funding sources: Source column, `/spend` releases the reservation exactly once, over-envelope fallback with warning, loan purchases off the counter, `/envelopes`, late-logging warning, v49.1 command-reply replacement with envelope inheritance |
| `test-plan.js` | v50 adaptive plan: 8-step algorithm, cycle history averages, debt payoff with minimum, deficit order, health metrics, Script Property overrides |
| `test-void.js` | v51 cancellation ledger: money returns to the runway, cancelled deposits leave received cash, `/spend` groups restore the envelope, double-cancel guard, revival cleans stale voids, `/undo` voids the last live group, backups carry the full audit, live/raw read split, mirror-row shape, the real 4:45-AM long-sentence deletion, the AI delete flag |
| `test-classify.js` | v51 classification: appendix-A dictionary words local and instant, closed-list demotion to Other with the review badge, historical rows untouched, category learning + priority over built-ins + prompt line, ambiguous corrections learn nothing, person-alias learning, `/hints` view/reset |
| `test-history.js` | v52 WhatsApp history: date extraction (pure headers, year headers, «الجمعة ٢٧/11», «امبارح» relative vs explicit, mid-line dates, decimals never dates, yearless-future fallback), the full real-world transcript end-to-end (local rows at their dates, salary top-up as income, one HISTORY-MODE AI call, dedup vs the sheet, retry-idempotency), void-by-reply of a whole paste, late-log warning inside the cycle, outside-cycle reassurance, top-up grows the live cycle's Amount, batch limit and usage help |
| `test-backup-weekly.js` | v52 weekly deep backups: `weeklySnapshot` naming and same-day replacement, keep-last-12 pruning, full isolation between weekly and daily archives, the `weeklyBackup` entry point (sync + snapshot), `/history` registered in the command registry and menu, cycleHealth metrics, `/doctor` self-healing the missing weekly trigger |
| `test-ai-truncation.js` | v52.1 the 4/12 incident: `salvageTruncatedJson` keeps whole transactions and drops the cut one (a `}` inside a note never breaks the count), a cut reply is salvaged without a retry, nothing whole → the same model is retried at the wide budget (two fetches, 8192 then 16384), the second try parses, a plain «not a transaction» reply is returned as is, `TruncatedError` is transient, and the token budget never shrinks back to 1500 |
| `test-history-autoroute.js` | v52.1: `looksLikeHistoryPaste` both ways (real iOS paste without a year, header-only paste, «امبارح 3/12» + lines; quick multi-line entries, single lines and questions stay on the normal path), yearless iOS metadata stripped with «امبارح» from the send date, a new message resets the context, Android dated and time-only metadata, `isoFromMonthDay` (swap, short year, future rollback), `handleText` taking the history path end to end (local rows at their dates, salary top-up, one HISTORY-MODE call, metadata never reaches the AI), `needsSlowAi` reserving pastes and `/history` |
| `test-tidy.js` | v52.1 `tidySheets`: runs on every tab twice, never touches a value |
| `test-selftest.js` | v53 `/selftest`: all 44 samples green (41 since v70, +3 in v71: the incident itself dry-runs through the gate and the save door, the ask paths, the link saved + folded ledger + merged context + the note-less rows that never collide), a failing sample is reported by name and detail, the command sends the report and is in the menu, the run writes nothing |
| `test-security.js` | v53 security audit: token shape detection in log rows (scrubbed text is clean, one hit per row), `scrubLogTokens` rewrites old rows in place and is idempotent, missing-secret names, sharing levels (ANYONE → PUBLIC, link → LINK, the rest RESTRICTED, unknown stays unknown), verdicts carry the problem and the fix, the collector survives missing services |
| `test-perf.js` | v53 performance meter: record/read round-trip, the digest footer stays quiet under 1.5s and speaks above it, `line()` with and without a measurement, `dailySummary` stores the timing |
| `test-reports.js` | v59: `/statement` (balances per currency, family-name unification, the aging of the oldest unreturned portion on both sides, empty and unknown names), `/report` (month-over-month with pct change, top items, burn), `/search` amount and date modes, the Live column (formulas added, extended on rebuild, present in every dashboard SUMIFS, survived by tidySheets, migrateToV54 idempotent), FeatureFlags (defaults, persistence, core refused, soon refused, unknown refused, `/features` listing and toggling, gated commands, the anomaly line firing at 3x with 3+ history days) |
| `test-budget.js` | v60 the hybrid budget: the owner's partition covers every expense category exactly once, the real 5/12 example (25,500 income · 3,690 spent · 12,050 repaid → 8,925/1,275/5,100/5,100/2,550/2,550 and 9,760 actually left), net earmarks as the savings actual (a release walks it back), USD and loan purchases outside the envelopes, the month fallback with no cycle, ratio editing (zeros allowed, sum 100, junk property ignored), the avalanche order (rate desc, balance desc, zero-rate last, USD excluded, off clears), the full `/budget` render, `/budget rate` parsing, the Budgets-tab section, the digest line and the flag gate |
| `test-close.js` | v61 the monthly close: wiring (repo, AppContext, registry, menu, flag), the month figures match the cash-honest counter (the 25,500/3,690/12,050 → 9,760 + 38% example), loans and loan-funded purchases outside the seal numbers, void rows excluded, the first seal (#1, full official numbers in the reply), the re-close after late logging (seal #2, old→new diff with deltas, the old seal untouched), a no-change re-close says so, a named month works and an empty month refuses without writing, `/close list`, and the flag gate refuses politely |
| `test-whatif.js` | v62 the simulation: wiring (registry, menu, flags, installments/credit_card real since v66/v67, preauth real since v63), the cash shock on the owner's example (9,760 → 7,760, allowance, days-to-zero, the projection hurt), a positive shock, the hypothetical salary (the adaptive plan rows + the six envelopes at the owner's ratios), the daily-rate mode (9,760 at 300/day = 32 days), no-cycle refusals, and the flag gate · v65 the free-text mode: the doubled-minus fix on shock cards, the local-brain path (zero tokens, no AI call, nothing written), the owner's exact 9/12 sentence through a fake AI (the closed category gate still maps unknown categories to «Other» with the review mark), multi-row nets in one card, loan_in outside the counter by design (no shock card at all), foreign-currency rows with the explicit note, digitless texts never reaching the AI, the no-cycle refusal, and `rowsCashDelta` per kind (income/expense/repay/hold/earmark/preauth, loan-funded and loan_in at zero, USD outside) |
| `test-install.js` | v66 the installments: wiring (tab, headers, CONFIG.INSTALLMENTS, repo class, AppContext, registry, menu, flag real not soon, credit_card and investments real since v67, changelog, version), the append-only fold (add/close/re-add, latest add per name wins, every event kept), the parser (multi-word names, Arabic digits, thousands commas, the due-day clamp to 28, junk refusals), the set reply (total, first due, monthly total), the same-name replace (new values live, both events kept), the board (finite + open-ended lines, months left, remaining, totals, the not-yet mark), the paid-this-month join from «دفعت قسط اللابتوب», the close (refusal with the open list, the totals after close, no double close), the finished commitment (months left at 0 asks for /uninstall, out of the remaining total), the digest line, the no-repo backward compatibility, the flag gate writes nothing, usage replies, and the pure schedule (passed dues, next due, days-to-due, open-ended nulls, first payment next month, the 28 clamp) |
| `test-archive.js` | v67 the yearly archive: wiring (tab, 12 headers, CONFIG.ARCHIVE, the repo class, AppContext, the registry, the menu), the pure partition (before the cutoff moves, void mirrors travel with their originals, ghost rows counted, junk dates never move), the real move (rows verbatim into the Archive tab with the stamp, the live tab keeps the recent, the re-measured read recorded for the doctor), the void pair moving together (the live tab stays balanced), idempotence (a second run finds nothing), the guards (inside-cycle refusal on a 60-day-old cycle, newer-than-30-days refusal, junk-format usage, zero writes in all refusals), the dry `status` preview, the ghost trim (real values untouched, idempotent), the jsonl keeping the full audit reference (with and without the archive repo), and the counter staying exact (the archived row never touched the cycle) |
| `test-card.js` | v67 the credit card family: wiring (kinds, CARD_KINDS, flags, registry, menu, TX_EDIT_CMDS entry, strings in both languages), the reservation pocket (available drops, spend untouched, burn unchanged), the settlement (reservation released + the real expense once, remaining unchanged), the FIFO queue (per purpose, per currency, the settled pair pops), the full `/cardpay` (all settled, 5,500 in the reply, expenses in their dictionary categories with `source=card:*` surviving linkEarmarks — the v63 incident's twin), the partial payment (oldest-first whole purchases, the rest open), the below-oldest refusal, the overpayment warning, the cashback (money in, never income, never a runway), the board and the digest line, the flag gate (no writes, the edit-path builder included), the zakat card-due transparency line (no double deduction), the reply-edit replacement, the pure `settleCardRows` engine, and the whatif mirror |
| `test-invest.js` | v67 the investments: wiring (kinds, INVEST_KINDS, the valuations tab and repo, registry, menu, flags, TX_EDIT_CMDS entries, `/value` never a recorder), the counter (invest out, divest in, burn untouched, investNet on the raw parts), the parser (multi-word asset names, Arabic digits, thousands commas, junk refusals), the fold (cost after a sale, the latest valuation wins, append-only events), the board (cost, value, P/L, the % and the closed position with its realized result), the value reply with the P/L line, the name normalization («الدهب» = «دهب», a different spelling a different asset), the flag gate (no writes, no valuation events), the reply-edit builders, the no-vals-repo backward compatibility, and the whatif mirror |
| `test-zakat.js` | v62 the zakat calculator: the sheet position (earmarks back in, holds out), receivables in / payables out, the full base formula (7,260 + 210,000 + 5,000 + 2,000 = 224,260 under the 357,000 nisab), above the nisab (458,000 → 11,450 = 2.5% exact), the manual cash override and reset, the missing-price prompt, the no-cycle mode, junk input replies with usage, and the flag gate writes nothing |
| `test-preauth.js` | v63 the pre-authorization family: wiring (kinds, PREAUTH_KINDS, flag real not soon, registry, menu, edit list, changelog), the hold on the owner's example (9,760 → 4,760 with reserved 5,000 and spend untouched), the board with ages and the 5,300 total, capture (release in full + the real expense in Home with the preauth badge, 25,500 − 8,010 − 12,050 = 5,440), capture without an amount (the whole hold is the bill), over-hold capture (the warning, the extra on the counter), full release (9,760 restored, nothing spent), partial release (1,000 back, 4,000 held), unknown-purpose refusals with the open-holds list, usage replies, the zakat integration (an open hold is still your cash), the loan-badge regression (`source=loan` survives the normal save path and stays off the counter), the flag gate writes nothing (the edit-path builder included), and the reply-edit of an old hold replaces it keeping the original date |
| `test-audit.js` | v64 the review: wiring (flag, menu, registry, engine, links, changelog), the clean ledger, «Other» needing review with its card and reply link, amount spikes vs the category median (the 2.8x and the under-500-gap negatives, the min-samples negative), future dates, the lone stray older than the ledger (a cluster anchors instead of firing), the year typo with `_off` exempt, duplicates from another message while a deliberate split never fires, cards without a reply reference (listed, never linked), the reply-to-card flows through the same edit engine (quick fix, «امسح», a recording command), the reply-root resolver, link pruning to the newest LINKS_MAX, the card cap with the +k line, and the flag-gated refusal · v68: the honest duplicate rules (a 5-day daily routine asks once, a minutes-apart same-day resend always fires even inside a routine, a different text with the same amount never pairs), the «عادي» flow (the card retires forever, the scan goes clean, «عادي» itself records nothing, a later fix clears the blessing, «امسح» clears it too, an acked group sends no card at all), and the board's honest units (rows and cards counted separately) |
| `test-counter-cash.js` | v53.3 the cash-honest counter: the owner's exact 11-30 cycle (25,500 in, 3,690 spent, 12,050 repaid → 9,760 left and an honest 🔴), loans and loan-funded purchases stay outside while lending/collecting move it, USD never touches the EGP counter, EGP holds stay reserved, `/runway` lists the debt line before «الباقي», no «✈️ باقي» on save/edit/cancel/`/cycle`, the saving rate excludes debt service, the Dashboard cycle formulas match the bot, and the menu re-registers when Telegram's order drifts |
| `test-queue`/others | save guarantees, notification behavior |
| `test-debtargs.js` | v69 the tolerant debt parser: units on the amount (ج suffix, EGP/egp, the standalone جنيه/LE word, the ج prefix), the amount anywhere in the sentence (name-first, amount-first, the date anywhere), decimals and the Arabic thousands separator, a leading من/ل dropped, missing name or amount → the usage card never a guess, the pure board talk (repaid/collected/settled/tohold/void, «نص» = half, «لسه» = a promise records nothing, «امسحها» = grammar not a name), `resolveBoardPerson` (exact, space-insensitive «عبد الرحمن», unique containment «عبد», two hits are never a coin toss), the personal-dictionary priority over containment, the /status + /system menu entries, and the new selftest sample kinds |
| `test-savecard.js` | v69 the bot's own cards as reply targets: the save card of a debt command registers in `AUDIT_LINKS`, a recording command replied on the card replaces the group, the cancellation card answers «دي ملغاة خلاص» on a second «امسح» with no new rows, the edit card carries the same root (a second fix by replying on it), `persistAndReply` links its card while the dup card never registers, the command-side name resolution («/repaid عبد 200» records عبدالرحمن, the attached «لعبدالرحمن», a fresh name stays typed, a hold name resolves against the holds book, an ambiguous name stays typed), the preauth/card/invest family cards register too, the registry prunes to the newest 100, and the `/debts` board card registers in `BOARD_LINKS` (not as a group) with its talk-back hint |
| `test-status.js` | v69 the position card and the talking board end-to-end: `/status` shows the cycle available + allowance + days, the reserved breakdown, both debt sides, the card bill, investments and the no-cycle hint (empty boards leave no line, totals only, no names), `/system` keeps the old system report, the flag gate falls back to it; the board: «سددت عبدالرحمن ٢٠٠ج» writes `repay_out` and says the rest, «عبدالرحمن ملهوش حاجة عندي» settles the whole account (the 12/12 incident), «جمعت منه ٣٠٠» collects, «سابها عندي أمانة» writes `repay_in` + `hold_in` with the counter unchanged, «امسح عبدالرحمن» voids every live group and a second pass answers boardVoidNone, the honest asks (unknown name with the list, two-sided person, amount above the balance, the wrong currency, «لسه»), the duplicate-reply guard, the reply's confirmation card as a reply target (a command on it replaces the group), a reply to an unregistered message keeps the normal path, and `boardOpenRows` ages |
| `test-holdsboard.js` | v70 the hold ledger and the talking holds board (the 14/12 incident): `/holds تيتة` returns the ledger with dates and reasons and registers as `holds:تيتة`, the board card shows the open counts and the hint, an unknown name asks with the list, «سلمتها ٥٠٠ج» writes a partial `hold_out` with the honest rest, «سلمتها كلها» closes every currency whole, the no-name reply resolves the only open holder and asks when there are two, «سابت عندي كمان ٣٠٠» records a new hold while a numberless one asks «كام بالظبط», an amount above the balance asks with the real number, a USD-only hold with an EGP reply asks the currency, «امسح تيتة» voids ONLY hold rows (a debt stays), small talk and «لسه» never write, the duplicate-reply guard, `/search` totals by kind (mixed kinds never sum, a single kind keeps one total), `/statement` includes the hold movements with their balance line, the AI context carries the ledger rows, the position card points at the ledger, and the prompt carries the holdquestions rule |
| `test-holdgate.js` | v71 the hold-return gate: the incident dry-run (the phantom عبدالرحمن return reroutes to تيتة with the story note, the reasoned return closes «لعبد الرحمن» itself), the ask paths (no open hold, two owners, not-enough matched money, the v70 too-big ask stays), atomicity (a bad return in a batch writes nothing of the batch), the edit door (an ask keeps the old rows, a corrected phantom heals through the reroute), findHoldReturnTarget, reasoned vs plain FIFO, reasonOverlap, the link verb parse (the verbatim incident sentence, unlink, movements and digits never become links), save/canon/remove/idempotent links, the folded ledger line with both dates, absorbHoldLinks from the AI, the board reroute («سلمت لعبد الرحمن» on تيتة's card), mentionsHolds, the prompt markers, ExtractionResult's hold_links, the v71 wiring (migrateToV71 + VERSION 71) |

### The guard tests (the ones that keep past mistakes dead)

One test reads **every file in the repo** (source, tests, `.ci`, workflow,
`deploy.sh`) into memory and fails if a single em dash (U+2014) appears
anywhere.
v41 removed them from every user-facing string; this test makes sure they
never come back. It's a silly little test that once caught a copy-paste
regression 40 seconds before it would have shipped.

The same pattern guards template integrity: the runway line template must not
contain `{in}` (v40's chatty income line stays dead), and `CHANGELOG` keys
must stay in sync with the version number.

A fourth guard (`test-english-comments.js`, v58) keeps code comments English:
string literals, regex patterns and «quoted UI strings» are exempt. A fifth
guard lives in the product, not in the suite: `/selftest` (v53) replays
19 real message shapes against the deterministic layers on the live script. The CI
suite proves the code; the self-test proves the *deployed* script still parses
what it parsed yesterday. The doctor runs it, so a red sample is never silent.

## Adding your own test

1. Create `tests/test-anything.js`.
2. Use the in-context globals; the harness auto-discovers `test-*.js` files:

```javascript
test('my feature does the thing', function () {
  const d = harness();               // see existing suites for the helper
  const tx = d.parse('50 مواصلات');
  expect(tx.length).toBe(1);
  expect(tx[0].category).toBe('Transport');
});
```

3. `node tests/run.js` and watch it join the count.
4. If you touch Config strings or add files, the em-dash guard automatically
   scans them too: no registration needed.
5. Parsing bug from real life? Add it twice: a `test-*` case here (the deploy
   gate) and a sample in `SELFTEST_SAMPLES` (SelfTest.js) so `/selftest` keeps
   proving it on the live script:

```javascript
{ kind: 'local', name: '«كلمتك» → التصنيف الصح',
  check: function () {
    const t = parseHistoryLine('كلمتك ٥٠ج', DateUtils.today(-1), AppContext.brain());
    want(t && t.category === 'Food', 'got ' + JSON.stringify(t && [t.category, t.amount]));
  } },
```

   Relative dates in samples come from `DateUtils.today(-n)`, never from a
   literal, so the sample cannot rot.

## Rules the suite lives by

- **No network, no clock dependence.** All external services are faked; dates
  come through the mocked `Utilities`.
- **Behavior over coverage percentage.** Every test maps to a promise the bot
  makes (never double-save, never lose a message, never lie about balances).
- **The suite is the deploy gate.** Red tests equal no deploy, in both CI and
  the local script. There is no `--force`.
- **Regression tests for every scar.** Each production incident (double
  processing, silent loss, name forking) ended with a test that reproduces
  the exact failure mode before the fix.
