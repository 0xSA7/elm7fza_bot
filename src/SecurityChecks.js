// ═══════════════ Security checks ═══════════════
// Layer: Diagnostics · the quick security audit /doctor runs (v53).
//
// Four questions, each a pure helper so it is testable, plus one collector the
// doctor calls. Every probe is guarded: the doctor must never crash because a
// service is unavailable in a given environment.
//   1. secrets: BOT_TOKEN, GEMINI_API_KEY and MY_CHAT_ID live in Script Properties
//   2. logs:    no bot token shape anywhere in the Log tab (tokens never belong there)
//   3. sharing: the spreadsheet is not shared with anyone / anyone with the link
//   4. web app: if doPost is deployed (the CI watcher needs it), it must be
//      protected by WEBHOOK_SECRET; an open doPost without a secret is a hole

// Telegram bot token shape: <numeric id>:<30-60 chars>, the same shape TOKEN_SCRUB hides
const BOT_TOKEN_PATTERN = /\d{8,12}:[A-Za-z0-9_-]{30,60}/;

// Counts the log rows that carry a bot token (one hit per row is enough)
function findBotTokenInRows(rows) {
  let hits = 0;
  (rows || []).forEach(function (r) {
    for (let i = 0; i < r.length; i++) {
      const v = r[i];
      if (v !== null && v !== undefined && BOT_TOKEN_PATTERN.test(String(v))) { hits++; break; }
    }
  });
  return hits;
}

// Names of the required Script Properties that are empty or missing
function missingSecrets(props) {
  const required = ['BOT_TOKEN', 'GEMINI_API_KEY', 'MY_CHAT_ID'];
  return required.filter(function (k) { return !String(props.getProperty(k) || '').trim(); });
}

// Drive sharing access → PRIVATE / LINK / PUBLIC / RESTRICTED / UNKNOWN
function sharingLevel(access) {
  const A = (typeof DriveApp !== 'undefined' && DriveApp.Access) || {};
  const is = function (v) { return v !== undefined && access === v; };   // enum identity in GAS
  if (access === 'ANYONE' || is(A.ANYONE)) return 'PUBLIC';
  if (access === 'ANYONE_WITH_LINK' || is(A.ANYONE_WITH_LINK)) return 'LINK';
  if (access === undefined || access === null || access === '') return 'UNKNOWN';
  return 'RESTRICTED';   // PRIVATE, ANYONE_IN_DOMAIN, DOMAIN_WITH_LINK
}

// Collects the audit from the live services
function collectSecurityAudit() {
  const props = AppContext.props();
  const out = { missing: [], tokenRows: 0, sharing: 'UNKNOWN', webApp: 'n/a', webAppProtected: true };
  out.missing = missingSecrets(props);
  try { out.tokenRows = findBotTokenInRows(AppContext.logRepo().readAll()); } catch (e) {}
  try {
    const file = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId());
    if (file && typeof file.getSharingAccess === 'function')
      out.sharing = sharingLevel(file.getSharingAccess());
  } catch (e) {}
  try {
    if (typeof ScriptApp.getService === 'function') {
      const svc = ScriptApp.getService();
      out.webApp = svc.isEnabled() ? 'enabled' : 'disabled';
      out.webAppProtected = !!String(props.getProperty('WEBHOOK_SECRET') || '').trim();
    }
  } catch (e) {}
  return out;
}

// Human-readable verdicts for the doctor; empty detail = green
function securityVerdicts(audit) {
  const a = audit || {};
  return [
    { name: 'الأمان: التوكنات في Script Properties',
      problem: a.missing && a.missing.length ? 'ناقص: ' + a.missing.join('، ') : '' },
    { name: 'الأمان: مفيش توكن في سجل اللوق',
      problem: a.tokenRows ? a.tokenRows + ' صف فيه شكل التوكن · شغّل scrubLogTokens من المحرر وبعدها لف التوكن' : '' },
    { name: 'الأمان: الشيت مش مشارك للعامة (' + a.sharing + ')',
      problem: (a.sharing === 'PUBLIC' || a.sharing === 'LINK') ? 'المشاركة ' + a.sharing + ' · اقفلها من زرار Share' : '' },
    { name: 'الأمان: الويب اب مقفول أو محمي بسر (' + a.webApp + ')',
      problem: (a.webApp === 'enabled' && !a.webAppProtected) ? 'doPost مفعّل من غير WEBHOOK_SECRET' : '' }
  ];
}
