# DEPLOYMENT · from `git push` to a live bot

## The contract

The whole pipeline enforces one idea: **nothing ships unless everything is
green.** Two layers guard it, locally and in CI, and they run the same test
suite.

```mermaid
flowchart TB
    deploy["./deploy.sh<br/>short description"]
    gate1["Gate 1: tests<br/>node tests/run.js"]
    gate2["Gate 2: bump VERSION<br/>Config.js 40 to 41"]
    gate3["Gate 3: stage and commit<br/>git add -A; git commit"]
    gate4["Gate 4: push<br/>git push origin HEAD"]
    push["Push to main<br/>triggers GitHub Actions"]

    deploy --> gate1 --> gate2 --> gate3 --> gate4 --> push

    subgraph ci["GitHub Actions"]
        checkout["1. Checkout"]
        tests["2. Run tests again"]
        auth["3. .ci/auth.sh<br/>OAuth token and script ID"]
        payload["4. build-payload.py<br/>20 JS files from src and manifest"]
        upload["5. .ci/push.sh<br/>replace Apps Script content"]
        verify["6. .ci/verify.sh<br/>byte-compare every file"]

        checkout --> tests --> auth --> payload --> upload --> verify
    end

    push --> checkout
```

The workflow uses `concurrency: deploy` without cancel-in-progress, so two
pushes queue up instead of racing each other to Google.

## The Telegram report comes from the Watcher, not from Actions

Since v47 the pipeline has no report step: Actions runs 6 steps and its green
result means *Google received the code byte-for-byte*. The reporting brain
lives on GAS (`src/GitHubWatcher.js`): about 20 minutes after a push that
touches `src/`, the Watcher checks the run and sends to Telegram the same
report the old `notify.sh` step used to send — success with version, commit,
file count and a `getMe` bot health check, a yellow warning if the bot is
dead (the run stays green: the code did arrive), the orange fallback report
on failure, and the red alert when the tests themselves are red. One place
sends, one place decides, and the deploy minutes on GitHub stay minimal.

## Why full replacement + verify

The Apps Script API's `updateContent` PUT replaces the project's files
atomically, which is exactly what we want: the project on Google is either
the old version or the new one, never a mix. `verify.sh` then downloads the
content back and compares:

- code files: byte-for-byte `diff`
- `appsscript.json`: semantic JSON compare (Google may reorder keys)

If any file differs, the run fails, you get the 🚨 message, and you know the
live bot is still running the previous version. No silent drift between repo
and production is ever allowed.

## The report on Telegram

One step, always last, `if: always()`, so it fires on success, failure and
cancellation alike. It collects its own context (bot name via `getMe`, commit
message, version from `Config.js`, file count) instead of relying on earlier
steps, retries three times, and only claims «اتبعت» when Telegram answered
`ok:true`. A successful deploy whose bot does not answer `getMe` turns the run
red, exactly like the old health-check step did.

Success:

```
✅ Deploy ناجح · Version 45

📦 a1b2c3d · v45: ...
☁️ Google Apps Script: 22 ملف وصلوا ومطابقين 100%
🤖 البوت @elm7fza_bot: حي وشغال
🔗 https://github.com/.../actions/runs/...
```

Failure says so loudly, with the hint that the code on Google may be stale,
plus the run link. The deploy is over when Telegram says so.

The workflow only runs when something effective changes (`src/**`, `tests/**`,
`.ci/**`, `.clasp.json`, the workflow itself). Editing `docs/` or the README
no longer burns a deploy. Every network call in the pipeline retries three
times before failing, so one transient 5xx does not paint a run red.

## The Watcher: coverage when the pipeline itself fails

`src/GitHubWatcher.js` is a safety net on top of CI, shaped around bursts of
work followed by silence. GitHub calls the script's `doPost` (webhook, `?token=`)
on every push. If the push touched `src/`, the watcher waits 20 minutes, then
asks the GitHub API what happened to that sha's run:

| Situation | Action |
| --- | --- |
| run succeeded | record the sha silently |
| no run at all (workflow disabled, GitHub down) | fallback deploy from GAS |
| run failed after tests passed (auth, push, verify) | fallback deploy from GAS |
| tests failed | alert only, never deploy |
| docs/tests/README-only push | ignored, nothing scheduled |

The fallback deploy snapshots the current code on Google to a Drive folder
(`GHD snapshots`), downloads `src/` at that sha from GitHub, pushes it with the
same Script API the pipeline uses, and verifies byte for byte. A daily
heartbeat (`ghdHeartbeat`) compares GitHub `HEAD` with the last deployed sha and
alerts once per commit if they drift. Setup lives in
[SETUP.md, Part G](SETUP.md).

## Secrets

| Secret | Lives in | Powers | If leaked |
| --- | --- | --- | --- |
| `BOT_TOKEN` | Script Properties + CI secret | the Telegram bot | attacker controls the bot (send/read getUpdates briefly); rotate via BotFather `/revoke`, update both places |
| `GEMINI_API_KEY` | Script Properties | the AI brain | quota theft on your account; rotate in AI Studio |
| `CLASPRC_JSON` | CI secret only | push access to the Apps Script project | **the big one**: whoever holds it can deploy arbitrary code to your project; rotate with `clasp logout && clasp login` |
| `MY_CHAT_ID` | Script Properties + CI secret | the allowlist + reports | low risk on its own; pairs badly with a leaked token |
| `WEBHOOK_SECRET` | Script Properties (optional) | guards `doPost` | rotate by changing the property |
| `GH_PAT` | Script Properties (optional, watcher) | read-only GitHub API: runs, jobs, `src/` contents | can read the repo (public anyway) and run metadata; revoke at github.com/settings/tokens |
| `GH_WEBHOOK_TOKEN` | Script Properties (optional, watcher) | authenticates the GitHub webhook URL | anyone with it can make the watcher schedule a check (it still refuses to deploy red code); rotate the property and the webhook URL |

Runtime properties that are state, not secrets: `POLL_OFFSET`,
`LAST_UPDATE_ID`, `STORED_VERSION`, `USER_LANG`, `DB_FOLDER_ID`, plus the
watcher's `ghd_pending_sha`, `ghd_pending_at`, `ghd_deployed_sha`, `ghd_alerted_sha`.

## Local development loop

```bash
node tests/run.js        # fast feedback, faked Apps Script runtime
./deploy.sh "message"    # when green: bump, commit, push, ship
```

For quick manual pushing (bypassing CI, e.g. experiments):

```bash
clasp push
```

but remember: anything pushed this way skips tests and verification, so the
repo and production can drift. `verify.sh` in the next CI run will catch the
mismatch. Prefer the pipeline.

## Rollback

The project keeps no versions of its own on Google beyond the last push, but
the repo does (git is the deployment history):

```bash
git revert <bad-commit>
git push origin HEAD
```

The pipeline redeploys the reverted code and Telegram confirms. In a true
emergency you can `clasp push` an older checkout directly, then reconcile the
repo with a follow-up commit.

## Backup and restore runbook (v53)

A backup that has never been restored is a wish. This is the runbook; the
**drill** at the end turns it from text into a measured fact.

### What exists

| Layer | Where | Kept |
| --- | --- | --- |
| Continuous sync | Drive folder `WalletBot DB`: `transactions.jsonl.gz` (raw, incl. void rows) + `meta.json` | replaced |
| Daily full copy | same folder: `wallet-snapshot-YYYY-MM-DD` (whole spreadsheet file, all tabs) | 30 |
| Weekly deep copy | same folder: `wallet-weekly-YYYY-MM-DD` | 12 |
| Log archive | same folder: `log_YYYY-MM` (ERROR/WARN) | 12 months |

The full copies are `DriveApp.makeCopy` of the spreadsheet file. Because the
script is **container-bound**, a copy carries the code but **not** the triggers
and **not** the Script Properties (`BOT_TOKEN`, `GEMINI_API_KEY`, `MY_CHAT_ID`,
`WEBHOOK_SECRET`, `PERSON_ALIASES`, `RUNWAY_PLAN`, …). Deployments do not carry
over either. Knowing this before a disaster is the whole point.

### Scenario A · data is damaged, the file is alive

The common case: a tab got scrambled, a hand edit broke rows, a migration went
wrong. The script, triggers and properties stay where they are.

1. Stop the bot: `stopPolling()` from the editor (no new writes during the fix).
2. Open the latest good copy (`wallet-weekly-…` or `wallet-snapshot-…`) in Drive.
3. Copy the damaged tab(s) **back into the live file** (right-click the tab in
   the copy → Copy to → the live spreadsheet). For Transactions compare row
   counts before and after: `getLastRow() - 1` must match the copy.
4. Run `setup()` (rebuilds the dashboard), then `AppContext.txRepo().getAll().length`
   in the editor and compare with `/status`.
5. `installPolling()`, then `/doctor` and `/selftest` on Telegram.

Time: minutes. Nothing about the script changes, so this is the preferred path.

### Scenario B · the file is gone

1. Open the latest weekly copy. It already contains the code.
2. Script Properties → add the five properties above from your password manager
   (they never travelled with the file).
3. Run `setup()`, then `installPolling()` (triggers do not travel either).
4. Check for a hardcoded file id: the code reads `SpreadsheetApp.getActiveSpreadsheet()`
   everywhere; `grep -n "openById" src/` must stay empty. If a sheet-bound
   `DB_FOLDER_ID` property points at the old Drive folder that is fine: the
   folder is independent of the spreadsheet.
5. Web app: if you use the Watcher, deploy → new deployment → copy the new
   URL into the GitHub webhook; `WEBHOOK_SECRET` stays the same.
6. `/doctor` (all green, security lines included) and `/selftest`.

### The drill (about 30 minutes, every quarter or after a structural change)

Never on the live file and never on the only copy: work on a **copy of a copy**.

1. Pick the latest weekly copy → `makeCopy` → name it `restore-drill-<date>`.
2. Walk Scenario A on it as if it were the live file; note every step that
   needed a guess.
3. Walk Scenario B on it: add dummy properties, `installPolling`, `/doctor`.
   Record the time from "file gone" to "doctor green".
4. Write the result in the table below and in `docs/CHANGELOG.md` if a step
   changed. Every snag becomes a line in this runbook.

| Date | Scenario A time | Scenario B time | Snags found |
| --- | --- | --- | --- |
| _pending first drill_ | | | |

## Monitoring after deploy

- The Telegram report from the Watcher (every deploy: success or fallback or
  alert — success arrives ~20 minutes after the push, when the Watcher checks
  the run).
- `/status` from the bot: version, poll offset, queue depth.
- `/doctor`: re-checks triggers, the command menu, the prompt, and heals what
  it can (v37's self-heal: menus and triggers drift when Apps Script projects
  get touched by hand, the doctor puts them back). Since v53 it also runs the
  security audit, the 19 regression samples, and prints the measured sheet-read
  time.
- `/selftest` on its own when a parse feels wrong: it says which sample broke
  and what it got instead.
- The Log tab: `MSG_*`, `TX_SAVED`, `TX_EDIT`, `TX_EDIT_DELETE`, `COMMAND`,
  `BACKUP`, `RETRY_*` events, capped at 2000 rows and auto-trimmed to 1500.
- GitHub Actions history for the pipeline itself.
- `ghdStatus` from the editor: watcher state (pending sha, deployed sha, PAT and
  token present, triggers), also sent to Telegram.

## Deploy etiquette that grew out of scars

- The version number lives in exactly one place (`Config.js`), and the bump is
  verified after sed touches it, because a silent no-op once shipped a "new"
  version that was actually the old one.
- The commit message format `v<N>: <description>` is load-bearing: the Telegram
  report quotes it, and the changelog keys off the number.
- Never edit the Apps Script project by hand while the pipeline owns it: the
  next verify will fail on the byte-diff. Fix it in the repo and redeploy.
