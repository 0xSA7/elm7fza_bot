// ═══════════════ Telegram commands ═══════════════
// Layer: Routing · registering the commands + status reports + manual debt entry
function registerCommands(registry) {
  const send = (d, m, text, extra) => d.telegram.send(m.chat.id, text, extra);
  const HTML = { parse_mode: 'HTML' };

  registry
    .register('start',  (d, m) => send(d, m, MESSAGES.HELP[d.lang.get()] || MESSAGES.HELP.ar,
                                       Object.assign({ reply_markup: KEYBOARD }, HTML)))
    .register('help',   (d, m) => send(d, m, MESSAGES.HELP[d.lang.get()] || MESSAGES.HELP.ar,
                                       Object.assign({ reply_markup: KEYBOARD }, HTML)))
    .register('ping',   (d, m) => send(d, m, '🏓 Pong!'))
    .register('lang',   (d, m, a) => {
      const l = (a || '').trim().toLowerCase();
      if (l === 'ar' || l === 'en') {
        d.lang.set(l);
        send(d, m, l === 'ar' ? 'تمام، هستخدم العربي ✅' : 'OK, switching to English ✅');
      } else send(d, m, 'Usage: <code>/lang ar</code> or <code>/lang en</code>', HTML);
    })
    .register('today',  (d, m) => send(d, m, d.finance.today()))
    .register('week',   (d, m) => send(d, m, d.finance.week()))
    .register('month',  (d, m) => send(d, m, d.finance.month()))
    .register('stats',  (d, m) => send(d, m, d.finance.stats()))
    .register('top',    (d, m) => send(d, m, d.finance.topExpenses(), HTML))
    .register('budget', (d, m, a) => budgetCommand(d, m, a))    // 🧮 v60: the hybrid budget (flag: hybrid_budget)
    .register('runway', (d, m, a) => {
      const parts = String(a || '').trim().split(/\s+/).filter(String);
      const lang = d.lang.get();
      if (!parts.length) {
        // 📊 full report: received, spent, left + reserved + the spending plan; the column self-heals
        try { d.runway.refreshAmount(d.txRepo); } catch (e) {}
        const st = d.finance.runwayStatus();
        if (!st) return send(d, m, I18n.t('runwayNone', lang), HTML);
        let text = I18n.t('runwayReport', lang, {
          start: DateUtils.shortDate(st.start), end: DateUtils.shortDate(st.end),
          in: TextUtils.fmt(st.inSince), out: TextUtils.fmt(st.spentSince)
        });
        // 💳 v53.3: every movement that touched the pocket gets its line before «الباقي»,
        //    so the owner can reconcile 25,500 - 3,690 - 12,050 = 9,760 by eye
        if (Math.abs(st.debtNet) >= 0.5)
          text += '\n' + I18n.t('runwayDebt', lang, {
            v: (st.debtNet < 0 ? '−' : '+') + TextUtils.fmt(Math.abs(st.debtNet)) });
        if (st.loanFunded >= 0.5)
          text += '\n' + I18n.t('runwayLoan', lang, { v: TextUtils.fmt(st.loanFunded) });
        // ✋ v47: reserved (holds and earmarks) gets its own line
        if (st.reserved >= 0.5)
          text += '\n' + I18n.t('runwayHold', lang, { v: TextUtils.fmt(st.reserved) });
        text += '\n' + I18n.t('runwayLeft', lang, {
          left: TextUtils.fmt(st.remaining), daily: TextUtils.fmt(st.allowed),
          n: st.daysLeft, icon: st.icon });
        // 📋 v47: the full spending plan under the report
        const plan = d.finance.runwayPlanStatus();
        if (plan) {
          text += '\n\n' + I18n.t('planTitle', lang, { in: TextUtils.fmt(plan.income) });
          plan.buckets.forEach(b => {
            text += '\n' + I18n.t('planBucket', lang, { label: b.label, pct: b.pct,
              budget: TextUtils.fmt(b.budget), spent: TextUtils.fmt(b.spent) }) + (b.over ? ' 🚨' : '');
          });
        }
        return send(d, m, text, HTML);
      }
      if (['off', 'cancel', 'الغاء', 'إلغاء', 'وقف'].indexOf(parts[0].toLowerCase()) !== -1) {
        d.runway.closeAll();
        return send(d, m, I18n.t('runwayCancel', lang));
      }
      const end = DateUtils.normalizeIso(parts[parts.length - 1]);
      const start = parts.length > 1 ? DateUtils.normalizeIso(parts[0]) : DateUtils.today();
      d.runway.set(start, end, 0);
      try { d.runway.refreshAmount(d.txRepo); } catch (e) {}   // 💵 Amount = actual received cash, not zero
      send(d, m, '✈️ ' + I18n.t('runwaySet', lang, { end: DateUtils.shortDate(end) }));
    })
    .register('debts',  (d, m) => debtsBoardCommand(d, m))   // 💬 v69: the card registers itself as a reply target
    .register('cycle',   (d, m) => send(d, m, d.finance.cycleReport(), HTML))
    .register('salary',  (d, m, a) => salaryCommand(d, m, a))
    .register('import',  (d, m, a) => importCommand(d, m, a))
    .register('history', (d, m, a) => historyCommand(d, m, a))
    .register('last',   (d, m) => send(d, m, d.finance.lastFive(), HTML))
    .register('undo',   (d, m) => {
      // ❌ v51: /undo = cancel the last live group (the original stays in the sheet + a cancellation row)
      send(d, m, d.finance.undo(), HTML);
      try { d.backup.syncTransactions(); } catch (e) {}
    })
    .register('search', (d, m, a) => send(d, m, d.finance.search(a), HTML))
    .register('audit',  (d, m) => auditCommand(d, m))   // 🔍 v64 (flag: audit)
    .register('statement', (d, m, a) => send(d, m,       // 📄 v54 (flag: statements)
      FeatureFlags.isEnabled('statements')
        ? d.finance.statementReport(a) : I18n.t('featureOff', d.lang.get()), HTML))
    .register('report', (d, m) => send(d, m,             // 📊 v54 (flag: month_report)
      FeatureFlags.isEnabled('month_report')
        ? d.finance.monthlyReport() : I18n.t('featureOff', d.lang.get()), HTML))
    .register('close',  (d, m, a) => closeCommand(d, m, a))   // 🕯️ v61 (flag: monthly_close)
    .register('whatif', (d, m, a) => whatifCommand(d, m, a))  // 🧪 v62 (flag: whatif)
    .register('zakat',  (d, m, a) => zakatCommand(d, m, a))   // 🕌 v62 (flag: zakat)
    .register('preauth',  (d, m, a) => preauthCommand(d, m, a))   // 🅿️ v63 (flag: preauth)
    .register('capture',  (d, m, a) => captureCommand(d, m, a))   // 💳 v63 (flag: preauth)
    .register('release',  (d, m, a) => releaseCommand(d, m, a))   // ↩️ v63 (flag: preauth)
    .register('install',   (d, m, a) => installCommand(d, m, a))   // 📅 v66 (flag: installments)
    .register('uninstall', (d, m, a) => uninstallCommand(d, m, a)) // ✅ v66 (flag: installments)
    .register('card',      (d, m, a) => cardCommand(d, m, a))      // 💳 v68 (flag: credit_card)
    .register('cardpay',   (d, m, a) => cardpayCommand(d, m, a))   // 🧾 v68 (flag: credit_card)
    .register('cashback',  (d, m, a) => cashbackCommand(d, m, a))  // 💵 v68 (flag: credit_card)
    .register('invest',    (d, m, a) => investCommand(d, m, a))    // 💰 v69 (flag: investments)
    .register('sell',      (d, m, a) => sellCommand(d, m, a))      // 💰 v69 (flag: investments)
    .register('value',     (d, m, a) => valueCommand(d, m, a))     // 📈 v69 (flag: investments)
    .register('archive',   (d, m, a) => archiveCommand(d, m, a))   // 🗄️ v67: the annual archive
    .register('features', (d, m, a) => featuresCommand(d, m, a))   // 🎛️ v54
    .register('category', (d, m, a) => {
      const cat = (a || '').trim();
      if (!cat) return send(d, m, 'Usage: <code>/category Food</code> or <code>/category Other</code>', HTML);
      const rows = d.txRepo.getAll().filter(t =>
        t.category.toLowerCase().indexOf(cat.toLowerCase()) !== -1 &&
        t.date.startsWith(DateUtils.month()));
      if (!rows.length) return send(d, m, '📂 No transactions in "' + cat + '" this month');

      let total = 0;
      let text = '📂 <b>' + TextUtils.esc(cat) + ' · this month:</b>\n\n';
      rows.forEach(t => {
        total += t.amount;
        text += '• ' + t.date + ' · ' + TextUtils.fmt(t.amount) + ' ' + t.currency +
                (t.note ? ' (' + TextUtils.esc(t.note) + ')' : '') + '\n';
      });
      text += '\n💰 <b>Total:</b> ' + TextUtils.fmt(total) + ' EGP';
      send(d, m, text, HTML);
    })
    .register('dashboard', (d, m) => {
      const sh = d.dashboard.build();
      send(d, m, '📊 ' + (d.lang.get() === 'ar' ? 'الداشبورد اتحدّث' : 'Dashboard refreshed') +
        ' 👇\n' + d.sheetUrl + '#gid=' + sh.getSheetId() + '\n\n' + d.finance.month());
    })
    .register('backup', (d, m) => {
      const n = d.backup.syncTransactions();
      const clean = d.backup.cleanup();
      // 📸 v48: a full copy of the whole spreadsheet file · every tab, not just transactions
      let snapLine = '';
      try {
        const snap = d.backup.snapshotSpreadsheet();
        snapLine = '📸 Full snapshot: ' + snap.name + (snap.removed ? ' (pruned ' + snap.removed + ')' : '') + '\n';
      } catch (e) { snapLine = '⚠️ Snapshot failed: ' + String(e).slice(0, 60) + '\n'; }
      const s = d.backup.stats();
      send(d, m, '🗜️ DB synced (gzip): ' + n + ' transactions\n' +
        snapLine +
        '🧹 Cleanup: ' + clean.removed + ' old files\n' +
        '📁 Drive: ' + s.files + ' files · ' + s.sizeKB + ' KB total');
    })
    .register('status', (d, m) => send(d, m,                    // 📊 v69: the position card (flag: status_board)
      FeatureFlags.isEnabled('status_board')
        ? d.finance.positionReport() : statusReport(d), HTML))
    .register('system', (d, m) => send(d, m, statusReport(d), HTML))   // ⚙️ v69: the old /status moved here
    .register('debug',  (d, m) => send(d, m, debugReport(d), HTML))
    .register('doctor', (d, m) => doctor())   // 🩺 the comprehensive check became a Telegram command
    .register('selftest', (d, m) => selfTestCommand(d, m))   // 🧪 v53: the regression samples, dry-run
    .register('export', (d, m) => d.telegram.sendDocument(
        m.chat.id, Utilities.newBlob('\uFEFF' + d.finance.toCsv(), 'text/csv', 'expenses.csv'), '📤 All transactions'))
    .register('getprompt', (d, m, a) => {
      const key = (a || '').trim() || CONFIG.PROMPT_KEY;
      let body = d.prompts.get(key, 'not found');
      if (body.length > 3000) body = body.slice(0, 3000) + '\n…';
      send(d, m, '📝 Prompt for <b>' + TextUtils.esc(key) + '</b>:\n\n<pre>' + TextUtils.esc(body) + '</pre>', HTML);
    })
    .register('setprompt', (d, m, a) => {
      if (!a || a.indexOf(' ') === -1) {
        send(d, m, 'Usage:\n<code>/setprompt ' + CONFIG.PROMPT_KEY + ' new instructions here</code>', HTML);
      } else {
        const k = a.split(' ')[0];
        d.prompts.set(k, a.substring(k.length + 1));
        send(d, m, '✅ Prompt <b>' + TextUtils.esc(k) + '</b> updated!', HTML);
      }
    })
    .register('lent',        (d, m, a) => recordDebt(d, m, a, 'loan_out'))
    .register('borrowed',    (d, m, a) => recordDebt(d, m, a, 'loan_in'))
    .register('repaid',      (d, m, a) => recordDebt(d, m, a, 'repay_out'))
    .register('collected',   (d, m, a) => recordDebt(d, m, a, 'repay_in'))
    .register('lentold',     (d, m, a) => recordDebt(d, m, a, 'loan_out_off'))
    .register('borrowedold', (d, m, a) => recordDebt(d, m, a, 'loan_in_off'))
    // 🤝✋ v47: holds and earmarks · the same precise manual-entry engine
    .register('hold',        (d, m, a) => recordDebt(d, m, a, 'hold_in'))
    .register('unhold',      (d, m, a) => recordDebt(d, m, a, 'hold_out'))
    .register('aside',       (d, m, a) => recordDebt(d, m, a, 'earmark'))
    .register('unaside',     (d, m, a) => recordDebt(d, m, a, 'earmark_out'))
    .register('holds',       (d, m, a) => holdsBoardCommand(d, m, a))   // 🤝 v70: the board + the per-person ledger
    .register('envelopes',   (d, m) => send(d, m, d.finance.envelopesReport(), HTML))
    .register('spend',       (d, m, a) => spendCommand(d, m, a))
    .register('plan',        (d, m, a) => planCommand(d, m, a))
    .register('hints',       (d, m, a) => hintsCommand(d, m, a))
    // 🧠 v51: the personal dictionary learned from your corrections · inspectable and clearable
    ;
}

function statusReport(d) {
  // ⚙️ v69: this is the SYSTEM report now (/system) - /status became the position card
  const live = d.txRepo.getAll().length;
  const raw = (typeof d.txRepo.getAllRaw === 'function') ? d.txRepo.getAllRaw().length : live;
  const voided = raw - live;
  return '⚡ <b>System Status</b>\n\n' +
    '📌 Version: ' + CONFIG.VERSION + '\n' +
    '🤖 Model: ' + CONFIG.MODEL + '\n' +
    '📥 Mode: Polling (1 min + hot session)\n' +
    '🌐 Language: ' + d.lang.get() + '\n' +
    '📊 Transactions: ' + live + (voided > 0 ? ' (' + voided + ' ملغاة في السجل)' : '') + '\n' +
    '📂 Log entries: ' + d.log.count() + '\n' +
    '💾 Drive DB: ' + (function () { const s = d.backup.stats(); return s.files + ' files, ' + s.sizeKB + ' KB'; })() + '\n' +
    '🕒 Timezone: ' + DateUtils.tz;
}

// ═══ 💬 v69: the talking debt board ═══
// /debts sends the book card, and the card REGISTERS itself in the board-links registry
// (BOARD_LINKS in Script Properties): a reply on the card enters the board handler instead
// of the normal text path. The 12/12 incident - «عبدالرحمن ملهوش حاجة عندي» answered with a
// lip-service «تمام» while nothing was written - is exactly what this kills: every board
// reply performs a real write (a repayment, a collection, a settlement, a hold, a void) or
// asks one precise question. Never a nod.
function debtsBoardCommand(d, m) {
  const cardMid = d.telegram.send(m.chat.id, d.finance.debtsReport(), { parse_mode: 'HTML' });
  if (cardMid && typeof saveBoardLink === 'function') saveBoardLink(cardMid, 'debts');
  d.log.info('DEBTS_BOARD', 'card ' + cardMid + ' registered as a reply target',
    { updateId: m.message_id, lang: d.lang.get() });
}

// ═══ 🤝 v70: the talking holds board ═══
// The 14/12 incident: «امتى خدت كل امانة وكل امانة كانت عمال اي؟» answered from totals
// alone («البيانات المسجلة مش موضحة») while every hold row in the sheet HAS its date and
// reason. /holds <name> is that person's full LEDGER (every movement, date + reason), and
// both cards register themselves as reply targets - the board card as 'holds', the person
// ledger as 'holds:<person>' (a reply on it needs no name at all).
function holdsBoardCommand(d, m, a) {
  const args = String(a || '').trim();
  if (args) {
    const led = d.finance.holdsLedgerReport(args);
    const cardMid = d.telegram.send(m.chat.id, led.text, { parse_mode: 'HTML' });
    if (cardMid && typeof saveBoardLink === 'function')
      saveBoardLink(cardMid, led.person ? 'holds:' + led.person : 'holds');
    d.log.info('HOLDS_BOARD', 'ledger card ' + cardMid + ' for ' + (led.person || args) +
      (led.person ? '' : ' (unresolved)'), { updateId: m.message_id, lang: d.lang.get() });
    return;
  }
  const cardMid = d.telegram.send(m.chat.id, d.finance.holdsReport(), { parse_mode: 'HTML' });
  if (cardMid && typeof saveBoardLink === 'function') saveBoardLink(cardMid, 'holds');
  d.log.info('HOLDS_BOARD', 'board card ' + cardMid + ' registered as a reply target',
    { updateId: m.message_id, lang: d.lang.get() });
}

function debugReport(d) {
  let text = '🔧 <b>Debug · Version ' + CONFIG.VERSION + '</b>\n\n' +
    '🕒 ' + DateUtils.now() + '\n' +
    '📍 Offset: ' + (d.props.getProperty('POLL_OFFSET') || '0') + '\n' +
    '🌐 Lang: ' + d.lang.get() + '\n\n';
  try {
    const ok = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'pollUpdates');
    text += ok ? '⏰ Poll trigger: ON ✓\n' : '⚠️ Poll trigger missing, run installPolling\n';
  } catch (e) {}
  text += d.brain ? '🧠 Local brain: ON ✓\n' : '⚠️ Brain not wired\n';
  try {
    const wi = d.telegram.getWebhookInfo();
    text += (wi.result && wi.result.url) ? '⚠️ Webhook still active!\n' : '🌐 No webhook (correct) ✓\n';
  } catch (e) { text += '🌐 Webhook check failed\n'; }
  try { text += '📊 TX: ' + d.txRepo.getAll().length + ' ✓\n'; } catch (e) { text += '📊 Sheet read failed\n'; }
  const recent = d.log.recent(6);
  if (recent.length) {
    text += '\n📂 Last ' + recent.length + ' log events:\n';
    recent.forEach(r => {
      const t = (r[0] instanceof Date) ? Utilities.formatDate(r[0], DateUtils.tz, 'MM-dd HH:mm:ss') : String(r[0]);
      text += '• ' + t + ' [' + String(r[1]) + '] ' + TextUtils.esc(String(r[2]).slice(0, 40)) + '\n';
    });
  } else text += '\n📂 Log empty ✓\n';
  return text;
}

// ═══ manual debt and hold commands ═══
const DEBT_CMDS = {
  loan_out: 'lent', loan_in: 'borrowed', repay_out: 'repaid', repay_in: 'collected',
  loan_out_off: 'lentold', loan_in_off: 'borrowedold',
  hold_in: 'hold', hold_out: 'unhold', earmark: 'aside', earmark_out: 'unaside',
  preauth: 'preauth',   // 🅿️ v63: the hold itself · capture/release are settlement commands, not group recorders
  card: 'card',         // 💳 v68: the card purchase itself · cardpay is the settlement, never a group recorder
  invest: 'invest',    // 💰 v69: money into an asset · /value records a valuation, not a movement
  divest: 'sell'
};

// 🔄 v49.1: command ↔ kind · the unified builder follows each command's exact logic
const KIND_OF_CMD = {};
Object.keys(DEBT_CMDS).forEach(function (k) { KIND_OF_CMD[DEBT_CMDS[k]] = k; });

// ═══ ♻️ v49.1: the transaction builder for recording commands ═══
// the same logic for the normal path and the reply-edit path, so an edit feels exactly
// the same rules (envelope check, category from the purpose, the source):
//   {usage} bad format | {error} a blocking state (envelope missing) | {transactions}
function buildTxCommand(d, m, args, cmd) {
  const lang = d.lang.get();

  // 💰 /spend: an expense from the earmark envelope, not from the salary counter
  if (cmd === 'spend') {
    const entry = parseDebtEntry(args);
    if (!entry) return { usage: I18n.t('spendUsage', lang) };
    // the envelope must exist: /spend for a purpose with no earmark = rejected, not silently recorded
    const marks = d.finance.holdsBook().marks;
    const purpose = d.finance.findEnvelope(marks, entry.name);
    if (!purpose) {
      const list = Object.keys(marks)
        .filter(function (p) {
          return Object.keys(marks[p]).some(function (c) { return marks[p][c] >= 0.5; });
        })
        .map(function (p) { return '• ' + p + ': ' + d.finance.curLine(marks[p]); }).join('\n');
      return { error: I18n.t('spendNoEnvelope', lang,
        { purpose: TextUtils.esc(entry.name), list: list || '• (مفيش مخصصات لسه)' }) };
    }
    return { transactions: [new Transaction({
      date: entry.date, amount: entry.amount, kind: 'expense',
      category: purposeCategory(purpose), note: purpose,
      currency: 'EGP', source: 'earmark:' + purpose,
      rawText: m.text, messageId: m.message_id
    })] };
  }

  // 💳 debt, hold and earmark commands
  const kind = KIND_OF_CMD[cmd];
  if (!kind) return null;
  // 🅿️ v63: the preauth family is flag-gated everywhere, the edit-reply path included
  //    (a turned-off feature must not record through a side door)
  if (kind === 'preauth' && !FeatureFlags.isEnabled('preauth'))
    return { error: I18n.t('featureOff', lang) };
  // 💳 v68 / 💰 v69: the same gate for the card and investment kinds (the reply-edit side door included)
  if (kind === 'card' && !FeatureFlags.isEnabled('credit_card'))
    return { error: I18n.t('featureOff', lang) };
  if ((kind === 'invest' || kind === 'divest') && !FeatureFlags.isEnabled('investments'))
    return { error: I18n.t('featureOff', lang) };
  const entry = parseDebtEntry(args);
  if (!entry) {
    // 🅿️ v63: the preauth family has its own usage text (capture/release live there too)
    // 💳 v68 / 💰 v69: so do the card and investment families
    const usageKey = (kind === 'preauth') ? 'preauthUsage'
      : (kind === 'card') ? 'cardUsage'
      : (kind === 'invest' || kind === 'divest') ? 'investUsage'
      : (kind === 'earmark' || kind === 'earmark_out') ? 'asideCmdUsage' : 'debtCmdUsage';
    return { usage: I18n.t(usageKey, lang, { cmd: '/' + cmd }) };
  }
  return { transactions: [new Transaction({
    date: entry.date, amount: entry.amount, kind: kind,
    category: entry.name, rawText: m.text, messageId: m.message_id
  })] };
}

function recordDebt(d, m, args, kind) {
  const built = buildTxCommand(d, m, args, DEBT_CMDS[kind]);
  if (built && built.usage)
    return d.telegram.send(m.chat.id, built.usage, { parse_mode: 'HTML' });
  if (built && built.error)
    return d.telegram.send(m.chat.id, built.error, { parse_mode: 'HTML' });
  // 🔒 the same debt command never records twice (a queue retry for example)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'debt cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }
  // 🔎 v69: the person resolves against the live books · a typed «عبد» with «عبدالرحمن» in
  //    the book records the canonical name (unique containment), and a typed new name stays as typed
  if (built.transactions[0].kind.indexOf('loan') !== -1 ||
      built.transactions[0].kind.indexOf('repay') !== -1 ||
      built.transactions[0].kind.indexOf('hold') !== -1)
    built.transactions[0].category = resolveDebtArgPerson(d, built.transactions[0].category);
  const entry = { name: built.transactions[0].category, amount: built.transactions[0].amount,
                  date: built.transactions[0].date };
  // ✨ v51: HTML save reply (bold amounts and a formatted runway line)
  // 💬 v69: the save card is itself a reply target (fix or «امسح» right on the card)
  sendGroupCard(d, m, d.finance.save(built.transactions), m.message_id);
  d.backup.markDirty();
  d.log.info('DEBT_CMD', kind + ' | ' + entry.name + '=' + entry.amount + ' | ' + entry.date,
             { updateId: m.message_id, lang: d.lang.get() });
}

// ═══ 💰 v49: spending from an earmark · the amount leaves the purpose envelope, not the salary counter ═══
function spendCommand(d, m, args) {
  const built = buildTxCommand(d, m, args, 'spend');
  if (built.usage)
    return d.telegram.send(m.chat.id, built.usage, { parse_mode: 'HTML' });
  if (built.error)
    return d.telegram.send(m.chat.id, built.error, { parse_mode: 'HTML' });

  // 🔒 the same spend command never records twice (a queue retry for example)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'spend cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }

  const tx = built.transactions[0];
  // 💰 linking happens inside save: an earmark_out row is generated up to the envelope balance
  // 💬 v69: the save card is itself a reply target
  sendGroupCard(d, m, d.finance.save([tx]), m.message_id);
  d.backup.markDirty();
  d.log.info('SPEND_CMD', tx.note + '=' + tx.amount + ' | ' + tx.date,
             { updateId: m.message_id, lang: d.lang.get() });
}

// ═══ 🅿️ v63: the pre-authorization family (flag: preauth) ═══
// A merchant's hold on your money (a card deposit, a hotel, a gas station): the available cash
// drops the moment the hold lands, the real spending is recorded only at settlement.
//   /preauth hotel 5000      the hold · available drops by 5,000 today
//   /preauth                  the board: every open hold, its age and the reserved total
//   /capture hotel 4320      settlement: the hold is released in full and a real expense of
//                            4,320 lands in its category (source=preauth:hotel) · the
//                            difference returns to the available cash on its own
//   /capture hotel            no amount = the whole hold becomes the expense
//   /release hotel            the hold is cancelled: everything returns, nothing was spent
//   /release hotel 1000       a partial release: 1,000 back, 4,000 still held
function preauthCommand(d, m, args) {
  const lang = d.lang.get();
  if (!FeatureFlags.isEnabled('preauth'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  // the board: /preauth with no args
  if (!String(args || '').trim())
    return d.telegram.send(m.chat.id, d.finance.preauthReport(), { parse_mode: 'HTML' });

  const built = buildTxCommand(d, m, args, 'preauth');
  if (built.usage) return d.telegram.send(m.chat.id, built.usage, { parse_mode: 'HTML' });
  if (built.error) return d.telegram.send(m.chat.id, built.error, { parse_mode: 'HTML' });

  // 🔒 the same hold command never records twice (a queue retry for example)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'preauth cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }

  const tx = built.transactions[0];
  // 💬 v69: the save card is itself a reply target
  sendGroupCard(d, m, d.finance.save([tx]) + '\n' +
    I18n.t('preauthSetNote', lang, { purpose: TextUtils.esc(tx.category) }), m.message_id);
  d.backup.markDirty();
  d.log.info('PREAUTH_CMD', 'hold ' + tx.category + '=' + tx.amount + ' | ' + tx.date,
             { updateId: m.message_id, lang: lang });
}

// name [amount] → the purpose is every word except a trailing number (the amount is optional here,
// unlike parseDebtEntry) · returns { name, amount|null, date }
function parsePreauthEntry(args) {
  const latin = String(args || '').replace(/[٠-٩]/g, function (c) {
    return String('٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  });
  const tokens = latin.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return null;
  let amount = null;
  if (tokens.length > 1 && /^\d+([.,]\d+)?$/.test(tokens[tokens.length - 1]))
    amount = Number(tokens.pop().replace(',', '.'));
  const name = tokens.join(' ').trim();
  if (!name) return null;
  return { name: name, amount: amount, date: DateUtils.today() };
}

// the open-hold lookup + the polite refusal when there is nothing to settle
function preauthHoldOrRefuse(d, m, name, lang) {
  const book = d.finance.preauthBook();
  const marks = {};
  Object.keys(book).forEach(function (p) { marks[p] = book[p].bal; });
  const purpose = d.finance.findEnvelope(marks, name);
  if (!purpose) {
    const list = Object.keys(marks)
      .filter(function (p) { return Object.keys(marks[p]).some(function (c) { return marks[p][c] >= 0.5; }); })
      .map(function (p) { return '• ' + p + ': ' + d.finance.curLine(marks[p]); }).join('\n');
    return { refuse: I18n.t('preauthNoHold', lang,
      { purpose: TextUtils.esc(String(name || '').trim()), list: list || '• (مفيش حجوزات مفتوحة)' }) };
  }
  const bal = (marks[purpose][CONFIG.BASE_CURRENCY || 'EGP'] || 0);
  return { purpose: purpose, bal: bal };
}

// 💳 v63: capture · the settlement: the hold is released in full (preauth_out) and the real
//    expense lands in its category (source=preauth:<purpose>) · the difference between the
//    held and the captured amounts returns to the available cash by itself
function captureCommand(d, m, args) {
  const lang = d.lang.get();
  if (!FeatureFlags.isEnabled('preauth'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  const entry = parsePreauthEntry(args);
  if (!entry || !String(args || '').trim())
    return d.telegram.send(m.chat.id, I18n.t('preauthUsage', lang), { parse_mode: 'HTML' });
  const hit = preauthHoldOrRefuse(d, m, entry.name, lang);
  if (hit.refuse) return d.telegram.send(m.chat.id, hit.refuse, { parse_mode: 'HTML' });

  // 🔒 the same capture command never records twice (a queue retry for example)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'capture cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }

  const amount = entry.amount !== null ? entry.amount : hit.bal;   // no amount = the whole hold
  const release = new Transaction({
    date: entry.date, amount: hit.bal, kind: 'preauth_out',
    category: hit.purpose, rawText: m.text, messageId: m.message_id
  });
  const expense = new Transaction({
    date: entry.date, amount: amount, kind: 'expense',
    category: purposeCategory(hit.purpose), note: hit.purpose,
    source: 'preauth:' + hit.purpose, rawText: m.text, messageId: m.message_id
  });
  let text = d.finance.save([expense, release]);
  if (amount > hit.bal + 0.5)
    text += '\n' + I18n.t('preauthOver', lang, { bal: TextUtils.fmt(hit.bal), diff: TextUtils.fmt(amount - hit.bal) });
  // 💬 v69: the settlement card is itself a reply target
  sendGroupCard(d, m, text, m.message_id);
  d.backup.markDirty();
  d.log.info('PREAUTH_CAPTURE', hit.purpose + ' held=' + hit.bal + ' captured=' + amount,
             { updateId: m.message_id, lang: lang });
}

// ↩️ v63: release · the hold is cancelled (expired, refused, mistaken): the held money
//    returns to the available cash and nothing was spent · an amount releases part of it
function releaseCommand(d, m, args) {
  const lang = d.lang.get();
  if (!FeatureFlags.isEnabled('preauth'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  const entry = parsePreauthEntry(args);
  if (!entry || !String(args || '').trim())
    return d.telegram.send(m.chat.id, I18n.t('preauthUsage', lang), { parse_mode: 'HTML' });
  const hit = preauthHoldOrRefuse(d, m, entry.name, lang);
  if (hit.refuse) return d.telegram.send(m.chat.id, hit.refuse, { parse_mode: 'HTML' });

  // 🔒 the same release command never records twice (a queue retry for example)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'release cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }

  const rel = Math.min(entry.amount !== null ? entry.amount : hit.bal, hit.bal);   // never above the hold
  const tx = new Transaction({
    date: entry.date, amount: rel, kind: 'preauth_out',
    category: hit.purpose, rawText: m.text, messageId: m.message_id
  });
  // 💬 v69: the release card is itself a reply target
  sendGroupCard(d, m, d.finance.save([tx]) + '\n' +
    (rel >= hit.bal - 0.5
      ? I18n.t('preauthReleased', lang, { purpose: TextUtils.esc(hit.purpose), v: TextUtils.fmt(rel) })
      : I18n.t('preauthReleasedPart', lang,
          { purpose: TextUtils.esc(hit.purpose), v: TextUtils.fmt(rel), rest: TextUtils.fmt(hit.bal - rel) })),
    m.message_id);
  d.backup.markDirty();
  d.log.info('PREAUTH_RELEASE', hit.purpose + ' released=' + rel + ' of ' + hit.bal,
             { updateId: m.message_id, lang: lang });
}

// ═══ 📅 v66: the installments family (flag: installments) ═══
// The monthly obligations the owner carries: a laptop on 8 monthly payments, the internet
// bill, the gym. The schedule lives in its own append-only tab; the PAYMENTS are plain
// expenses the counter already burns, so /install only reads the fold and joins it with
// this month's expenses at display time (the paid-this-month mark). Nothing here touches
// the cash counter, the debt book or zakat: a commitment is a calendar, not money.
//   «/install لابتوب 1500 8»   1,500/month x 8 (total 12,000) · the first due next month
//   «/install انترنت 550»      an open-ended commitment: every month until closed
//   «/install موبايل 1000 6 5» the last number = the due day each month (1-28)
//   /install                  the board: every open commitment, the nearest due, the totals
//   «/uninstall لابتوب»        closed (paid off or cancelled): out of the monthly total
// A second /install with the same name replaces the schedule (a new event row; the old one
// stays in the tab for review, the fold takes the latest), so edits need no reply engine.
function installCommand(d, m, args) {
  const lang = d.lang.get();
  if (!FeatureFlags.isEnabled('installments'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });
  if (!d.finance || !d.finance.inst)
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  // the board: /install with no args
  if (!String(args || '').trim())
    return d.telegram.send(m.chat.id, d.finance.installmentsReport(), { parse_mode: 'HTML' });

  const entry = parseInstallEntry(args);
  if (!entry)
    return d.telegram.send(m.chat.id, I18n.t('installUsage', lang), { parse_mode: 'HTML' });

  const replaced = d.finance.addInstallment(entry.name, entry.monthly, entry.months,
                                             entry.dueDay, m.message_id);
  // the fresh calendar: the schedule of what was just saved (first due, the totals after)
  const book = d.finance.installmentsBook();
  const sched = installmentSchedule({ added: DateUtils.today(), dueDay: entry.dueDay },
                                    DateUtils.today());
  const text = I18n.t('installSet', lang, {
    name: TextUtils.esc(entry.name), m: TextUtils.fmt(entry.monthly),
    months: entry.months > 0 ? I18n.t('installMonthsNote', lang,
      { n: entry.months, v: TextUtils.fmt(entry.monthly * entry.months) }) : '',
    day: entry.dueDay, first: DateUtils.shortDate(sched.nextDue),
    replaced: replaced ? I18n.t('installReplacedNote', lang) : '' }) + '\n\n' +
    I18n.t('installTotal', lang, { m: TextUtils.fmt(book.monthlyTotal),
                                   left: TextUtils.fmt(book.remainingTotal) });
  d.telegram.send(m.chat.id, text, { parse_mode: 'HTML' });
  d.log.info('INSTALL_CMD', entry.name + ' ' + entry.monthly + 'x' + entry.months +
    ' day' + entry.dueDay + (replaced ? ' (replaced)' : ''),
    { updateId: m.message_id, lang: lang });
}

// ✅ v66: the close · paid off or cancelled, the name leaves the monthly total · the polite
//    refusal lists every open commitment when the name matches none of them
function uninstallCommand(d, m, args) {
  const lang = d.lang.get();
  if (!FeatureFlags.isEnabled('installments'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });
  if (!d.finance || !d.finance.inst)
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });
  const name = String(args || '').trim();
  if (!name)
    return d.telegram.send(m.chat.id, I18n.t('installUsage', lang), { parse_mode: 'HTML' });

  const hit = d.finance.closeInstallment(name, m.message_id);
  if (!hit) {
    const list = d.finance.installmentsBook().items.map(function (c) {
      return '• ' + TextUtils.esc(c.name) + ': ' + TextUtils.fmt(c.monthly) + ' ج/شهر';
    }).join('\n');
    return d.telegram.send(m.chat.id, I18n.t('uninstallMissing', lang, {
      name: TextUtils.esc(name), list: list || I18n.t('uninstallNoList', lang) }),
      { parse_mode: 'HTML' });
  }
  const line = hit.monthsLeft === null
    ? I18n.t('uninstallClosedOpen', lang, { m: TextUtils.fmt(hit.monthly) })
    : I18n.t('uninstallClosedFinite', lang, {
        m: TextUtils.fmt(hit.monthly), total: TextUtils.fmt(hit.remaining || 0) });
  d.telegram.send(m.chat.id, I18n.t('uninstallDone', lang, {
    name: TextUtils.esc(hit.name), line: line }), { parse_mode: 'HTML' });
  d.log.info('UNINSTALL_CMD', hit.name, { updateId: m.message_id, lang: lang });
}

// 📅 name monthly [months] [dueDay] · the name is every word before the first number, so
//    multi-word names work («مساحة تخزين 3000 4»); Arabic digits and thousands commas land
//    as plain latin numbers, the due day clamps to 1-28 (a date that exists in every month)
function parseInstallEntry(args) {
  const latin = String(args || '').replace(/[٠-٩]/g, function (c) {
    return String('٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  });
  const tokens = latin.trim().split(/\s+/).filter(Boolean);
  const firstNum = tokens.findIndex(function (tk) { return /^\d[\d,]*(?:\.\d+)?$/.test(tk); });
  if (firstNum <= 0) return null;                 // no name, or a name with no numbers after
  const name = tokens.slice(0, firstNum).join(' ').trim();
  const nums = tokens.slice(firstNum).map(function (tk) { return Number(tk.replace(/,/g, '')); });
  const monthly = nums[0], months = isFinite(nums[1]) ? Math.floor(nums[1]) : 0;
  const dueDay = isFinite(nums[2]) ? Math.min(Math.max(1, Math.floor(nums[2])), 28) : 1;
  if (!name || !isFinite(monthly) || monthly <= 0 || months < 0) return null;
  return { name: name, monthly: monthly, months: months, dueDay: dueDay };
}

// ═══ 💳 v68: the credit card family (flag: credit_card) ═══
// Buying on the credit card is not spending yet - it is money you owe the bank, so it
// reserves the available cash the moment it lands (exactly like a preauth) and the real
// expense lands only when the statement is settled. The cashback is money in that is
// never income (it never opens a runway).
//   «/card موبايل 3500»     the purchase · available drops by 3,500 today
//   /card                   the board: the open bill, what the next statement will debit
//   /cardpay                the bill landed: everything open settles, oldest first
//   «/cardpay 5000»         a partial payment: settles whole purchases oldest-first
//   «/cashback 250»         the program's money back: cash in, never income
function cardCommand(d, m, args) {
  const lang = d.lang.get();
  if (!FeatureFlags.isEnabled('credit_card'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  // the board: /card with no args
  if (!String(args || '').trim())
    return d.telegram.send(m.chat.id, d.finance.cardReport(), { parse_mode: 'HTML' });

  const built = buildTxCommand(d, m, args, 'card');
  if (built.usage) return d.telegram.send(m.chat.id, built.usage, { parse_mode: 'HTML' });
  if (built.error) return d.telegram.send(m.chat.id, built.error, { parse_mode: 'HTML' });

  // 🔒 the same card command never records twice (a queue retry for example)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'card cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }

  const tx = built.transactions[0];
  // 💬 v69: the save card is itself a reply target
  sendGroupCard(d, m, d.finance.save([tx]) + '\n' +
    I18n.t('cardSetNote', lang, { purpose: TextUtils.esc(tx.category), v: TextUtils.fmt(tx.amount) }),
    m.message_id);
  d.backup.markDirty();
  d.log.info('CARD_CMD', 'purchase ' + tx.category + '=' + tx.amount + ' | ' + tx.date,
             { updateId: m.message_id, lang: lang });
}

// 🧾 v68: cardpay · the statement settled: every covered purchase releases its reservation
//    in full (card_out) and the real expense lands in its category (source=card:<purpose>),
//    oldest first, each one whole; a partial payment leaves the rest open for the next bill
function cardpayCommand(d, m, args) {
  const lang = d.lang.get();
  if (!FeatureFlags.isEnabled('credit_card'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  const parts = a2parts(String(args || ''));
  let amount = null;
  if (parts.length) {
    const latin = parts[0].replace(/[٠-٩]/g, function (c) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)); });
    amount = Number(latin.replace(/,/g, ''));
    if (!isFinite(amount) || amount <= 0)
      return d.telegram.send(m.chat.id, I18n.t('cardUsage', lang), { parse_mode: 'HTML' });
  }

  const book = d.finance.cardBook();
  if (!book.open.length)
    return d.telegram.send(m.chat.id, I18n.t('cardNoOpen', lang), { parse_mode: 'HTML' });

  // 🔒 the same cardpay command never records twice (a queue retry for example)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'cardpay cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }

  const plan = settleCardRows(book.open, amount);
  if (!plan.settle.length)
    return d.telegram.send(m.chat.id, I18n.t('cardPayTooSmall', lang,
      { v: TextUtils.fmt(amount), first: TextUtils.fmt(book.open[0].amount) }), { parse_mode: 'HTML' });

  // one release + one real expense per settled purchase, the same settlement message.
  // The expense takes the SETTLEMENT day (the capture precedent): the cash-honest rule is
  // that the money left the pocket on the day the bill was actually paid, so a bill landing
  // in the next cycle is charged to that cycle - the reservation already protected the old one.
  const rows = [];
  plan.settle.forEach(function (t) {
    rows.push(new Transaction({
      date: DateUtils.today(), amount: t.amount, kind: 'card_out',
      category: t.category, currency: t.currency,
      rawText: m.text, messageId: m.message_id
    }));
    rows.push(new Transaction({
      date: DateUtils.today(), amount: t.amount, kind: 'expense',
      category: purposeCategory(t.category), note: t.category,
      currency: t.currency, source: 'card:' + t.category,
      rawText: m.text, messageId: m.message_id
    }));
  });
  let text = d.finance.save(rows);
  text += '\n' + I18n.t(plan.left.length ? 'cardSettledPart' : 'cardSettled', lang, {
    n: plan.settle.length, v: TextUtils.fmt(plan.paid), rest: TextUtils.fmt(book.openEgp - plan.paid) });
  if (plan.over !== null && plan.over !== undefined)
    text += '\n' + I18n.t('cardOver', lang, { diff: TextUtils.fmt(plan.over) });
  // 💬 v69: the settlement card is itself a reply target
  sendGroupCard(d, m, text, m.message_id);
  d.backup.markDirty();
  d.log.info('CARD_PAY', plan.settle.length + ' purchases settled for ' + plan.paid +
    (plan.left.length ? ' (' + plan.left.length + ' still open)' : ''),
    { updateId: m.message_id, lang: lang });
}

// 💵 v68: cashback · the card program returned money: real cash in, never income
function cashbackCommand(d, m, args) {
  const lang = d.lang.get();
  if (!FeatureFlags.isEnabled('credit_card'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  const parts = a2parts(String(args || ''));
  if (!parts.length)
    return d.telegram.send(m.chat.id, I18n.t('cardUsage', lang), { parse_mode: 'HTML' });
  const latin = parts[0].replace(/[٠-٩]/g, function (c) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)); });
  const amount = Number(latin.replace(/,/g, ''));
  if (!isFinite(amount) || amount <= 0)
    return d.telegram.send(m.chat.id, I18n.t('cardUsage', lang), { parse_mode: 'HTML' });

  // 🔒 the same cashback command never records twice (a queue retry for example)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'cashback cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }

  const note = parts.slice(1).join(' ');     // the rest of the words ride as the note
  const tx = new Transaction({
    date: DateUtils.today(), amount: amount, kind: 'cashback',
    category: 'Cashback', note: note, currency: CONFIG.BASE_CURRENCY || 'EGP',
    rawText: m.text, messageId: m.message_id
  });
  // 💬 v69: the save card is itself a reply target
  sendGroupCard(d, m, d.finance.save([tx]) + '\n' +
    I18n.t('cashbackNote', lang, { v: TextUtils.fmt(amount) }), m.message_id);
  d.backup.markDirty();
  d.log.info('CARD_CASHBACK', amount + (note ? ' (' + note + ')' : ''),
             { updateId: m.message_id, lang: lang });
}

// ═══ 💰 v69: the investments family (flag: investments) ═══
// Moving my own money into an asset I still own: cash leaves the pocket (never consumption,
// the burn rate stays honest), selling brings it back. The market VALUES are a separate
// append-only log (/value), so the board shows the honest P/L next to the cost.
//   «/invest ذهب 5000»    money into the asset · the counter drops, the asset book grows
//   «/sell ذهب 3000»       money back from selling · the counter recovers
//   «/value ذهب 8000»      the asset's current market value · the board computes the P/L
//   /invest                the board: every asset, the cost, the value, the P/L
function investCommand(d, m, args) {
  const lang = d.lang.get();
  if (!FeatureFlags.isEnabled('investments'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  // the board: /invest with no args
  if (!String(args || '').trim())
    return d.telegram.send(m.chat.id, d.finance.investReport(), { parse_mode: 'HTML' });

  const built = buildTxCommand(d, m, args, 'invest');
  if (built.usage) return d.telegram.send(m.chat.id, built.usage, { parse_mode: 'HTML' });
  if (built.error) return d.telegram.send(m.chat.id, built.error, { parse_mode: 'HTML' });

  // 🔒 the same invest command never records twice (a queue retry for example)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'invest cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }

  const tx = built.transactions[0];
  // 💬 v69: the save card is itself a reply target
  sendGroupCard(d, m, d.finance.save([tx]) + '\n' +
    I18n.t('investSetNote', lang, { name: TextUtils.esc(tx.category), v: TextUtils.fmt(tx.amount) }),
    m.message_id);
  d.backup.markDirty();
  d.log.info('INVEST_CMD', tx.category + ' +' + tx.amount, { updateId: m.message_id, lang: lang });
}

// 💰 v69: sell · money back from an asset: divest, the counter recovers, the cost drops
function sellCommand(d, m, args) {
  const lang = d.lang.get();
  if (!FeatureFlags.isEnabled('investments'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  const built = buildTxCommand(d, m, args, 'sell');
  if (built.usage) return d.telegram.send(m.chat.id, built.usage, { parse_mode: 'HTML' });
  if (built.error) return d.telegram.send(m.chat.id, built.error, { parse_mode: 'HTML' });

  // 🔒 the same sell command never records twice (a queue retry for example)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'sell cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }

  const tx = built.transactions[0];
  // 💬 v69: the save card is itself a reply target
  sendGroupCard(d, m, d.finance.save([tx]) + '\n' +
    I18n.t('sellNote', lang, { name: TextUtils.esc(tx.category), v: TextUtils.fmt(tx.amount) }),
    m.message_id);
  d.backup.markDirty();
  d.log.info('INVEST_SELL', tx.category + ' -' + tx.amount, { updateId: m.message_id, lang: lang });
}

// 📈 v69: value · the asset's current market value, an append-only event (never a movement:
//    no cash leaves any pocket); the latest value per asset wins the fold on the board
function valueCommand(d, m, args) {
  const lang = d.lang.get();
  if (!FeatureFlags.isEnabled('investments'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });
  if (!d.investvalsRepo || !d.finance.vals)
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  const entry = parseAssetEntry(args);
  if (!entry)
    return d.telegram.send(m.chat.id, I18n.t('investUsage', lang), { parse_mode: 'HTML' });

  d.investvalsRepo.recordValue(entry.name, entry.amount, '', m.message_id);
  const book = d.finance.investBook(d.finance.vals.latest());
  const hit = book.assets.filter(function (a) { return normAssetName(a.name) === normAssetName(entry.name); })[0];
  let line = '';
  if (hit && hit.cost >= 0 && hit.cost > 0)
    line = '\n' + I18n.t('valuePl', lang, {
      pl: TextUtils.fmt(entry.amount - hit.cost),
      pct: Math.round((entry.amount - hit.cost) / hit.cost * 100) });
  d.telegram.send(m.chat.id, I18n.t('valueSet', lang, {
    name: TextUtils.esc(entry.name), v: TextUtils.fmt(entry.amount) }) + line, { parse_mode: 'HTML' });
  d.log.info('INVEST_VALUE', entry.name + ' = ' + entry.amount, { updateId: m.message_id, lang: lang });
}

// 💰 asset [amount] · the name is every word before the first number (multi-word names work),
//    Arabic digits and thousands commas land as plain numbers - the installments parser shape
function parseAssetEntry(args) {
  const latin = String(args || '').replace(/[٠-٩]/g, function (c) {
    return String('٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  });
  const tokens = latin.trim().split(/\s+/).filter(Boolean);
  const firstNum = tokens.findIndex(function (tk) { return /^\d[\d,]*(?:\.\d+)?$/.test(tk); });
  if (firstNum <= 0) return null;
  const name = tokens.slice(0, firstNum).join(' ').trim();
  const amount = Number(tokens[firstNum].replace(/,/g, ''));
  if (!name || !isFinite(amount) || amount < 0) return null;
  return { name: name, amount: amount };
}

// ═══ 🗄️ v67: the annual archive (the doctor's 10s alarm's prescribed fix) ═══
// The Transactions tab grows forever and every report reads it whole, so at some point the
// daily summary read crosses the alarm (ARCHITECTURE.md: at 10s a read the yearly archive
// is due). /archive moves the sealed years out of the live tab and into the Archive tab
// (append-only: the rows only change address, the daily snapshot still copies the whole
// file, and the jsonl backup reads BOTH tabs so the audit reference stays complete).
//   /archive                seal everything before January 1 of this year (the yearly rite)
//   «/archive 2026-06-01»   seal everything strictly before that date
//   «/archive status»       the numbers only, nothing moves (the dry preview)
// Safety: the cutoff must be older than the freshest MIN_KEEP_DAYS and may never sit inside
// the active runway (the live cycle is never split), and a copy of the whole file is taken
// before the first move. The reply re-measures the digest's own read path and records it,
// so the doctor's perf line heals with a real measurement, not a reset.
function archiveCommand(d, m, args) {
  const lang = d.lang.get();
  if (!d.archiveRepo || typeof planArchiveRows !== 'function')
    return d.telegram.send(m.chat.id, I18n.t('archiveUnavailable', lang), { parse_mode: 'HTML' });

  const a = String(args || '').trim();
  const dry = (a === 'status' || a === 'وضع' || a === 'الأرقام');

  // the cutoff: January 1 of this year by default, an explicit date otherwise
  let cutoff = null;
  if (a && !dry) {
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(a)) cutoff = DateUtils.normalizeIso(a);
    else return d.telegram.send(m.chat.id, I18n.t('archiveUsage', lang), { parse_mode: 'HTML' });
  } else if (!dry) {
    cutoff = DateUtils.today().slice(0, 4) + '-01-01';
  }

  // the guards: never the future, never fresher than MIN_KEEP_DAYS, never inside the cycle
  const today = DateUtils.today();
  const minKeep = DateUtils.today(-((CONFIG.ARCHIVE && CONFIG.ARCHIVE.MIN_KEEP_DAYS) || 30));
  if (cutoff && (cutoff >= today || cutoff > minKeep))
    return d.telegram.send(m.chat.id, I18n.t('archiveTooFresh', lang,
      { d: DateUtils.shortDate(minKeep) }), { parse_mode: 'HTML' });
  const rw = d.runway ? d.runway.getActive() : null;
  if (cutoff && rw && cutoff > rw.start)
    return d.telegram.send(m.chat.id, I18n.t('archiveInsideCycle', lang,
      { start: DateUtils.shortDate(rw.start) }), { parse_mode: 'HTML' });

  // the plan (pure): what moves, what stays, the ghost rows
  const raw = d.txRepo.readAll();
  const plan = planArchiveRows(raw, cutoff);
  if (dry)
    return d.telegram.send(m.chat.id, I18n.t('archiveStatus', lang, {
      n: plan.move.length, keep: plan.keep.length, ghost: plan.ghost,
      cutoff: DateUtils.shortDate(cutoff), perf: PerfMeter.line('dailySummary', lang) }),
      { parse_mode: 'HTML' });
  if (!plan.move.length)
    return d.telegram.send(m.chat.id, I18n.t('archiveNothing', lang, {
      cutoff: DateUtils.shortDate(cutoff), ghost: plan.ghost }), { parse_mode: 'HTML' });

  // 📸 a full copy of the whole file first (the same guarantee the migrations take)
  let snap = null;
  try { snap = d.backup.snapshotSpreadsheet(); } catch (e) {}

  // the move: rows keep their exact values (a void mirror shares its original's date,
  // so the pair travels together), bottom-up so the numbers never shift
  plan.move.forEach(function (r) { d.archiveRepo.appendArchived(r.row); });
  d.txRepo.deleteRows(plan.move);

  // 🧹 then the ghost trim: getLastRow() believing formatting is the slow-read trap
  const ghost = d.txRepo.trimGhostRows();
  try { d.backup.markDirty(); d.backup.syncTransactions(); } catch (e) {}

  // ⏱ re-measure the digest's own read path honestly and record it where the doctor looks
  let ms = null, liveNow = 0;
  try {
    const t0 = Date.now();
    liveNow = d.txRepo.getAll().length;
    d.finance.today();
    ms = Date.now() - t0;
    PerfMeter.record('dailySummary', ms, liveNow + ' tx');
  } catch (e) {}

  d.telegram.send(m.chat.id, I18n.t('archiveDone', lang, {
    n: plan.move.length, from: DateUtils.shortDate(plan.oldest), to: DateUtils.shortDate(plan.newest),
    keep: plan.keep.length, ghost: ghost,
    ms: ms === null ? '-' : String(ms), snap: snap ? '✅' : '⚠️' }), { parse_mode: 'HTML' });
  d.log.info('ARCHIVE', plan.move.length + ' rows before ' + cutoff +
    ' archived (' + plan.keep.length + ' live, ' + ghost + ' ghosts trimmed)',
    { updateId: m.message_id, lang: lang });
}

// 🗂️ earmark purpose → expense category: your personal dictionary first (v51), then the
//    word dictionary, or an existing category name, otherwise Other
function purposeCategory(purpose) {
  const p = String(purpose || '').trim();
  // 🧠 v51: your learned corrections take priority over the built-in dictionary
  try {
    const hints = getCategoryHints();
    if (hints[p]) return hints[p];
  } catch (e) {}
  const words = [p, p.replace(/^ال/, ''), p.toLowerCase()];
  for (let i = 0; i < words.length; i++)
    if (CONFIG.INTENTS.QUICK_MAP[words[i]]) return CONFIG.INTENTS.QUICK_MAP[words[i]];
  const cats = CONFIG.DEFAULT_CATEGORIES.concat(['Salary', 'Free Money', 'Own Money']);
  for (let i = 0; i < cats.length; i++)
    if (cats[i].toLowerCase() === p.toLowerCase()) return cats[i];
  return 'Other';
}

// ═══ 🧠 v51: the personal dictionary · every rule learned from a reply correction ═══
function hintsCommand(d, m, args) {
  const lang = d.lang.get();
  const arg = String(args || '').trim().toLowerCase();

  if (['reset', 'امسح', 'مسح', 'clear'].indexOf(arg) !== -1) {
    clearCategoryHints();
    return d.telegram.send(m.chat.id, I18n.t('hintsReset', lang), { parse_mode: 'HTML' });
  }

  const cats = getCategoryHints();
  let aliases = {};
  try {
    aliases = TextUtils.safeJson(String(
      PropertiesService.getScriptProperties().getProperty('PERSON_ALIASES') || '')) || {};
  } catch (e) {}
  const catKeys = Object.keys(cats), nameKeys = Object.keys(aliases);
  if (!catKeys.length && !nameKeys.length)
    return d.telegram.send(m.chat.id, I18n.t('hintsEmpty', lang), { parse_mode: 'HTML' });

  let text = '🧠 <b>' + I18n.t('hintsTitle', lang) + '</b>\n';
  if (catKeys.length) {
    text += '\n🗂️ ' + I18n.t('hintsCats', lang) + '\n' +
      catKeys.map(w => '• <b>' + TextUtils.esc(w) + '</b> → ' + TextUtils.esc(cats[w])).join('\n') + '\n';
  }
  if (nameKeys.length) {
    text += '\n👤 ' + I18n.t('hintsNames', lang) + '\n' +
      nameKeys.map(w => '• ' + TextUtils.esc(w) + ' → ' + TextUtils.esc(aliases[w])).join('\n') + '\n';
  }
  text += '\n' + I18n.t('hintsFoot', lang);
  return d.telegram.send(m.chat.id, text, { parse_mode: 'HTML' });
}

// ═══ 🧮 v60: the hybrid budget · every pound has a job (flag: hybrid_budget) ═══
// Zero-Based + Pay Yourself First + Envelopes + Debt Avalanche, the owner's 5/12 table.
//   /budget                        the allocation and the actuals for the cycle (or the month)
//   /budget 35 5 20 20 10 10       the six ratios in the table's order (zeros allowed, sum 100)
//   /budget reset                  back to the default table
//   /budget rate <name> <pct>      a debt's monthly cost % for the avalanche (off clears it)
function budgetCommand(d, m, args) {
  const lang = d.lang.get();
  if (!FeatureFlags.isEnabled('hybrid_budget'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  const parts = String(args || '').trim().split(/\s+/).filter(Boolean);

  if (!parts.length) {
    let text = d.budget.report(lang);
    // 🗂️ the old per-category caps (the Budgets tab) stay enforced on saves: shown, not replaced
    const limits = d.budgets.getAll();
    if (Object.keys(limits).length)
      text += '\n\n' + I18n.t('hybridCatsNote', lang) + '\n\n' + d.finance.budgetReport();
    return d.telegram.send(m.chat.id, text, { parse_mode: 'HTML' });
  }

  if (['reset', 'افتراضي', 'default'].indexOf(parts[0].toLowerCase()) !== -1) {
    d.budget.resetRatios();
    return d.telegram.send(m.chat.id, I18n.t('hybridReset', lang), { parse_mode: 'HTML' });
  }

  // ⚔️ the avalanche input: a debt's monthly cost · the name can be several words
  if (['rate', 'تكلفة', 'فائدة'].indexOf(parts[0].toLowerCase()) !== -1) {
    const rest = parts.slice(1);
    const last = String(rest[rest.length - 1] || '').toLowerCase();
    const offWords = ['off', 'شيل', 'امسح', 'احذف'];
    const isNum = /^\d+([.,]\d+)?$/.test(String(rest[rest.length - 1] || ''));
    if (!rest.length || (!isNum && offWords.indexOf(last) === -1))
      return d.telegram.send(m.chat.id, I18n.t('hybridRateUsage', lang), { parse_mode: 'HTML' });
    if (offWords.indexOf(last) !== -1) {
      const name = rest.slice(0, -1).join(' ').trim();
      if (!name) return d.telegram.send(m.chat.id, I18n.t('hybridRateUsage', lang), { parse_mode: 'HTML' });
      d.budget.setRate(name, 0);
      return d.telegram.send(m.chat.id,
        I18n.t('hybridRateClear', lang, { name: TextUtils.esc(canonicalPerson(name)) }), { parse_mode: 'HTML' });
    }
    const name = rest.slice(0, -1).join(' ').trim();
    const pct = Number(String(rest[rest.length - 1]).replace(',', '.'));
    if (!name || !isFinite(pct) || pct <= 0 || pct > 100)
      return d.telegram.send(m.chat.id, I18n.t('hybridRateUsage', lang), { parse_mode: 'HTML' });
    d.budget.setRate(name, pct);
    d.log.info('BUDGET_RATE', canonicalPerson(name) + ' = ' + pct + '%/mo',
      { updateId: m.message_id, lang: lang });
    return d.telegram.send(m.chat.id,
      I18n.t('hybridRateSet', lang, { name: TextUtils.esc(canonicalPerson(name)), v: pct }), { parse_mode: 'HTML' });
  }

  // ✏️ the six ratios in the table's order
  if (d.budget.setRatios(parts.map(Number)))
    return d.telegram.send(m.chat.id,
      I18n.t('hybridSet', lang, { pcts: parts.map(Number).join(' ') }), { parse_mode: 'HTML' });
  d.telegram.send(m.chat.id, I18n.t('hybridBad', lang), { parse_mode: 'HTML' });
}

// 📋 v47: the spending plan · a live view, or changing the percentages: /plan 55 5 10 15 15
function planCommand(d, m, args) {
  const lang = d.lang.get();
  const parts = String(args || '').trim().split(/\s+/).filter(String);
  const n = (CONFIG.RUNWAY_PLAN || []).length;

  if (!parts.length) {
    const plan = d.finance.runwayPlanStatus();
    if (!plan) return d.telegram.send(m.chat.id, I18n.t('planNoRunway', lang), { parse_mode: 'HTML' });
    let text = I18n.t('planTitle', lang, { in: TextUtils.fmt(plan.income) }) + '\n';
    plan.buckets.forEach(b => {
      text += I18n.t('planBucket', lang, { label: b.label, pct: b.pct,
        budget: TextUtils.fmt(b.budget), spent: TextUtils.fmt(b.spent) }) + (b.over ? ' 🚨' : '') + '\n';
    });
    text += '\n' + I18n.t('planHint', lang);
    return d.telegram.send(m.chat.id, text, { parse_mode: 'HTML' });
  }

  if (['reset', 'افتراضي', 'default'].indexOf(parts[0].toLowerCase()) !== -1) {
    try { PropertiesService.getScriptProperties().deleteProperty('RUNWAY_PLAN'); } catch (e) {}
    return d.telegram.send(m.chat.id, I18n.t('planReset', lang));
  }

  // 🧮 v50: the adaptive plan from real history: /plan auto or /plan auto 15920
  if (['auto', 'تكيفي', 'تلقائي', 'adaptive'].indexOf(parts[0].toLowerCase()) !== -1)
    return adaptivePlanCommand(d, m, parts[1]);

  const nums = parts.map(Number);
  if (nums.length !== n || nums.some(v => !isFinite(v) || v <= 0) ||
      Math.abs(nums.reduce((s, v) => s + v, 0) - 100) > 0.01)
    return d.telegram.send(m.chat.id, I18n.t('planBad', lang, { n: n }));

  PropertiesService.getScriptProperties().setProperty('RUNWAY_PLAN', JSON.stringify(nums));
  d.telegram.send(m.chat.id, I18n.t('planSet', lang, { pcts: nums.join(' ') }));
}

// ═══ 🧮 v50: the adaptive plan · learns from closed cycles and routes the surplus to debts ═══
function adaptivePlanCommand(d, m, salaryArg) {
  const lang = d.lang.get();
  const plan = d.plan.buildAdaptivePlan(salaryArg);
  if (!plan)
    return d.telegram.send(m.chat.id, I18n.t('planAutoNoSalary', lang), { parse_mode: 'HTML' });

  let text = I18n.t('planAutoTitle', lang, { salary: TextUtils.fmt(plan.salary) }) + '\n';
  plan.rows.forEach(function (r) {
    if (r.pct <= 0 && r.amount < 1) return;            // a zero bucket is not shown
    text += I18n.t('planAutoLine', lang, { label: (lang === 'en' ? r.en : r.ar),
      pct: r.pct, amount: TextUtils.fmt(r.amount) }) + '\n';
  });
  if (plan.debtTotal >= 0.5 && plan.monthsToClear)
    text += I18n.t('planAutoDebtLine', lang,
      { total: TextUtils.fmt(plan.debtTotal), months: plan.monthsToClear }) + '\n';
  if (plan.foreignDebts) text += I18n.t('planAutoForeign', lang) + '\n';

  // 📚 the source of the numbers: real history or defaults?
  const hist = d.plan.cyclesHistory();
  if (hist.length)
    text += '\n' + I18n.t('planAutoFromHist', lang,
      { n: hist.length, r: d.plan.opt('RESERVE_PCT', 15) }) + '\n';
  else
    text += '\n' + I18n.t('planAutoNoHist', lang) + '\n';

  plan.warnings.forEach(function (w) {
    if (w === 'debtMin') text += I18n.t('planAutoWarnDebtMin', lang,
      { min: TextUtils.fmt(d.plan.opt('DEBT_MIN_EGP', 500)) }) + '\n';
    else if (w === 'tightened') text += I18n.t('planAutoWarnTight', lang) + '\n';
    else if (w === 'unbalanced') text += I18n.t('planAutoWarnUnbalanced', lang) + '\n';
  });
  if (plan.rows.filter(function (r) { return r.key === 'reserve'; })[0].amount >= 1)
    text += I18n.t('planAutoReserveNote', lang) + '\n';

  // 🩺 the metrics
  const met = d.plan.healthMetrics(plan);
  text += '\n' + I18n.t('planMetricsTitle', lang) + '\n';
  if (met.safeDaily !== null)
    text += I18n.t('planMetricSafe', lang, { v: TextUtils.fmt(Math.round(met.safeDaily)) }) + '\n';
  if (met.projected !== null)
    text += I18n.t('planMetricProj', lang, { v: TextUtils.fmt(Math.round(met.projected)),
      icon: met.projected >= 0 ? '🟢' : '🔴' }) + '\n';
  text += I18n.t('planMetricDti', lang, { pct: met.dtiPct }) + '\n';
  text += I18n.t('planMetricSavings', lang, { pct: met.savingsPct }) + '\n';
  text += '\n' + I18n.t('planHint', lang);
  return d.telegram.send(m.chat.id, text, { parse_mode: 'HTML' });
}

// ═══ ♻️ v69: the tolerant debt-entry parser · the 12/12 log: «/repaid عبدالرحمن ٥٠٠ج» came
//    back as a usage error because the strict parser only accepted a bare number after the
//    name. The Egyptian reality is richer: the amount may sit anywhere in the sentence and
//    carry a unit («ج» · «جنيه» · EGP · LE · «ج500»), the date token is honored wherever it sits,
//    and a leading direction word («من»/«ل») before the name is dropped. Returns null only when
//    there is no amount or no name at all (the usage card, never a wrong guess).
function parseDebtEntry(args) {
  const latin = String(args || '')
    .replace(/[٠-٩]/g, function (c) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)); })
    .replace(/\u066C/g, ',')                              // the Arabic thousands separator
    .replace(/(\d),(?=\d{3}\b)/g, '$1');                  // «1,500» → «1500» (thousands stay)
  const tokens = latin.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return null;
  const UNIT = '^(?:ج|جنيه|جنيها|جنيهات|egp|le)$';
  const NUM = '^(\\d+(?:[.,]\\d+)?)(?:ج|جنيه|جنيها|جنيهات|egp|le)?$';
  const NUM_REV = '^(?:ج|egp|le)(\\d+(?:[.,]\\d+)?)$';
  let amount = null, date = null, seenName = false;
  const name = [];
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(tk) && date === null) { date = DateUtils.normalizeIso(tk); continue; }
    const m = new RegExp(NUM, 'i').exec(tk) || new RegExp(NUM_REV, 'i').exec(tk);
    if (m && amount === null) {
      amount = Number(String(m[1]).replace(',', '.'));
      if (new RegExp(UNIT, 'i').test(tokens[i + 1] || '')) i++;   // «500 جنيه» - the unit is one breath
      continue;
    }
    if (amount !== null && new RegExp(UNIT, 'i').test(tk)) continue;
    // a leading direction word («من»/«ل») before the name is grammar, not identity
    if (!seenName && (tk === 'من' || tk === 'ل' || tk === 'لـ' || tk === 'الى' || tk === 'إلى')) continue;
    if (tk) { name.push(tk); seenName = true; }
  }
  let person = name.join(' ').trim();
  if (!person || amount === null || !isFinite(amount) || amount <= 0) return null;
  return { name: person, amount: amount, date: date || DateUtils.today() };
}

// 🔎 v69: the command-side person resolution · the typed name is matched against every live
//    book (debts owed/due + holds), exact-first then a UNIQUE containment, and a leading
//    direction prefix attached to the name («لعبدالرحمن») is tried stripped. Zero or two
//    hits → the name stays exactly as typed: a fresh person is always legitimate for
//    lent/borrowed, and an ambiguous name never gets a coin toss.
function resolveDebtArgPerson(d, raw) {
  const typed = String(raw || '').trim();
  if (!typed) return typed;
  const stripped = typed.replace(/^(?:من|ل)(?=\S{3,})/, '').trim();
  let names = [];
  try {
    const db = d.finance.debtBook();
    names = names.concat(Object.keys(db.owed), Object.keys(db.due));
    const hb = d.finance.holdsBook();
    names = names.concat(Object.keys(hb.holds));
  } catch (e) {}
  const hit = resolveNameInList(names, typed) ||
              (stripped !== typed ? resolveNameInList(names, stripped) : null);
  return hit || typed;
}

// 💬 v69: send a card that is itself a reply target · the bot's confirmation cards register in
//    the AUDIT_LINKS registry (card id → the group's root id), so replying on the card edits
//    or cancels the same group - the owner answers the card in front of him instead of
//    scrolling for his own message. Returns the card's message id (or null).
function sendGroupCard(d, m, text, rootMid) {
  const cardMid = d.telegram.send(m.chat.id, text, { parse_mode: 'HTML' });
  if (cardMid && rootMid && typeof saveAuditLink === 'function')
    saveAuditLink(cardMid, String(rootMid));   // a reply to the card = a reply to the group
  return cardMid;
}

// ═══ 💼 v48: salary and the salary cycle · day and amount vary, the cycle opens from the pay date ═══
function salaryCommand(d, m, args) {
  const lang = d.lang.get();
  const parts = String(args || '').trim().split(/\s+/).filter(Boolean);

  if (!parts.length) {
    let text = I18n.t('salaryUsage', lang);
    const rw = d.runway.getActive();
    if (rw) text += '\n✈️ الدورة الحالية: ' + DateUtils.shortDate(rw.start) + ' ← ' + DateUtils.shortDate(rw.end);
    return d.telegram.send(m.chat.id, text, { parse_mode: 'HTML' });
  }

  const amount = Number(String(parts[0]).replace(',', '.'));
  if (!isFinite(amount) || amount <= 0)
    return d.telegram.send(m.chat.id, I18n.t('salaryUsage', lang), { parse_mode: 'HTML' });
  const date = parts[1] ? DateUtils.normalizeIso(parts[1]) : DateUtils.today();

  // 🔒 the same salary command never records twice (a queue retry for example)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'salary cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }

  // 🔁 the cycle = pay to pay: the old one closes and the new one opens from the pay date
  if (d.runway.getActive()) d.runway.closeAll();

  const tx = new Transaction({
    date: date, amount: amount, kind: 'income', category: 'Salary',
    currency: CONFIG.BASE_CURRENCY || 'EGP',
    rawText: m.text, messageId: m.message_id
  });
  d.telegram.send(m.chat.id, d.finance.save([tx]), { parse_mode: 'HTML' });
  d.backup.markDirty();
  try { d.runway.refreshAmount(d.txRepo); } catch (e) {}
  d.log.info('SALARY_CMD', amount + ' @ ' + date, { updateId: m.message_id, lang: lang });
}

// ═══ 📥 v48: bulk import · one movement per line, the local layer first and the rest in one AI call ═══
function importCommand(d, m, args) {
  const lang = d.lang.get();
  const lines = splitImportLines(args);
  if (!lines.length)
    return d.telegram.send(m.chat.id, I18n.t('importUsage', lang), { parse_mode: 'HTML' });
  if (lines.length > CONFIG.IMPORT_MAX_LINES)
    return d.telegram.send(m.chat.id, I18n.t('importTooMany', lang,
      { n: lines.length, max: CONFIG.IMPORT_MAX_LINES }));

  // 🔒 the same import message is never recorded twice, ever
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'import cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    d.telegram.send(m.chat.id, '✅ ' + I18n.t('dupSkipped', lang));
    return;
  }

  // 🧠 the local layer first: lines with a date and a simple format are recorded with zero tokens
  const localRows = [], aiLines = [];
  lines.forEach(function (line) {
    const parsed = parseImportLine(line, d.brain);
    if (parsed) localRows.push(parsed);
    else aiLines.push(line);
  });

  // 🤖 everything else in one AI call for the whole batch
  let rows = localRows;
  if (aiLines.length) {
    const result = d.ai.processImport(aiLines, m.message_id);
    rows = rows.concat(result.transactions);
  }

  if (!rows.length)
    return d.telegram.send(m.chat.id, I18n.t('importNothing', lang));

  rows.forEach(function (t) {
    t.messageId = m.message_id;                 // ♻️ the whole batch is one reply-editable group
    if (!t.rawText) t.rawText = String(args || '').slice(0, 200);
  });
  const text = d.finance.save(rows);
  d.telegram.send(m.chat.id, text + '\n\n' + I18n.t('importHint', lang), { parse_mode: 'HTML' });
  d.backup.markDirty();
  try { d.runway.refreshAmount(d.txRepo); } catch (e) {}
  d.log.info('IMPORT_CMD',
    rows.length + ' حركة (' + localRows.length + ' محلي + ' + (rows.length - localRows.length) + ' AI)',
    { updateId: m.message_id, lang: lang });
}

// 🧹 batch splitting: drop symbols, dots and checks, ignore # comment lines
function splitImportLines(args) {
  return String(args || '').split(/\r?\n/)
    .map(function (l) { return l.replace(/^[\s\-\u2022*\u00B7\u2013\u2014]+/, '').trim(); })
    .filter(function (l) { return l && l[0] !== '#'; });
}

// 🧠 an import line in a clear format: «20/11 phone 3000» or «5/11/2026 transport 30»
//    returns a ready Transaction, or null when the line needs the AI to understand it
function parseImportLine(line, brain) {
  const latin = String(line || '').replace(/[٠-٩]/g, function (c) {
    return String('٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  });
  const mt = latin.trim().match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?\s+(.+)$/);
  if (!mt) return null;
  const day = Number(mt[1]), mon = Number(mt[2]);
  if (mon < 1 || mon > 12 || day < 1 || day > 31) return null;
  let year = mt[3] ? Number(mt[3]) : Number(DateUtils.today().slice(0, 4));
  if (year < 100) year += 2000;
  let date = year + '-' + ('0' + mon).slice(-2) + '-' + ('0' + day).slice(-2);
  // no year and the date lands in the future → the previous year (an old note, not something yet to happen)
  if (date > DateUtils.today() && !mt[3]) {
    year -= 1;
    date = year + '-' + ('0' + mon).slice(-2) + '-' + ('0' + day).slice(-2);
  }
  if (date > DateUtils.today()) return null;   // explicitly future-dated → leave it to the AI
  const rest = mt[4].trim();
  const intent = brain ? brain.quickEntry(brain.norm(rest)) : null;
  if (!intent || intent.type !== 'tx' || intent.transactions.length !== 1) return null;
  const tx = intent.transactions[0];
  tx.date = date;
  if (!tx.rawText) tx.rawText = String(line).slice(0, 200);
  return tx;
}

// 🧪 v62: /whatif · the simulation (flag: whatif) · pure numbers, nothing is written.
// Four modes: ±N (a cash shock on the counter), salary N (next cycle's plan + envelopes
// from PlanService and BudgetService at a hypothetical salary), day N (a chosen daily
// allowance: how long the money lasts) and 🆕 v65 free text (the owner's 9/12 sentence
// about buying storage and a mouse for 5000): the same brains that record a message
// (the local quickEntry first, then the AI) now SIMULATE it, and the extracted rows'
// net cash effect rides into the same shock card. Every reply opens with the reality line.
function whatifCommand(d, m, args) {
  const lang = d.lang.get();
  const fmt = function (v) { return TextUtils.fmt(Math.round(v)); };
  const a = String(args || '').trim();
  if (!FeatureFlags.isEnabled('whatif'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  const reality = function (st) {
    return I18n.t('whatifReality', lang, {
      left: fmt(st.remaining), allow: fmt(st.allowed),
      burn: fmt(st.burn), n: st.daysLeft });
  };
  const st = d.finance.runwayStatus();

  // 1) ±N: a cash shock
  const cash = a.match(/^([+-])\s*([\d,]+(?:\.\d+)?)$/);
  if (cash) {
    if (!st) return d.telegram.send(m.chat.id, I18n.t('whatifNoCycle', lang), { parse_mode: 'HTML' });
    const sim = d.finance.simulateCash((cash[1] === '-' ? -1 : 1) * Number(cash[2].replace(/,/g, '')));
    return d.telegram.send(m.chat.id, reality(st) + '\n\n' + I18n.t('whatifCash', lang, {
      // 🐛 v65: the delta is already signed, {sign} supplies the sign ONCE; before, a
      //    -5,000 shock printed with a doubled minus in the owner's 9/12 log
      sign: cash[1], v: fmt(Math.abs(sim.delta)), left: fmt(sim.remaining), old: fmt(st.remaining),
      allow: fmt(sim.allowed), oldAllow: fmt(st.allowed),
      zero: sim.daysToZero === null ? '' : I18n.t('whatifZero', lang, { d: sim.daysToZero }),
      proj: fmt(sim.projEnd), icon: sim.projEnd >= 0 ? '🟢' : '🔴' }), { parse_mode: 'HTML' });
  }

  // 2) salary N: next cycle's plan + envelopes at a hypothetical salary
  const sal = a.match(/^(?:salary|مرتب)\s+([\d,]+(?:\.\d+)?)$/i);
  if (sal) {
    const v = Number(sal[1].replace(/,/g, ''));
    const plan = d.plan.buildAdaptivePlan(v);
    if (!plan) return d.telegram.send(m.chat.id, I18n.t('whatifUsage', lang), { parse_mode: 'HTML' });
    const planLines = plan.rows.filter(function (r) { return r.amount >= 0.5; })
      .map(function (r) { return '• ' + r.ar + ': ' + fmt(r.amount) + ' ج'; }).join('\n');
    const envLines = d.budget.buckets().map(function (b) {
      return '• ' + b.label + ' (' + b.pct + '%): ' + fmt(v * b.pct / 100) + ' ج';
    }).join('\n');
    return d.telegram.send(m.chat.id, I18n.t('whatifSalary', lang, {
      v: fmt(v), plan: planLines, env: envLines,
      debt: plan.monthsToClear ? I18n.t('whatifDebtLine', lang, { m: plan.monthsToClear }) : '' }),
      { parse_mode: 'HTML' });
  }

  // 3) day N: a chosen daily allowance
  const day = a.match(/^(?:day|يوم)\s+([\d,]+(?:\.\d+)?)$/i);
  if (day) {
    if (!st) return d.telegram.send(m.chat.id, I18n.t('whatifNoCycle', lang), { parse_mode: 'HTML' });
    const sim = d.finance.simulateDaily(Number(day[1].replace(/,/g, '')));
    return d.telegram.send(m.chat.id, reality(st) + '\n\n' + I18n.t('whatifDay', lang, {
      rate: fmt(sim.rate), d: sim.days, until: DateUtils.shortDate(sim.until),
      n: st.daysLeft, icon: sim.days >= st.daysLeft ? '🟢' : '🔴' }), { parse_mode: 'HTML' });
  }

  // 4) 🆕 v65: free text (the owner's 9/12 ask: «اشتريت مساحة تخزين وماوس ب 5000ج»). The strict
  //    patterns above never matched a plain sentence, so the log fell straight to the usage
  //    board while the owner was asking for the purchase simulation. Now the recording
  //    engines run DRY: the local quickEntry first (zero tokens), then the one AI call
  //    (processText is pure, the write lives in persistAndReply, never here). Only texts
  //    carrying digits enter (an extraction needs an amount), and the answer is what
  //    saving the batch would really do to the counter: linkEarmarks runs dry too (fresh
  //    marks copy, its earmark_out release rows join the hypothetical batch), then
  //    rowsCashDelta mirrors the counter per kind. The reply lists the heard rows first,
  //    so the owner sees exactly WHAT was simulated before the numbers.
  if (a && /[0-9٠-٩]/.test(a)) {
    let rows = null, via = '';
    if (d.brain) {
      const intent = d.brain.quickEntry(d.brain.norm(a));
      if (intent && intent.type === 'tx' && intent.transactions.length) { rows = intent.transactions; via = 'local'; }
    }
    if (!rows && d.ai) {
      const result = d.ai.processText(a, m.message_id);
      if (result && result.isTransaction && result.transactions.length) { rows = result.transactions; via = 'ai'; }
    }
    if (rows && rows.length) {
      if (!st) return d.telegram.send(m.chat.id, I18n.t('whatifNoCycle', lang), { parse_mode: 'HTML' });
      const linked = d.finance.linkEarmarks(rows);          // dry: fresh marks, nothing persists
      const batch = linked.rows.concat(linked.extra);
      const net = d.finance.rowsCashDelta(batch);
      d.log.info('WHATIF_TEXT', via + ' · ' + batch.length + ' صف · ' + fmt(net.delta) + ' ج',
        { updateId: m.message_id, lang: lang });
      const heard = reality(st) + '\n\n' + I18n.t('whatifHeard', lang, {
        rows: batch.map(function (r) { return '• ' + r.displayLine(lang); }).join('\n') });
      const notes = (net.foreign ? '\n' + I18n.t('whatifForeign', lang, { n: net.foreign }) : '') +
                    (linked.warning ? '\n' + linked.warning : '');
      if (!net.delta)                                        // loans and loan-funded purchases stay
        return d.telegram.send(m.chat.id,                    // outside the counter by design (v49)
          heard + '\n\n' + I18n.t('whatifOutside', lang) + notes, { parse_mode: 'HTML' });
      const sim = d.finance.simulateCash(net.delta);
      return d.telegram.send(m.chat.id, heard + '\n\n' + I18n.t('whatifCash', lang, {
        sign: net.delta < 0 ? '-' : '+', v: fmt(Math.abs(sim.delta)),
        left: fmt(sim.remaining), old: fmt(st.remaining),
        allow: fmt(sim.allowed), oldAllow: fmt(st.allowed),
        zero: sim.daysToZero === null ? '' : I18n.t('whatifZero', lang, { d: sim.daysToZero }),
        proj: fmt(sim.projEnd), icon: sim.projEnd >= 0 ? '🟢' : '🔴' }) + notes,
        { parse_mode: 'HTML' });
    }
    // nothing extractable in the text → the usage board below (the same as before v65)
  }

  // no args (or junk): usage + the reality line when a cycle is running
  d.telegram.send(m.chat.id, I18n.t('whatifUsage', lang) +
    (st ? '\n\n' + reality(st) : ''), { parse_mode: 'HTML' });
}

// 🕌 v62: /zakat · the calculator (flag: zakat) · the sheet's numbers plus the owner's
// inputs (gold gram price, grams, other assets, optional cash override) stored in Script
// Properties. Base = cash (the cash-honest counter with earmarks back in) + gold value +
// assets + what people owe you - what you owe. Nisab = 85 g x price; the due is 2.5%.
function zakatCommand(d, m, args) {
  const lang = d.lang.get();
  const fmt = function (v) { return TextUtils.fmt(Math.round(v)); };
  const P = d.props;
  if (!FeatureFlags.isEnabled('zakat'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });
  const num = function (s) {
    if (s === null || s === undefined || String(s).trim() === '') return null;   // empty ≠ 0
    const v = Number(String(s).replace(/,/g, ''));
    return (isFinite(v) && v >= 0) ? v : null;
  };
  const parts = a2parts(String(args || '').trim());
  const KEYS = { 'price': 'ZAKAT_PRICE', 'سعر': 'ZAKAT_PRICE',
                 'gold': 'ZAKAT_GOLD', 'دهب': 'ZAKAT_GOLD', 'ذهب': 'ZAKAT_GOLD',
                 'assets': 'ZAKAT_ASSETS', 'أصول': 'ZAKAT_ASSETS',
                 'cash': 'ZAKAT_CASH', 'كاش': 'ZAKAT_CASH', 'نقدية': 'ZAKAT_CASH' };

  if (parts[0]) {
    const key = parts[0].toLowerCase();
    if (key === 'reset' || key === 'تصفير') {
      ['ZAKAT_PRICE', 'ZAKAT_GOLD', 'ZAKAT_ASSETS', 'ZAKAT_CASH']
        .forEach(function (k) { try { P.deleteProperty(k); } catch (e) {} });
      return d.telegram.send(m.chat.id, I18n.t('zakatReset', lang), { parse_mode: 'HTML' });
    }
    const prop = KEYS[key];
    const v = parts.length === 2 ? num(parts[1]) : null;
    if (!prop || v === null)
      return d.telegram.send(m.chat.id, I18n.t('zakatUsage', lang), { parse_mode: 'HTML' });
    try { P.setProperty(prop, String(v)); } catch (e) {}
    d.log.info('ZAKAT', prop + ' = ' + v, { updateId: m.message_id, lang: lang });
    return d.telegram.send(m.chat.id, I18n.t('zakatSet', lang), { parse_mode: 'HTML' });
  }

  // the result · the gold price is the one input without a default
  const price = num(P.getProperty('ZAKAT_PRICE') || '');
  if (price === null)
    return d.telegram.send(m.chat.id, I18n.t('zakatNeedPrice', lang), { parse_mode: 'HTML' });
  const gold = num(P.getProperty('ZAKAT_GOLD') || '') || 0;
  const assets = num(P.getProperty('ZAKAT_ASSETS') || '') || 0;
  const cashOverride = P.getProperty('ZAKAT_CASH') ? num(P.getProperty('ZAKAT_CASH')) : null;
  const pos = d.finance.zakatPosition();
  const cash = (cashOverride !== null) ? cashOverride : pos.cash;
  const goldVal = gold * price;
  const base = cash + goldVal + assets + pos.dueEgp - pos.owedEgp;
  const Z = CONFIG.ZAKAT;
  const nisab = Z.NISAB_GRAMS * price;
  const verdict = base >= nisab
    ? I18n.t('zakatDue', lang, { v: fmt(base * Z.RATE_PCT / 100) })
    : I18n.t('zakatUnder', lang, { v: fmt(nisab - base) });
  d.telegram.send(m.chat.id, I18n.t('zakatReport', lang, {
    cash: fmt(cash), cashSrc: (cashOverride !== null) ? ' (يدوي)' :
      (pos.hasCycle ? ' (من الشيت)' : ' (مفيش دورة · سجّل المرتب)'),
    gold: TextUtils.fmt(gold), price: fmt(price), goldVal: fmt(goldVal),
    assets: fmt(assets), due: fmt(pos.dueEgp), owed: fmt(pos.owedEgp),
    base: fmt(base), nisab: fmt(nisab), verdict: verdict }), { parse_mode: 'HTML' });
}

// 🔍 v64: /audit · the review of suspicious entries (flag: audit) · the Sheet-correction ask.
//    Pure statistics, zero AI: «غيره» needing review, amounts far above their category's
//    median, distant dates, and duplicates. The board (the counts) goes first, then one
//    card per suspicious group · a REPLY to a card reaches the same edit engine as a reply
//    to the original message, because the card's id is linked to the group's root id
//    (see saveAuditLink in Core.js and resolveReplyRoot in Router.js)
function auditCommand(d, m) {
  const lang = d.lang.get();
  if (!FeatureFlags.isEnabled('audit'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  const scan = d.finance.auditScan();
  d.telegram.send(m.chat.id, d.finance.auditReport(scan), { parse_mode: 'HTML' });
  if (!scan.groups.length) return;

  const max = (CONFIG.AUDIT && CONFIG.AUDIT.MAX_CARDS) || 8;
  scan.groups.slice(0, max).forEach(function (g) {
    const cardMid = d.telegram.send(m.chat.id, d.finance.auditCard(g), { parse_mode: 'HTML' });
    if (g.mid && cardMid) saveAuditLink(cardMid, g.mid);   // a reply to the card = a reply to the group
  });
  d.log.info('AUDIT', scan.groups.length + ' مجموعات مشبوهة من ' + scan.total + ' حركة' +
    ' (غيره ' + scan.counts.other + ' · شاذ ' + scan.counts.amount +
    ' · تاريخ ' + scan.counts.date + ' · مكرر ' + scan.counts.dup + ')',
    { updateId: m.message_id, lang: lang });
}

// 🕌 helper: split the args the same way the bot splits commands (spaces, Arabic-safe)
function a2parts(s) {
  return String(s).trim().split(/\s+/).filter(Boolean);
}

// 🕯️ v61: /close [YYYY-MM|list] · seal the month's official numbers (flag: monthly_close).
// First close: the numbers are written to the Snapshots tab and echoed back. Re-close:
// never blocked (late logging is life) · a new seal row is appended and the reply shows the
// old→new diff of every changed figure, so a month edited after closing can never lie quietly.
function closeCommand(d, m, args) {
  const lang = d.lang.get();
  const a = String(args || '').trim();
  const fmt = function (v) { return TextUtils.fmt(v); };
  if (!FeatureFlags.isEnabled('monthly_close'))
    return d.telegram.send(m.chat.id, I18n.t('featureOff', lang), { parse_mode: 'HTML' });

  if (a.toLowerCase() === 'list' || a === 'قائمة' || a === 'القايمة') {
    const months = d.snapshots.months();
    if (!months.length)
      return d.telegram.send(m.chat.id, I18n.t('closeNone', lang), { parse_mode: 'HTML' });
    let out = I18n.t('closeListTitle', lang) + '\n';
    months.forEach(function (ym) {
      const s = d.snapshots.latest(ym);
      out += I18n.t('closeListLine', lang, {
        m: ym, icon: s.net >= 0 ? '🟢' : '🔴', sign: s.net >= 0 ? '+' : '',
        net: fmt(s.net), save: s.savingPct === null ? '·' : s.savingPct + '%', n: s.seal }) + '\n';
    });
    return d.telegram.send(m.chat.id, out, { parse_mode: 'HTML' });
  }

  const ym = /^\d{4}-\d{2}$/.test(a) ? a : DateUtils.month();
  const fig = d.finance.monthFigures(ym);
  if (!fig.rows)
    return d.telegram.send(m.chat.id, I18n.t('closeEmpty', lang, { m: ym }), { parse_mode: 'HTML' });

  const prev = d.snapshots.latest(ym);
  const seal = d.snapshots.seal(ym, fig);
  d.log.info('CLOSE', ym + ' seal #' + seal.seal, { updateId: m.message_id, lang: lang });

  if (!prev)
    return d.telegram.send(m.chat.id, I18n.t('closeDone', lang, {
      m: ym, income: fmt(fig.income), spend: fmt(fig.expense), debt: fmt(fig.debtCash),
      netIcon: fig.net >= 0 ? '🟢' : '🔴', sign: fig.net >= 0 ? '+' : '', net: fmt(fig.net),
      save: fig.savingPct === null ? '·' : fig.savingPct + '%', rows: fig.rows,
      top: fig.top || '·' }), { parse_mode: 'HTML' });

  // 📝 the re-close: warn, never block · every changed figure old → new
  const cur = { income: fig.income, spending: fig.expense, debtCash: fig.debtCash,
                net: fig.net, savingPct: fig.savingPct, rows: fig.rows };
  const FIELDS = [
    { k: 'income',    s: 'closeFIncome' },
    { k: 'spending',  s: 'closeFSpend' },
    { k: 'debtCash',  s: 'closeFDebt' },
    { k: 'net',       s: 'closeFNet' },
    { k: 'savingPct', s: 'closeFSave' },
    { k: 'rows',      s: 'closeFRows' }
  ];
  const diff = [];
  FIELDS.forEach(function (f) {
    const o = prev[f.k], n = cur[f.k];
    if (o === n) return;
    const show = function (v) { return f.k === 'savingPct' ? (v === null ? '·' : v + '%')
                                    : f.k === 'rows' ? String(v) : fmt(v); };
    const delta = (o !== null && n !== null && isFinite(o) && isFinite(n))
      ? ' (' + (n > o ? '+' : '') + (f.k === 'savingPct' ? (n - o) + '%' : fmt(n - o)) + ')' : '';
    diff.push(I18n.t('closeDiffLine', lang, {
      icon: f.k === 'net' ? (n > o ? '📈' : '📉') : '✏️', label: I18n.t(f.s, lang),
      old: show(o), new: show(n), delta: delta }));
  });
  d.telegram.send(m.chat.id, I18n.t('closeAgain', lang, {
    m: ym, n: seal.seal,
    diff: diff.length ? diff.join('\n') : I18n.t('closeNoChange', lang) }), { parse_mode: 'HTML' });
}

// ═══ 🎛️ v54: feature flags · the owner's remote control ═══
function featuresCommand(d, m, args) {
  const lang = d.lang.get();
  const parts = String(args || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) {
    let text = I18n.t('featuresTitle', lang) + '\n\n';
    FeatureFlags.list().forEach(function (f) {
      text += (f.soon ? '⏳ ' : (f.on ? '✅ ' : '⛔ ')) + f.label + '\n';
    });
    text += '\n' + I18n.t('featuresUsage', lang);
    return d.telegram.send(m.chat.id, text, { parse_mode: 'HTML' });
  }
  // 🔧 v68 (the 12/9 log): the switchboard speaks the board's own language - a command name
  //    (invest), an Arabic name («كريديت») or the internal key (investments) all resolve
  //    to the same flag, so «/features invest off» finally lands instead of the usage footer
  const rawKey = parts[0].toLowerCase();
  const key = (typeof FeatureFlags.resolve === 'function' ? FeatureFlags.resolve(rawKey) : '') || rawKey;
  const on = parts[1] ? /^(on|شغل|تشغيل)$/i.test(parts[1]) : true;
  const off = parts[1] ? /^(off|اقفل|وقف|ايقاف)$/i.test(parts[1]) : false;
  if (parts[1] && !on && !off) return d.telegram.send(m.chat.id, I18n.t('featuresUsage', lang), { parse_mode: 'HTML' });
  const res = FeatureFlags.set(key, on && !off);
  const f = FeatureFlags.list().filter(function (x) { return x.key === key; })[0];
  if (res === 'core') return d.telegram.send(m.chat.id, I18n.t('featuresCore', lang, { label: key }), { parse_mode: 'HTML' });
  if (res === 'soon') return d.telegram.send(m.chat.id, I18n.t('featuresSoon', lang, { label: f ? f.label : key }), { parse_mode: 'HTML' });
  if (res !== true) return d.telegram.send(m.chat.id, I18n.t('featuresUsage', lang), { parse_mode: 'HTML' });
  d.log.info('FEATURES', key + ' = ' + (on && !off), { updateId: m.message_id, lang: lang });
  d.telegram.send(m.chat.id, I18n.t('featuresSet', lang, {
    label: f ? f.label : key,
    state: (on && !off) ? I18n.t('featuresOn', lang) : I18n.t('featuresOff', lang) }), { parse_mode: 'HTML' });
}

// ═══ 📜 v52: WhatsApp history · paste the old conversation as-is and the bot unpacks it ═══
// the difference from /import: the date does not need to be on every line · it comes from the conversation context:
// date headers «٣٠/١١», the send date of each WhatsApp message, «امبارح» (yesterday) and lines like
// «my salary remainder landed» · movements enter the current budget immediately even with a running cycle
function historyCommand(d, m, args) {
  const lang = d.lang.get();
  const lines = splitImportLines(args);
  if (!lines.length)
    return d.telegram.send(m.chat.id, I18n.t('historyUsage', lang), { parse_mode: 'HTML' });
  if (lines.length > CONFIG.HISTORY_MAX_LINES)
    return d.telegram.send(m.chat.id, I18n.t('importTooMany', lang,
      { n: lines.length, max: CONFIG.HISTORY_MAX_LINES }));

  // 🔒 the same history message is never recorded twice, ever
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'history cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    d.telegram.send(m.chat.id, '✅ ' + I18n.t('dupSkipped', lang));
    return;
  }

  // 1️⃣ unpack the dates: WhatsApp meta + headers + «امبارح» → a date per line
  const items = resolveHistoryDates(lines);

  // 2️⃣ the local layer first (zero tokens): the salary remainder + simple lines
  const localRows = [], aiItems = [];
  let topup = null;
  items.forEach(function (it) {
    const amt = matchSalaryTopup(it.line);
    if (amt) { topup = { amount: amt, date: it.date || DateUtils.today() }; return; }
    const parsed = parseHistoryLine(it.line, it.date, d.brain);
    if (parsed) localRows.push(parsed);
    else aiItems.push(it);
  });

  // 💼 the salary remainder: an income added to the current cycle without closing it and opening a new one
  //    (maybeOpenFromIncome never opens a runway while one is running, and refreshAmount grows the amount)
  let rows = localRows;
  if (topup) {
    rows.push(new Transaction({
      date: topup.date, amount: topup.amount, kind: 'income', category: 'Salary',
      currency: CONFIG.BASE_CURRENCY || 'EGP',
      note: lang === 'ar' ? 'باقي المرتب' : 'salary remainder',
      rawText: 'باقي المرتب ' + topup.amount
    }));
  }

  // 3️⃣ the free lines in one AI call in history mode (each line carries its resolved date)
  if (aiItems.length) {
    const result = d.ai.processHistory(aiItems, m.message_id);
    rows = rows.concat(result.transactions);
  }

  if (!rows.length)
    return d.telegram.send(m.chat.id, I18n.t('historyNothing', lang));

  // 4️⃣ dedup against the sheet: same day + amount + kind + category = already recorded
  //    (said in the reply, never silently dropped · repeats inside one batch stay, they are real)
  const existing = {};
  d.txRepo.getAll().forEach(function (t) {
    existing[t.date + '|' + t.amount + '|' + t.kind + '|' + t.category] = true;
  });
  const kept = [], skipped = [];
  rows.forEach(function (t) {
    const k = t.date + '|' + t.amount + '|' + t.kind + '|' + t.category;
    if (existing[k]) { skipped.push(t); return; }
    existing[k] = true;
    kept.push(t);
  });

  if (!kept.length)
    return d.telegram.send(m.chat.id, I18n.t('historyAllDup', lang, { n: skipped.length }),
                           { parse_mode: 'HTML' });

  kept.forEach(function (t) {
    t.messageId = m.message_id;                 // ♻️ the whole batch is one reply-editable group
    if (!t.rawText) t.rawText = String(args || '').slice(0, 200);
  });

  // 5️⃣ saving: the late warning + the out-of-cycle note + the runway line happen automatically
  const dates = kept.map(function (t) { return t.date; }).sort();
  let out = '📜 <b>' + I18n.t('historySaved', lang, {
    n: kept.length, from: DateUtils.shortDate(dates[0]), to: DateUtils.shortDate(dates[dates.length - 1])
  }) + '</b>\n\n' + d.finance.save(kept);
  if (topup) out += '\n\n💼 ' + I18n.t('historyTopup', lang, { v: '<b>' + TextUtils.fmt(topup.amount) + '</b>' });
  if (skipped.length) {
    out += '\n\n' + I18n.t('historySkipped', lang, { n: skipped.length }) + '\n' +
      skipped.slice(0, 8).map(function (t) {
        return '⏭️ ' + t.displayLine(lang);
      }).join('\n') + (skipped.length > 8 ? '\n…' : '');
  }
  out += '\n\n' + I18n.t('importHint', lang);
  d.telegram.send(m.chat.id, out, { parse_mode: 'HTML' });
  d.backup.markDirty();
  try { d.runway.refreshAmount(d.txRepo); } catch (e) {}
  d.log.info('HISTORY_CMD',
    kept.length + ' حركة (' + localRows.length + ' محلي + ' + (kept.length - localRows.length) + ' AI)' +
    (topup ? ' + باقي مرتب ' + topup.amount : '') + (skipped.length ? ' | ' + skipped.length + ' مكرر' : ''),
    { updateId: m.message_id, lang: lang });
}

// 🔎 unpack the dates from a pasted conversation · output: [{line, date}] ready for both layers
//    the rule: every new WhatsApp message sets a new context = its send day, and a date header
//    inside it («٣٠/١١») takes priority; an explicit date inside a line dates that line and the ones after it
function resolveHistoryDates(lines) {
  const out = [];
  let ctx = null, sendDate = null;
  lines.forEach(function (raw) {
    let line = String(raw || '').trim();
    if (!line) return;

    // 🧹 v52.1: WhatsApp metadata, year optional. The real 12/4 paste was
    //    «[12/1, 11:05 AM] SA7: ...» with no year; the old pattern needed four digits,
    //    so the meta stayed inside the line and «12/4» in it was read as the date.
    //    iOS:     «[12/1/26, 11:05 AM] SA7: ...» or «[11:05 AM, 12/1/2026] SA7: ...»
    //    Android: «12/1/26, 11:05 PM - SA7: ...» (dated) or «11:05 PM - SA7: ...» (time only)
    //    The date inside the meta = the message's send day → «امبارح» resolves from it,
    //    not from today. A new message resets the context to its own send date.
    const ios = line.match(/^\[([^\]]*)\]\s*[^\s:]{1,40}:\s*(.*)$/);
    const droidDated = line.match(/^(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s*,?\s+\d{1,2}:\d{2}[^-]*-\s*[^\s:]{1,40}:\s*(.*)$/);
    const droidTime = line.match(/^\d{1,2}:\d{2}\s*(?:AM|PM|ص|م)?\s*-\s*[^\s:]{1,40}:\s*(.*)$/);
    let metaDate = null, metaTime = false, body = null;
    if (ios && /\d{1,2}:\d{2}/.test(ios[1])) {
      const dm = ios[1].match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
      metaDate = dm ? isoFromMonthDay(dm[1], dm[2], dm[3]) : null;
      metaTime = true; body = ios[2];
    } else if (droidDated) {
      const dm = droidDated[1].split('/');
      metaDate = isoFromMonthDay(dm[0], dm[1], dm[2]);
      metaTime = true; body = droidDated[2];
    } else if (droidTime) {
      metaTime = true; body = droidTime[1];
    }
    if (metaTime) {
      line = String(body || '').trim();
      if (metaDate) { sendDate = metaDate; ctx = metaDate; }   // new message: context = its send day
      else if (sendDate) ctx = sendDate;
    }
    if (!line) return;

    const found = extractHistoryDate(line);
    if (found && found.headerOnly) {
      // «امبارح» alone as a header → yesterday by the message's send date, not yesterday today
      ctx = found.relative ? historyShiftIso(sendDate || DateUtils.today(), -1) : found.date;
      return;
    }
    if (found) ctx = found.date;        // an explicit date inside a line also dates what follows
    out.push({ line: line, date: found ? found.date : ctx });
  });
  return out;
}

// 🔎 a date inside a line's text: a pure header («٣٠/١١» / «Friday ٢٧/11» / «امبارح 3/12»)
//    or an explicit date inside a sentence («uncle Hassan on Friday ٢٧/11») · day/month, Egyptian calendar
function extractHistoryDate(line) {
  const s = arabicToLatinDigits(line).trim();
  const weekday = '(?:يوم\s*)?(?:السبت|الاحد|الاثنين|الاتنين|الثلاثاء|التلاتاء|التلات|الاربعاء|الاربع|الخميس|الجمعة|سبت|احد|اتنين|تلات|اربع|خميس|جمعة)';
  const rel = '(?:امبارح|امس|مبارح|النهارده|اليوم)';
  // a pure header? the whole line is (a relative word and/or a weekday and) a date, nothing else
  //    separators / and - only: the dot is excluded so an amount like «2.5 dollars» is never a date
  const pure = s.replace(new RegExp('^' + weekday + '\\s+'), '')
                .replace(new RegExp('^' + rel + '\\s+'), '')
                .replace(new RegExp('\\s+' + weekday + '$'), '').trim();
  const hm = pure.match(/^(\d{1,2})\s*[\/\-]\s*(\d{1,2})(?:\s*[\/\-]\s*(\d{2,4}))?$/);
  if (hm) {
    const iso = isoFromDayMonth(hm[1], hm[2], hm[3]);
    if (iso) return { date: iso, headerOnly: true };
  }
  // «امبارح» alone as a header: the date is resolved in resolveHistoryDates from the send date
  if (new RegExp('^' + rel + '$').test(s)) return { date: '', headerOnly: true, relative: true };
  // an explicit date inside a sentence: «transport 30/11» · «uncle Hassan on Friday ٢٧/11»
  //    (again without the dot: a decimal amount in a line is never confused with a date)
  const im = s.match(/(?:^|\s)(\d{1,2})\s*[\/\-]\s*(\d{1,2})(?:\s*[\/\-]\s*(\d{2,4}))?(?:\s|$)/);
  if (im) {
    const iso = isoFromDayMonth(im[1], im[2], im[3]);
    if (iso) return { date: iso, headerOnly: false };
  }
  return null;
}

// 📅 day/month (Egyptian calendar) → ISO · without a year: the current year, and a future result rolls back
function isoFromDayMonth(dd, mm, yy) {
  const day = Number(dd), mon = Number(mm);
  if (mon < 1 || mon > 12 || day < 1 || day > 31) return null;
  let year = yy ? Number(yy) : Number(DateUtils.today().slice(0, 4));
  if (year < 100) year += 2000;
  let iso = year + '-' + ('0' + mon).slice(-2) + '-' + ('0' + day).slice(-2);
  if (iso > DateUtils.today() && !yy) {
    year -= 1;
    iso = year + '-' + ('0' + mon).slice(-2) + '-' + ('0' + day).slice(-2);
  }
  if (iso > DateUtils.today()) return null;   // explicitly future → not a history date
  return iso;
}

// 📅 v52.1: month/day from WhatsApp metadata (exports are month/day) → ISO.
//    Swaps when the first number is clearly a day (>12); year defaults to the
//    current one and a yearless future date falls back to the previous year.
function isoFromMonthDay(mm0, dd0, yy) {
  let mm = Number(mm0), dd = Number(dd0);
  if (mm > 12 && dd <= 12) { const t = mm; mm = dd; dd = t; }
  return isoFromDayMonth(dd, mm, yy);
}

// 🔍 v52.1: does a plain-text message look like a pasted chat log rather than a
//    quick expense? The 12/4 incident: the whole log was sent as a normal message,
//    went to the free-text AI call and came back «مش متأكد قصدك» four times.
//    Signals: WhatsApp metadata lines, pure date headers, explicit dates inside
//    lines, and several lines carrying numbers. Quick multi-line entries
//    («٥٠ج اكل» + «٣٠ج مواصلات») carry no dates and keep their normal path.
function looksLikeHistoryPaste(text) {
  const lines = String(text || '').split('\n').map(function (l) { return l.trim(); })
    .filter(Boolean);
  if (lines.length < 2) return false;
  let meta = 0, headers = 0, dated = 0, withNumbers = 0;
  lines.forEach(function (line) {
    const s = arabicToLatinDigits(line);
    // iOS «[12/1, 11:05 AM] SA7: ...» · Android dated «12/1/26, 11:05 PM - SA7: ...»
    // · Android time-only «11:05 PM - SA7: ...»
    if (/^\[[^\]]*\d{1,2}:\d{2}[^\]]*\]\s*[^\s:]{1,40}:\s*\S/.test(s) ||
        /^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s*,?\s+\d{1,2}:\d{2}[^-]*-\s*[^\s:]{1,40}:\s*\S/.test(s) ||
        /^\d{1,2}:\d{2}\s*(?:AM|PM|ص|م)?\s*-\s*[^\s:]{1,40}:\s*\S/.test(s)) meta++;
    const found = extractHistoryDate(line);
    if (found && found.headerOnly) headers++;
    else if (found) dated++;
    if (/\d/.test(s)) withNumbers++;
  });
  if (meta >= 1 && withNumbers >= 2) return true;                         // an export with content
  if (headers + dated >= 2 && withNumbers >= 2) return true;              // several date contexts
  if (headers >= 1 && lines.length >= 3 && withNumbers >= 3) return true; // one header + a few lines
  return false;
}

// ➕ shift an ISO date by days (for «امبارح» relative to a message's send date)
function historyShiftIso(iso, days) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

// 🔢 Arabic-Indic digits → Latin (for inspecting dates and numbers)
function arabicToLatinDigits(s) {
  return String(s || '').replace(/[٠-٩]/g, function (c) {
    return String('٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  });
}

// 🧠 a history line in a simple format: «٥٠ج food» / «transport ٤٠ج» → the local brain with the resolved date
function parseHistoryLine(line, date, brain) {
  const intent = brain ? brain.quickEntry(brain.norm(line)) : null;
  if (!intent || intent.type !== 'tx' || intent.transactions.length !== 1) return null;
  const tx = intent.transactions[0];
  if (date) tx.date = date;
  if (!tx.rawText) tx.rawText = String(line).slice(0, 200);
  return tx;
}

// 💼 «my salary remainder landed 12750» / «salary top-up 2000» → a salary income added to the current cycle
//    recorded locally without the AI, and the instruction in parentheses (like «add it to the old salary»)
//    executes itself: the running cycle stays open and the counter grows by the new salary
function matchSalaryTopup(line) {
  const s = String(line || '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  if (!/(باقي|تكمله)\s*(ال)?مرتب/.test(s) && !/مرتب.{0,25}(باقي|تكمله)/.test(s)) return null;
  if (/سددت|سداد|رد\s*دين|رديت/.test(s)) return null;   // repaying something else entirely → the AI
  const nums = arabicToLatinDigits(s).match(/\d+(?:[.,]\d+)?/g);
  if (!nums) return null;
  const amount = Math.max.apply(null, nums.map(Number));
  return (isFinite(amount) && amount > 0) ? amount : null;
}
