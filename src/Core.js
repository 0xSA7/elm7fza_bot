// ═══════════════ Shared kernel ═══════════════
// Layer: Kernel · errors + date/text utils + language + dedup + the version notice
class BotError extends Error {
  constructor(message, userMsg) {
    super(message);
    this.name = 'BotError';
    this.userMsg = userMsg || 'حدث خطأ مؤقت. / Something went wrong.';
  }
}
class HighDemandError extends BotError {
  constructor(detail) {
    super('RESOURCE_EXHAUSTED: ' + detail, 'سيرفرات جيميناي عليها ضغط، ابعت رسالتك تاني / AI servers busy, try again shortly.');
    this.name = 'HighDemandError';
  }
}
class GeminiError extends BotError {
  constructor(status, detail) {
    super('Gemini_' + status + ': ' + detail, 'خطأ في الذكاء الاصطناعي / AI processing error.');
    this.name = 'GeminiError';
  }
}
class TelegramApiError extends BotError {
  constructor(method, status, body) {
    body = String(body);
    super('TG_' + method + '_HTTP' + status + ': ' + body.slice(0, 300), 'فشل التواصل مع تليجرام / Telegram API error.');
    this.name = 'TelegramApiError';
    this.isWebhookConflict = /while webhook is active/i.test(body);
    this.isConcurrentPoll = /terminated by other getUpdates/i.test(body);
  }
}
class FileDownloadError extends BotError {
  constructor(detail) {
    super('GETFILE_FAILED: ' + detail, 'مش قادر أوصل للملف / Could not download the file.');
    this.name = 'FileDownloadError';
  }
}
function isTransient(err) {
  if (err instanceof HighDemandError) return true;   // 429/503 Gemini under load
  if (err instanceof GeminiError) return true;       // HTTP errors from Gemini
  if (err instanceof BotError) return false;         // our own logic errors
  return true;                                       // raw network errors (address unavailable...)
}
// ── the language service: instant detection + remembering the chat's last language ──
class LanguageService {
  constructor(props) { this.props = props; }
  detect(text) { return /[\u0600-\u06FF]/.test(String(text || '')) ? 'ar' : 'en'; }
  set(lang) { try { this.props.setProperty('USER_LANG', lang); } catch (e) {} }
  get() {
    try { return this.props.getProperty('USER_LANG') || 'ar'; } catch (e) { return 'ar'; }
  }
}

const DateUtils = {
  tz: Session.getScriptTimeZone(),
  today(offsetDays) {
    const d = new Date();
    d.setDate(d.getDate() + (offsetDays || 0));
    return Utilities.formatDate(d, this.tz, 'yyyy-MM-dd');
  },
  month(offsetMonths) {
    const d = new Date();
    d.setMonth(d.getMonth() + (offsetMonths || 0));
    return Utilities.formatDate(d, this.tz, 'yyyy-MM');
  },
  now() { return Utilities.formatDate(new Date(), this.tz, 'yyyy-MM-dd HH:mm:ss'); },
  normalizeCell(value) {
    return value instanceof Date ? Utilities.formatDate(value, this.tz, 'yyyy-MM-dd') : String(value);
  },
  normalizeIso(s) {
    if (!s) return this.today();
    const m = String(s).match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : this.today();
  },
  // 📅 a short yearless date for display only (the sheet stores full yyyy-MM-dd as-is)
  shortDate(s) {
    const m = String(s || '').match(/\d{4}-(\d{1,2})-(\d{1,2})/);
    return m ? ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2) : String(s || '');
  },
  // 🛫 v47: the same day N months later (with month-end clamping: 01-31 + 1 month = 02-28)
  addMonthsIso(s, n) {
    const m = String(s || '').match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!m) return this.today();
    const t = new Date(Number(m[1]), Number(m[2]) - 1 + (n || 0), 1);
    const lastDay = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    t.setDate(Math.min(Number(m[3]), lastDay));
    return Utilities.formatDate(t, this.tz, 'yyyy-MM-dd');
  }
};

const TextUtils = {
  
  // 💱 v47: fractions really show (28.66 USD), and whole numbers stay formatted (1,500)
  fmt(n) {
    const v = Number(n) || 0;
    return Math.round(v) === v
      ? Math.round(v).toLocaleString('en-US')
      : v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  },
  esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  },
  safeJson(s) {
    if (!s) return {};
    try { return JSON.parse(s); } catch (e) {}
    const m = String(s).match(/\{[\s\S]*\}/);
    if (!m) return {};
    try { return JSON.parse(m[0]); } catch (e) { return {}; }
  },
  buttonKey(s) {
    return String(s).replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
  }
};/**
 * Canonical person name:
 *   1. Arabic family variants -> canonical (mom -> Mother) [generic words from CONFIG.PERSON_MAP]
 *   2. friend names -> canonical from Script Properties (PERSON_ALIASES as JSON)
 *   3. Any casing of a canonical name -> canonical (mother -> Mother)
 * any new name passes through as-is. Real names are never written in the code.
 */
// read once per execution (names rarely change);
// the tests call __resetPersonCaches() after changing PERSON_ALIASES.
let _personCache = { raw: null, map: null, ci: null, ciRaw: null };
function __resetPersonCaches() { _personCache = { raw: null, map: null, ci: null, ciRaw: null }; }

function _personAliases() {
  if (_personCache.raw !== null) return _personCache.map;
  let raw = '';
  try {
    raw = String(PropertiesService.getScriptProperties().getProperty('PERSON_ALIASES') || '');
  } catch (e) { raw = ''; }
  const parsed = raw ? TextUtils.safeJson(raw) : {};
  const map = {};
  Object.keys(parsed || {}).forEach(function (k) {
    const v = parsed[k];
    if (typeof v === 'string' && v.trim()) map[String(k).trim()] = v.trim();
  });
  _personCache.raw = raw;
  _personCache.map = map;
  return map;
}

function _personMap() {
  const base = (typeof PERSON_MAP !== 'undefined' && PERSON_MAP) ? PERSON_MAP
    : ((typeof CONFIG !== 'undefined' && CONFIG && CONFIG.PERSON_MAP) ? CONFIG.PERSON_MAP : {});
  const extra = _personAliases();
  if (!extra || !Object.keys(extra).length) return base;
  const merged = {};
  Object.keys(base).forEach(function (k) { merged[k] = base[k]; });
  Object.keys(extra).forEach(function (k) { merged[k] = extra[k]; });
  return merged;
}

function _personCiIndex() {
  _personAliases();                       // makes _personCache.raw ready for the check
  if (_personCache.ci && _personCache.ciRaw === _personCache.raw) return _personCache.ci;
  const map = _personMap();
  const idx = {};
  Object.keys(map).forEach(function (k) {
    idx[k.toLowerCase()] = map[k];
    idx[String(map[k]).toLowerCase()] = map[k];
  });
  _personCache.ci = idx;
  _personCache.ciRaw = _personCache.raw;
  return idx;
}

function canonicalPerson(raw) {
  if (raw === null || raw === undefined) return raw;
  const name = String(raw).trim();
  if (!name) return name;
  const map = _personMap();
  const normalized = (typeof norm === 'function') ? norm(name) : name;
  const direct = map[name] || map[normalized];
  if (direct) return direct;
  return _personCiIndex()[name.toLowerCase()] || name;
}

// ═══ 🎛️ v54: feature flags · the owner's remote control over what runs ═══
// Core features are welded on (a bot that cannot save is not a bot). Optional features
// read their override from the FEATURES Script Property, defaulting to CONFIG.FEATURES.
// "soon" features are refused politely: they exist on the switchboard before they exist.
const FeatureFlags = {
  _cache: null,
  _overrides() {
    if (this._cache !== null) return this._cache;
    let over = {};
    try { over = TextUtils.safeJson(
      PropertiesService.getScriptProperties().getProperty('FEATURES') || ''); } catch (e) {}
    this._cache = (over && typeof over === 'object') ? over : {};
    return this._cache;
  },
  isCore(key) {
    return (CONFIG.FEATURES.CORE || []).indexOf(key) !== -1;
  },
  isEnabled(key) {
    if (this.isCore(key)) return true;                       // welded on
    const opt = (CONFIG.FEATURES.OPTIONAL || {})[key];
    if (!opt) return false;                                  // unknown feature = off
    const over = this._overrides();
    return key in over ? !!over[key] : !!opt.def;
  },
  // 🔧 v68 (the 12/9 log): the owner typed /features invest off and got the silent generic
  // footer - the switchboard only understood internal keys (investments) while its own board
  // speaks command names (/invest) and Arabic labels. resolve() now understands BOTH sides:
  // the internal key, the command name, and the Arabic name, so the remote control speaks
  // the same language as the menu it came from.
  ALIASES: {
    'invest': 'investments', 'investment': 'investments', 'استثمار': 'investments',
    'card': 'credit_card', 'credit': 'credit_card', 'cashback': 'credit_card', 'كريديت': 'credit_card',
    'status': 'status_board', 'position': 'status_board',
    'حالة': 'status_board', 'حاله': 'status_board',   // «الحالة» works too: resolve() strips the leading «ال»
    'install': 'installments', 'installment': 'installments', 'installments': 'installments',
      'اقساط': 'installments', 'التزامات': 'installments',
    'preauth': 'preauth', 'pre': 'preauth', 'حجز': 'preauth',
    'zakat': 'zakat', 'زكاة': 'zakat',
    'whatif': 'whatif', 'محاكاة': 'whatif',
    'audit': 'audit', 'مراجعة': 'audit',
    'budget': 'hybrid_budget', 'ميزانية': 'hybrid_budget',
    'statement': 'statements', 'statements': 'statements', 'كشف': 'statements', 'كشوف': 'statements',
    'report': 'month_report', 'تقرير': 'month_report',
    'close': 'monthly_close', 'قفل': 'monthly_close',
    'search': 'search_modes', 'بحث': 'search_modes',
    'anomaly': 'anomaly_alert', 'شذوذ': 'anomaly_alert', 'تنبيه': 'anomaly_alert'
  },
  _normAlias(s) {
    return String(s || '').toLowerCase()
      .replace(/[\u064B-\u0652\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim();
  },
  _aliasIndex() {
    if (this._aliasesCache) return this._aliasesCache;
    const idx = {}, norm = this._normAlias, src = this.ALIASES || {};
    Object.keys(src).forEach(function (k) { idx[norm(k)] = src[k]; });
    this._aliasesCache = idx;
    return idx;
  },
  // the internal key, a command-style alias, or an Arabic name → the internal key; '' when unknown
  resolve(rawKey) {
    const opts = CONFIG.FEATURES.OPTIONAL || {};
    const k = String(rawKey || '').trim().toLowerCase().replace(/^\//, '');
    if (!k) return '';
    if (opts[k]) return k;                                   // the internal key as-is
    const nk = this._normAlias(k).replace(/^ال/, '');        // «الاستثمار» → «استثمار»
    if (opts[nk]) return nk;
    const hit = this._aliasIndex()[nk];
    return (hit && opts[hit]) ? hit : '';
  },
  // returns true on success; a string is the refusal reason
  set(key, on) {
    key = this.resolve(key) || String(key || '').toLowerCase();   // 🔧 v68: aliases honored here too
    const opt = (CONFIG.FEATURES.OPTIONAL || {})[key];
    if (this.isCore(key)) return 'core';
    if (!opt) return 'unknown';
    if (opt.soon) return 'soon';
    const over = this._overrides();
    over[key] = !!on;
    PropertiesService.getScriptProperties().setProperty('FEATURES', JSON.stringify(over));
    this._cache = over;
    return true;
  },
  list() {
    const over = this._overrides();
    return Object.keys(CONFIG.FEATURES.OPTIONAL || {}).map(function (k) {
      const o = CONFIG.FEATURES.OPTIONAL[k];
      return { key: k, label: o.label, on: (k in over) ? !!over[k] : !!o.def, soon: !!o.soon };
    });
  },
  reset() {
    PropertiesService.getScriptProperties().deleteProperty('FEATURES');
    this._cache = {};
  }
};

// ═══ 🧠 v51: the personal category dictionary (design plan §5.4) ═══
// every reply correction is a learning chance: fix a word's category once and the rule is saved
// in Script Properties (CATEGORY_HINTS) and applied locally immediately, without the AI.
// a small inspectable dictionary: /hints to view, /hints reset to clear.
let _hintsCache = { raw: null, map: null };
function __resetHintsCache() { _hintsCache = { raw: null, map: null }; }

function getCategoryHints() {
  if (_hintsCache.raw !== null) return _hintsCache.map;
  let raw = '';
  try {
    raw = String(PropertiesService.getScriptProperties().getProperty('CATEGORY_HINTS') || '');
  } catch (e) { raw = ''; }
  const parsed = raw ? TextUtils.safeJson(raw) : {};
  const map = {};
  Object.keys(parsed || {}).forEach(function (k) {
    const v = parsed[k];
    if (typeof v === 'string' && v.trim()) map[String(k).trim()] = v.trim();
  });
  _hintsCache.raw = raw;
  _hintsCache.map = map;
  return map;
}

// 🧠 a cap so the dictionary cannot grow forever: the oldest rule is dropped
const CATEGORY_HINTS_MAX = 60;
function saveCategoryHint(word, category) {
  const w = String(word || '').trim(), c = String(category || '').trim();
  if (!w || w.length < 2 || !c) return false;
  const map = getCategoryHints();
  map[w] = c;
  const keys = Object.keys(map);
  while (keys.length > CATEGORY_HINTS_MAX) { delete map[keys.shift()]; }
  try {
    PropertiesService.getScriptProperties().setProperty('CATEGORY_HINTS', JSON.stringify(map));
    __resetHintsCache();
  } catch (e) { return false; }
  return true;
}

function clearCategoryHints() {
  try {
    PropertiesService.getScriptProperties().deleteProperty('CATEGORY_HINTS');
  } catch (e) {}
  __resetHintsCache();
}

// ═══ 🔗 v71: the hold reason links (HOLD_REASON_LINKS in Script Properties) ═══
// the 14/12 incident's second half: «جمعية هي هي نفس جمعية معايا» got a bare «تمام، فهمت»
// and the ledger kept listing the SAME gam'eya as two different reasons. A link is a
// learned truth: two spellings, one reason - saved on the holds card reply
// («جمعية هي نفس جمعية معايا») or from the AI (root hold_links), stored alias→canonical,
// read-only over the sheet (the rows keep their original notes, only the DISPLAY groups).
// The same inspectable pattern as CATEGORY_HINTS: capped, cached, removable.
let _reasonLinksCache = { raw: null, map: null };
function __resetReasonLinksCache() { _reasonLinksCache = { raw: null, map: null }; }

function getHoldReasonLinks() {
  if (_reasonLinksCache.raw !== null) return _reasonLinksCache.map;
  let raw = '';
  try {
    raw = String(PropertiesService.getScriptProperties().getProperty('HOLD_REASON_LINKS') || '');
  } catch (e) { raw = ''; }
  const parsed = raw ? TextUtils.safeJson(raw) : {};
  const map = {};
  Object.keys(parsed || {}).forEach(function (k) {
    const v = parsed[k];
    if (typeof v === 'string' && v.trim() && k.trim()) map[k.trim()] = v.trim();
  });
  _reasonLinksCache.raw = raw;
  _reasonLinksCache.map = map;
  return map;
}

const REASON_LINKS_MAX = 40;
// saveHoldReasonLink(a, b): the SHORTER spelling becomes the canonical (deterministic),
// the longer becomes its alias; an alias re-linked later points at the newest canonical.
function saveHoldReasonLink(a, b) {
  const na = normBoardText(a).replace(/\s/g, ''), nb = normBoardText(b).replace(/\s/g, '');
  if (!na || !nb || na === nb) return false;
  const canonical = na.length <= nb.length ? na : nb;
  const alias = na.length <= nb.length ? nb : na;
  const map = getHoldReasonLinks();
  map[alias] = canonical;
  const keys = Object.keys(map);
  while (keys.length > REASON_LINKS_MAX) { delete map[keys.shift()]; }
  try {
    PropertiesService.getScriptProperties().setProperty('HOLD_REASON_LINKS', JSON.stringify(map));
    __resetReasonLinksCache();
  } catch (e) { return false; }
  return true;
}

// removeHoldReasonLink(word): every link whose alias or canonical carries the word dies.
// Returns how many went, so the card can say the truth («اتشال الربط» / «مكانش في ربط»).
function removeHoldReasonLink(word) {
  const w = normBoardText(word).replace(/\s/g, '');
  if (!w) return 0;
  const map = getHoldReasonLinks();
  const gone = Object.keys(map).filter(function (k) {
    return k.indexOf(w) !== -1 || String(map[k]).indexOf(w) !== -1;
  });
  gone.forEach(function (k) { delete map[k]; });
  if (!gone.length) return 0;
  try {
    PropertiesService.getScriptProperties().setProperty('HOLD_REASON_LINKS', JSON.stringify(map));
    __resetReasonLinksCache();
  } catch (e) { return gone.length; }
  return gone.length;
}

// canonHoldReason(note): the reason's canonical spelling - normalize, then follow the
// link chain (max 5 hops, a cycle can never loop). Two rows whose canon matches are
// ONE reason everywhere: the ledger groups them, the AI context shows them merged,
// and a return whose note names the reason closes those holds first.
function canonHoldReason(note) {
  const n = normBoardText(note).replace(/\s/g, '');
  if (!n) return '';
  const links = getHoldReasonLinks();
  let cur = n, guard = 0;
  while (links[cur] && guard++ < 5) cur = links[cur];
  return cur;
}

// ═══ 🔍 v64: the audit reply-links registry ═══
// /audit re-sends each suspicious group as its own card message; the card's bot message
// id is linked here to the group's original message id, so a REPLY to the card reaches
// the exact same edit engine as a reply to the original message (fix or «امسح»).
// Stored in Script Properties as JSON, pruned to the newest LINKS_MAX entries by
// timestamp (an old card whose link fell out simply stops being a reply target).
let _auditLinksCache = { raw: null, map: null };
function __resetAuditLinksCache() { _auditLinksCache = { raw: null, map: null }; }
function auditLinksMap() {
  if (_auditLinksCache.raw !== null) return _auditLinksCache.map;
  let raw = '';
  try {
    raw = String(PropertiesService.getScriptProperties().getProperty('AUDIT_LINKS') || '');
  } catch (e) { raw = ''; }
  const parsed = raw ? TextUtils.safeJson(raw) : {};
  const map = {};
  Object.keys(parsed || {}).forEach(function (k) {
    const v = parsed[k];
    if (v && typeof v === 'object' && v.mid) map[String(k)] = { mid: String(v.mid), at: Number(v.at) || 0 };
  });
  _auditLinksCache.raw = raw;
  _auditLinksCache.map = map;
  return map;
}
function saveAuditLink(botMid, rootMid) {
  if (!botMid || !rootMid) return false;
  const cap = (CONFIG.AUDIT && CONFIG.AUDIT.LINKS_MAX) || 100;
  const map = auditLinksMap();
  map[String(botMid)] = { mid: String(rootMid), at: new Date().getTime() };
  const keys = Object.keys(map);
  if (keys.length > cap) {
    keys.sort(function (a, b) { return map[a].at - map[b].at; })
        .slice(0, keys.length - cap)
        .forEach(function (k) { delete map[k]; });
  }
  try {
    PropertiesService.getScriptProperties().setProperty('AUDIT_LINKS', JSON.stringify(map));
    __resetAuditLinksCache();
  } catch (e) { return false; }
  return true;
}
function resolveAuditLink(botMid) {
  const hit = auditLinksMap()[String(botMid)];
  return hit ? hit.mid : null;
}

// ═══ 🔍 v69: the board reply-links registry ═══
// The boards are not groups, so they never fit the AUDIT_LINKS registry (which maps a card
// to a group's root message id). A board card - the /debts book for now - carries its own
// registry: the card's bot message id → the board's type. A REPLY to the board card enters
// the board handler (person + action in plain Egyptian), so the 12/12 incident
// («عبدالرحمن ملهوش حاجة عندي» answered with a lip-service «تمام» while nothing was
// written) can never repeat: a board reply either performs a real write or asks a precise question.
// Stored in Script Properties as JSON, pruned to the newest BOARD.LINKS_MAX entries.
// 💬 v69: the SAVE/EDIT/VOID confirmation cards ride the AUDIT_LINKS registry instead
// (saveAuditLink), because they ARE groups: a reply to the bot's own confirmation card
// reaches the same edit engine as a reply to the original message - the owner answers
// on the card in front of him, never on a scroll hunt.
let _boardLinksCache = { raw: null, map: null };
function __resetBoardLinksCache() { _boardLinksCache = { raw: null, map: null }; }
function boardLinksMap() {
  if (_boardLinksCache.raw !== null) return _boardLinksCache.map;
  let raw = '';
  try {
    raw = String(PropertiesService.getScriptProperties().getProperty('BOARD_LINKS') || '');
  } catch (e) { raw = ''; }
  const parsed = raw ? TextUtils.safeJson(raw) : {};
  const map = {};
  Object.keys(parsed || {}).forEach(function (k) {
    const v = parsed[k];
    if (v && typeof v === 'object' && v.type) map[String(k)] = { type: String(v.type), at: Number(v.at) || 0 };
  });
  _boardLinksCache.raw = raw;
  _boardLinksCache.map = map;
  return map;
}
function saveBoardLink(botMid, type) {
  if (!botMid || !type) return false;
  const cap = (CONFIG.BOARD && CONFIG.BOARD.LINKS_MAX) || 30;
  const map = boardLinksMap();
  map[String(botMid)] = { type: String(type), at: new Date().getTime() };
  const keys = Object.keys(map);
  if (keys.length > cap) {
    keys.sort(function (a, b) { return map[a].at - map[b].at; })
        .slice(0, keys.length - cap)
        .forEach(function (k) { delete map[k]; });
  }
  try {
    PropertiesService.getScriptProperties().setProperty('BOARD_LINKS', JSON.stringify(map));
    __resetBoardLinksCache();
  } catch (e) { return false; }
  return true;
}
function resolveBoardLink(botMid) {
  const hit = boardLinksMap()[String(botMid)];
  return hit ? hit.type : null;
}

// ═══ 👌 v68: the audit ack registry ═══
// The 12/9 log: the review board flagged 52 «مكرر» on a 253-row ledger and most were the
// owner's daily commute - and a false card could never be dismissed, it just came back
// with every /audit. A REPLY saying «عادي» (it's fine) now retires the group for good:
// its message id lands here and the scan never flags its rows again, for any reason.
// Stored in Script Properties as JSON, pruned to the newest ACK_MAX entries by timestamp.
let _auditAckCache = { raw: null, map: null };
function __resetAuditAckCache() { _auditAckCache = { raw: null, map: null }; }
function auditAckMap() {
  if (_auditAckCache.raw !== null) return _auditAckCache.map;
  let raw = '';
  try {
    raw = String(PropertiesService.getScriptProperties().getProperty('AUDIT_ACKED') || '');
  } catch (e) { raw = ''; }
  const parsed = raw ? TextUtils.safeJson(raw) : {};
  const map = {};
  Object.keys(parsed || {}).forEach(function (k) {
    const v = Number(parsed[k]);
    if (isFinite(v)) map[String(k)] = v;
  });
  _auditAckCache.raw = raw;
  _auditAckCache.map = map;
  return map;
}
function auditAckedMids() { return Object.keys(auditAckMap()); }
function saveAuditAck(rootMid) {
  if (!rootMid) return false;
  const cap = (CONFIG.AUDIT && CONFIG.AUDIT.ACK_MAX) || 200;
  const map = auditAckMap();
  map[String(rootMid)] = new Date().getTime();
  const keys = Object.keys(map);
  if (keys.length > cap) {
    keys.sort(function (a, b) { return map[a] - map[b]; })
        .slice(0, keys.length - cap)
        .forEach(function (k) { delete map[k]; });
  }
  try {
    PropertiesService.getScriptProperties().setProperty('AUDIT_ACKED', JSON.stringify(map));
    __resetAuditAckCache();
  } catch (e) { return false; }
  return true;
}

// 👌 v68: an edit or a «امسح» replaces the group's data, so an old «عادي» blessing is stale:
//    the corrected rows deserve a fresh review if they ever look suspicious again
function clearAuditAck(rootMid) {
  if (!rootMid) return false;
  const map = auditAckMap();
  const k = String(rootMid);
  if (!(k in map)) return false;
  delete map[k];
  try {
    PropertiesService.getScriptProperties().setProperty('AUDIT_ACKED', JSON.stringify(map));
    __resetAuditAckCache();
  } catch (e) { return false; }
  return true;
}

// 👤 v51: add a new spelling for a known person (alias) into PERSON_ALIASES
//    (the same storage canonicalPerson reads, so unification works from the next execution)
function savePersonAlias(alias, canonical) {
  const a = String(alias || '').trim(), c = String(canonical || '').trim();
  if (!a || !c || a === c) return false;
  let map = {};
  try {
    map = TextUtils.safeJson(String(
      PropertiesService.getScriptProperties().getProperty('PERSON_ALIASES') || '')) || {};
  } catch (e) { map = {}; }
  if (map[a]) return false;                      // this spelling already has a rule
  map[a] = c;
  try {
    PropertiesService.getScriptProperties().setProperty('PERSON_ALIASES', JSON.stringify(map));
    __resetPersonCaches();
  } catch (e) { return false; }
  return true;
}

// 🗂️ v51: the closed category list (design plan §5.3) · the defaults + the Categories tab;
//    no new category ever comes out of the AI: an unknown one is recorded as «Other» with a review flag.
//    memoized once per execution + a reset hook for the tests.
let _catCache = null;
function __resetCategoryCache() { _catCache = null; }
function knownCategories() {
  if (_catCache) return _catCache;
  const set = {};
  (CONFIG.DEFAULT_CATEGORIES || []).forEach(function (c) { set[String(c).toLowerCase()] = c; });
  try {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEETS.CATEGORIES);
    if (sh && sh.getLastRow() >= 2) {
      sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r) {
        const v = String(r[0]).trim();
        if (v) set[v.toLowerCase()] = v;
      });
    }
  } catch (e) {}
  _catCache = set;
  return set;
}
function isKnownCategory(name) {
  return Object.prototype.hasOwnProperty.call(knownCategories(), String(name || '').trim().toLowerCase());
}
class UpdateDeduper {
  constructor(props) { this.props = props; }
  seen(updateId) {
    if (!updateId) return false;
    try {
      if (CacheService.getScriptCache().get('upd_' + updateId)) return true;
      const last = Number(this.props.getProperty('LAST_UPDATE_ID') || 0);
      return updateId < last;
    } catch (e) { return false; }
  }
  mark(updateId) {
    if (!updateId) return;
    try {
      CacheService.getScriptCache().put('upd_' + updateId, '1', 600);
      const last = Number(this.props.getProperty('LAST_UPDATE_ID') || 0);
      if (updateId > last) this.props.setProperty('LAST_UPDATE_ID', String(updateId));
    } catch (e) {}
  }
}

class VersionNotifier {
  constructor(props, telegram, chatId) {
    this.props = props; this.telegram = telegram; this.chatId = chatId;
  }
  maybeNotify() {
    try {
      const cache = CacheService.getScriptCache();
      const key = 'VER_OK_' + CONFIG.VERSION;
      if (cache.get(key)) return;
      this.syncMenu();          // 📋 make sure the menu is complete, once per new version
      const saved = Number(this.props.getProperty('STORED_VERSION') || 0);
      if (CONFIG.VERSION > saved) {
        const text = CHANGELOG[CONFIG.VERSION] || ('🚀 <b>Version ' + CONFIG.VERSION + '</b>');
        this.telegram.send(this.chatId, text, { parse_mode: 'HTML' });
      }
      this.props.setProperty('STORED_VERSION', String(CONFIG.VERSION));
      cache.put(key, '1', 21600);
    } catch (e) {}
  }

  // 📋 menu self-heal: if Telegram carries fewer commands than CONFIG → re-register them
  //    (this is what keeps the menu from staying empty, whatever happens)
  syncMenu() {
    try {
      const list = CONFIG.COMMAND_MENU || [];
      if (!list.length) return;
      const cur = this.telegram.api('getMyCommands', {});
      const n = (cur && cur.result) ? cur.result.length : 0;
      // v53.3: the menu follows CONFIG's ORDER too (ordered by real usage), not just its
      //    size: Telegram's actual order is compared to CONFIG's, and a difference
      //    re-registers silently; only a short menu still gets the loud "اتصلح" message
      const sig = list.map(function (c) { return c.command; }).join(',');
      const remoteSig = (cur && cur.result)
        ? cur.result.map(function (c) { return c.command; }).join(',') : '';
      if (remoteSig === sig) return;                       // the menu is complete and ordered
      const missing = n < list.length;
      this.telegram.api('setMyCommands', { commands: list });
      if (missing) this.telegram.send(this.chatId,
        '📋 المنيو اتصلاح واتسجل فيه ' + list.length + ' أمر ✅\nاكتب / أو افتح زرار الـ Menu وشوفها');
    } catch (e) {}
  }
}
