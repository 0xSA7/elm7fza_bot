// ═══ v63: اختبارات الحجز المسبق PreAuth (/preauth /capture /release) ═══
// تاجر حاجز على كارتك: المبلغ ينزل من المتاح فوراً (محجوز) ومبيتحسملش مصروف
// غير لما الحجز يتقبض (/capture بفاتورة الحقيقة والفرق يرجع) أو يتلغى (/release كله يرجع).
// والتغطية بتشمل: العداد الصادق، الزكاة (الحجز لسه فلوسك)، إصلاح شارة السلفة،
// والفيتشر مقفول = رفض مهذب من غير أي كتابة.

let __paSeq = 0;
function paSandbox() {
  __paSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'PreAuth SB' + __paSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'PreAuth SB' + __paSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'PreAuth SB' + __paSeq + ' BUD';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway);
  return { txRepo: txRepo, runway: runway, fin: fin, budgetRepo: budgetRepo };
}
function paDeps(sb) {
  const sent = [];
  return {
    sent: sent,
    telegram: { send: function (chat, text, extra) { sent.push(String(text)); } },
    lang: AppContext.lang(), finance: sb.fin, props: AppContext.props(),
    txRepo: sb.txRepo, log: AppContext.logRepo(), backup: { markDirty: function () {} }
  };
}
// دورة صاحب الشيت: باقي 9,760 (25,500 − 3,690 أكل − 12,050 سداد)
function paOwnerCycle(sb) {
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 25500);
  paAdd(sb, { amount: 25500, kind: 'income', category: 'Salary', messageId: 64001 });
  paAdd(sb, { amount: 3690, kind: 'expense', category: 'Food', messageId: 64002 });
  paAdd(sb, { amount: 12050, kind: 'repay_out', category: 'Vendor', messageId: 64003 });
}
function paAdd(sb, o) {
  sb.txRepo.add(new Transaction(Object.assign({ date: DateUtils.today() }, o)));
}
const paMsg = { chat: { id: 1 }, message_id: 950 };

test('v63: التوصيل · الأنواع والعلم والمنيو وأوامر العيلة الثلاثة', function () {
  expect(CONFIG.KINDS.preauth.cash).toBe(0);
  expect(CONFIG.KINDS.preauth_out.cash).toBe(0);
  expect(CONFIG.PREAUTH_KINDS.indexOf('preauth')).not.toBe(-1);
  expect(CONFIG.PREAUTH_KINDS.indexOf('preauth_out')).not.toBe(-1);
  const map = AppContext.commands().map;
  expect(typeof map.preauth).toBe('function');
  expect(typeof map.capture).toBe('function');
  expect(typeof map.release).toBe('function');
  expect(typeof preauthCommand).toBe('function');
  expect(typeof captureCommand).toBe('function');
  expect(typeof releaseCommand).toBe('function');
  expect(typeof AppContext.finance().preauthBook).toBe('function');
  expect(typeof AppContext.finance().preauthReport).toBe('function');
  expect(FeatureFlags.isEnabled('preauth')).toBe(true);
  expect(FeatureFlags.set('preauth', true)).toBe(true);        // مش soon بعد v63
  const menu = CONFIG.COMMAND_MENU.map(function (c) { return c.command; });
  expect(menu.indexOf('preauth')).not.toBe(-1);
  expect(menu.indexOf('capture')).not.toBe(-1);
  expect(menu.indexOf('release')).not.toBe(-1);
  expect(TX_EDIT_CMDS.indexOf('preauth')).not.toBe(-1);
  expect(CONFIG.VERSION).toBe(66);   // 🆕 v66
  expect(typeof CHANGELOG[63]).toBe('string');
});

test('v63: الحجز · بينزل من المتاح فوراً ومبيتحسملش صرف', function () {
  const sb = paSandbox();
  paOwnerCycle(sb);
  const st0 = sb.fin.runwayStatus();
  expect(st0.remaining).toBe(9760);
  expect(st0.spentSince).toBe(3690);
  const d = paDeps(sb);
  preauthCommand(d, paMsg, 'فندق 5000');
  // صف واحد نوعه preauth · الرد فيه التسمية وتلميح القبط/الفك
  const rows = sb.txRepo.findByMessageId(950);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.kind).toBe('preauth');
  expect(rows[0].tx.amount).toBe(5000);
  expect(rows[0].tx.category).toBe('فندق');
  expect(d.sent[0].indexOf('حجز مسبق')).not.toBe(-1);
  expect(d.sent[0].indexOf('/capture فندق')).not.toBe(-1);
  expect(d.sent[0].indexOf('/release فندق')).not.toBe(-1);
  // العداد: المحجوز 5,000 والباقي نزل من 9,760 لـ 4,760 · الصرف زي ما هو
  const st = sb.fin.runwayStatus();
  expect(st.preauthNet).toBe(5000);
  expect(st.reserved).toBe(5000);
  expect(st.remaining).toBe(4760);
  expect(st.spentSince).toBe(3690);            // مش مصروف: حجز بس
  // الدفتر: رصيد فندق المفتوح 5,000 وتاريخ البداية النهارده
  const book = sb.fin.preauthBook();
  expect(book['فندق'].bal.EGP).toBe(5000);
  expect(book['فندق'].since).toBe(DateUtils.today());
});

test('v63: اللوحة · /preauth من غير args بيوريك الحجوزات المفتوحة وإجماليها', function () {
  const sb = paSandbox();
  paOwnerCycle(sb);
  const d = paDeps(sb);
  preauthCommand(d, paMsg, '');                 // فاضي: مفيش حجوزات
  expect(d.sent[0].indexOf('مفيش حجوزات مفتوحة')).not.toBe(-1);
  preauthCommand(d, paMsg, 'فندق 5000');
  preauthCommand(d, { chat: { id: 1 }, message_id: 951 }, 'بنزين 300');
  preauthCommand(d, paMsg, '');
  const rep = d.sent[d.sent.length - 1];
  expect(rep.indexOf('فندق')).not.toBe(-1);
  expect(rep.indexOf('5,000')).not.toBe(-1);
  expect(rep.indexOf('بنزين')).not.toBe(-1);
  expect(rep.indexOf('300')).not.toBe(-1);
  expect(rep.indexOf('5,300')).not.toBe(-1);   // الإجمالي 5,000 + 300
});

test('v63: القبط · الفاتورة الحقيقية تتسجل والفرق يرجع على المتاح لوحده', function () {
  const sb = paSandbox();
  paOwnerCycle(sb);
  const d = paDeps(sb);
  preauthCommand(d, paMsg, 'فندق 5000');
  const cm = { chat: { id: 1 }, message_id: 952 };
  captureCommand(d, cm, 'فندق 4320');
  // مجموعة القبط: مصروف 4,320 (تصنيفه سكن من القاموس) + فك الحجز كامل 5,000
  const rows = sb.txRepo.findByMessageId(952);
  expect(rows.length).toBe(2);
  const exp = rows.filter(function (r) { return r.tx.kind === 'expense'; })[0].tx;
  const rel = rows.filter(function (r) { return r.tx.kind === 'preauth_out'; })[0].tx;
  expect(exp.amount).toBe(4320);
  expect(exp.source).toBe('preauth:فندق');
  expect(exp.category).toBe('Home');            // فندق → سكن من القاموس
  expect(exp.note).toBe('فندق');
  expect(rel.amount).toBe(5000);                // الحجز بيتفك كله
  expect(rel.kind).toBe('preauth_out');
  // شارة المصدر ظاهرة في سطر العرض
  expect(exp.displayLine('ar').indexOf('من حجز مسبق')).not.toBe(-1);
  // العداد: المحجوز فضي، والصرف بقى 3,690 + 4,320 = 8,010
  // والباقي = 25,500 − 8,010 − 12,050 = 5,440 (9,760 − 4,320 الحقيقية)
  const st = sb.fin.runwayStatus();
  expect(st.preauthNet).toBe(0);
  expect(st.reserved).toBe(0);
  expect(st.spentSince).toBe(8010);
  expect(st.remaining).toBe(5440);
  // الحجز اتقفل في الدفتر
  expect(sb.fin.preauthBook()['فندق'].bal.EGP).toBe(0);
});

test('v63: القبط من غير مبلغ · الحجز كله هو الفاتورة', function () {
  const sb = paSandbox();
  paOwnerCycle(sb);
  const d = paDeps(sb);
  preauthCommand(d, paMsg, 'فندق 5000');
  const cm = { chat: { id: 1 }, message_id: 953 };
  captureCommand(d, cm, 'فندق');
  const rows = sb.txRepo.findByMessageId(953);
  const exp = rows.filter(function (r) { return r.tx.kind === 'expense'; })[0].tx;
  expect(exp.amount).toBe(5000);
  expect(sb.fin.runwayStatus().remaining).toBe(4760);   // 9,760 − 5,000
  expect(sb.fin.runwayStatus().spentSince).toBe(8690);  // 3,690 + 5,000
});

test('v63: القبط أكبر من الحجز · تحذير والفرق على العداد على طول', function () {
  const sb = paSandbox();
  paOwnerCycle(sb);
  const d = paDeps(sb);
  preauthCommand(d, paMsg, 'فندق 5000');
  captureCommand(d, { chat: { id: 1 }, message_id: 954 }, 'فندق 6000');
  const rep = d.sent[d.sent.length - 1];
  expect(rep.indexOf('الحجز كان 5,000 بس')).not.toBe(-1);
  expect(rep.indexOf('1,000')).not.toBe(-1);    // الفرق 6,000 − 5,000
  const st = sb.fin.runwayStatus();
  expect(st.spentSince).toBe(9690);             // 3,690 + 6,000
  expect(st.remaining).toBe(3760);              // 9,760 − 6,000
});

test('v63: الفك · الحجز اتلغى فكل حاجة ترجع ومفيش حاجة اتصرفت', function () {
  const sb = paSandbox();
  paOwnerCycle(sb);
  const d = paDeps(sb);
  preauthCommand(d, paMsg, 'فندق 5000');
  releaseCommand(d, { chat: { id: 1 }, message_id: 955 }, 'فندق');
  const rows = sb.txRepo.findByMessageId(955);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.kind).toBe('preauth_out');
  expect(rows[0].tx.amount).toBe(5000);
  expect(d.sent[d.sent.length - 1].indexOf('رجعوا على المتاح')).not.toBe(-1);
  const st = sb.fin.runwayStatus();
  expect(st.preauthNet).toBe(0);
  expect(st.reserved).toBe(0);
  expect(st.remaining).toBe(9760);              // رجع زي ما كان
  expect(st.spentSince).toBe(3690);             // ولا جنيه اتصرف
});

test('v63: الفك الجزئي · الفرق يرجع والباقي لسه محجوز', function () {
  const sb = paSandbox();
  paOwnerCycle(sb);
  const d = paDeps(sb);
  preauthCommand(d, paMsg, 'فندق 5000');
  releaseCommand(d, { chat: { id: 1 }, message_id: 956 }, 'فندق 1000');
  const rep = d.sent[d.sent.length - 1];
  expect(rep.indexOf('اتفك 1,000')).not.toBe(-1);
  expect(rep.indexOf('لسه محجوز 4,000')).not.toBe(-1);
  expect(sb.fin.preauthBook()['فندق'].bal.EGP).toBe(4000);
  const st = sb.fin.runwayStatus();
  expect(st.reserved).toBe(4000);
  expect(st.remaining).toBe(5760);              // 9,760 − 4,000 الباقية محجوزة
});

test('v63: مفيش حجز بالاسم ده · الرفض المهذب مع قايمة المفتوح', function () {
  const sb = paSandbox();
  paOwnerCycle(sb);
  const d = paDeps(sb);
  preauthCommand(d, paMsg, 'فندق 5000');
  captureCommand(d, { chat: { id: 1 }, message_id: 957 }, 'كافتيريا 100');
  let rep = d.sent[d.sent.length - 1];
  expect(rep.indexOf('مفيش حجز مفتوح باسم «كافتيريا»')).not.toBe(-1);
  expect(rep.indexOf('فندق')).not.toBe(-1);     // القايمة بتوريه اللي مفتوح
  releaseCommand(d, { chat: { id: 1 }, message_id: 958 }, 'كافتيريا');
  rep = d.sent[d.sent.length - 1];
  expect(rep.indexOf('مفيش حجز مفتوح')).not.toBe(-1);
  // لما كل الحجوزات تتقفل: القايمة بتقول مفيش خالص
  captureCommand(d, { chat: { id: 1 }, message_id: 959 }, 'فندق 5000');
  releaseCommand(d, { chat: { id: 1 }, message_id: 960 }, 'حاجة');
  rep = d.sent[d.sent.length - 1];
  expect(rep.indexOf('مفيش حجوزات مفتوحة')).not.toBe(-1);
});

test('v63: الصيغة الغلط بترد بالاستخدام', function () {
  const sb = paSandbox();
  paOwnerCycle(sb);
  const d = paDeps(sb);
  preauthCommand(d, paMsg, 'فندق');             // من غير مبلغ
  expect(d.sent[d.sent.length - 1].indexOf('/preauth فندق 5000')).not.toBe(-1);
  captureCommand(d, paMsg, '');
  expect(d.sent[d.sent.length - 1].indexOf('/capture فندق 4320')).not.toBe(-1);
  releaseCommand(d, paMsg, '');
  expect(d.sent[d.sent.length - 1].indexOf('/release فندق')).not.toBe(-1);
});

test('v63: إصلاح شارة السلفة · source=loan عمره ما بيتشال في المسار العادي', function () {
  // الباج: linkEarmarks كان بيمسح شارة السلفة من غير قصد فالمصروف بفلوس مستلفة
  // كان بيدخل غلط في عداد المرتب · الصفحة دي بتقفل الإصلاح
  const sb = paSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 10000);
  paAdd(sb, { amount: 10000, kind: 'income', category: 'Salary', messageId: 64010 });
  paAdd(sb, { amount: 3000, kind: 'expense', category: 'Personal', messageId: 64011 });
  const st0 = sb.fin.runwayStatus();
  expect(st0.spentSince).toBe(3000);
  expect(st0.remaining).toBe(7000);
  // شراء بفلوس السلفة عبر المسار العادي (زي ما الـ AI بيسجله)
  sb.fin.save([new Transaction({ date: DateUtils.today(), amount: 3500, kind: 'expense',
    category: 'Personal', source: 'loan', messageId: 64012 })]);
  const rows = sb.txRepo.getAll().filter(function (t) { return t.messageId === 64012; });
  expect(rows[0].source).toBe('loan');          // الشارة فضلت مكانها
  const st = sb.fin.runwayStatus();
  expect(st.loanFunded).toBe(3500);             // بره العداد
  expect(st.spentSince).toBe(3000);             // الصرف ما اتعرفش
  expect(st.remaining).toBe(7000);              // والباقي ما اتحركش
  expect(rows[0].displayLine('ar').indexOf('من سلفة')).not.toBe(-1);
});

test('v63: الزكاة · الحجز المفتوح لسه فلوسك فبيرجع جوه الوعاء', function () {
  const sb = paSandbox();
  paOwnerCycle(sb);
  paAdd(sb, { amount: 1000, kind: 'earmark', category: 'موبايل', messageId: 64020 });
  const pos0 = sb.fin.zakatPosition();
  // الباقي = 25,500 − 3,690 − 12,050 − 1,000 (المخصص) = 8,760 · الكاش = 8,760 + 1,000 = 9,760
  expect(pos0.cash).toBe(9760);
  const d = paDeps(sb);
  preauthCommand(d, paMsg, 'فندق 5000');
  const pos = sb.fin.zakatPosition();
  expect(pos.preauth).toBe(5000);
  // الباقي بقى 3,760 (نزل الحجز) + المخصص 1,000 + الحجز 5,000 = 9,760 زي ما هو
  expect(pos.cash).toBe(9760);
});

test('v63: الفيتشر مقفول · العيلة كلها بترفض من غير أي كتابة', function () {
  const sb = paSandbox();
  paOwnerCycle(sb);
  const d = paDeps(sb);
  const before = sb.txRepo.getAll().length;
  FeatureFlags.set('preauth', false);
  preauthCommand(d, paMsg, 'فندق 5000');
  captureCommand(d, paMsg, 'فندق 4320');
  releaseCommand(d, paMsg, 'فندق');
  // وباب التعديل بالريبلاي مقفول زي أي باب تاني (البنّاء نفسه بيرفض)
  const built = buildTxCommand(d, paMsg, 'فندق 5000', 'preauth');
  FeatureFlags.set('preauth', true);
  expect(d.sent.length).toBe(3);
  d.sent.forEach(function (rep) {
    expect(rep.indexOf('/features') !== -1).toBe(true);
  });
  expect(sb.txRepo.getAll().length).toBe(before);   // ولا صف اتكتب
  expect(built.error.indexOf('/features') !== -1).toBe(true);
});

test('v63: تعديل الحجز بالريبلاي · أمر preauth على مجموعة قديمة بيستبدلها', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  const OLD = DateUtils.today(-90);          // برة أي شباك عداد عشان مايلوثش حسابات اللي بعدنا

  AppContext.commands().run('preauth', deps,
    { chat: { id: 'test' }, message_id: 64801, text: '/preauth اوتيل 3000 ' + OLD }, 'اوتيل 3000 ' + OLD);
  let group = repo.findByMessageId(64801);
  expect(group.length).toBe(1);
  expect(group[0].tx.kind).toBe('preauth');
  expect(group[0].tx.amount).toBe(3000);

  // ريبلاي بـ /preauth جديد على نفس المجموعة = استبدال مش إضافة
  const ret = AppContext.dispatcher().handleCommandEditReply({ chat: { id: 'test' }, message_id: 64802,
    reply_to_message: { message_id: 64801 }, text: '/preauth اوتيل 5000' });
  expect(ret).toBe(true);
  group = repo.findByMessageId(64801);
  expect(group.length).toBe(1);                    // صف واحد: القديم اتشال
  expect(group[0].tx.amount).toBe(5000);
  expect(group[0].tx.date).toBe(OLD);              // تاريخ الأصل محفوظ من غير تاريخ صريح
});
