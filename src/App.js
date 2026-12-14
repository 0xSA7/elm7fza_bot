// ═══════════════ Entry points ═══════════════
// Layer: Entry · Google triggers + setup + doctor: the only gateway between Google and the rest of the system
function pollUpdates() { AppContext.polling().poll(); }

function doPost(e) {
  // 👁 GitHub webhook (the Watcher): arrives with ?token= , the plain bot with ?secret=
  if (e && e.parameter && e.parameter.token) return GitHubWatcher.handlePost(e);
  try {
    if (!e || !e.postData || !e.postData.contents) return ContentService.createTextOutput('ok');
    const s = AppContext.secrets().secret;
    if (s && (!e.parameter || e.parameter.secret !== s)) return ContentService.createTextOutput('no');
    AppContext.dispatcher().process(JSON.parse(e.postData.contents));
  } catch (err) {
    AppContext.logRepo().error(err.stack || String(err), 'webhook error',
      String((e && e.postData && e.postData.contents) || '').slice(0, 300));
  }
  return ContentService.createTextOutput('ok');
}

// ── run these from the editor ──
function installPolling() {
  AppContext.polling().install();
  // 4am daily sync trigger (a guarantee the database is always fresh)
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'dailySync') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailySync').timeBased().atHour(4).everyDays(1).create();
  // 🌙 daily digest trigger at 23:30, the report before bed
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'dailySummary') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailySummary').timeBased().atHour(23).nearMinute(30).everyDays(1).create();
  // 🗓️ v52: weekly deep backup trigger (Saturday 5am · a full standalone copy, last 12 weeks kept)
  //    to change the day/hour from the GAS UI instead of code: see docs/SETUP.md §Weekly backup
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'weeklyBackup') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('weeklyBackup').timeBased()
    .onWeekDay(ScriptApp.WeekDay.SATURDAY).atHour(5).create();
}
function stopPolling() {
  AppContext.polling().uninstall();
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'dailySync') ScriptApp.deleteTrigger(t);
  });
  Logger.log('Stopped ✅');
}

function setup() {
  AppContext.txRepo().open();
  AppContext.promptRepo().open();
  AppContext.budgetRepo().open();
  AppContext.logRepo().open();
  const cats = AppContext.categoryRepo();
  cats.open();
  if (cats.lastRow() < 2) CONFIG.DEFAULT_CATEGORIES.forEach(c => cats.append([c]));
  AppContext.dashboard().build();
  tidySheets();   // 🧹 v52.1: headers, widths and number formats from the first day
  Logger.log('Setup complete ✅');
}

function clearLog() { AppContext.logRepo().clear(); Logger.log('Log cleared ✅'); }

// 💾 daily sync (the trigger calls it at 4am)
function dailySync() {
  const n = AppContext.backup().syncTransactions();
  const clean = AppContext.backup().cleanup();
  // 📸 v48: a full Drive copy of the whole spreadsheet file (every tab) once a day
  const snap = AppContext.backup().maybeDailySnapshot();
  AppContext.logRepo().info('BACKUP', 'daily sync: ' + n + ' tx | cleanup: ' + clean.removed +
    ' files' + (snap ? ' | snapshot: ' + snap.name : ''));
}

function dailySummary() {
  const lang = AppContext.lang().get();
  // ⏱ v53: the read is timed so growth is a number, not a feeling (footer only when slow)
  const t0 = Date.now();
  const txCount = AppContext.txRepo().getAll().length;
  const body = AppContext.finance().today();
  PerfMeter.record('dailySummary', Date.now() - t0, txCount + ' tx');
  const anomaly = FeatureFlags.isEnabled('anomaly_alert') ? AppContext.finance().anomalyLine() : '';
  // 🧮 v60: the hybrid budget state, one compact line (flag: hybrid_budget)
  const hybrid = FeatureFlags.isEnabled('hybrid_budget') ? AppContext.budgetService().digestLine(lang) : '';
  // 📅 v66: the commitments line · the monthly burden and the nearest due (flag: installments)
  const inst = FeatureFlags.isEnabled('installments') ? AppContext.finance().installmentsDigestLine() : '';
  // 💳 v68: the open card bill line · only when a bill is actually open (flag: credit_card)
  const card = FeatureFlags.isEnabled('credit_card') ? AppContext.finance().cardDigestLine() : '';
  AppContext.telegram().send(AppContext.secrets().chatId,
    (lang === 'ar' ? '🌙 قبل ما تنام:\n\n' : '🌙 End of day:\n\n') + body +
    (anomaly ? '\n\n' + anomaly : '') +
    (hybrid ? '\n\n' + hybrid : '') +
    (inst ? '\n\n' + inst : '') +
    (card ? '\n\n' + card : '') + PerfMeter.footer(lang));
}

// 🗓️ v52: the weekly deep backup · the trigger calls it (Saturday 5am by default)
//    a full copy of the whole spreadsheet file with its own archive: last 12 weeks, separate from the daily series (30 days)
//    to change it from the GAS UI (no code): Triggers → Add Trigger → weeklyBackup → Week timer
function weeklyBackup() {
  const n = AppContext.backup().syncTransactions();
  const snap = AppContext.backup().weeklySnapshot();
  AppContext.logRepo().info('BACKUP', 'weekly deep: ' + n + ' tx | ' + snap.name +
    (snap.removed ? ' | pruned ' + snap.removed : ''));
}
function monthlyReport() {
  const lang = AppContext.lang().get();
  AppContext.telegram().send(AppContext.secrets().chatId,
    (lang === 'ar' ? '📅 بداية شهر جديد!\n\n' : '📅 New month!\n\n') +
    AppContext.finance().report(lang === 'ar' ? 'الشهر اللي فات' : 'Last month',
      d => d.startsWith(DateUtils.month(-1))));
}

// 📋 run once: registers every command in the Telegram menu
// (same as doing it by hand from BotFather, just automatic)
function setupMenuCommands() {
  if (!CONFIG.COMMAND_MENU || !CONFIG.COMMAND_MENU.length) {
    Logger.log('setupMenuCommands: CONFIG.COMMAND_MENU ناقص، المنيو مش اتسجل');
    AppContext.telegram().send(AppContext.secrets().chatId,
      '❌ المنيو مش اتسجل، بلوك COMMAND_MENU ناقص في Config.js');
    return;
  }
  const res = AppContext.telegram().api('setMyCommands', { commands: CONFIG.COMMAND_MENU });
  Logger.log('setMyCommands: ' + JSON.stringify(res));
  if (res.ok) {
    AppContext.telegram().send(AppContext.secrets().chatId,
      '📋 اتسجل ' + CONFIG.COMMAND_MENU.length + ' أمر في منيو التليجرام ✅\nاكتب / أو افتح زرار الـ Menu وشوفها');
  }
}

// 🧠 run once after updating: clears the stored prompt so it regenerates with the new rules
function migrateToV30() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pr = ss.getSheetByName('Prompts');
  if (pr && pr.getLastRow() >= 2) {
    const data = pr.getRange(2, 1, pr.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === CONFIG.PROMPT_KEY) { pr.deleteRow(i + 2); break; }
    }
  }
  Logger.log('V30 done ✅');
}
// 🩺 the comprehensive checker; from now on this is the verification command after every update
function doctor() {
  const lines = [];
  let failed = 0;
  const check = function (name, fn) {
    try { fn(); lines.push('✅ ' + name); }
    catch (e) { failed++; lines.push('❌ ' + name + ' → ' + String(e && e.message ? e.message : e).slice(0, 90)); }
  };

  check('Config: KINDS فيها loan_out_off', function () {
    if (!CONFIG.KINDS.loan_out_off) throw new Error('بلوك KINDS بتاع V30 ناقص');
  });
  check('Config: COMMAND_MENU', function () {
    if (!CONFIG.COMMAND_MENU || !CONFIG.COMMAND_MENU.length) throw new Error('بلوك COMMAND_MENU ناقص');
  });
  check('Wiring: brain()', function () { AppContext.brain(); });
  check('Wiring: dispatcher()', function () { AppContext.dispatcher(); });
  check('Wiring: polling()', function () { AppContext.polling(); });
  check('Wiring: finance() بترجع FinanceService', function () {
    const f = AppContext.finance();
    if (typeof f.today !== 'function' || typeof f.runwayStatus !== 'function')
      throw new Error('finance() راجع ' + ((f && f.constructor && f.constructor.name) || 'حاجة غلط'));
  });
  check('العقل المحلي: تحية', function () {
    const r = AppContext.brain().try('شكرا');
    if (!r || r.type !== 'greeting') throw new Error('رجع ' + JSON.stringify(r));
  });
  check('العقل المحلي: إدخال سريع', function () {
    const r = AppContext.brain().try('50 مواصلات');
    if (!r || r.type !== 'tx' || r.transactions[0].category !== 'Transport')
      throw new Error('رجع ' + JSON.stringify(r));
  });
  check('العقل المحلي: سؤال ديون', function () {
    const r = AppContext.brain().try('كام اللي عليا؟');
    if (!r || r.type !== 'command' || r.cmd !== 'debts') throw new Error('رجع ' + JSON.stringify(r));
  });
  check('البرومبت: قواعد V30', function () {
    if (AppContext.ai().buildPrompt('test').indexOf('loan_out_off') === -1)
      throw new Error('شغّل migrateToV30 تاني');
  });
  check('الشيت: قراءة المعاملات', function () { AppContext.txRepo().getAll(); });
  check('الحفظ: مانع التكرار (messageId)', function () {
    if (typeof AppContext.txRepo().existsByMessageId !== 'function')
      throw new Error('existsByMessageId ناقصة، شغّل آخر نسخة من الكود');
  });
  check('الحماية: حجز مسبق قبل نداء الـ AI', function () {
    // 🛡️ the thing that kills silent drops: every AI message is reserved in the queue before the call
    if (typeof AppContext.dispatcher().needsSlowAi !== 'function' ||
        typeof AppContext.retryQueue().ensureRow !== 'function')
      throw new Error('الحجز المسبق ناقص، شغّل آخر نسخة من الكود');
  });
  check('التعديل: محرك الريبلاي (findByMessageId/deleteRows)', function () {
    if (typeof AppContext.txRepo().findByMessageId !== 'function' ||
        typeof AppContext.txRepo().deleteRows !== 'function' ||
        typeof AppContext.ai().processCorrection !== 'function')
      throw new Error('محرك التعديل بالريبلاي ناقص، شغّل آخر نسخة من الكود');
  });
  check('العداد: Amount بيتحدث من القبض الفعلي', function () {
    // 💵 self-heal: the Amount column in the Runway sheet is rewritten from the transactions sheet
    const v = AppContext.runwayRepo().refreshAmount(AppContext.txRepo());
    if (v === undefined) throw new Error('refreshAmount ناقصة، شغّل آخر نسخة من الكود');
  });
  check('الأمانات: KINDS + holdsBook', function () {
    // 🤝✋ v47: other people's money held with me and my earmarks, never mixed with debts or income
    if (!CONFIG.KINDS.hold_in || !CONFIG.KINDS.earmark)
      throw new Error('أنواع الأمانات ناقصة، شغّل آخر نسخة من الكود');
    AppContext.finance().holdsBook();
  });
  check('الخطة: RUNWAY_PLAN + runwayPlanStatus', function () {
    // 📋 v47: the spending plan that arrives with every new runway
    if (!CONFIG.RUNWAY_PLAN || !CONFIG.RUNWAY_PLAN.length)
      throw new Error('بلوك RUNWAY_PLAN ناقص، شغّل آخر نسخة من الكود');
    AppContext.finance().runwayPlanStatus();
  });
  check('دورة المرتب والاستيراد: أوامر v48 + النسخ الكاملة', function () {
    // 💼 v48: /salary and /cycle and /import + the full backup of every tab
    const map = AppContext.commands().map;
    if (typeof map.salary !== 'function' || typeof map.cycle !== 'function' ||
        typeof map.import !== 'function' ||
        typeof AppContext.backup().snapshotSpreadsheet !== 'function' ||
        typeof parseCsvTransactions !== 'function')
      throw new Error('ميزات v48 ناقصة، شغّل آخر نسخة من الكود');
  });
  check('التمويل: عمود Source + /spend و /envelopes + الربط', function () {
    // 💰 v49: the funding source of every expense · spending from an earmark releases the reservation, from a loan stays off the counter
    const map = AppContext.commands().map;
    if (CONFIG.TX_HEADERS.indexOf('Source') === -1 ||
        typeof map.spend !== 'function' || typeof map.envelopes !== 'function')
      throw new Error('ميزات v49 ناقصة، شغّل آخر نسخة من الكود');
    const f = AppContext.finance();
    if (typeof f.linkEarmarks !== 'function' || typeof f.envelopesReport !== 'function' ||
        typeof f.lateLogWarning !== 'function')
      throw new Error('محرك التمويل ناقص، شغّل آخر نسخة من الكود');
    if (!CONFIG.LATE_LOG_DAYS)
      throw new Error('LATE_LOG_DAYS ناقصة في الإعدادات');
  });
  check('الفاليديشن: مفيش قواعد قديمة بتمنع الكتابة في الشيت', function () {
    // 🛡️ v48.1: a hand-made closed validation list on the category column rejected the migration write (the E195 incident)
    const n = txValidationCount();
    if (n > 0) throw new Error(n + ' خلية عندها فاليديشن · شغّل clearLegacyValidations من المحرر');
  });
  check('التعديل بالأمر: ريبلاي بـ /spend أو دين = استبدال + وراثة المظروف', function () {
    // ♻️ v49.1: a recording command replied onto an old group edits it instead of adding on top
    const d = AppContext.dispatcher();
    if (typeof buildTxCommand !== 'function' ||
        typeof d.isCommandEditReply !== 'function' ||
        typeof d.handleCommandEditReply !== 'function' ||
        typeof d.inheritEarmarkSource !== 'function')
      throw new Error('محرك تعديل الأوامر ناقص، شغّل آخر نسخة من الكود');
    if (TX_EDIT_CMDS.indexOf('spend') === -1)
      throw new Error('قايمة أوامر التعديل ناقصة');
  });
  check('الخطة التكيفية: PlanService + /plan auto + المؤشرات', function () {
    // 🧮 v50: the plan learns from closed cycles and routes the surplus to debts
    if (typeof PlanService !== 'function' ||
        typeof AppContext.plan().buildAdaptivePlan !== 'function' ||
        typeof AppContext.plan().healthMetrics !== 'function' ||
        typeof adaptivePlanCommand !== 'function')
      throw new Error('محرك الخطة التكيفية ناقص، شغّل آخر نسخة من الكود');
    if (!CONFIG.ADAPTIVE || !CONFIG.ADAPTIVE.DEBT_PCT || !CONFIG.ADAPTIVE.SAVINGS_PCT)
      throw new Error('إعدادات ADAPTIVE ناقصة');
  });
  check('الإلغاء: صفوف void بدل المسح + رجوع الفلوس + السجل كامل', function () {
    // ❌ v51: «امسح» and /undo flip the movement with a mirror void row · the original stays in the sheet
    const r = AppContext.txRepo();
    if (typeof r.voidGroup !== 'function' || typeof r.isVoided !== 'function' ||
        typeof r.getAllRaw !== 'function' || typeof r.lastLiveGroup !== 'function' ||
        typeof r.findVoidRows !== 'function')
      throw new Error('محرك الإلغاء ناقص، شغّل آخر نسخة من الكود');
    if (CONFIG.TX_HEADERS.indexOf('Void Ref') === -1 || !CONFIG.KINDS.void)
      throw new Error('عمود Void Ref أو نوع void ناقص');
    if (typeof AppContext.dispatcher().applyVoidReply !== 'function')
      throw new Error('رد الإلغاء ناقص');
  });
  check('التصنيف: قايمة مقفولة + قاموس شخصي + تعلم من التصحيح', function () {
    // 🧠 v51: design plan §5 · rules first then AI, and a correction becomes a rule
    if (typeof getCategoryHints !== 'function' || typeof saveCategoryHint !== 'function' ||
        typeof knownCategories !== 'function' || typeof learnFromCorrection !== 'function')
      throw new Error('محرك التصنيف والتعلم ناقص، شغّل آخر نسخة من الكود');
    if (!isKnownCategory('Food') || isKnownCategory('تصنيف-مخترع-مش-موجود'))
      throw new Error('القايمة المقفولة بتحسب غلط');
    if (typeof AppContext.commands().map.hints !== 'function')
      throw new Error('أمر /hints ناقص');
    if (AppContext.ai().buildPrompt('test').indexOf('closedlist') === -1)
      throw new Error('قاعدة القايمة المقفولة مش في البرومبت، شغّل migrateToV51');
  });
  check('الحجز المسبق: KINDS + العداد + أوامر v63', function () {
    // 🅿️ v63: a merchant's hold reserves my money now, capture/release settles it later
    if (!CONFIG.KINDS.preauth || !CONFIG.KINDS.preauth_out || !CONFIG.PREAUTH_KINDS)
      throw new Error('أنواع الحجز المسبق ناقصة، شغّل آخر نسخة من الكود');
    const map = AppContext.commands().map;
    if (typeof map.preauth !== 'function' || typeof map.capture !== 'function' ||
        typeof map.release !== 'function' || typeof preauthCommand !== 'function')
      throw new Error('أوامر الحجز المسبق ناقصة، شغّل آخر نسخة من الكود');
    const f = AppContext.finance();
    if (typeof f.preauthBook !== 'function' || typeof f.preauthReport !== 'function')
      throw new Error('محرك الحجز المسبق ناقص، شغّل آخر نسخة من الكود');
    if (TX_EDIT_CMDS.indexOf('preauth') === -1)
      throw new Error('تعديل الحجز بالريبلاي ناقص');
  });
  check('المراجعة: /audit يرصّ المشبوه والكروت تتصلح بالريبلاي', function () {
    // 🔍 v64: the suspicious-entries review · the scan is pure statistics (zero AI), and every
    //    card is a reply target through the AUDIT_LINKS registry → the same edit engine
    const map = AppContext.commands().map;
    if (typeof map.audit !== 'function' || typeof auditCommand !== 'function')
      throw new Error('أمر /audit ناقص، شغّل آخر نسخة من الكود');
    const f = AppContext.finance();
    if (typeof f.auditScan !== 'function' || typeof f.auditReport !== 'function' ||
        typeof f.auditCard !== 'function' || typeof auditFlagRows !== 'function')
      throw new Error('محرك المراجعة ناقص، شغّل آخر نسخة من الكود');
    if (typeof resolveAuditLink !== 'function' || typeof saveAuditLink !== 'function' ||
        typeof AppContext.dispatcher().resolveReplyRoot !== 'function')
      throw new Error('ربط كروت المراجعة بالريبلاي ناقص، شغّل آخر نسخة من الكود');
    if (!CONFIG.AUDIT || !CONFIG.AUDIT.SPIKE_X || !CONFIG.AUDIT.DUP_DAYS || !CONFIG.AUDIT.MAX_CARDS)
      throw new Error('إعدادات AUDIT ناقصة');
    // 👌🔢 v68: the «عادي» blessing registry + the honest dup rules + the switchboard aliases
    if (!CONFIG.AUDIT.DUP_ROUTINE_DAYS || CONFIG.AUDIT.DUP_FAST_HOURS === undefined ||
        !CONFIG.AUDIT.ACK_MAX)
      throw new Error('إعدادات AUDIT لـ v68 ناقصة، شغّل آخر نسخة من الكود');
    if (typeof saveAuditAck !== 'function' || typeof clearAuditAck !== 'function' ||
        typeof auditAckedMids !== 'function' || typeof normDupText !== 'function' ||
        typeof isAckIntent !== 'function' || typeof FeatureFlags.resolve !== 'function')
      throw new Error('محرك v68 (البركة والمكرر الصادق والسويتش) ناقص، شغّل آخر نسخة من الكود');
  });
  check('الأقساط: التاب والجدولة والأوامر والفلاق', function () {
    // 📅 v66: the monthly commitments · the schedule lives in its own append-only tab,
    //    the payments are plain expenses, the flag is real on /features
    if (!CONFIG.SHEETS.INSTALLMENTS || !CONFIG.INSTALLMENT_HEADERS || !CONFIG.INSTALLMENTS)
      throw new Error('إعدادات الأقساط ناقصة، شغّل آخر نسخة من الكود');
    if (typeof InstallmentsRepository !== 'function' ||
        typeof AppContext.installmentsRepo().current !== 'function')
      throw new Error('مستودع الأقساط ناقص، شغّل آخر نسخة من الكود');
    const map = AppContext.commands().map;
    if (typeof map.install !== 'function' || typeof map.uninstall !== 'function' ||
        typeof installCommand !== 'function' || typeof uninstallCommand !== 'function')
      throw new Error('أوامر الأقساط ناقصة، شغّل آخر نسخة من الكود');
    const f = AppContext.finance();
    if (typeof f.installmentsBook !== 'function' || typeof f.installmentsReport !== 'function' ||
        typeof f.addInstallment !== 'function' || typeof f.closeInstallment !== 'function' ||
        typeof f.installmentsDigestLine !== 'function' || typeof installmentSchedule !== 'function')
      throw new Error('محرك الأقساط ناقص، شغّل آخر نسخة من الكود');
    if (CONFIG.FEATURES.OPTIONAL.installments.soon)
      throw new Error('فيتشر الأقساط لسه معلّم قريب، راجع FEATURES');
  });
  check('الأرشيف: التاب والأمر والقص والقياس', function () {
    // 🗄️ v67: the annual archive · the sealed years move verbatim into their own tab,
    //    the ghost rows trim, the digest read is re-measured so this very check heals
    if (!CONFIG.SHEETS.ARCHIVE || !CONFIG.ARCHIVE_HEADERS || !CONFIG.ARCHIVE)
      throw new Error('إعدادات الأرشيف ناقصة، شغّل آخر نسخة من الكود');
    if (typeof ArchiveRepository !== 'function' ||
        typeof AppContext.archiveRepo().appendArchived !== 'function' ||
        typeof AppContext.txRepo().trimGhostRows !== 'function')
      throw new Error('مستودع الأرشيف أو القص ناقص، شغّل آخر نسخة من الكود');
    const map = AppContext.commands().map;
    if (typeof map.archive !== 'function' || typeof archiveCommand !== 'function' ||
        typeof planArchiveRows !== 'function')
      throw new Error('أمر الأرشيف ناقص، شغّل آخر نسخة من الكود');
  });
  check('الكريديت: الأنواع والعداد والأوامر والسجل', function () {
    // 💳 v68: the credit card family · the reservation pocket, the settlement engine,
    //    the cashback that is never income, and the flag real on /features
    if (!CONFIG.KINDS.card || !CONFIG.KINDS.card_out || !CONFIG.KINDS.cashback ||
        !CONFIG.CARD_KINDS)
      throw new Error('أنواع الكريديت ناقصة، شغّل آخر نسخة من الكود');
    const map = AppContext.commands().map;
    if (typeof map.card !== 'function' || typeof map.cardpay !== 'function' ||
        typeof map.cashback !== 'function' || typeof cardCommand !== 'function' ||
        typeof cardpayCommand !== 'function' || typeof cashbackCommand !== 'function')
      throw new Error('أوامر الكريديت ناقصة، شغّل آخر نسخة من الكود');
    const f = AppContext.finance();
    if (typeof f.cardBook !== 'function' || typeof f.cardReport !== 'function' ||
        typeof f.cardDigestLine !== 'function' || typeof cardOpenRows !== 'function' ||
        typeof settleCardRows !== 'function')
      throw new Error('محرك الكريديت ناقص، شغّل آخر نسخة من الكود');
    if (CONFIG.FEATURES.OPTIONAL.credit_card.soon)
      throw new Error('فيتشر الكريديت لسه معلّم قريب، راجع FEATURES');
    if (TX_EDIT_CMDS.indexOf('card') === -1)
      throw new Error('تعديل الكارت بالريبلاي ناقص');
  });
  check('الاستثمار: الأنواع والتقييمات والأوامر', function () {
    // 💰 v69: the investments family · money into assets and back (never consumption),
    //    the valuations fold in its own append-only tab, the flag real on /features
    if (!CONFIG.KINDS.invest || !CONFIG.KINDS.divest || !CONFIG.INVEST_KINDS ||
        !CONFIG.INVESTVAL_HEADERS || !CONFIG.SHEETS.INVESTVALS)
      throw new Error('أنواع الاستثمار ناقصة، شغّل آخر نسخة من الكود');
    if (typeof InvestmentValuesRepository !== 'function' ||
        typeof AppContext.investmentValuesRepo().latest !== 'function')
      throw new Error('مستودع التقييمات ناقص، شغّل آخر نسخة من الكود');
    const map = AppContext.commands().map;
    if (typeof map.invest !== 'function' || typeof map.sell !== 'function' ||
        typeof map.value !== 'function' || typeof investCommand !== 'function' ||
        typeof sellCommand !== 'function' || typeof valueCommand !== 'function' ||
        typeof parseAssetEntry !== 'function')
      throw new Error('أوامر الاستثمار ناقصة، شغّل آخر نسخة من الكود');
    const f = AppContext.finance();
    if (typeof f.investBook !== 'function' || typeof f.investReport !== 'function' ||
        typeof normAssetName !== 'function')
      throw new Error('محرك الاستثمار ناقص، شغّل آخر نسخة من الكود');
    if (AppContext.ai().buildPrompt('test').indexOf('cardkind') === -1)
      throw new Error('قواعد v67 (cardkind) مش في البرومبت، شغّل migrateToV67');
    if (CONFIG.FEATURES.OPTIONAL.investments.soon)
      throw new Error('فيتشر الاستثمار لسه معلّم قريب، راجع FEATURES');
  });
  check('اللوحة والكارت: الرد على كروت البوت بيكتب فعلاً', function () {
    // 💬 v69: the talking board · a reply on the /debts card writes rows or asks precisely,
    //    and every save/edit/void card is itself a reply target - the 12/12 incident's fix
    // 🤝 v70: the holds board + the per-person ledger - the 14/12 incident's fix
    //    («امتى خدت كل امانة وليه؟» answered «البيانات مش موضحة» while the rows had it all)
    if (!CONFIG.BOARD || !CONFIG.BOARD.LINKS_MAX)
      throw new Error('إعدادات BOARD ناقصة، شغّل آخر نسخة من الكود');
    if (typeof saveBoardLink !== 'function' || typeof resolveBoardLink !== 'function' ||
        typeof __resetBoardLinksCache !== 'function' || typeof boardLinksMap !== 'function')
      throw new Error('سجل روابط اللوحة ناقص، شغّل آخر نسخة من الكود');
    const map = AppContext.commands().map;
    if (typeof map.debts !== 'function' || typeof debtsBoardCommand !== 'function' ||
        typeof map.holds !== 'function' || typeof holdsBoardCommand !== 'function' ||
        typeof map.status !== 'function' || typeof map.system !== 'function')
      throw new Error('أوامر اللوحة والكارت ناقصة، شغّل آخر نسخة من الكود');
    const f = AppContext.finance();
    if (typeof f.positionReport !== 'function' || typeof f.holdsLedgerReport !== 'function' ||
        typeof parseDebtBoardReply !== 'function' || typeof resolveBoardPerson !== 'function' ||
        typeof parseHoldsBoardReply !== 'function' || typeof resolveHoldPerson !== 'function' ||
        typeof holdsLedger !== 'function' ||
        typeof boardOpenRows !== 'function' || typeof resolveNameInList !== 'function' ||
        typeof normBoardText !== 'function')
      throw new Error('محرك اللوحة ناقص، شغّل آخر نسخة من الكود');
    if (typeof AppContext.dispatcher().handleDebtBoardReply !== 'function' ||
        typeof AppContext.dispatcher().handleHoldsBoardReply !== 'function' ||
        typeof sendGroupCard !== 'function' || typeof resolveDebtArgPerson !== 'function')
      throw new Error('مقبض ردود اللوحة أو كروت التسجيل ناقص، شغّل آخر نسخة من الكود');
    if (AppContext.ai().buildPrompt('test').indexOf('honesty') === -1)
      throw new Error('قواعد v69 (honesty) مش في البرومبت، شغّل migrateToV69');
    if (AppContext.ai().buildPrompt('test').indexOf('holdquestions') === -1)
      throw new Error('قواعد v70 (holdquestions) مش في البرومبت، شغّل migrateToV70');
    // 🤝 v71: the hold-return gate + the reason links - the 14/12 incident's fix
    //    («رديت امانات عبدالرحمن ٣٠٠٠» wrote a phantom under «عبدالرحمن» while «تيتة»'s
    //    «لعبد الرحمن» hold sat open; «جمعية هي نفس جمعية معايا» died as a nod)
    if (typeof guardHoldReturns !== 'function' || typeof findHoldReturnTarget !== 'function' ||
        typeof reasonOverlap !== 'function' || typeof canonHoldReason !== 'function' ||
        typeof holdLedgerLines !== 'function' || typeof mentionsHolds !== 'function')
      throw new Error('بوابة أمانة v71 ناقصة، شغّل آخر نسخة من الكود');
    if (typeof saveHoldReasonLink !== 'function' || typeof removeHoldReasonLink !== 'function' ||
        typeof getHoldReasonLinks !== 'function' || typeof parseHoldReasonLink !== 'function')
      throw new Error('ربط أسباب الأمانة v71 ناقص، شغّل آخر نسخة من الكود');
    if (AppContext.ai().buildPrompt('test').indexOf('holdreturn') === -1)
      throw new Error('قواعد v71 (holdreturn) مش في البرومبت، شغّل migrateToV71');
    if (typeof AppContext.dispatcher().absorbHoldLinks !== 'function')
      throw new Error('مقبض ربط الأسباب من الـ AI ناقص، شغّل آخر نسخة من الكود');
    if (typeof migrateToV71 !== 'function')
      throw new Error('الميجرشن ناقصة، شغّل آخر نسخة من الكود');
    if (CONFIG.FEATURES.OPTIONAL.status_board.soon)
      throw new Error('فيتشر كارت الحالة لسه معلّم قريب، راجع FEATURES');
    if (typeof migrateToV69 !== 'function' || typeof migrateToV70 !== 'function')
      throw new Error('الميجرشن ناقصة، شغّل آخر نسخة من الكود');
    // 🤝 v70: the statement must finally know holds too (its empty card always promised them)
    const st = AppContext.finance().statementReport('__doctor__');
    if (String(st).indexOf('__doctor__') === -1)
      throw new Error('كشف الحساب مش بيطبع الاسم، شغّل آخر نسخة من الكود');
  });
  check('الهستوري والباكاب الأسبوعي: أوامر v52', function () {
    // 📜🗓️ v52: design plan §8 (reports) + §6 (historical logging)
    if (typeof resolveHistoryDates !== 'function' ||
        typeof AppContext.ai().processHistory !== 'function' ||
        typeof AppContext.backup().weeklySnapshot !== 'function' ||
        typeof weeklyBackup !== 'function' ||
        typeof AppContext.finance().cycleHealth !== 'function')
      throw new Error('ميزات v52 ناقصة، شغّل آخر نسخة من الكود');
    const map = AppContext.commands().map;
    if (typeof map.history !== 'function')
      throw new Error('أمر /history ناقص');
    if (!CONFIG.HISTORY_MAX_LINES || !CONFIG.BACKUP.WEEKLY_PREFIX)
      throw new Error('إعدادات v52 ناقصة');
  });
  // 🔐 v53: quick security audit · four questions (secrets, logs, sharing, web app);
  //    a failure names the problem and the fix. See SecurityChecks.js.
  securityVerdicts(collectSecurityAudit()).forEach(function (v) {
    check(v.name, function () { if (v.problem) throw new Error(v.problem); });
  });
  check('⏱ الأداء: آخر قراءة للملخص اليومي = ' + PerfMeter.line('dailySummary', 'ar'), function () {
    // v53: measured, not felt. At 10s a read the yearly archive is due (ARCHITECTURE.md).
    //    🗄️ v67: the fix now has a command - /archive seals the old years and re-measures here
    const v = PerfMeter.read('dailySummary');
    if (v && v.ms >= PERF_ALARM_MS)
      throw new Error(v.ms + 'ms · وقت الأرشفة السنوية: ابعت /archive (الأرقام: /archive status)');
  });
  check('🧪 الانحدار: /selftest مسجل وكل العينات خضرا (dry-run)', function () {
    // v53: the doctor checks the wiring, the self-test checks the logic. Run it here
    // so a red sample blocks the "all green" verdict the owner relies on.
    if (typeof runSelfTest !== 'function' || typeof AppContext.commands().map.selftest !== 'function')
      throw new Error('أمر /selftest ناقص، شغّل آخر نسخة من الكود');
    const r = runSelfTest();
    if (r.failed)
      throw new Error(r.failed + ' عينة وقعت: ' +
        r.results.filter(function (x) { return !x.ok; }).map(function (x) { return x.name; }).join(' · '));
  });
  check('تليجرام: إرسال رسالة', function () {
    AppContext.telegram().api('sendMessage', { chat_id: AppContext.secrets().chatId, text: '🔧 Doctor: send test' });
  });
  check('التريجر: pollUpdates', function () {
    const ok = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'pollUpdates'; });
    if (!ok) throw new Error('شغّل installPolling');
  });
  check('التريجر: dailySummary', function () {
    const ok = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'dailySummary'; });
    if (!ok) {   // 🌙 missing? we create it here, so the daily digest is never lost
      ScriptApp.newTrigger('dailySummary').timeBased().atHour(23).nearMinute(30).everyDays(1).create();
      AppContext.logRepo().info('TRIGGER_CREATED', 'dailySummary 23:30');
    }
  });
  check('التريجر: weeklyBackup', function () {
    const ok = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'weeklyBackup'; });
    if (!ok) {   // 🗓️ v52: missing? the default direction (Saturday 5am) · want another day/hour? SETUP.md §Weekly backups
      ScriptApp.newTrigger('weeklyBackup').timeBased()
        .onWeekDay(ScriptApp.WeekDay.SATURDAY).atHour(5).create();
      AppContext.logRepo().info('TRIGGER_CREATED', 'weeklyBackup Saturday 5am');
    }
  });
  check('المنيو: مسجل عند تليجرام', function () {
    AppContext.notifier().syncMenu();   // 📋 if short it re-registers before the check, self-heal
    const res = AppContext.telegram().api('getMyCommands', {});
    if (!res.result || res.result.length < 20)
      throw new Error('مسجل ' + (res.result || []).length + ' بس');
  });

  const report = '🩺 <b>Doctor Report</b>\n\n' + lines.join('\n') + '\n\n' +
    (failed === 0 ? '🎉 كله سليم، قفل محادثة البوت وافتحها وابعت /ping'
                  : '⚠️ ' + failed + ' فشل، انسخ التقرير ده للمهندس');
  try {
    AppContext.telegram().send(AppContext.secrets().chatId, report, { parse_mode: 'HTML' });
    Logger.log('Doctor: تم الإرسال ✅');
  } catch (e) {
    Logger.log('Doctor فشل في الإرسال: ' + e + '\n\n' + report);
  }
}

function testFlow() {
  const ctx = AppContext, tg = ctx.telegram();
  Logger.log('1) TG send: ' + tg.api('sendMessage', { chat_id: ctx.secrets().chatId, text: '🔧 Test ✅' }).ok);
  Logger.log('2) TX count: ' + ctx.txRepo().getAll().length);
  Logger.log('3) Lang detect "صرفت 50" → ' + ctx.lang().detect('صرفت 50'));
  Logger.log('4) Backup: ' + ctx.backup().syncTransactions() + ' tx synced');
  ctx.dashboard().build();
  Logger.log('5) Dashboard rebuilt');
  Logger.log('6) Month report:\n' + ctx.finance().month());
}
