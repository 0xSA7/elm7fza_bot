// ═══════════════ أوامر التليجرام ═══════════════
// الطبقة: Routing · تسجيل الأوامر الثلاثين + تقارير الحالة + أوامر الديون اليدوية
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
    .register('budget', (d, m) => send(d, m, d.finance.budgetReport()))
    .register('runway', (d, m, a) => {
      const parts = String(a || '').trim().split(/\s+/).filter(String);
      const lang = d.lang.get();
      if (!parts.length) {
        // 📊 تقرير كامل: القبض والصرف والباقي + المحجوز + خطة الصرف، والعمود بيتصلح لوحده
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
        // ✋ v47: المحجوز (أمانات ومخصصات) سطر لوحده
        if (st.reserved >= 0.5)
          text += '\n' + I18n.t('runwayHold', lang, { v: TextUtils.fmt(st.reserved) });
        text += '\n' + I18n.t('runwayLeft', lang, {
          left: TextUtils.fmt(st.remaining), daily: TextUtils.fmt(st.allowed),
          n: st.daysLeft, icon: st.icon });
        // 📋 v47: خطة الصرف كاملة تحت التقرير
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
      try { d.runway.refreshAmount(d.txRepo); } catch (e) {}   // 💵 Amount = القبض الفعلي مش صفر
      send(d, m, '✈️ ' + I18n.t('runwaySet', lang, { end: DateUtils.shortDate(end) }));
    })
    .register('debts',  (d, m) => send(d, m, d.finance.debtsReport(), HTML))
    .register('cycle',   (d, m) => send(d, m, d.finance.cycleReport(), HTML))
    .register('salary',  (d, m, a) => salaryCommand(d, m, a))
    .register('import',  (d, m, a) => importCommand(d, m, a))
    .register('history', (d, m, a) => historyCommand(d, m, a))
    .register('last',   (d, m) => send(d, m, d.finance.lastFive(), HTML))
    .register('undo',   (d, m) => {
      // ❌ v51: /undo = إلغاء آخر مجموعة حية (الأصل بيفضل في الشيت + صف إلغاء)
      send(d, m, d.finance.undo(), HTML);
      try { d.backup.syncTransactions(); } catch (e) {}
    })
    .register('search', (d, m, a) => send(d, m, d.finance.search(a), HTML))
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
      // 📸 v48: نسخة كاملة من ملف الشيت كله · كل التبويبات مش المعاملات بس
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
    .register('status', (d, m) => send(d, m, statusReport(d), HTML))
    .register('debug',  (d, m) => send(d, m, debugReport(d), HTML))
    .register('doctor', (d, m) => doctor())   // 🩺 الفحص الشامل بقى أمر تليجرام
    .register('selftest', (d, m) => selfTestCommand(d, m))   // 🧪 v53: عينات الانحدار dry-run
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
    // 🤝✋ v47: الأمانات والمخصصات · نفس محرك الإدخال اليدوي الدقيق
    .register('hold',        (d, m, a) => recordDebt(d, m, a, 'hold_in'))
    .register('unhold',      (d, m, a) => recordDebt(d, m, a, 'hold_out'))
    .register('aside',       (d, m, a) => recordDebt(d, m, a, 'earmark'))
    .register('unaside',     (d, m, a) => recordDebt(d, m, a, 'earmark_out'))
    .register('holds',       (d, m) => send(d, m, d.finance.holdsReport(), HTML))
    .register('envelopes',   (d, m) => send(d, m, d.finance.envelopesReport(), HTML))
    .register('spend',       (d, m, a) => spendCommand(d, m, a))
    .register('plan',        (d, m, a) => planCommand(d, m, a))
    // 🧠 v51: القاموس الشخصي المتعلم من تصحيحاتك · قابل للتفتيش والمسح
    .register('hints',       (d, m, a) => hintsCommand(d, m, a));
}

function statusReport(d) {
  // ❌ v51: العدّاد بيبين الحية والملغاة · سجل المراجعة موجود ومحفوظ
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

// ═══ أوامر الديون والأمانات اليدوية ═══
const DEBT_CMDS = {
  loan_out: 'lent', loan_in: 'borrowed', repay_out: 'repaid', repay_in: 'collected',
  loan_out_off: 'lentold', loan_in_off: 'borrowedold',
  hold_in: 'hold', hold_out: 'unhold', earmark: 'aside', earmark_out: 'unaside'
};

// 🔄 v49.1: الأمر ↔ النوع · الباني الموحد بيمشي على نفس منطق كل أمر
const KIND_OF_CMD = {};
Object.keys(DEBT_CMDS).forEach(function (k) { KIND_OF_CMD[DEBT_CMDS[k]] = k; });

// ═══ ♻️ v49.1: باني حركات أوامر التسجيل ═══
// نفس المنطق للمسار العادي ومسار التعديل بالريبلاي، عشان التعديل يحسّ بنفس
// القواعد بالظبط (فحص المظروف، التصنيف من الغرض، المصدر):
//   {usage} الصيغة غلط | {error} الحالة مانعة (مظروف مش موجود) | {transactions}
function buildTxCommand(d, m, args, cmd) {
  const lang = d.lang.get();

  // 💰 /spend: مصروف من مظروف المخصص مش من عداد المرتب
  if (cmd === 'spend') {
    const entry = parseDebtEntry(args);
    if (!entry) return { usage: I18n.t('spendUsage', lang) };
    // المظروف لازم يكون موجود: /spend لغرض من غير مخصص = مكشوف مش تسجيل ع السليم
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

  // 💳 أوامر الديون والأمانات والمخصصات
  const kind = KIND_OF_CMD[cmd];
  if (!kind) return null;
  const entry = parseDebtEntry(args);
  if (!entry) {
    const usageKey = (kind === 'earmark' || kind === 'earmark_out') ? 'asideCmdUsage' : 'debtCmdUsage';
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
  // 🔒 نفس أمر الدين مش هيـتسجل مرتين (إعادة محاولة من الطابور مثلاً)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'debt cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }
  const entry = { name: built.transactions[0].category, amount: built.transactions[0].amount,
                  date: built.transactions[0].date };
  // ✨ v51: رد الحفظ HTML (المبالغ عريضة وسطر العداد منسق)
  d.telegram.send(m.chat.id, d.finance.save(built.transactions), { parse_mode: 'HTML' });
  d.backup.markDirty();
  d.log.info('DEBT_CMD', kind + ' | ' + entry.name + '=' + entry.amount + ' | ' + entry.date,
             { updateId: m.message_id, lang: d.lang.get() });
}

// ═══ 💰 v49: الصرف من مخصص · المبلغ يطلع من مظروف الغرض مش من عداد المرتب ═══
function spendCommand(d, m, args) {
  const built = buildTxCommand(d, m, args, 'spend');
  if (built.usage)
    return d.telegram.send(m.chat.id, built.usage, { parse_mode: 'HTML' });
  if (built.error)
    return d.telegram.send(m.chat.id, built.error, { parse_mode: 'HTML' });

  // 🔒 نفس أمر الصرف مش هيتسجل مرتين (إعادة محاولة من الطابور مثلاً)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'spend cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }

  const tx = built.transactions[0];
  // 💰 الربط بيحصل جوه save: صف earmark_out بيتولد بقدر رصيد المظروف
  d.telegram.send(m.chat.id, d.finance.save([tx]), { parse_mode: 'HTML' });
  d.backup.markDirty();
  d.log.info('SPEND_CMD', tx.note + '=' + tx.amount + ' | ' + tx.date,
             { updateId: m.message_id, lang: d.lang.get() });
}

// 🗂️ غرض المخصص → تصنيف المصروف: من قاموسك الشخصي الأول (v51)، أو قاموس
//    الكلمات، أو اسم تصنيف موجود، وإلا Other
function purposeCategory(purpose) {
  const p = String(purpose || '').trim();
  // 🧠 v51: تصحيحاتك المتعلمة بتتقدم على القاموس المدمج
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

// ═══ 🧠 v51: القاموس الشخصي · كل قاعدة اتعلمت من تصحيح بالريبلاي ═══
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

// 📋 v47: خطة الصرف · عرض حي، أو تعديل النسب: /plan 55 5 10 15 15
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

  // 🧮 v50: الخطة التكيفية من التاريخ الفعلي: /plan auto أو /plan auto 15920
  if (['auto', 'تكيفي', 'تلقائي', 'adaptive'].indexOf(parts[0].toLowerCase()) !== -1)
    return adaptivePlanCommand(d, m, parts[1]);

  const nums = parts.map(Number);
  if (nums.length !== n || nums.some(v => !isFinite(v) || v <= 0) ||
      Math.abs(nums.reduce((s, v) => s + v, 0) - 100) > 0.01)
    return d.telegram.send(m.chat.id, I18n.t('planBad', lang, { n: n }));

  PropertiesService.getScriptProperties().setProperty('RUNWAY_PLAN', JSON.stringify(nums));
  d.telegram.send(m.chat.id, I18n.t('planSet', lang, { pcts: nums.join(' ') }));
}

// ═══ 🧮 v50: الخطة التكيفية · بتتعلم من الدورات المقفولة وتوجه الفائض للديون ═══
function adaptivePlanCommand(d, m, salaryArg) {
  const lang = d.lang.get();
  const plan = d.plan.buildAdaptivePlan(salaryArg);
  if (!plan)
    return d.telegram.send(m.chat.id, I18n.t('planAutoNoSalary', lang), { parse_mode: 'HTML' });

  let text = I18n.t('planAutoTitle', lang, { salary: TextUtils.fmt(plan.salary) }) + '\n';
  plan.rows.forEach(function (r) {
    if (r.pct <= 0 && r.amount < 1) return;            // مجموعة صفر مش بتظهر
    text += I18n.t('planAutoLine', lang, { label: (lang === 'en' ? r.en : r.ar),
      pct: r.pct, amount: TextUtils.fmt(r.amount) }) + '\n';
  });
  if (plan.debtTotal >= 0.5 && plan.monthsToClear)
    text += I18n.t('planAutoDebtLine', lang,
      { total: TextUtils.fmt(plan.debtTotal), months: plan.monthsToClear }) + '\n';
  if (plan.foreignDebts) text += I18n.t('planAutoForeign', lang) + '\n';

  // 📚 مصدر الأرقام: تاريخ فعلي ولا افتراضي؟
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

  // 🩺 المؤشرات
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

function parseDebtEntry(args) {
  const latin = String(args || '').replace(/[٠-٩]/g, function (c) {
    return String('٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  });
  const tokens = latin.trim().split(/\s+/).filter(String);
  if (tokens.length < 2) return null;
  let name = [], amount = null, date = null;
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (amount === null && /^\d+([.,]\d+)?$/.test(tk)) { amount = Number(tk.replace(',', '.')); continue; }
    if (amount !== null && /^\d{4}-\d{1,2}-\d{1,2}$/.test(tk)) { date = DateUtils.normalizeIso(tk); continue; }
    if (amount === null) name.push(tk);
    else return null;
  }
  if (!name.length || amount === null || amount <= 0) return null;
  return { name: name.join(' '), amount: amount, date: date || DateUtils.today() };
}

// ═══ 💼 v48: المرتب ودورة المرتب · اليوم والمبلغ متغيرين، الدورة بتفتح من تاريخ القبض ═══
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

  // 🔒 نفس أمر المرتب مش هيتسجل مرتين (إعادة محاولة من الطابور مثلاً)
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'salary cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    return;
  }

  // 🔁 الدورة = من مرتب لمرتب: القديمة بتتقفل والجديدة بتفتح من تاريخ القبض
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

// ═══ 📥 v48: الاستيراد الجماعي · سطر لكل حركة، الطبقة المحلية الأول والباقي نداء AI واحد ═══
function importCommand(d, m, args) {
  const lang = d.lang.get();
  const lines = splitImportLines(args);
  if (!lines.length)
    return d.telegram.send(m.chat.id, I18n.t('importUsage', lang), { parse_mode: 'HTML' });
  if (lines.length > CONFIG.IMPORT_MAX_LINES)
    return d.telegram.send(m.chat.id, I18n.t('importTooMany', lang,
      { n: lines.length, max: CONFIG.IMPORT_MAX_LINES }));

  // 🔒 نفس رسالة الاستيراد مش هتتسجل مرتين أبداً
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'import cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    d.telegram.send(m.chat.id, '✅ ' + I18n.t('dupSkipped', lang));
    return;
  }

  // 🧠 الطبقة المحلية الأول: السطور اللي فيها تاريخ وصيغة بسيطة تتسجل من غير أي توكنز
  const localRows = [], aiLines = [];
  lines.forEach(function (line) {
    const parsed = parseImportLine(line, d.brain);
    if (parsed) localRows.push(parsed);
    else aiLines.push(line);
  });

  // 🤖 الباقي كله في نداء AI واحد للدفعة كلها
  let rows = localRows;
  if (aiLines.length) {
    const result = d.ai.processImport(aiLines, m.message_id);
    rows = rows.concat(result.transactions);
  }

  if (!rows.length)
    return d.telegram.send(m.chat.id, I18n.t('importNothing', lang));

  rows.forEach(function (t) {
    t.messageId = m.message_id;                 // ♻️ الدفعة كلها مجموعة واحدة للتعديل بالريبلاي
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

// 🧹 تقسيم الدفعة: شيل الرموز والنقط والتشيك، وتجاهل سطور التعليق #
function splitImportLines(args) {
  return String(args || '').split(/\r?\n/)
    .map(function (l) { return l.replace(/^[\s\-\u2022*\u00B7\u2013\u2014]+/, '').trim(); })
    .filter(function (l) { return l && l[0] !== '#'; });
}

// 🧠 سطر استيراد بصيغة واضحة: «20/11 موبايل 3000» أو «5/11/2026 مواصلات 30»
//    يرجّع Transaction جاهز أو null لو السطر محتاج الـ AI يفهمه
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
  // من غير سنة والتاريخ طلع مستقبلي → السنة اللي فات (ورقة قديمة مش حاجة لسه تحصل)
  if (date > DateUtils.today() && !mt[3]) {
    year -= 1;
    date = year + '-' + ('0' + mon).slice(-2) + '-' + ('0' + day).slice(-2);
  }
  if (date > DateUtils.today()) return null;   // بتاريخ مستقبلي صريح → سيبه للـ AI
  const rest = mt[4].trim();
  const intent = brain ? brain.quickEntry(brain.norm(rest)) : null;
  if (!intent || intent.type !== 'tx' || intent.transactions.length !== 1) return null;
  const tx = intent.transactions[0];
  tx.date = date;
  if (!tx.rawText) tx.rawText = String(line).slice(0, 200);
  return tx;
}

// ═══ 📜 v52: هيستوري الواتساب · لزق المحادثة القديمة زي ما هي والبوت يفكها ═══
// الفرق عن /import: التاريخ مش لازم يكون في كل سطر · بيتحدد من سياق المحادثة:
// هيدرات التاريخ «٣٠/١١» وتاريخ إرسال كل رسالة واتساب و«امبارح» وكلام زي
// «نزلي باقي مرتبي» · والحركات بتدخل الميزانية الحالية فوراً حتى لو الدورة شغالة
function historyCommand(d, m, args) {
  const lang = d.lang.get();
  const lines = splitImportLines(args);
  if (!lines.length)
    return d.telegram.send(m.chat.id, I18n.t('historyUsage', lang), { parse_mode: 'HTML' });
  if (lines.length > CONFIG.HISTORY_MAX_LINES)
    return d.telegram.send(m.chat.id, I18n.t('importTooMany', lang,
      { n: lines.length, max: CONFIG.HISTORY_MAX_LINES }));

  // 🔒 نفس رسالة الهستوري مش هتتسجل مرتين أبداً
  if (d.txRepo.existsByMessageId(m.message_id)) {
    d.log.info('TX_DUP_SKIP', 'history cmd message ' + m.message_id + ' متسجلة قبل كده', { updateId: m.message_id });
    d.telegram.send(m.chat.id, '✅ ' + I18n.t('dupSkipped', lang));
    return;
  }

  // 1️⃣ فك التواريخ: ميتا واتساب + هيدرات + امبارح → تاريخ لكل سطر
  const items = resolveHistoryDates(lines);

  // 2️⃣ الطبقة المحلية الأول (صفر توكنز): باقي المرتب + السطور البسيطة
  const localRows = [], aiItems = [];
  let topup = null;
  items.forEach(function (it) {
    const amt = matchSalaryTopup(it.line);
    if (amt) { topup = { amount: amt, date: it.date || DateUtils.today() }; return; }
    const parsed = parseHistoryLine(it.line, it.date, d.brain);
    if (parsed) localRows.push(parsed);
    else aiItems.push(it);
  });

  // 💼 باقي المرتب: دخل بيتجمع على الدورة الحالية من غير ما يقفلها ويفتح واحدة جديدة
  //    (maybeOpenFromIncome مش بيفتح عداد لو في عداد شغال، و refreshAmount بيزود المبلغ)
  let rows = localRows;
  if (topup) {
    rows.push(new Transaction({
      date: topup.date, amount: topup.amount, kind: 'income', category: 'Salary',
      currency: CONFIG.BASE_CURRENCY || 'EGP',
      note: lang === 'ar' ? 'باقي المرتب' : 'salary remainder',
      rawText: 'باقي المرتب ' + topup.amount
    }));
  }

  // 3️⃣ السطور الحرة في نداء AI واحد بوضع الهستوري (كل سطر بتابعه المحسوب)
  if (aiItems.length) {
    const result = d.ai.processHistory(aiItems, m.message_id);
    rows = rows.concat(result.transactions);
  }

  if (!rows.length)
    return d.telegram.send(m.chat.id, I18n.t('historyNothing', lang));

  // 4️⃣ مانع التكرار ضد الشيت: نفس اليوم + المبلغ + النوع + التصنيف = متسجل قبل كده
  //    (بيتقال في الرد مش بيختفي بصمت · التكرار جوه نفس الدفعة بيفضل عادي)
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
    t.messageId = m.message_id;                 // ♻️ الدفعة كلها مجموعة واحدة للتعديل بالريبلاي
    if (!t.rawText) t.rawText = String(args || '').slice(0, 200);
  });

  // 5️⃣ الحفظ: تحذير التأخير + ملاحظة خارج الدورة + سطر العداد بيتولوا تلقائي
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

// 🔎 فك التواريخ من لزقة المحادثة · المخرج: [{line, date}] جاهزين للطبقتين
//    القاعدة: كل رسالة واتساب جديدة بتحدد سياق جديد = يوم إرسالها، وهيدر التاريخ
//    جواها («٣٠/١١») بيتقدم عليه، والتاريخ الصريح جوه سطر بيحدد السطر واللي بعده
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
      // «امبارح» هيدر لوحده → امبارح بتاريخ إرسال الرسالة مش امبارح النهارده
      ctx = found.relative ? historyShiftIso(sendDate || DateUtils.today(), -1) : found.date;
      return;
    }
    if (found) ctx = found.date;        // تاريخ صريح جوه السطر بيحدد اللي بعده كمان
    out.push({ line: line, date: found ? found.date : ctx });
  });
  return out;
}

// 🔎 تاريخ في نص السطر: هيدر نقي («٣٠/١١» / «الجمعة ٢٧/11» / «امبارح 3/12»)
//    أو تاريخ صريح جوه جملة («عم حسن يوم الجمعة ٢٧/11») · يوم/شهر بالتقويم المصري
function extractHistoryDate(line) {
  const s = arabicToLatinDigits(line).trim();
  const weekday = '(?:يوم\s*)?(?:السبت|الاحد|الاثنين|الاتنين|الثلاثاء|التلاتاء|التلات|الاربعاء|الاربع|الخميس|الجمعة|سبت|احد|اتنين|تلات|اربع|خميس|جمعة)';
  const rel = '(?:امبارح|امس|مبارح|النهارده|اليوم)';
  // هيدر نقي؟ كله (كلمة نسبية و/أو يوم أسبوع و) تاريخ وبس
  //    الفواصل / و - بس: النقطة مستثناة عشان مبلغ زي «2.5 دولار» ميتحسبش تاريخ
  const pure = s.replace(new RegExp('^' + weekday + '\\s+'), '')
                .replace(new RegExp('^' + rel + '\\s+'), '')
                .replace(new RegExp('\\s+' + weekday + '$'), '').trim();
  const hm = pure.match(/^(\d{1,2})\s*[\/\-]\s*(\d{1,2})(?:\s*[\/\-]\s*(\d{2,4}))?$/);
  if (hm) {
    const iso = isoFromDayMonth(hm[1], hm[2], hm[3]);
    if (iso) return { date: iso, headerOnly: true };
  }
  // «امبارح» لوحدها هيدر: التاريخ بيتحدد في resolveHistoryDates من تاريخ الإرسال
  if (new RegExp('^' + rel + '$').test(s)) return { date: '', headerOnly: true, relative: true };
  // تاريخ صريح جوه جملة: «مواصلات 30/11» · «عم حسن يوم الجمعة ٢٧/11»
  //    (كمان من غير نقطة: مبلغ عشري على سطر مايتلخبطش بتاريخ)
  const im = s.match(/(?:^|\s)(\d{1,2})\s*[\/\-]\s*(\d{1,2})(?:\s*[\/\-]\s*(\d{2,4}))?(?:\s|$)/);
  if (im) {
    const iso = isoFromDayMonth(im[1], im[2], im[3]);
    if (iso) return { date: iso, headerOnly: false };
  }
  return null;
}

// 📅 يوم/شهر (تقويم مصر) → ISO · من غير سنة: السنة الحالية، ولو طلع مستقبلي → اللي فات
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
  if (iso > DateUtils.today()) return null;   // مستقبلي صريح → مش تاريخ هيستوري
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

// ➕ إزاحة ISO بمقدار أيام (لسنة «امبارح» من تاريخ إرسال الرسالة)
function historyShiftIso(iso, days) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

// 🔢 أرقام عربية → لاتيني (للتفتيش في التواريخ والأرقام)
function arabicToLatinDigits(s) {
  return String(s || '').replace(/[٠-٩]/g, function (c) {
    return String('٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  });
}

// 🧠 سطر هيستوري بصيغة بسيطة: «٥٠ج اكل» / «مواصلات ٤٠ج» → العقل المحلي بنفس التاريخ المحسوب
function parseHistoryLine(line, date, brain) {
  const intent = brain ? brain.quickEntry(brain.norm(line)) : null;
  if (!intent || intent.type !== 'tx' || intent.transactions.length !== 1) return null;
  const tx = intent.transactions[0];
  if (date) tx.date = date;
  if (!tx.rawText) tx.rawText = String(line).slice(0, 200);
  return tx;
}

// 💼 «نزلي باقي مرتبي 12750» / «تكملة مرتب 2000» → دخل مرتب بيتجمع على الدورة الحالية
//    بيتسجل محلياً من غير AI، والتعليمات جوه القوس (زي «اجمعه على المرتب القديم»)
//    بتتنفذ لوحدها: الدورة الشغالة بتفضل مفتوحة والعداد بيكبر بالمرتب الجديد
function matchSalaryTopup(line) {
  const s = String(line || '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  if (!/(باقي|تكمله)\s*(ال)?مرتب/.test(s) && !/مرتب.{0,25}(باقي|تكمله)/.test(s)) return null;
  if (/سددت|سداد|رد\s*دين|رديت/.test(s)) return null;   // سداد حاجة تانية خالص → للـ AI
  const nums = arabicToLatinDigits(s).match(/\d+(?:[.,]\d+)?/g);
  if (!nums) return null;
  const amount = Math.max.apply(null, nums.map(Number));
  return (isFinite(amount) && amount > 0) ? amount : null;
}
