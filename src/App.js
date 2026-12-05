// ═══════════════ نقاط الدخول ═══════════════
// الطبقة: Entry · تريجرات جوجل + setup + doctor: البوابة الوحيدة بين جوجل وباقي النظام
function pollUpdates() { AppContext.polling().poll(); }

function doPost(e) {
  // 👁 ويبهوك GitHub (الـ Watcher): بييجي بـ ?token= ، والبوت العادي بـ ?secret=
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

// ── تشغّلها من المحرر ──
function installPolling() {
  AppContext.polling().install();
  // تريجر المزامنة اليومية الساعة 4 صباحاً (ضمانة إن الداتابيز دايماً fresh)
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'dailySync') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailySync').timeBased().atHour(4).everyDays(1).create();
  // 🌙 تريجر الديجست اليومي 23:30، التقرير قبل النوم
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'dailySummary') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailySummary').timeBased().atHour(23).nearMinute(30).everyDays(1).create();
  // 🗓️ v52: تريجر الباكاب الأسبوعي العميق (السبت 5 صباحاً · نسخة كاملة مستقلة، آخر 12 أسبوع)
  //    لو حابب تظبط اليوم/الساعة من إعدادات GAS بدل الكود: شوف docs/SETUP.md §Weekly backup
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

// 💾 المزامنة اليومية (التريجر بيناديها الساعة 4 صباحاً)
function dailySync() {
  const n = AppContext.backup().syncTransactions();
  const clean = AppContext.backup().cleanup();
  // 📸 v48: نسخة Drive كاملة لملف الشيت كله (كل التبويبات) مرة كل يوم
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
  AppContext.telegram().send(AppContext.secrets().chatId,
    (lang === 'ar' ? '🌙 قبل ما تنام:\n\n' : '🌙 End of day:\n\n') + body + PerfMeter.footer(lang));
}

// 🗓️ v52: الباكاب الأسبوعي العميق · التريجر بيناديها (السبت 5 صباحاً افتراضياً)
//    نسخة كاملة من ملف الشيت كله بأرشيف مستقل: آخر 12 أسبوع، بعيد عن اليومية (30 يوم)
//    للتغيير من إعدادات GAS (من غير كود): Triggers → Add Trigger → weeklyBackup → Week timer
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

// 📋 شغّلها مرة واحدة، تسجيل كل الأوامر في منيو تليجرام
// (نفس اللي بتعمله يدوي من BotFather، بس أوتوماتيك)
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

// 🧠 شغّلها مرة بعد التحديث، مسح البرومبت المخزن عشان يتولد بالقواعد الجديدة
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
// 🩺 الفاحص الشامل، من دلوقتي دي أمر التحقق بعد أي تحديث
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
    // 🛡️ اللي بيميّت السقوط الصامت: كل رساية AI بتتحجز في الطابور قبل النداء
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
    // 💵 إصلاح ذاتي: عمود Amount في شيت الـ Runway بيتكتب من شيت المعاملات
    const v = AppContext.runwayRepo().refreshAmount(AppContext.txRepo());
    if (v === undefined) throw new Error('refreshAmount ناقصة، شغّل آخر نسخة من الكود');
  });
  check('الأمانات: KINDS + holdsBook', function () {
    // 🤝✋ v47: فلوس الناس اللي معايا ومخصصاتي، من غير ما تختلط بالديون ولا الدخل
    if (!CONFIG.KINDS.hold_in || !CONFIG.KINDS.earmark)
      throw new Error('أنواع الأمانات ناقصة، شغّل آخر نسخة من الكود');
    AppContext.finance().holdsBook();
  });
  check('الخطة: RUNWAY_PLAN + runwayPlanStatus', function () {
    // 📋 v47: خطة الصرف اللي بتيجي مع كل عداد جديد
    if (!CONFIG.RUNWAY_PLAN || !CONFIG.RUNWAY_PLAN.length)
      throw new Error('بلوك RUNWAY_PLAN ناقص، شغّل آخر نسخة من الكود');
    AppContext.finance().runwayPlanStatus();
  });
  check('دورة المرتب والاستيراد: أوامر v48 + النسخ الكاملة', function () {
    // 💼 v48: /salary و /cycle و /import + الباكاب الكامل لكل التبويبات
    const map = AppContext.commands().map;
    if (typeof map.salary !== 'function' || typeof map.cycle !== 'function' ||
        typeof map.import !== 'function' ||
        typeof AppContext.backup().snapshotSpreadsheet !== 'function' ||
        typeof parseCsvTransactions !== 'function')
      throw new Error('ميزات v48 ناقصة، شغّل آخر نسخة من الكود');
  });
  check('التمويل: عمود Source + /spend و /envelopes + الربط', function () {
    // 💰 v49: مصدر التمويل لكل مصروف · الصرف من مخصص بفك المحجوز، ومن سلفة بره العداد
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
    // 🛡️ v48.1: قايمة مقفولة يدوية على عمود الفئة رفضت كتابة الميجرايشن (حادثة E195)
    const n = txValidationCount();
    if (n > 0) throw new Error(n + ' خلية عندها فاليديشن · شغّل clearLegacyValidations من المحرر');
  });
  check('التعديل بالأمر: ريبلاي بـ /spend أو دين = استبدال + وراثة المظروف', function () {
    // ♻️ v49.1: أمر تسجيل مترود على مجموعة قديمة بيعدلها بدل ما يضيف عليها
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
    // 🧮 v50: الخطة بتتعلم من الدورات المقفولة وتوجه الفائض للديون
    if (typeof PlanService !== 'function' ||
        typeof AppContext.plan().buildAdaptivePlan !== 'function' ||
        typeof AppContext.plan().healthMetrics !== 'function' ||
        typeof adaptivePlanCommand !== 'function')
      throw new Error('محرك الخطة التكيفية ناقص، شغّل آخر نسخة من الكود');
    if (!CONFIG.ADAPTIVE || !CONFIG.ADAPTIVE.DEBT_PCT || !CONFIG.ADAPTIVE.SAVINGS_PCT)
      throw new Error('إعدادات ADAPTIVE ناقصة');
  });
  check('الإلغاء: صفوف void بدل المسح + رجوع الفلوس + السجل كامل', function () {
    // ❌ v51: «امسح» و /undo بيقلبوا الحركة بصف إلغاء مرآة · الأصل بيفضل في الشيت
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
    // 🧠 v51: خطة التصميم §5 · قواعد أول ثم AI، والتصحيح يبقى قاعدة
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
  check('الهستوري والباكاب الأسبوعي: أوامر v52', function () {
    // 📜🗓️ v52: خطة التصميم §8 (التقارير) + §6 (التسجيل التاريخي)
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
    const v = PerfMeter.read('dailySummary');
    if (v && v.ms >= PERF_ALARM_MS)
      throw new Error(v.ms + 'ms · وقت الأرشفة السنوية (docs/ARCHITECTURE.md)');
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
    if (!ok) {   // 🌙 ناقص؟ هنعمله هنا، عشان الديجست اليومي مايفوتش أبداً
      ScriptApp.newTrigger('dailySummary').timeBased().atHour(23).nearMinute(30).everyDays(1).create();
      AppContext.logRepo().info('TRIGGER_CREATED', 'dailySummary 23:30');
    }
  });
  check('التريجر: weeklyBackup', function () {
    const ok = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'weeklyBackup'; });
    if (!ok) {   // 🗓️ v52: ناقص؟ الاتجاه الافتراضي (السبت 5 ص) · عايز يوم/ساعة تانية؟ SETUP.md §Weekly backups
      ScriptApp.newTrigger('weeklyBackup').timeBased()
        .onWeekDay(ScriptApp.WeekDay.SATURDAY).atHour(5).create();
      AppContext.logRepo().info('TRIGGER_CREATED', 'weeklyBackup Saturday 5am');
    }
  });
  check('المنيو: مسجل عند تليجرام', function () {
    AppContext.notifier().syncMenu();   // 📋 لو ناقص بيتسجل قبل الفحص، إصلاح ذاتي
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
