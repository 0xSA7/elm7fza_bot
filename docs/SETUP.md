# SETUP · build your own instance from zero

Time budget: about an hour. Cost: $0 (everything runs inside free personal
quotas). You will end up with: a Telegram bot that only answers you, a Google
Sheet as its database, Gemini as its brain, and a GitHub repo that deploys it
on every push.

## Prerequisites

- A Google account (Sheets, Drive, Apps Script)
- A Telegram account
- Node.js locally (only to run the tests)
- Git + a GitHub account
- `clasp` (Google's Apps Script CLI): `npm install -g @google/clasp`

## Part A · create the assets

### 1. The Telegram bot

1. Talk to [@BotFather](https://t.me/BotFather), send `/newbot`, pick a name and
   a username (must end in `_bot`).
2. Copy the **bot token** it gives you (looks like
   `123456789:AA...`). This is a secret: anyone holding it controls the bot.
3. Get **your numeric chat id**: send any message to your new bot, then open

   ```
   https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates
   ```

   and read `"chat":{"id":...}` from the response. That number is the only
   chat the bot will ever respond to (see [SECURITY.md](SECURITY.md)).

### 2. The Gemini key

1. Go to Google AI Studio → “Get API key” → create a key.
2. Store it. Same rule: it is a secret, it burns quota if leaked.

### 3. The spreadsheet

1. Create a new Google Sheet. Copy its URL: the long id between `/d/` and `/edit`
   is the spreadsheet id.
2. From the Sheet: **Extensions → Apps Script**. This creates the Apps Script
   project bound to the sheet. This is where the code will live.
3. Keep the sheet sharing on **Restricted** (the default). Never turn on
   “anyone with the link”.

You do not need to create tabs by hand. The `setup()` function (Part D) creates
all the tabs with the right headers, and seeds the default categories.

## Part B · put the code on Google

Two options. The repo's CI uses the direct API, but locally `clasp` is the
friendliest:

```bash
git clone <your-fork-or-this-repo> elm7fza_bot
cd elm7fza_bot
clasp login                 # opens a browser, authorizes your account
clasp clone <SCRIPT_ID>     # or: clasp create --type sheets
```

Notes:

- `clasp clone` pulls the (empty) project into a folder; copy this repo's
  `src/` contents (22 modules + `appsscript.json`) into it.
- `.clasp.json` in the repo root holds the `scriptId` and points `rootDir` at
  `src/`, so a manual `clasp push` pushes exactly the bot's code and manifest.
  It is not a secret, but if you prefer not to publish your project id, keep it
  out of git and let CI read it from the repo you deploy from.

Push:

```bash
clasp push
```

You should now see the 22 code files in the Apps Script editor (flat and
alphabetical: GAS itself has no folders, so the payload sends file names
without the `src/` prefix; the folder structure only exists in the repo).

## Part C · the secrets (Script Properties)

In the Apps Script editor: **Project Settings → Script Properties**, add:

| Property | Value | Notes |
| --- | --- | --- |
| `BOT_TOKEN` | the token from BotFather | required |
| `MY_CHAT_ID` | your numeric chat id | required, the allowlist |
| `GEMINI_API_KEY` | the AI Studio key | required |
| `WEBHOOK_SECRET` | any random string | optional, only if you use the webhook entry point |
| `GH_PAT` | fine-grained GitHub token, read-only Contents + Actions, 1-year expiry | optional, for the Watcher (Part G) |
| `GH_WEBHOOK_TOKEN` | any long random string | optional, authenticates the Watcher's webhook URL |

Or set them from the editor's console once:

```javascript
PropertiesService.getScriptProperties().setProperties({
  BOT_TOKEN: 'xxx',
  MY_CHAT_ID: '123456789',
  GEMINI_API_KEY: 'AIza...'
});
```

Nothing secret ever goes into the repo. The code reads them all at runtime via
`AppContext.secrets()` and `PropertiesService`.

## Part D · first run, from the Apps Script editor

Run these once from the editor (pick the function, click Run, approve the
permission prompts):

1. `setup()` · creates the base tabs, headers, default categories, dashboard, and
   formats the tabs (`tidySheets`, v52.1: bold frozen headers, column widths,
   date/number formats). On an **existing** sheet run `tidySheets` on its own.
2. `installPolling()` · installs the 1-minute polling trigger, the 4am backup
   sync, the 23:30 daily digest, and the Saturday 5am weekly deep backup, then
   sends you a “نظام السحب شغال ✅” message on Telegram.

Now send your bot: `50 مواصلات`. You should get a confirmation plus a runway
line (once a runway is set). Then run `/doctor` (wiring + security audit) and
`/selftest` (19 regression samples, all green) from Telegram. If nothing
happens, see the troubleshooting table below.

## Part E · run the tests locally

The repo has a test harness that fakes the whole Apps Script runtime in a
Node `vm`:

```bash
cd elm7fza_bot
node tests/run.js
```

Expected: `310 passed | 0 failed`. If you changed nothing and something is red,
stop and fix before deploying: the deploy pipeline hard-stops on red tests.

## Part F · GitHub + CI deployment

1. Create a **private** GitHub repo and push the code.
2. Repo **Settings → Secrets and variables → Actions**, add one secret:

   | Secret | Value |
   | --- | --- |
   | `CLASPRC_JSON` | the full JSON of `~/.clasprc.json` (clasp credentials, this is the deploy key) |

   Since v47 the Telegram report is sent by the Watcher on GAS, so `BOT_TOKEN`
   and `MY_CHAT_ID` are no longer GitHub secrets — they live only as Script
   Properties (Part C).

3. Push to `main`. The workflow (`.github/workflows/deploy.yml`) runs 6 steps:
   tests → auth → build payload → push to Google → verify byte-for-byte. A
   green run means Google received the exact code; the “✅ Deploy ناجح” message
   on Telegram comes ~20 minutes later from the Watcher (Part G) — so the
   Watcher must be active for reports to arrive. Docs-only pushes do not
   trigger a run: the workflow has a `paths` filter.

From now on the loop is: edit code → `./deploy.sh "what changed"` → wait for
the Telegram confirmation. Details in [DEPLOYMENT.md](DEPLOYMENT.md).

### Where does CLASPRC_JSON come from?

After `clasp login`, your machine holds `~/.clasprc.json` with an OAuth refresh
token. The CI's `auth.sh` exchanges it for a short-lived access token and
pushes with the Apps Script API. To rotate it: `clasp logout && clasp login`
on a trusted machine, then update the secret.

## Part G · the Watcher (optional safety net)

The CI pipeline is the primary deploy path. The Watcher (`src/GitHubWatcher.js`)
is a safety net on top of it, built around how you actually work: in bursts of a
few days, then silence for months. Nothing polls while you are away. GitHub
calls the script when `src/` changes, and the script checks once, 20 minutes
later:

| What happened on GitHub | What the Watcher does |
| --- | --- |
| Actions run succeeded | Telegram success report (version, commit, file count, getMe bot health), then records the sha |
| No run at all (workflow disabled, GitHub hiccup) | deploy from GAS: snapshot current code to Drive, download `src/` at that sha, push, verify byte-for-byte, report |
| Run failed after tests passed (auth, push, verify) | same fallback deploy |
| Tests themselves failed | alert only, never deploys (same rule as CI) |
| Change touched only `docs/`, `tests/`, `README` | ignored, not even a check |

Plus a daily heartbeat (one API call): if GitHub `HEAD` differs from the last
deployed sha it alerts once per commit. No spam.

### Setup (about 10 minutes)

1. **Script Properties** (Part C): add `GH_PAT` (fine-grained token, read-only
   *Contents* and *Actions* on this repo, expiry 1 year so it survives the quiet
   months) and `GH_WEBHOOK_TOKEN` (any long random string).
2. Push this version. In the editor, run **`ghdStatus`** once: Google asks you to
   approve the new `script.projects` scope (needed for the fallback deploy).
   The state report arrives on Telegram.
3. Run **`ghdSetup`**: creates the daily `ghdHeartbeat` trigger (10:00).
4. **Deploy → New deployment → Web app**: Execute as *Me*, access *Anyone*.
   Copy the `/exec` URL.
5. GitHub → repo **Settings → Webhooks → Add webhook**: Payload URL =
   `<exec-url>?token=<GH_WEBHOOK_TOKEN>`, content type JSON, event *Just the push
   event*.
6. Test: the webhook page → **Recent Deliveries** shows `200` with
   `{"ok":true,...}`. A push touching `src/` returns `action: scheduled`; a
   docs-only push returns `action: ignored`.

### The safety rules

- No HMAC: Apps Script does not expose request headers to `doPost`, so the secret
  lives in the URL token. Treat the URL like a password (anyone with admin access
  to the repo can see it).
- Before any fallback deploy the current code on Google is saved to a Drive
  folder `GHD snapshots`. Restore by copying the JSON back if anything looks wrong.
- Tests stay the gate: the Watcher reads the failed run's *Run tests* step and
  never deploys red code. The normal deploy keeps running in Actions; the
  Watcher is coverage, not a competitor.
- `GHD_CFG.AUTO_DEPLOY_ON_HEARTBEAT` is `false` by default: the daily check only
  alerts. Flip it to let the heartbeat deploy too.

## Weekly backups (the deep copy)

Three backup layers run by themselves — you never configure them by hand:

| Layer | When | What lands in the Drive folder `WalletBot DB` | Kept |
| --- | --- | --- | --- |
| Continuous sync | after every change | `transactions.jsonl.gz` (compressed, full ledger incl. cancellations) + `meta.json` | 1 (replaced) |
| Daily snapshot | 4am trigger | `wallet-snapshot-YYYY-MM-DD` — a full copy of the **entire spreadsheet file, every tab** | last 30 days |
| Weekly deep snapshot | Saturday 5am | `wallet-weekly-YYYY-MM-DD` — same full copy, separate archive | last 12 weeks |

Plus `/backup` from Telegram forces a sync + snapshot right now, and `/export`
downloads a live-rows CSV. The monthly log archive (12 months) keeps every
ERROR/WARN the bot ever wrote.

### Setting the weekly trigger from the GAS UI (no code)

`installPolling()` already creates the weekly trigger automatically (Saturday
5am). If you would rather pick the day and hour yourself from the Apps Script
editor, this is the manual path:

1. Open the Apps Script editor: from the Sheet **Extensions → Apps Script**, or
   [script.google.com](https://script.google.com) → your project.
2. In the left sidebar, click the **clock icon (Triggers)**.
3. Bottom right, click **+ Add Trigger**.
4. Fill the form exactly like this:
   - **Choose which function to run:** `weeklyBackup`
   - **Select event source:** *Time-driven*
   - **Select type of time based trigger:** *Week timer*
   - **Select day of week:** any day you like (Saturday by default)
   - **Select hour:** e.g. *5am to 6am* (early morning = quietest)
5. Click **Save**. Google may ask you to authorize the script the first time:
   choose your account → *Advanced* → *Go to project (unsafe)* → *Allow* (the
   standard prompt for your own unverified scripts).
6. Verify: the trigger now appears in the list with the flame/clock icon. The
   first time it fires (or when you run `/backup` manually) a
   `wallet-weekly-YYYY-MM-DD` file appears in the `WalletBot DB` Drive folder.

Two honest notes:

- Running `installPolling()` again later **resets** the weekly trigger to its
  default (Saturday 5am): it deletes any existing `weeklyBackup` trigger first,
  then recreates it. If you customized the schedule manually, just re-create it
  after calling `installPolling()`.
- The daily and weekly archives prune independently (`pruneByPrefix`), so a
  weekly cleanup never touches your daily snapshots and vice versa.

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Bot totally silent | trigger missing or died | run `installPolling()` again, or `/doctor` from Telegram |
| Bot answers others, not you | wrong `MY_CHAT_ID` | fix the Script Property |
| “مفيش عداد شغال” | no runway set yet | `/runway 2026-11-05 2026-11-30` |
| AI replies slow or queue messages | Gemini busy | normal, the queue retries for up to 12h |
| Deploy failed at tests | you broke a test | CI pushed nothing; fix locally with `node tests/run.js` |
| Deploy failed at verify | Google rejected the push | read the run log, usually a manifest issue |
| Duplicate rows | old version before v37 | update to latest; dedup is built in |

## What to customize first

- `CONFIG.DEFAULT_CATEGORIES` and `CATEGORY_AR_EN`: your own spending categories.
- `CONFIG.INTENTS.QUICK_MAP`: the Egyptian shortcuts you personally type most.
- `CONFIG.PERSON_MAP`: the people in your debt book, so spellings unify.
- The AI prompt: edit it live from Telegram with `/setprompt` (no redeploy), or
  see the `Prompts` tab.
- `STR` in Config.js: every sentence the bot says, Arabic and English.
