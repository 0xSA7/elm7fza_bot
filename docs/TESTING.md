# TESTING · 266 tests against a fake Apps Script

## The problem

Apps Script has no local runtime. You can't `npm test` code that calls
`SpreadsheetApp`, `LockService` or `UrlFetchApp`, and shipping to Google to
find out if you broke something is a terrible feedback loop (minutes per
iteration, and production is your test bench).

## The trick

`tests/run.js` builds a Node `vm` context that impersonates the entire Apps
Script runtime, then loads the 20 source files **in dependency order** exactly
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
    commands --> retry["RetryQueue"] --> polling["PollingEngine"]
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

## What the 266 tests cover

| Suite | Focus |
| --- | --- |
| `test-models.js` | Transaction sanitization, kind defaults, off-book loans, row round-trips, PERSON_MAP |
| `test-person.js` | name unification: `PERSON_ALIASES` from Script Properties (حسن = Hassan in any spelling) + family `PERSON_MAP`, old sheet rows normalize on read, repayment lands on the right balance, AI prompt carries the known-people line |
| `test-edit.js` | reply-to-edit idempotency, delete-by-reply money-back, runway line content (no income spam, yearless dates) |
| `test-queue.js` | write-ahead reservation, no duplicate rows, "execution killed" recovery, transient vs permanent error triage |
| `test-intent.js` | the local brain: quick formats, greetings, question routing |
| `test-config.js` | version parsing, i18n templates, `shortDate`, and the **repo-wide guards** |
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
| `test-queue`/others | save guarantees, notification behavior |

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
