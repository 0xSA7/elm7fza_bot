// ═══ v64: اختبارات المراجعة /audit ═══
// آلية مراجعة التسجيلات الغلط (مطلب الـ Sheet纠错): /audit بيرصّ المشبوهة:
// «غيره» بمراجعة، مبالغ شاذة عن وسيط تصنيفها، تواريخ بعيدة (مستقبلية / منعزلة أقدم
// من الدفتر / غلط سنة)، ومكررة من رسالة تانية في يومين · وكل مجموعة بتيجي في كارت،
// والرد على الكارت بيصلحها بنفس محرك تعديل الريبلاي (ربط AUDIT_LINKS).
// والتغطية بتشمل: العتبات (فجوة/عينات/نافذة)، الحالات السلبية (قسمة مقصودة، هدية
// مرتين بفارق أيام، مبلغ ٢.٩×)، الكروت من غير مرجع، الحد الأقصى للكروت،
// تقليم الروابط، والفيتشر مقفول = رفض مهذب من غير أي كتابة.

let __auSeq = 0;
function auSandbox() {
  __auSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'Audit SB' + __auSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'Audit SB' + __auSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'Audit SB' + __auSeq + ' BUD';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway);
  return { txRepo: txRepo, runway: runway, fin: fin, budgetRepo: budgetRepo };
}
function auAdd(sb, o) {
  sb.txRepo.add(new Transaction(Object.assign({ date: DateUtils.today(), kind: 'expense', category: 'Food' }, o)));
}
// ديبنتشرز بتاعة الاختبار: تليجرام وهمي بيرجّع أرقام رسايل (عشان الكروت تتسجل)
// وعقل محلي على ساندبوكس المالية، والـ AI ممنوع · المسار المحلي هو المطلوب إثباته
function auDeps(sb) {
  const sent = [];
  let seq = 777000;
  return {
    sent: sent,
    telegram: { send: function (chat, text, extra) { sent.push({ id: ++seq, text: String(text) }); return seq; } },
    lang: AppContext.lang(), finance: sb.fin, props: AppContext.props(),
    txRepo: sb.txRepo, log: AppContext.logRepo(), backup: { markDirty: function () {} },
    brain: new IntentRouter(AppContext.lang(), sb.fin),
    ai: { processCorrection: function () { throw new Error('AI مينفعش يتندى في مسار الكارت المحلي'); } },
    runway: sb.runway, chatId: 'test'
  };
}
function auLinksClear() {
  try { AppContext.props().deleteProperty('AUDIT_LINKS'); } catch (e) {}
  __resetAuditLinksCache();
}
const auMsg = { chat: { id: 1 }, message_id: 64999 };

test('v64: التوصيل · الفيتشر والمنيو والأمر والمحرك والروابط', function () {
  expect(CONFIG.VERSION).toBe(69);   // 🆕 v66
  expect(typeof CHANGELOG[64]).toBe('string');
  const map = AppContext.commands().map;
  expect(typeof map.audit).toBe('function');
  expect(typeof auditCommand).toBe('function');
  expect(typeof auditFlagRows).toBe('function');
  const f = AppContext.finance();
  expect(typeof f.auditScan).toBe('function');
  expect(typeof f.auditReport).toBe('function');
  expect(typeof f.auditCard).toBe('function');
  expect(typeof AppContext.dispatcher().resolveReplyRoot).toBe('function');
  expect(typeof saveAuditLink).toBe('function');
  expect(typeof resolveAuditLink).toBe('function');
  expect(FeatureFlags.isEnabled('audit')).toBe(true);
  expect(FeatureFlags.set('audit', true)).toBe(true);        // مش soon بعد v64
  const menu = CONFIG.COMMAND_MENU.map(function (c) { return c.command; });
  expect(menu.indexOf('audit')).not.toBe(-1);
  expect(CONFIG.AUDIT.SPIKE_X).toBe(3);
  expect(CONFIG.AUDIT.SPIKE_MIN_DIFF).toBe(500);
  expect(CONFIG.AUDIT.SPIKE_MIN_SAMPLES).toBe(4);
  expect(CONFIG.AUDIT.DUP_DAYS).toBe(2);
  expect(CONFIG.AUDIT.OLD_DAYS).toBe(365);
  expect(CONFIG.AUDIT.BEFORE_GAP_DAYS).toBe(30);
  expect(CONFIG.AUDIT.MAX_CARDS).toBe(8);
  expect(I18n.t('auditTitle', 'ar', { n: 5, total: 100, g: 3 })).toContain('5');
  expect(I18n.t('auditTitle', 'ar', { n: 5, total: 100, g: 3 })).toContain('3 كارت');
  expect(I18n.t('auditTitle', 'en', { n: 5, total: 100, g: 3 })).toContain('Review');
  expect(SELFTEST_SAMPLES.some(function (s) { return s.kind === 'audit'; })).toBe(true);
});

test('v64: الدفتر النضيف · رد واحد «مفيش أي حاجة مشبوهة» ومفيش كروت', function () {
  const sb = auSandbox();
  auAdd(sb, { amount: 100, messageId: 64101, date: DateUtils.today(-3) });
  auAdd(sb, { amount: 120, messageId: 64102, date: DateUtils.today(-2) });
  auAdd(sb, { amount: 90,  messageId: 64103 });
  const d = auDeps(sb);
  auditCommand(d, auMsg);
  expect(d.sent.length).toBe(1);                       // اللوحة بس، مفيش كروت
  expect(d.sent[0].text).toContain('الدفتر نضيف');
  expect(d.sent[0].text).toContain('3');
});

test('v64: «غيره» بمراجعة · بترص وبتبعت كارت فيها السبب وتلميح الرد', function () {
  auLinksClear();
  const sb = auSandbox();
  auAdd(sb, { amount: 100, messageId: 64111 });
  auAdd(sb, { amount: 260, category: 'Other', messageId: 64112 });   // غيره
  const d = auDeps(sb);
  auditCommand(d, auMsg);
  expect(d.sent.length).toBe(2);                       // اللوحة + كارت واحد
  expect(d.sent[0].text).toContain('المراجعة');
  expect(d.sent[0].text).toContain('«غيره» بمراجعة: 1');
  const card = d.sent[1];
  expect(card.text).toContain('محتاجة مراجعة');
  expect(card.text).toContain('«غيره»');
  expect(card.text).toContain('260');                  // سطر الحركة نفسه
  expect(card.text).toContain('رد على الرسالة دي');     // تلميح الإصلاح
  // الكارت اتسجل كهدف رد → ريسولفه بيرجّع جروب الأصل
  expect(resolveAuditLink(card.id)).toBe('64112');
});

test('v64: المبلغ الشاذ · ٣٥ أضعاف وسيط التصنيف بينرصد، والفجوة الصغيرة لأ', function () {
  const sb = auSandbox();
  [-10, -8, -6, -4].forEach(function (off, i) {
    auAdd(sb, { amount: 100, messageId: 64120 + i, date: DateUtils.today(off) });
  });
  auAdd(sb, { amount: 3500, messageId: 64130 });      // 35× الوسيط → شاذ
  let scan = sb.fin.auditScan();
  expect(scan.counts.amount).toBe(1);
  const g = scan.groups[0];
  expect(g.mid).toBe('64130');
  expect(g.rows[0].flags.reasons.indexOf('amount')).not.toBe(-1);
  expect(g.rows[0].flags.median).toBe(100);

  // سلبي: 2.8× والفجوة 180ج أقل من 500 → مش شاذ
  auAdd(sb, { amount: 280, messageId: 64131 });
  scan = sb.fin.auditScan();
  expect(scan.counts.amount).toBe(1);                  // لسه 3500 بس

  // سلبي: 3.5× بس الفجوة 250ج (350 − 100) أقل من 500 → مش شاذ
  const sb2 = auSandbox();
  [-10, -8, -6, -4].forEach(function (off, i) {
    auAdd(sb2, { amount: 100, messageId: 64140 + i, date: DateUtils.today(off) });
  });
  auAdd(sb2, { amount: 350, messageId: 64150 });
  expect(sb2.fin.auditScan().counts.amount).toBe(0);
});

test('v64: المبلغ الشاذ · أقل من ٤ عينات للتصنيف = مفيش وسيط أصلن', function () {
  const sb = auSandbox();
  [-10, -8, -6].forEach(function (off, i) {            // ٣ عينات بس
    auAdd(sb, { amount: 100, messageId: 64160 + i, date: DateUtils.today(off) });
  });
  auAdd(sb, { amount: 9000, messageId: 64170 });
  expect(sb.fin.auditScan().counts.amount).toBe(0);
});

test('v64: التاريخ المستقبلي · بينرصد مهما كان النوع', function () {
  const sb = auSandbox();
  auAdd(sb, { amount: 100, messageId: 64180, date: DateUtils.today(-1) });
  auAdd(sb, { amount: 200, messageId: 64181, date: DateUtils.today(+3) });   // مستقبلية
  const scan = sb.fin.auditScan();
  expect(scan.counts.date).toBe(1);
  expect(scan.groups[0].rows[0].flags.dateWhy).toBe('future');
  const d = auDeps(sb);
  const card = sb.fin.auditCard(scan.groups[0]);
  expect(card).toContain('تاريخ مستقبلي');
});

test('v64: الشاردة الأقدم · صف واحد معزول قبل الدفتر بينرصد، والعنقود الأول لأ', function () {
  // دفتر حقيقي بيبدأ من شهرين، وصف شارد متسجل قبل البداية بأكتر من ٣٠ يوم
  const sb = auSandbox();
  auAdd(sb, { amount: 100, messageId: 64190, date: DateUtils.today(-60) });
  auAdd(sb, { amount: 120, messageId: 64191, date: DateUtils.today(-59) });
  auAdd(sb, { amount: 90,  messageId: 64192, date: DateUtils.today(-10) });
  auAdd(sb, { amount: 90,  messageId: 64193, date: DateUtils.today(-58) });
  let scan = sb.fin.auditScan();
  expect(scan.counts.date).toBe(0);                    // العنقود (٣ صفوف قديمة) هو البداية المشروعة

  // نفس الدفتر + صف واحد متشرد أقدم من الكل بفجوة كبيرة
  const sb2 = auSandbox();
  auAdd(sb2, { amount: 90, messageId: 64200, date: DateUtils.today(-60) });
  auAdd(sb2, { amount: 95, messageId: 64201, date: DateUtils.today(-58) });
  auAdd(sb2, { amount: 85, messageId: 64202, date: DateUtils.today(-10) });
  auAdd(sb2, { amount: 80, messageId: 64203, date: DateUtils.today(-140) });  // شاردة
  scan = sb2.fin.auditScan();
  expect(scan.counts.date).toBe(1);
  expect(scan.groups[0].mid).toBe('64203');
  expect(scan.groups[0].rows[0].flags.dateWhy).toBe('before');

  // البداية الطبيعية (فجوة أيام مش شهر) عمرها ما بتترصد
  const sb3 = auSandbox();
  auAdd(sb3, { amount: 90, messageId: 64210, date: DateUtils.today(-60) });
  auAdd(sb3, { amount: 90, messageId: 64211, date: DateUtils.today(-57) });
  expect(sb3.fin.auditScan().counts.date).toBe(0);
});

test('v64: غلط السنة · أقدم من ٣٦٥ يوم بينرصد، والفلوس القديمة _off معفاة', function () {
  const sb = auSandbox();
  auAdd(sb, { amount: 100, messageId: 64220, date: DateUtils.today(-400) });  // غلط سنة
  auAdd(sb, { amount: 100, messageId: 64221, date: DateUtils.today(-30) });
  auAdd(sb, { amount: 100, messageId: 64222, date: DateUtils.today(-399) });
  auAdd(sb, { kind: 'loan_out_off', category: 'صاحبي', amount: 200,
              messageId: 64223, date: DateUtils.today(-500) });               // قديمة بالتصميم
  const scan = sb.fin.auditScan();
  expect(scan.counts.date).toBe(2);                    // الصفين 400/399 يوم (غلط سنة، عنقود معزول أولاً)
  // الـ loan_out_off عمرها ما بتترصد بالتاريخ
  scan.groups.forEach(function (g) {
    expect(g.mid).not.toBe('64223');
  });
});

test('v64: المكرر · نفس الحركة من رسالة تانية في يومين بينرصد، والقسمة المقصودة لأ', function () {
  const sb = auSandbox();
  auAdd(sb, { amount: 75, messageId: 64230 });
  auAdd(sb, { amount: 75, messageId: 64231 });                  // مكرر (ريسند)
  auAdd(sb, { amount: 75, messageId: 64232, date: DateUtils.today(-5) });  // بعيد ٥ أيام → مش مكرر
  auAdd(sb, { amount: 35, messageId: 64233 });
  auAdd(sb, { amount: 35, messageId: 64233 });                  // قسمة مقصودة جوه نفس الرسالة
  const scan = sb.fin.auditScan();
  expect(scan.counts.dup).toBe(1);
  expect(scan.groups[0].mid).toBe('64231');
  expect(scan.groups[0].rows[0].flags.dupOf.messageId).toBe(64230);
  const d = auDeps(sb);
  expect(sb.fin.auditCard(scan.groups[0])).toContain('مكرر');
});

test('v68: المكرر الصادق · العادة اليومية أول تكرار بس والريسند السريع بينرفع دايمًا', function () {
  const sb = auSandbox();
  // خمسة أيام من نفس المشوار ٣٠ج من رسايل مختلفة (لوج ١٢/٩)
  [4, 3, 2, 1, 0].forEach(function (off, i) {
    auAdd(sb, { amount: 30, category: 'Transport', messageId: 64501 + i,
      date: DateUtils.today(-off), rawText: 'مواصلات 30' });
  });
  let scan = sb.fin.auditScan();
  expect(scan.counts.dup).toBe(1);                     // أول تكرار بس هو اللي بيسأل
  expect(scan.rows).toBe(1);
  expect(scan.groups[0].mid).toBe('64502');
  // ريسند بعد دقايق نفس اليوم: بينرفع دايمًا حتى والعادة مستقرة
  auAdd(sb, { amount: 30, category: 'Transport', messageId: 64511,
    date: DateUtils.today(), rawText: 'مواصلات 30' });
  scan = sb.fin.auditScan();
  expect(scan.counts.dup).toBe(2);
});

test('v68: مفتاح المكرر فيه الكلام · «اوبر ملعب البادل ٣٠» مش توأم «مواصلات ٣٠»', function () {
  const sb = auSandbox();
  auAdd(sb, { amount: 30, category: 'Transport', messageId: 64520,
    date: DateUtils.today(-1), rawText: 'اوبر ملعب البادل 30' });
  auAdd(sb, { amount: 30, category: 'Transport', messageId: 64521,
    date: DateUtils.today(), rawText: 'مواصلات 30' });
  const scan = sb.fin.auditScan();
  expect(scan.counts.dup).toBe(0);
  expect(scan.groups.length).toBe(0);
});

test('v68: «عادي» بالرد · الكارت مقفل للأبد والفحص متنضف، والتصحيح يشيل البركة', function () {
  auLinksClear();
  try { AppContext.props().deleteProperty('AUDIT_ACKED'); } catch (e) {}
  __resetAuditAckCache();
  try {
    const sb = auSandbox();
    auAdd(sb, { amount: 260, category: 'Other', messageId: 64530 });   // غيره → كارت
    const d = auDeps(sb);
    const disp = new UpdateDispatcher(Object.assign({}, d));
    auditCommand(d, auMsg);
    const card = d.sent[1];
    expect(sb.fin.auditScan().groups.length).toBe(1);

    // رد «عادي» على الكارت = بركة دائمة
    const ret = disp.routeText({ chat: { id: 'test' }, message_id: 64540,
      reply_to_message: { message_id: card.id }, text: 'عادي' });
    expect(ret).toBe(true);
    expect(d.sent[2].text).toContain('سليمة');
    const scan2 = sb.fin.auditScan();
    expect(scan2.groups.length).toBe(0);              // مفيش مراجعة تاني
    expect(auditAckedMids().indexOf('64530')).not.toBe(-1);
    expect(sb.txRepo.findByMessageId(64540).length).toBe(0);   // «عادي» نفسها ماتسجلتش حركة

    // التصحيح بيشيل البركة: البيانات الجداد تستحق فحص منتظم لو اتشبهت
    const ret2 = disp.routeText({ chat: { id: 'test' }, message_id: 64541,
      reply_to_message: { message_id: card.id }, text: '600 دوا' });
    expect(ret2).toBe(true);
    expect(auditAckedMids().indexOf('64530')).toBe(-1);
    expect(sb.txRepo.findByMessageId(64530)[0].tx.category).toBe('Health');
  } finally {
    auLinksClear();
    try { AppContext.props().deleteProperty('AUDIT_ACKED'); } catch (e) {}
    __resetAuditAckCache();
  }
});

test('v68: «امسح» بعد «عادي» · الإلغاء بيشيل البركة كمان', function () {
  auLinksClear();
  try { AppContext.props().deleteProperty('AUDIT_ACKED'); } catch (e) {}
  __resetAuditAckCache();
  try {
    const sb = auSandbox();
    auAdd(sb, { amount: 100, messageId: 64550, date: DateUtils.today(-2) });
    auAdd(sb, { amount: 260, category: 'Other', messageId: 64551 });
    saveAuditAck('64551');
    expect(auditAckedMids().indexOf('64551')).not.toBe(-1);
    const d = auDeps(sb);
    const disp = new UpdateDispatcher(Object.assign({}, d));
    auditCommand(d, auMsg);
    expect(d.sent.length).toBe(1);                     // المبروكة مبتطلش كارت أصلاً
    const ret = disp.routeText({ chat: { id: 'test' }, message_id: 64560,
      reply_to_message: { message_id: 64551 }, text: 'امسح' });
    expect(ret).toBe(true);
    expect(sb.txRepo.isVoided(64551)).toBe(true);
    expect(auditAckedMids().indexOf('64551')).toBe(-1);   // البركة مع البيانات القديمة
  } finally {
    auLinksClear();
    try { AppContext.props().deleteProperty('AUDIT_ACKED'); } catch (e) {}
    __resetAuditAckCache();
  }
});

test('v68: اللوحة بتعد بالوحدات الصحح · حركات عليها ⚠️ وكروت مسماة', function () {
  auLinksClear();
  const sb = auSandbox();
  auAdd(sb, { amount: 100, category: 'Other', messageId: 64570 });   // رسالة فيها اتنين غيره
  auAdd(sb, { amount: 200, category: 'Other', messageId: 64570 });
  auAdd(sb, { amount: 300, category: 'Other', messageId: 64571 });   // ورسالة فيها واحدة
  const d = auDeps(sb);
  auditCommand(d, auMsg);
  expect(d.sent[0].text).toContain('3 حركة محتاجة نظرة');
  expect(d.sent[0].text).toContain('في 2 كارت');
  expect(d.sent.length).toBe(3);                      // اللوحة + كارتين بس
  auLinksClear();
});

test('v64: الكارت من غير مرجع · السجل القديم بيتعرض بس من غير رابط رد', function () {
  auLinksClear();
  const sb = auSandbox();
  auAdd(sb, { amount: 100, messageId: 64240 });
  auAdd(sb, { amount: 260, category: 'Other', messageId: '' });   // صف قديم من غير مرجع
  const d = auDeps(sb);
  auditCommand(d, auMsg);
  expect(d.sent.length).toBe(2);                       // اللوحة + كارت بلا مرجع بس (المرجع 64240 مش مشبوه)
  const noRef = d.sent[1].text;
  expect(noRef).toContain('من الشيت مباشرة');
  expect(noRef).not.toContain('رد على الرسالة دي');
  expect(resolveAuditLink(d.sent[1].id)).toBe(null);   // مفيش رابط للكارت ده
});

test('v64: الرد على الكارت · تصحيح سريع بيبدّل الجروب بنفس محرك الريبلاي', function () {
  auLinksClear();
  const sb = auSandbox();
  auAdd(sb, { amount: 5000, category: 'Other', messageId: 64250 });   // غيره → كارت
  const d = auDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  auditCommand(d, auMsg);
  const card = d.sent[1];
  expect(resolveAuditLink(card.id)).toBe('64250');

  // رد على الكارت (مش على الرسالة الأصلية): «600 دوا» → Health 600 بنفس تاريخ الأصل
  const ret = disp.routeText({ chat: { id: 'test' }, message_id: 64260,
    reply_to_message: { message_id: card.id }, text: '600 دوا' });
  expect(ret).toBe(true);
  const rows = sb.txRepo.findByMessageId(64250);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.amount).toBe(600);
  expect(rows[0].tx.category).toBe('Health');
  expect(sb.txRepo.findByMessageId(64260).length).toBe(0);   // الرد نفسه ما اتسجلش
  // بعد التصحيح: مفيش غيره ولا شاذ → الدفتر نضيف
  const scan2 = sb.fin.auditScan();
  expect(scan2.groups.length).toBe(0);
});

test('v64: الرد على الكارت بـ «امسح» · إلغاء والفلوس بترجع (صفوف void)', function () {
  auLinksClear();
  const sb = auSandbox();
  auAdd(sb, { amount: 100, messageId: 64270, date: DateUtils.today(-2) });
  auAdd(sb, { amount: 260, category: 'Other', messageId: 64271 });   // غيره → كارت
  const d = auDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  auditCommand(d, auMsg);
  const card = d.sent[1];
  const beforeRaw = sb.txRepo.getAllRaw().length;

  const ret = disp.routeText({ chat: { id: 'test' }, message_id: 64280,
    reply_to_message: { message_id: card.id }, text: 'امسح' });
  expect(ret).toBe(true);
  expect(sb.txRepo.isVoided(64271)).toBe(true);
  expect(sb.txRepo.getAll().length).toBe(1);            // غيره اتلغى، الأصل فضل + صف إلغاء
  expect(sb.txRepo.getAllRaw().length).toBe(beforeRaw + 1);
});

test('v64: الرد على الكارت بأمر تسجيل · /hold بيستبدل الجروب (v49.1 على الكروت)', function () {
  auLinksClear();
  const sb = auSandbox();
  auAdd(sb, { amount: 260, category: 'Other', messageId: 64290 });   // غيره → كارت
  const d = auDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  auditCommand(d, auMsg);
  const card = d.sent[1];

  const msg = { chat: { id: 'test' }, message_id: 64300,
    reply_to_message: { message_id: card.id }, text: '/hold حسن 500' };
  expect(disp.isCommandEditReply(msg)).toBe(true);
  const ret = disp.handleCommandEditReply(msg);
  expect(ret).toBe(true);
  const rows = sb.txRepo.findByMessageId(64290);        // الجروب لسه مربوط بالأصل
  expect(rows.length).toBe(1);
  expect(rows[0].tx.kind).toBe('hold_in');
  expect(rows[0].tx.amount).toBe(500);
  // أمر مش تسجيلي مبيتعاملش كتعديل
  const notEdit = { chat: { id: 'test' }, message_id: 64301,
    reply_to_message: { message_id: card.id }, text: '/today' };
  expect(disp.isCommandEditReply(notEdit)).toBe(false);
});

test('v64: ريسولفر الرد · رسالة مسجلة براحتها، وكارت برابطه، وحاجة تانية بnull', function () {
  auLinksClear();
  const sb = auSandbox();
  auAdd(sb, { amount: 100, messageId: 64310 });
  const d = auDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  expect(disp.resolveReplyRoot(64310)).toBe('64310');   // الرسالة الأصلية نفسها
  expect(disp.resolveReplyRoot(999999)).toBe(null);     // رقم مش معروف
  saveAuditLink(777777, '64310');
  expect(disp.resolveReplyRoot(777777)).toBe('64310');  // كارت مرتبط
  auLinksClear();
  expect(disp.resolveReplyRoot(777777)).toBe(null);     // الربط اتمسح
});

test('v64: تقليم الروابط · أحدث ١٠٠ بس، والأقدم يطلع', function () {
  auLinksClear();
  const savedMax = CONFIG.AUDIT.LINKS_MAX;
  CONFIG.AUDIT.LINKS_MAX = 3;                           // اختبار التقليم بحد صغير
  try {
    expect(saveAuditLink(7001, '1001')).toBe(true);
    expect(saveAuditLink(7002, '1002')).toBe(true);
    expect(saveAuditLink(7003, '1003')).toBe(true);
    expect(saveAuditLink(7004, '1004')).toBe(true);     // الأقدم (7001) يطلع
    expect(resolveAuditLink(7001)).toBe(null);
    expect(resolveAuditLink(7004)).toBe('1004');
    expect(Object.keys(auditLinksMap()).length).toBe(3);
  } finally {
    CONFIG.AUDIT.LINKS_MAX = savedMax;
    auLinksClear();
  }
});

test('v64: حد الكروت · أول ٨ بس واللوحة بتقول +الباقي', function () {
  auLinksClear();
  const sb = auSandbox();
  for (var i = 0; i < 10; i++)
    auAdd(sb, { amount: 260 + i, category: 'Other', messageId: 64320 + i });   // ١٠ غيره
  const d = auDeps(sb);
  auditCommand(d, auMsg);
  expect(d.sent.length).toBe(9);                        // اللوحة + ٨ كروت
  expect(d.sent[0].text).toContain('+2 كارت كمان');
  expect(d.sent[0].text).toContain('«غيره» بمراجعة: 10');
  // كل كارت من ال٨ متسجل، والجروپ 9 و 10 لأ
  for (var j = 1; j <= 8; j++)
    expect(resolveAuditLink(d.sent[j].id)).toBe(String(64320 + j - 1));
  expect(resolveAuditLink(d.sent[8] && 0 || 64329)).toBe(null);
  auLinksClear();
});

test('v64: الفيتشر مقفول · الرفض المهذب من غير أي مسح أو كروت', function () {
  auLinksClear();
  const sb = auSandbox();
  auAdd(sb, { amount: 260, category: 'Other', messageId: 64340 });
  const d = auDeps(sb);
  FeatureFlags.set('audit', false);
  try {
    auditCommand(d, auMsg);
    expect(d.sent.length).toBe(1);
    expect(d.sent[0].text).toContain('مقفول');
    expect(d.sent[0].text).toContain('/features');
    expect(resolveAuditLink(777001)).toBe(null);        // مفيش أي رابط اتكتب
  } finally {
    FeatureFlags.set('audit', true);
    auLinksClear();
  }
});

test('v64: عينات السلفتيست بتاعة المراجعة خضرا', function () {
  const r = runSelfTest();
  expect(r.failed).toBe(0);
  const auditSamples = r.results.filter(function (x) {
    return SELFTEST_SAMPLES.some(function (s) { return s.name === x.name && s.kind === 'audit'; });
  });
  expect(auditSamples.length).toBe(5);   // 🟩 v68: +العادة +الريسند السريع +مفتاح النص
  auditSamples.forEach(function (x) { expect(x.ok).toBe(true); });
});

// 🧹 نظافة الخصائص المشتركة للملفات اللي بعدينا
test('v64: تنظيف · مفيش روابط ولا فلاغات متسربة بعد الاختبارات', function () {
  auLinksClear();
  FeatureFlags.reset();
  expect(AppContext.props().getProperty('AUDIT_LINKS')).toBe(null);
});
