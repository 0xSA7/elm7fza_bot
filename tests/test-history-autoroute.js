// ═══ v52.1: اللزقة من غير أمر بتمشي مسار /history + ميتا واتساب من غير سنة ═══
// حادثة 4/12: الهستوري اتلزق كرسالة عادية 4 مرات، كل مرة «مش متأكد قصدك».
// السبب الأول: ميتا iOS الحقيقي «[12/1, 11:05 AM] SA7:» من غير سنة، والنمط القديم
// كان طالب 4 أرقام فالميتا فضل جوه السطر و«12/4» فيه اتعلمت تاريخ.
// السبب التاني: الرسالة العادية مكانتش بتروح لمحرك الهستوري أصلاً.
// 🧹 كل تيست بينضف وراه (إلغاء مجموعته) عشان ميلخبطش التيستات اللي بعده

function aAr(s) {
  return String(s).replace(/[0-9]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'[Number(c)]; });
}
// iOS meta exactly as the 12/4 paste looked: month/day, time, NO year
function aIos(iso, text) {
  return '[' + Number(iso.slice(5, 7)) + '/' + Number(iso.slice(8, 10)) + ', 11:05 AM] SA7: ' + text;
}
function aLast() {
  const sends = __mockFetchLog.calls.filter(function (c) { return c.url.indexOf('sendMessage') !== -1; });
  return sends.length ? sends[sends.length - 1].payload : '';
}
function aVoid(mid) {
  AppContext.dispatcher().handleEditReply({ chat: { id: 'test' },
    message_id: mid + 400, reply_to_message: { message_id: mid }, text: 'امسح' });
}

function aHdr(iso) { return aAr(Number(iso.slice(8, 10)) + '/' + Number(iso.slice(5, 7))); }
const A_LOG = DateUtils.today(-4);
const A_SEND = DateUtils.today(-3);
const A_TOP = DateUtils.today(-2);

// ── looksLikeHistoryPaste ──
test('looksLikeHistoryPaste: اللزقة الحقيقية بميتا iOS من غير سنة → هستوري', function () {
  const paste = [
    aIos(A_SEND, aHdr(A_LOG)),
    aAr('قبضت ١٢٧٥٠ج'),
    aAr('١٣٠ج فطار وغدا'),
    aAr('٦٥٠٠ج ل farry'),
    aIos(A_SEND, aAr('سددت فلان ٣٠٥٠ ج'))
  ].join('\n');
  expect(looksLikeHistoryPaste(paste)).toBe(true);
});

test('looksLikeHistoryPaste: لزقة نضيفة بهيدرات تاريخ بس → هستوري', function () {
  const paste = [
    aHdr(A_LOG), aAr('قبضت ١٢٧٥٠ج'), aAr('١٣٠ج فطار وغدا'), '',
    aHdr(A_SEND), aAr('مواصلات ٣٥ج'), aAr('سددت فلان ٣٠٥٠ ج')
  ].join('\n');
  expect(looksLikeHistoryPaste(paste)).toBe(true);
});

test('looksLikeHistoryPaste: «امبارح 3/12» + كام سطر → هستوري', function () {
  const paste = ['امبارح 3/12', 'نزلي باقي مرتبي (اجمعه على المرتب القديم ف نفس ال runway) 12750',
    'اكل ب 300ج', 'مواصلات 30 ج', 'قهوة 20ج'].join('\n');
  expect(looksLikeHistoryPaste(paste)).toBe(true);
});

test('looksLikeHistoryPaste: إدخال سريع متعدد الأسطر وسطر واحد وأسئلة → مسار عادي (مش هستوري)', function () {
  expect(looksLikeHistoryPaste(aAr('٥٠ج اكل\n٣٠ج مواصلات'))).toBe(false);
  expect(looksLikeHistoryPaste('امبارح 3/12 صرفت 50')).toBe(false);
  expect(looksLikeHistoryPaste('هو انا صرفت اي\nيوم الجمعة؟')).toBe(false);
  expect(looksLikeHistoryPaste('سددت فلان ٣٠٥٠ ج\nدفعت قسط الشقة 1015ج يوم 30/11')).toBe(false);
  expect(looksLikeHistoryPaste('')).toBe(false);
});

// ── resolveHistoryDates: meta without year ──
test('resolveHistoryDates: ميتا iOS من غير سنة بتتشال و«امبارح» بتتحسب من تاريخ الإرسال', function () {
  const items = resolveHistoryDates([
    aIos(A_SEND, 'امبارح ' + Number(A_TOP.slice(8, 10)) + '/' + Number(A_TOP.slice(5, 7))),
    aAr('نزلي باقي مرتبي (اجمعه على المرتب القديم ف نفس ال runway) 12750'),
    aAr('اكل ب ٣٠٠ج'),
    aAr('مواصلات ٣٠ ج'),
    aAr('قهوة ٢٠ج')
  ]);
  expect(items.length).toBe(4);
  items.forEach(function (it) {
    expect(it.date).toBe(A_TOP);
    expect(it.line.indexOf('SA7')).toBe(-1);           // الميتا اتشالت خالص
    expect(it.line.indexOf('[')).toBe(-1);
  });
});

test('resolveHistoryDates: رسالة جديدة بميتا من غير سنة بترجع السياق ليوم إرسالها', function () {
  const items = resolveHistoryDates([
    aIos(A_SEND, aHdr(A_LOG)),               // هيدر جوه الرسالة: بيتقدم على تاريخ الإرسال
    aAr('١٣٠ج فطار'),
    aIos(A_SEND, aAr('سددت فلان ٣٠٥٠ ج')),   // رسالة جديدة من غير هيدر → سياقها يوم الإرسال
    aAr('٥٠ج اكل')
  ]);
  expect(items.length).toBe(3);
  expect(items[0].date).toBe(A_LOG);
  expect(items[1].date).toBe(A_SEND);
  expect(items[1].line).toBe(aAr('سددت فلان ٣٠٥٠ ج'));
  expect(items[2].date).toBe(A_SEND);
});

test('resolveHistoryDates: ميتا أندرويد بالتاريخ «12/2/26, 9:33 PM - SA7:» بتتفك', function () {
  const line = Number(A_SEND.slice(5, 7)) + '/' + Number(A_SEND.slice(8, 10)) + '/' +
    A_SEND.slice(2, 4) + ', 9:33 PM - SA7: ' + aAr('١٤٥ج اكل');
  const items = resolveHistoryDates([line]);
  expect(items.length).toBe(1);
  expect(items[0].line).toBe(aAr('١٤٥ج اكل'));
  expect(items[0].date).toBe(A_SEND);
});

test('resolveHistoryDates: ميتا أندرويد بالوقت بس = رسالة جديدة في يوم آخر تاريخ إرسال معروف', function () {
  const items = resolveHistoryDates([
    aIos(A_SEND, aHdr(A_LOG)),
    '11:05 PM - SA7: ' + aAr('٥٠ج اكل')
  ]);
  expect(items.length).toBe(1);                 // الهيدر مش سطر
  expect(items[0].line).toBe(aAr('٥٠ج اكل'));
  expect(items[0].date).toBe(A_SEND);           // رسالة جديدة → سياقها آخر تاريخ إرسال (زي التصميم الأصلي)
});

test('isoFromMonthDay: شهر/يوم بميلادي، ولو أول رقم أكبر من 12 بيتقلب، والمستقبلي بيرجع سنة', function () {
  expect(isoFromMonthDay('12', '1', '2026')).toBe('2026-12-01');
  expect(isoFromMonthDay('30', '11', '2026')).toBe('2026-11-30');
  expect(isoFromMonthDay('30', '11', '26')).toBe('2026-11-30');
  let fd = DateUtils.today(+280);
  if (fd.slice(5) === '02-29') fd = DateUtils.today(+281);
  expect(isoFromMonthDay(fd.slice(5, 7), fd.slice(8, 10)))
    .toBe((Number(fd.slice(0, 4)) - 1) + fd.slice(4));
});

// ── Router: the plain-text paste takes the history path ──
test('handleText: لزقة هيستوري من غير أمر بتتسجل بمسار /history (تواريخ حقيقية + باقي مرتب)', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const before = repo.getAll().length;
  __mockFetchLog.calls = [];

  const paste = [
    aIos(A_SEND, 'امبارح ' + Number(A_TOP.slice(8, 10)) + '/' + Number(A_TOP.slice(5, 7))),
    'نزلي باقي مرتبي (اجمعه على المرتب القديم ف نفس ال runway) 12759',
    aAr('اكل ب ٩٧٧١ج'),
    aAr('مواصلات ٩٧٧٢ ج'),
    'سددت فلان ٩٧٧٤ج'                       // سطر حر → نداء AI في وضع الهستوري
  ].join('\n');
  d.handleText({ chat: { id: 'test' }, message_id: 31100, text: paste });

  const rows = repo.findByMessageId(31100);
  expect(rows.length).toBe(3);                 // 2 محلي + باقي المرتب (الـ AI في الاختبارات بيرجع فاضي)
  const byKey = {};
  rows.forEach(function (r) { byKey[r.tx.category + '|' + r.tx.amount] = r.tx; });
  expect(byKey['Food|9771'].date).toBe(A_TOP);
  expect(byKey['Transport|9772'].date).toBe(A_TOP);
  expect(byKey['Salary|12759'].kind).toBe('income');
  expect(byKey['Salary|12759'].date).toBe(A_TOP);

  const payload = __mockFetchLog.calls.map(function (c) { return c.payload; }).join('\n');
  expect(payload.indexOf('HISTORY MODE')).not.toBe(-1);
  expect(payload.indexOf('[' + A_TOP + '] سددت فلان')).not.toBe(-1);
  expect(payload.indexOf('SA7')).toBe(-1);    // الميتا مش رايحة للـ AI
  expect(aLast().indexOf('الهستوري اتسجل')).not.toBe(-1);

  aVoid(31100);
  expect(repo.getAll().length).toBe(before);
  AppContext.runwayRepo().closeAll();
});

test('needsSlowAi: اللزقة وأمر /history بيتحجزوا في الطابور قبل النداء (كانوا بيضيعوا)', function () {
  const d = AppContext.dispatcher();
  const chatId = d.deps.chatId;
  const mk = function (msg) { return { update_id: 990002, message: msg }; };
  const paste = [aIos(A_SEND, aHdr(A_LOG)), aAr('سددت فلان ٣٠٥٠ ج'), aAr('٥٠ج اكل')].join('\n');
  expect(d.needsSlowAi(mk({ chat: { id: chatId }, message_id: 1, text: paste }))).toBe(true);
  expect(d.needsSlowAi(mk({ chat: { id: chatId }, message_id: 2,
    text: '/history\n' + paste }))).toBe(true);
  expect(d.needsSlowAi(mk({ chat: { id: chatId }, message_id: 3, text: 'اكل ٥٠ج' }))).toBe(false);
});
