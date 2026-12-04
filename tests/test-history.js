// ═══ v52: اختبارات هيستوري الواتساب ═══
// لزقة محادثة قديمة زي ما هي: ميتا الواتساب بتتشال، هيدرات التاريخ بتحدد
// اللي بعدها، «امبارح» من تاريخ الإرسال، وباقي المرتب بيتجمع على الدورة
// الحالية من غير دورة جديدة · ومانع تكرار ضد الشيت يمنع اللزق مرتين
// 🧹 كل تيست بينضف وراه (إلغاء مجموعته) عشان ميلخبطش تيستات العداد اللي بعده

// ── أدوات بناء النص: أرقام عربية + ميتا واتساب iOS (شهر/يوم/سنة) + هيدر تاريخ ──
function hAr(s) {
  return String(s).replace(/[0-9]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'[Number(c)]; });
}
function hMeta(iso, text) {
  return '[11:05 AM, ' + Number(iso.slice(5, 7)) + '/' + Number(iso.slice(8, 10)) + '/' +
         iso.slice(0, 4) + '] SA7: ' + text;
}
function hHeader(iso) { return hAr(Number(iso.slice(8, 10)) + '/' + Number(iso.slice(5, 7))); }
function lastReply() {
  const sends = __mockFetchLog.calls.filter(function (c) { return c.url.indexOf('sendMessage') !== -1; });
  return sends.length ? sends[sends.length - 1].payload : '';
}
// 🧹 تنظيف ذاتي: إلغاء مجموعة رسالة (صفوف void غير مرئية لأي حساب بعدها)
function hVoid(mid) {
  AppContext.dispatcher().handleEditReply({ chat: { id: 'test' },
    message_id: mid + 400, reply_to_message: { message_id: mid }, text: 'امسح' });
}

const D_LOG  = DateUtils.today(-4);   // يوم الحركات القديمة (هيدر ٣٠/١١ في المثال الحقيقي)
const D_SEND = DateUtils.today(-3);   // يوم إرسال الرسايل اللي بعدها
const D_YEST = DateUtils.today(-1);   // امبارح

// ── extractHistoryDate: الوحدة الأساسية ──
test('extractHistoryDate: «٣٠/١١» هيدر نقي بتاريخ اليوم/الشهر', function () {
  const r = extractHistoryDate(hHeader(D_LOG));
  expect(r).not.toBeNull();
  expect(r.headerOnly).toBe(true);
  expect(r.date).toBe(D_LOG);
});

test('extractHistoryDate: بسنة كاملة و«الجمعة ٢٧/11» هيدرات برضه', function () {
  const withYear = extractHistoryDate(
    hAr(Number(D_LOG.slice(8, 10)) + '/' + Number(D_LOG.slice(5, 7)) + '/' + D_LOG.slice(0, 4)));
  expect(withYear.headerOnly).toBe(true);
  expect(withYear.date).toBe(D_LOG);
  const fri = extractHistoryDate('الجمعة ' + Number(D_LOG.slice(8, 10)) + '/' + Number(D_LOG.slice(5, 7)));
  expect(fri).not.toBeNull();
  expect(fri.headerOnly).toBe(true);
});

test('extractHistoryDate: «امبارح» لوحدها هيدر نسبي بدون تاريخ صريح', function () {
  const r = extractHistoryDate('امبارح');
  expect(r).not.toBeNull();
  expect(r.headerOnly).toBe(true);
  expect(r.relative).toBe(true);
});

test('extractHistoryDate: «امبارح 3/12» هيدر · التاريخ الصريح بيتقدم', function () {
  const r = extractHistoryDate('امبارح ' + Number(D_LOG.slice(8, 10)) + '/' + Number(D_LOG.slice(5, 7)));
  expect(r.headerOnly).toBe(true);
  expect(r.date).toBe(D_LOG);
});

test('extractHistoryDate: تاريخ جوه جملة مش هيدر · «تيتة يوم الجمعة ٢٧/11»', function () {
  const line = 'تيتة يوم الجمعة ' + Number(D_LOG.slice(8, 10)) + '/' + Number(D_LOG.slice(5, 7));
  const r = extractHistoryDate(line);
  expect(r).not.toBeNull();
  expect(r.headerOnly).toBe(false);
  expect(r.date).toBe(D_LOG);
});

test('extractHistoryDate: سطور عادية ومبالغ عشرية عمرها ما تتلخبط بتواريخ', function () {
  expect(extractHistoryDate('مواصلات 40')).toBeNull();
  expect(extractHistoryDate('قبضت')).toBeNull();
  expect(extractHistoryDate('استلفت 2.5 دولار')).toBeNull();   // نقطة عشرية مش فاصل تاريخ
  expect(extractHistoryDate('سددت شلبي 3050 ج')).toBeNull();
  expect(extractHistoryDate('')).toBeNull();
});

test('extractHistoryDate: تاريخ مستقبلي من غير سنة → السنة اللي فات (ورقة قديمة)', function () {
  let fd = DateUtils.today(+280);
  if (fd.slice(5) === '02-29') fd = DateUtils.today(+281);
  const r = extractHistoryDate(Number(fd.slice(8, 10)) + '/' + Number(fd.slice(5, 7)));
  expect(r).not.toBeNull();
  expect(r.date).toBe((Number(fd.slice(0, 4)) - 1) + fd.slice(4));
});

// ── resolveHistoryDates: فك اللزقة كلها ──
test('resolveHistoryDates: هيدر التاريخ بيحدد كل السطور اللي بعده لحد هيدر جديد', function () {
  const items = resolveHistoryDates([
    hHeader(D_LOG), 'قبضت', 'مواصلات ٤٠ج',
    hHeader(D_SEND), 'مواصلات ٣٥ج'
  ]);
  expect(items.length).toBe(3);              // الهيدرات مش سطور
  expect(items[0].line).toBe('قبضت');
  expect(items[0].date).toBe(D_LOG);
  expect(items[1].line).toBe('مواصلات ٤٠ج');
  expect(items[1].date).toBe(D_LOG);
  expect(items[2].line).toBe('مواصلات ٣٥ج');
  expect(items[2].date).toBe(D_SEND);
});

test('resolveHistoryDates: ميتا واتساب iOS بتتشال وتاريخ الإرسال بيبقى السياق', function () {
  const items = resolveHistoryDates([
    hMeta(D_LOG, hHeader(D_LOG)),            // رسالة فيها هيدر: الهيدر بيتقدم على الإرسال
    hMeta(D_SEND, hAr('٥٠ج اكل')),           // رسالة جديدة بدون هيدر: سياقها يوم إرسالها
    '٣٠ ج مواصلات'                           // كملة نفس الرسالة
  ]);
  expect(items.length).toBe(2);
  expect(items[0].line).toBe(hAr('٥٠ج اكل'));
  expect(items[0].date).toBe(D_SEND);
  expect(items[1].date).toBe(D_SEND);
});

test('resolveHistoryDates: ميتا أندرويد «11:05 PM - SA7:» بتتشال برضه', function () {
  const items = resolveHistoryDates(['11:05 PM - SA7: اكل 50ج']);
  expect(items.length).toBe(1);
  expect(items[0].line).toBe('اكل 50ج');
});

test('resolveHistoryDates: «امبارح» بتتحسب من تاريخ إرسال الرسالة مش النهارده', function () {
  const items = resolveHistoryDates([
    hMeta(DateUtils.today(), 'امبارح'),      // رسالة النهارده بتقول امبارح = امبارح فعلاً
    'اكل ب ٣٠٠ج',
    'مواصلات ٣٠ ج'
  ]);
  expect(items.length).toBe(2);
  expect(items[0].date).toBe(D_YEST);
  expect(items[1].date).toBe(D_YEST);
});

test('resolveHistoryDates: تاريخ صريح جوه سطر بيحدد السطر واللي بعده', function () {
  const items = resolveHistoryDates([
    'تيتة يوم الجمعة ' + Number(D_LOG.slice(8, 10)) + '/' + Number(D_LOG.slice(5, 7)),
    'ادتني ٣٠٠٠ج لعبد الرحمن'
  ]);
  expect(items.length).toBe(2);
  expect(items[0].date).toBe(D_LOG);
  expect(items[1].date).toBe(D_LOG);         // السطر اللي بعده ورث التاريخ الصريح
});

// ── matchSalaryTopup: باقي المرتب ──
test('matchSalaryTopup: «نزلي باقي مرتبي (...) 12750» → 12750', function () {
  expect(matchSalaryTopup(
    'نزلي باقي مرتبي (اجمعه على المرتب القديم ف نفس ال runway) 12750')).toBe(12750);
  expect(matchSalaryTopup('تكملة مرتب 2000')).toBe(2000);
  expect(matchSalaryTopup(hAr('نزلي باقي مرتبي ١٢٧٥٠'))).toBe(12750);
});

test('matchSalaryTopup: سداد أو كلام عادي → null (يروح للـ AI)', function () {
  expect(matchSalaryTopup('سددت باقي المرتب لصاحبي 3000')).toBeNull();   // سداد مش قبض
  expect(matchSalaryTopup('اكل 300')).toBeNull();
  expect(matchSalaryTopup('قبضت')).toBeNull();
  expect(matchSalaryTopup('باقي المرتب لسه')).toBeNull();                 // مفيش مبلغ
});

// ── الأمر نفسه: المثال الحقيقي (بصيغة ديناميكية ومبالغ مميزة) ──
test('/history: المثال الحقيقي · محلي صفر توكنز + باقي مرتب + سطور حرة للـ AI', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  __mockFetchLog.calls = [];

  const transcript = [
    hMeta(D_SEND, hHeader(D_LOG)),           // [11:05 AM, ...] SA7: ٣٠/١١
    'قبضت',                                   // سطر حر → AI (مفيش مبلغ)
    hAr('١٣٠ج فطار وغذا'),                    // سطر حر → AI (حاجتين في سطر)
    'عزمت مختار ومهند ٣٨٠ج',                 // سطر حر → AI (أسماء)
    hAr('مواصلات ١٤١ج'),                      // محلي Transport @ D_LOG
    hMeta(D_SEND, hAr('٩٥١ج اكل')),           // محلي Food @ D_SEND
    hMeta(DateUtils.today(), 'امبارح'),       // هيدر نسبي → D_YEST
    'نزلي باقي مرتبي (اجمعه على المرتب القديم ف نفس ال runway) 12750',   // باقي مرتب @ D_YEST
    hAr('اكل ب ٩٣٣١ج'),                       // محلي Food @ D_YEST
    hAr('مواصلات ٩٢٣ ج'),                     // محلي Transport @ D_YEST
    hAr('قهوة ٩٢١ج')                          // محلي Outings @ D_YEST
  ].join('\n');

  AppContext.commands().run('history', deps,
    { chat: { id: 'test' }, message_id: 31050, text: '/history\n' + transcript }, transcript);

  const rows = repo.findByMessageId(31050);
  // 5 محلية + باقي المرتب (الـ AI في الاختبارات بيرجع فاضي)
  expect(rows.length).toBe(6);
  const byKey = {};
  rows.forEach(function (r) { byKey[r.tx.category + '|' + r.tx.amount] = r.tx; });
  expect(byKey['Transport|141'].date).toBe(D_LOG);
  expect(byKey['Food|951'].date).toBe(D_SEND);
  expect(byKey['Food|9331'].date).toBe(D_YEST);
  expect(byKey['Transport|923'].date).toBe(D_YEST);
  expect(byKey['Outings|921'].date).toBe(D_YEST);
  // 💼 باقي المرتب: دخل مرتب بتاريخ امبارح
  expect(byKey['Salary|12750'] !== undefined).toBe(true);
  expect(byKey['Salary|12750'].kind).toBe('income');
  expect(byKey['Salary|12750'].date).toBe(D_YEST);

  // 🤖 السطور الحرة راحت للـ AI في نداء واحد بوضع الهستوري وبالتاريخ المحسوب
  const all = __mockFetchLog.calls.map(function (c) { return c.payload; }).join('\n=====\n');
  expect(all.indexOf('HISTORY MODE')).not.toBe(-1);
  expect(all.indexOf('[' + D_LOG + '] ' + hAr('١٣٠ج فطار وغذا'))).not.toBe(-1);
  expect(all.indexOf('[' + D_LOG + '] قبضت')).not.toBe(-1);
  expect(all.indexOf('[' + D_LOG + '] عزمت مختار ومهند ٣٨٠ج')).not.toBe(-1);

  // 📜 رد الحفظ فيه رأس الهستوري وسطر باقي المرتب
  const reply = lastReply();
  expect(reply.indexOf('الهستوري اتسجل')).not.toBe(-1);
  expect(reply.indexOf('باقي المرتب')).not.toBe(-1);
});

test('/history: حركة متسجلة عادي قبل كده بتتتجاهل من غير تكرار', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  const before = repo.getAll().length;

  // نفس اليوم والمبلغ والنوع والتصنيف متسجل من المجموعة اللي فوق (لسه حية)
  const transcript = hMeta(DateUtils.today(), 'امبارح') + '\n' + hAr('اكل ب ٩٣٣١ج\nقهوة ٩٢١ج');
  AppContext.commands().run('history', deps,
    { chat: { id: 'test' }, message_id: 31054, text: '/history\n' + transcript }, transcript);

  // الاتنين مكررين → مفيش صف جديد والرد بيقولهم بصراحة
  expect(repo.getAll().length).toBe(before);
  expect(repo.findByMessageId(31054).length).toBe(0);
  expect(lastReply().indexOf('متسجلة قبل كده')).not.toBe(-1);
});

test('/history: الدفعة كلها مجموعة واحدة للتعديل بالريبلاي («امسح» بتلغيها)', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const before = repo.getAll().length;
  d.handleEditReply({ chat: { id: 'test' }, message_id: 31051,
    reply_to_message: { message_id: 31050 }, text: 'امسح' });
  expect(repo.isVoided(31050)).toBe(true);
  expect(repo.getAll().length).toBe(before - 6);   // الـ 6 كلهم رجعوا
});

test('/history: مانع التكرار · لزق نفس الهستوري تاني = صفر تكرار', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  const before = repo.getAll().length;

  const transcript = hMeta(DateUtils.today(), 'امبارح') + '\n' + hAr('اكل ب ٩٣١٠ج\nمواصلات ٩٣٢ ج');
  // أول لزقة
  AppContext.commands().run('history', deps,
    { chat: { id: 'test' }, message_id: 31052, text: '/history\n' + transcript }, transcript);
  expect(repo.getAll().length).toBe(before + 2);

  // تاني لزقة بنفس المحتوى بالظبط (رسالة جديدة) → كله متجاهل
  __mockFetchLog.calls = [];
  AppContext.commands().run('history', deps,
    { chat: { id: 'test' }, message_id: 31053, text: '/history\n' + transcript }, transcript);
  expect(repo.getAll().length).toBe(before + 2);       // ولا صف جديد
  expect(repo.findByMessageId(31053).length).toBe(0);
  expect(lastReply().indexOf('متسجلة قبل كده')).not.toBe(-1);

  hVoid(31052);   // 🧹 تنظيف
});

test('/history: تحذير التسجيل المتأخر بيظهر لو الحركة جوه الدورة وقديمة', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  // دورة بتغطي أيام الهستوري → الحركة القديمة جوه الدورة = تسجيل متأخر
  AppContext.runwayRepo().set(D_LOG, DateUtils.today(+10), 0);

  const transcript = hHeader(D_LOG) + '\n' + hAr('٩١٤٥ اكل');
  __mockFetchLog.calls = [];
  AppContext.commands().run('history', deps,
    { chat: { id: 'test' }, message_id: 31055, text: '/history\n' + transcript }, transcript);
  expect(lastReply().indexOf('تسجيل متأخر')).not.toBe(-1);
  expect(repo.findByMessageId(31055).length).toBe(1);   // اتعملت رغم التحذير

  hVoid(31055);   // 🧹 تنظيف
});

test('/history: حركة قبل بداية الدورة → طمأنة إن العداد مش هيتأثر', function () {
  const deps = AppContext.dispatcher().deps;
  // دورة بتبدأ من امبارح: حركة D_LOG (4 أيام) قبلها → خارج الدورة
  AppContext.runwayRepo().set(D_YEST, DateUtils.today(+10), 0);

  const transcript = hHeader(D_LOG) + '\n' + hAr('٩٠ اكل');
  __mockFetchLog.calls = [];
  AppContext.commands().run('history', deps,
    { chat: { id: 'test' }, message_id: 31056, text: '/history\n' + transcript }, transcript);
  expect(lastReply().indexOf('مش هيتأثر')).not.toBe(-1);

  hVoid(31056);   // 🧹 تنظيف
});

test('/history: باقي المرتب بيتجمع على الدورة الشغالة من غير دورة جديدة', function () {
  const repo = AppContext.txRepo();
  const rw = AppContext.runwayRepo();
  const deps = AppContext.dispatcher().deps;

  const activeAmount = function () {
    rw.refreshAmount(repo);
    let v = null;
    rw.readAll().forEach(function (r) { if (String(r[0]) === 'active') v = Number(r[3]); });
    return v;
  };

  // دورة شغالة بمرتب 8400 من 5 أيام
  AppContext.commands().run('salary', deps,
    { chat: { id: 'test' }, message_id: 31057, text: '/salary 8400 ' + DateUtils.today(-5) },
    '8400 ' + DateUtils.today(-5));
  const cycle1 = rw.getActive();
  expect(cycle1).not.toBeNull();
  const before = activeAmount();

  // هيستوري فيه باقي مرتب 12750 (جوه الدورة)
  const transcript = 'نزلي باقي مرتبي 12750';
  AppContext.commands().run('history', deps,
    { chat: { id: 'test' }, message_id: 31058, text: '/history\n' + transcript }, transcript);

  // نفس الدورة: لا قفلت ولا اتفتحت جديدة
  const cycle2 = rw.getActive();
  expect(cycle2.start).toBe(cycle1.start);
  expect(cycle2.end).toBe(cycle1.end);

  // 💵 عمود Amount زاد ب 12750 بالظبط (القبض الفعلي جوه الدورة كبر بالباقي)
  expect(activeAmount() - before).toBe(12750);

  hVoid(31058);   // 🧹 تنظيف
  hVoid(31057);
  AppContext.runwayRepo().closeAll();
});

test('/history: من غير محتوى → الشرح · ودفعة كبيرة → رفض ودّي', function () {
  const deps = AppContext.dispatcher().deps;
  const repo = AppContext.txRepo();
  const before = repo.getAll().length;

  AppContext.commands().run('history', deps,
    { chat: { id: 'test' }, message_id: 31059, text: '/history' }, '');
  expect(lastReply().indexOf('هيستوري واتساب')).not.toBe(-1);

  const big = [];
  for (let i = 0; i < CONFIG.HISTORY_MAX_LINES + 5; i++) big.push('اكل 10');
  AppContext.commands().run('history', deps,
    { chat: { id: 'test' }, message_id: 31060, text: '/history\n' + big.join('\n') }, big.join('\n'));
  expect(lastReply().indexOf('قسّمها')).not.toBe(-1);
  expect(repo.getAll().length).toBe(before);
});

test('🔒 إعادة نفس رسالة /history (إعادة محاولة من الطابور) مش بتكرر', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  const transcript = hAr('٩٧٧ اكل');

  AppContext.commands().run('history', deps,
    { chat: { id: 'test' }, message_id: 31061, text: '/history\n' + transcript }, transcript);
  const after1 = repo.getAll().length;
  expect(repo.findByMessageId(31061).length).toBe(1);

  AppContext.commands().run('history', deps,
    { chat: { id: 'test' }, message_id: 31061, text: '/history\n' + transcript }, transcript);
  expect(repo.getAll().length).toBe(after1);   // ولا صف زيادة
  expect(lastReply().indexOf('مش هتتكرر')).not.toBe(-1);

  hVoid(31061);   // 🧹 تنظيف
  AppContext.runwayRepo().closeAll();   // 🧹 مفيش عداد فاضي ورايا للي بعدي
});
