// ═══ v49: اختبارات التمويل · مصدر التمويل وربط المخصص وتحذير التسجيل المتأخر ═══
// كل مصروف له مصدر: عداد (افتراضي) أو مخصص (بيفك المحجوز بقدره) أو سلفة (بره العداد خالص)
// والخصم ميفضل مرة واحدة: حادثة الموبايل القديمة (محجوز + مصروف = خصم مرتين) مستحيلة ترجع
//
// الحسابات بتشتغل على شيت رملي معزول عشان أرقامها مضبوطة بالظبط ومتأثرش
// بداتا باقي الاختبارات ولا تأثر فيها

// كل اختبار بياخد شيت رملي باسمه الخاص: الموك بيفضل عايش بين الاختبارات
// فلو الاتنين استخدموا نفس الاسم، داتا الأول تتسرب للتاني
let __fundingSbSeq = 0;

function fundingSandbox() {
  __fundingSbSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'Funding SB' + __fundingSbSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'Funding SB' + __fundingSbSeq + ' RW';
  const fin = new FinanceService(txRepo, AppContext.budgetRepo(), AppContext.lang(), runway);
  return { txRepo: txRepo, runway: runway, fin: fin };
}

test('الأوامر: spend و envelopes مسجلين في الرجستري + محرك الربط موجود', function () {
  const map = AppContext.commands().map;
  expect(typeof map.spend).toBe('function');
  expect(typeof map.envelopes).toBe('function');
  const f = AppContext.finance();
  expect(typeof f.linkEarmarks).toBe('function');
  expect(typeof f.envelopesReport).toBe('function');
  expect(typeof f.lateLogWarning).toBe('function');
  expect(typeof migrateToV49).toBe('function');
  expect(CONFIG.TX_HEADERS.indexOf('Source')).not.toBe(-1);
  expect(CONFIG.LATE_LOG_DAYS).toBeGreaterThanOrEqual(1);
});

test('عمود Source: round-trip من الشيت، والصف القديم من غير عمود = عداد عادي', function () {
  const a = new Transaction({ date: '2026-11-20', amount: 3000, kind: 'expense',
                              category: 'Personal', source: 'earmark:موبايل' });
  const backA = Transaction.fromRow(a.toRow());
  expect(backA.source).toBe('earmark:موبايل');
  expect(backA.amount).toBe(3000);

  const b = new Transaction({ date: '2026-11-20', amount: 500, kind: 'expense',
                              category: 'Food', source: 'loan' });
  expect(Transaction.fromRow(b.toRow()).source).toBe('loan');

  // صف قديم مكتوب قبل v49: 9 أعمدة بس، العمود العاشر undefined → ''
  const oldRow = ['2026-11-20', 100, 'EGP', 'expense', 'Food', '', 'اكل', 123, new Date()];
  expect(Transaction.fromRow(oldRow).source).toBe('');
});

test('شارة المصدر في السطر: سلفة ومخصص بيظهروا في عرض الحركة', function () {
  const loan = new Transaction({ date: DateUtils.today(), amount: 500, kind: 'expense',
                                 category: 'Personal', source: 'loan' });
  expect(loan.displayLine('ar')).toContain('من سلفة');
  const mark = new Transaction({ date: DateUtils.today(), amount: 500, kind: 'expense',
                                 category: 'Personal', source: 'earmark:موبايل' });
  expect(mark.displayLine('ar')).toContain('من مخصص');
});

test('/aside تليفون 7000 وبعدها /spend تليفون 3000: صفين مجموعة واحدة والمظروف باقي 4000', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;

  AppContext.commands().run('aside', deps,
    { chat: { id: 'test' }, message_id: 9950, text: '/aside تليفون 7000' }, 'تليفون 7000');
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 9951, text: '/spend تليفون 3000' }, 'تليفون 3000');

  const rows = repo.findByMessageId(9951);
  expect(rows.length).toBe(2);                      // مصروف + فك تخصيص في نفس المجموعة
  const exp = rows.filter(r => r.tx.kind === 'expense')[0].tx;
  const rel = rows.filter(r => r.tx.kind === 'earmark_out')[0].tx;
  expect(exp.amount).toBe(3000);
  expect(exp.source).toBe('earmark:تليفون');
  expect(exp.category).toBe('Personal');            // غرض التليفون → تصنيف شخصي
  expect(exp.note).toBe('تليفون');
  expect(rel.amount).toBe(3000);
  expect(rel.category).toBe('تليفون');

  const book = AppContext.finance().holdsBook();
  expect(book.marks['تليفون'].EGP).toBe(4000);      // 7000 - 3000
});

test('🔒 إعادة نفس رسالة /spend (إعادة محاولة من الطابور) مش بتكرر', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  const before = repo.getAll().length;
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 9951, text: '/spend تليفون 3000' }, 'تليفون 3000');
  expect(repo.findByMessageId(9951).length).toBe(2);
  expect(repo.getAll().length).toBe(before);
});

test('/spend بمبلغ أكبر من المظروف: بيفك رصيد المظروف بس والفرق على العداد مع تحذير', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  __mockFetchLog.calls = [];

  AppContext.commands().run('aside', deps,
    { chat: { id: 'test' }, message_id: 9960, text: '/aside العيادة 1000' }, 'العيادة 1000');
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 9961, text: '/spend العيادة 3000' }, 'العيادة 3000');

  const rows = repo.findByMessageId(9961);
  expect(rows.length).toBe(2);
  const rel = rows.filter(r => r.tx.kind === 'earmark_out')[0].tx;
  expect(rel.amount).toBe(1000);                    // فك بقدر رصيد المظروف بس
  const book = AppContext.finance().holdsBook();
  expect(book.marks['العيادة'].EGP).toBe(0);        // المظروف فضي

  const sent = __mockFetchLog.calls.map(c => c.payload).join('\n');
  expect(sent).toContain('الفرق');                  // تحذير إن الفرق على العداد
});

test('/spend لغرض من غير مظروف: مفيش تسجيل، وبيرد بقايمة المخصصات', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  const before = repo.getAll().length;
  __mockFetchLog.calls = [];

  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 9962, text: '/spend شقة 500' }, 'شقة 500');

  expect(repo.findByMessageId(9962).length).toBe(0);   // ولا صف
  expect(repo.getAll().length).toBe(before);
  const sent = __mockFetchLog.calls.map(c => c.payload).join('\n');
  expect(sent).toContain('مفيش مخصص');
  expect(sent).toContain('تليفون');                    // وبيرشده للمخصصات الموجودة
});

test('/spend بصيغة غلط: رسالة استخدام بس من غير أي تسجيل', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  const before = repo.getAll().length;
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 9963, text: '/spend' }, '');
  expect(repo.getAll().length).toBe(before);
});

test('العداد: الصرف من مخصص خصم واحد مش اتنين · أرقام كاملة على الشيت الرملي', function () {
  const sb = fundingSandbox();
  sb.runway.set(DateUtils.today(-10), DateUtils.today(20), 0);
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 10000, kind: 'income',
                                  category: 'Salary', messageId: 9964 }));
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 7000, kind: 'earmark',
                                  category: 'سفر', messageId: 9965 }));

  // قبل الصرف: 10000 قبض · 0 صرف · 7000 محجوز → باقي 3000
  const st1 = sb.fin.runwayStatus();
  expect(st1.inSince).toBe(10000);
  expect(st1.spentSince).toBe(0);
  expect(st1.reserved).toBe(7000);
  expect(st1.remaining).toBe(3000);

  // الصرف من المظروف: مصروف 3000 + فك تخصيص 3000 في نفس الدفعة
  const reply = sb.fin.save([new Transaction({
    date: DateUtils.today(), amount: 3000, kind: 'expense',
    category: 'Personal', note: 'سفر', source: 'earmark:سفر', messageId: 9966 })]);
  expect(reply).toContain('اتسجلت 2 حركات');

  // بعد الصرف: الخصم مرة واحدة · 3000 صرف و4000 محجوز والباقي زي ما هو
  const st2 = sb.fin.runwayStatus();
  expect(st2.spentSince).toBe(3000);
  expect(st2.reserved).toBe(4000);
  expect(st2.remaining).toBe(3000);                 // نفس الباقي: التليفون اتدفع من المحجوز
});

test('العداد: الشراء بفلوس السلفة (source=loan) عمره ما يدخل صرف العداد ولا الخطة', function () {
  const sb = fundingSandbox();
  sb.runway.set(DateUtils.today(-10), DateUtils.today(20), 0);
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 10000, kind: 'income',
                                  category: 'Salary', messageId: 9967 }));
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 3000, kind: 'expense',
                                  category: 'Personal', messageId: 9968 }));

  const st1 = sb.fin.runwayStatus();
  expect(st1.spentSince).toBe(3000);
  expect(st1.remaining).toBe(7000);
  const p1 = sb.fin.runwayPlanStatus();
  const personal1 = p1.buckets.filter(function (b) { return b.key === 'personal'; })[0].spent;
  expect(personal1).toBe(3000);

  // موبايل بفلوس السلفة: 3500 على العداد؟ لأ خالص
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 3500, kind: 'expense',
                                  category: 'Personal', source: 'loan', messageId: 9969 }));

  const st2 = sb.fin.runwayStatus();
  expect(st2.spentSince).toBe(3000);                // بره العداد خالص
  expect(st2.remaining).toBe(7000);                 // والباقي ما اتحركش
  const p2 = sb.fin.runwayPlanStatus();
  const personal2 = p2.buckets.filter(function (b) { return b.key === 'personal'; })[0].spent;
  expect(personal2).toBe(3000);                     // وبره خطة الصرف كمان
});

test('⏰ تحذير التسجيل المتأخر: حركة قديمة جوه الدورة بتنبّه فوراً', function () {
  const sb = fundingSandbox();
  sb.runway.set(DateUtils.today(-10), DateUtils.today(20), 0);
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 10000, kind: 'income',
                                  category: 'Salary', messageId: 9970 }));

  // حركة بتاريخ 5 أيام جوه الشباك وأقدم من حد التأخير (يومين)
  const reply = sb.fin.save([new Transaction({ date: DateUtils.today(-5), amount: 120,
    kind: 'expense', category: 'Food', messageId: 9971 })]);
  expect(reply).toContain('تسجيل متأخر');
  expect(reply).toContain('السماح اليومي');

  // حركة بتاريخ النهارده → مفيش تحذير
  const okReply = sb.fin.save([new Transaction({ date: DateUtils.today(), amount: 40,
    kind: 'expense', category: 'Food', messageId: 9972 })]);
  expect(okReply).not.toContain('تسجيل متأخر');

  // حركة بتاريخ قبل بداية الدورة → طمأنة إن العداد مش هيتأثر، من غير تحذير تأخير
  const outReply = sb.fin.save([new Transaction({ date: DateUtils.today(-12), amount: 90,
    kind: 'expense', category: 'Food', messageId: 9973 })]);
  expect(outReply).toContain('مش هيتأثر');
  expect(outReply).not.toContain('تسجيل متأخر');
});

test('ربط AI: مصروف بمصدر earmark:الغرض أو اسم الغرض لوحده → صف فك التخصيص يتولد', function () {
  const sb = fundingSandbox();
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 2000, kind: 'earmark',
                                  category: 'كتب', messageId: 9974 }));

  // AI بعت المصدر بالبادئة
  const r1 = sb.fin.save([Transaction.fromGemini(
    { amount: 400, kind: 'expense', category: 'Education', date: DateUtils.today(),
      note: 'كتب دراسة', source: 'earmark:كتب' }, 'اشتريت كتب من المخصص', 9975)]);
  const rows1 = sb.txRepo.findByMessageId(9975);
  expect(rows1.length).toBe(2);
  expect(rows1.filter(r => r.tx.kind === 'earmark_out')[0].tx.amount).toBe(400);
  expect(rows1.filter(r => r.tx.kind === 'expense')[0].tx.source).toBe('earmark:كتب');
  expect(r1).toContain('اتسجلت 2 حركات');

  // AI بعت اسم الغرض لوحده من غير البادئة
  sb.fin.save([Transaction.fromGemini(
    { amount: 300, kind: 'expense', category: 'Education', date: DateUtils.today(),
      note: 'ملازم', source: 'كتب' }, 'اشتريت ملازم من المخصص', 9976)]);
  const rows2 = sb.txRepo.findByMessageId(9976);
  expect(rows2.length).toBe(2);
  expect(rows2.filter(r => r.tx.kind === 'earmark_out')[0].tx.amount).toBe(300);

  // مصدر لغرض مش موجود → بيتشال وبيبقى على العداد
  const r3 = sb.fin.save([Transaction.fromGemini(
    { amount: 100, kind: 'expense', category: 'Food', date: DateUtils.today(),
      note: 'حاجة', source: 'earmark:مش-موجود' }, 'اكل عادي', 9977)]);
  const rows3 = sb.txRepo.findByMessageId(9977);
  expect(rows3.length).toBe(1);
  expect(rows3[0].tx.source).toBe('');
  expect(r3).toContain('اتسجلت');
});

test('linkEarmarks: سطرين من نفس المظروف في دفعة واحدة → الرصيد بيتحدث بينهم', function () {
  const sb = fundingSandbox();
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 500, kind: 'earmark',
                                  category: 'هدية', messageId: 9978 }));

  const batch = [
    new Transaction({ date: DateUtils.today(), amount: 300, kind: 'expense',
                      category: 'Gifts', source: 'earmark:هدية', messageId: 9979 }),
    new Transaction({ date: DateUtils.today(), amount: 300, kind: 'expense',
                      category: 'Gifts', source: 'earmark:هدية', messageId: 9980 })
  ];
  const linked = sb.fin.linkEarmarks(batch);
  expect(linked.extra.length).toBe(2);
  expect(linked.extra[0].amount).toBe(300);     // الأول بياخد 300 من 500
  expect(linked.extra[1].amount).toBe(200);     // التاني ملقاش غير 200
});

test('مطابقة اسم المظروف: مسافات وحالة مختلفة مش مشكلة', function () {
  const sb = fundingSandbox();
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 800, kind: 'earmark',
                                  category: 'سفر', messageId: 9981 }));
  const marks = sb.fin.holdsBook().marks;
  expect(sb.fin.findEnvelope(marks, ' سفر ')).toBe('سفر');
  expect(sb.fin.findEnvelope(marks, 'سفر')).toBe('سفر');
  expect(sb.fin.findEnvelope(marks, 'مش-موجود')).toBe('');
});

test('/envelopes: كل مظروف بعرض اتحجز واتصرف والباقي، والفاضي بين علامة خفيفة', function () {
  const deps = AppContext.dispatcher().deps;
  __mockFetchLog.calls = [];

  AppContext.commands().run('envelopes', deps,
    { chat: { id: 'test' }, message_id: 9982, text: '/envelopes' }, '');

  const sent = __mockFetchLog.calls.map(c => c.payload).join('\n');
  expect(sent).toContain('المظاريف');
  expect(sent).toContain('تليفون');               // باقي 4000 من 7000
  expect(sent).toContain('اتحجز');
  expect(sent).toContain('اتصرف');
  expect(sent).toContain('خلص');                  // العيادة بعد ما فضي
});

test('purposeCategory: غرض المخصص → التصنيف الصح (تليفون شخصي، العيادة صحة، وإلا Other)', function () {
  expect(purposeCategory('تليفون')).toBe('Personal');
  expect(purposeCategory('موبايل')).toBe('Personal');
  expect(purposeCategory('العيادة')).toBe('Health');     // شيل «ال» قبل القاموس
  expect(purposeCategory('Food')).toBe('Food');          // اسم تصنيف موجود
  expect(purposeCategory('حاجة مالهاش تصنيف')).toBe('Other');
});

test('البرومبت: قواعد مصدر التمويل موجودة في التيمبليت', function () {
  const p = AppContext.ai().buildPrompt('اختبار');
  expect(p).toContain('earmark:<purpose>');
  expect(p).toContain('must NEVER touch his salary counter');
});

// ═══ v49.1: التعديل بالأمر · ريبلاي بأمر تسجيل على مجموعة قديمة = استبدال مش إضافة ═══
// حادثة الاختبار الحقيقي: /aside موبايل 1000 ثم /spend موبايل 300 ثم ريبلاي على
// رسالة السبند بـ /spend موبايل 1000 → قبل v49.1 كانت بتتسجل زيادة (موبايل 1300!)
// والفرق 300 بيتحسب على العداد غلط. دلوقتي: استبدال نظيف والمظروف بيتحسب صح.

test('v49.1: ريبلاي بـ /spend سماعات 1000 على مجموعة /spend سماعات 300 = استبدال نظيف', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  const OLD = DateUtils.today(-60);          // برة أي شباك عداد عشان مايلوثش حسابات اللي بعدنا

  AppContext.commands().run('aside', deps,
    { chat: { id: 'test' }, message_id: 9985, text: '/aside سماعات 1000 ' + OLD }, 'سماعات 1000 ' + OLD);
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 9986, text: '/spend سماعات 300 ' + OLD }, 'سماعات 300 ' + OLD);
  expect(repo.findByMessageId(9986).length).toBe(2);

  __mockFetchLog.calls = [];
  const ret = AppContext.dispatcher().handleCommandEditReply({ chat: { id: 'test' }, message_id: 9987,
    reply_to_message: { message_id: 9986 }, text: '/spend سماعات 1000' });

  expect(ret).toBe(true);
  const group = repo.findByMessageId(9986);           // الأصل لسه مرجع المجموعة
  expect(group.length).toBe(2);                       // مصروف 1000 + فك تخصيص 1000 (مش مجموعتين!)
  const exp = group.filter(function (r) { return r.tx.kind === 'expense'; })[0].tx;
  const rel = group.filter(function (r) { return r.tx.kind === 'earmark_out'; })[0].tx;
  expect(exp.amount).toBe(1000);
  expect(exp.source).toBe('earmark:سماعات');
  expect(rel.amount).toBe(1000);                      // فك كامل: القديم رجّع رصيد المظروف
  expect(repo.findByMessageId(9987).length).toBe(0);  // الريبلاي نفسه ما اتسجلش رسالة جديدة
  expect(AppContext.finance().holdsBook().marks['سماعات'].EGP).toBe(0);

  const sent = __mockFetchLog.calls.map(function (c) { return c.payload; }).join('\n');
  expect(sent).toContain('اتعدلت');                   // رد تعديل مش «اتسجلت»
  expect(sent).not.toContain('الفرق');                // ومفيش تحذير نقص غلط
});

test('v49.1: التوجيه نفسه: dispatch لأمر تسجيل مترود على مجموعة = مسار التعديل', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const deps = d.deps;
  const OLD = DateUtils.today(-60);

  AppContext.commands().run('aside', deps,
    { chat: { id: 'test' }, message_id: 9988, text: '/aside كتب دراسة 500 ' + OLD }, 'كتب دراسة 500 ' + OLD);
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 9989, text: '/spend كتب دراسة 200 ' + OLD }, 'كتب دراسة 200 ' + OLD);

  d.dispatch({ chat: { id: 'test' }, message_id: 9990,
    reply_to_message: { message_id: 9989 }, text: '/spend كتب دراسة 400' }, 990001);

  const group = repo.findByMessageId(9989);
  expect(group.length).toBe(2);
  expect(group.filter(function (r) { return r.tx.kind === 'expense'; })[0].tx.amount).toBe(400);
  expect(group.filter(function (r) { return r.tx.kind === 'earmark_out'; })[0].tx.amount).toBe(400);
  expect(repo.findByMessageId(9990).length).toBe(0);   // مفيش مجموعة جديدة
  expect(AppContext.finance().holdsBook().marks['كتب دراسة'].EGP).toBe(100);
});

test('v49.1: التعديل لمبلغ أصغر بيرجع الفرق للمظروف', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const deps = d.deps;
  const OLD = DateUtils.today(-60);

  AppContext.commands().run('aside', deps,
    { chat: { id: 'test' }, message_id: 9991, text: '/aside عيد ميلاد 800 ' + OLD }, 'عيد ميلاد 800 ' + OLD);
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 9992, text: '/spend عيد ميلاد 600 ' + OLD }, 'عيد ميلاد 600 ' + OLD);

  d.handleCommandEditReply({ chat: { id: 'test' }, message_id: 9993,
    reply_to_message: { message_id: 9992 }, text: '/spend عيد ميلاد 250' });

  const group = repo.findByMessageId(9992);
  expect(group.filter(function (r) { return r.tx.kind === 'expense'; })[0].tx.amount).toBe(250);
  expect(AppContext.finance().holdsBook().marks['عيد ميلاد'].EGP).toBe(550);   // 800 - 250
});

test('v49.1: التعديل لأكبر من المظروف: تحذير الفرق ظاهر في رد التعديل', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const deps = d.deps;
  const OLD = DateUtils.today(-60);
  __mockFetchLog.calls = [];

  AppContext.commands().run('aside', deps,
    { chat: { id: 'test' }, message_id: 9994, text: '/aside صيانة 1000 ' + OLD }, 'صيانة 1000 ' + OLD);
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 9995, text: '/spend صيانة 300 ' + OLD }, 'صيانة 300 ' + OLD);

  d.handleCommandEditReply({ chat: { id: 'test' }, message_id: 9996,
    reply_to_message: { message_id: 9995 }, text: '/spend صيانة 5000' });

  const group = repo.findByMessageId(9995);
  const rel = group.filter(function (r) { return r.tx.kind === 'earmark_out'; })[0].tx;
  expect(rel.amount).toBe(1000);                      // فك بقدر رصيد المظروف بس
  expect(AppContext.finance().holdsBook().marks['صيانة'].EGP).toBe(0);
  const sent = __mockFetchLog.calls.map(function (c) { return c.payload; }).join('\n');
  expect(sent).toContain('الفرق');                    // التحذير باين في رد التعديل
  expect(sent).toContain('اتعدلت');
});

test('v49.1: ريبلاي بأمر دين (/lent) بيستبدل المجموعة القديمة', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const deps = d.deps;
  const OLD = DateUtils.today(-60);

  AppContext.commands().run('lent', deps,
    { chat: { id: 'test' }, message_id: 9997, text: '/lent Karim 200 ' + OLD }, 'Karim 200 ' + OLD);
  expect(repo.findByMessageId(9997).length).toBe(1);

  d.handleCommandEditReply({ chat: { id: 'test' }, message_id: 9998,
    reply_to_message: { message_id: 9997 }, text: '/lent Karim 500' });

  const group = repo.findByMessageId(9997);
  expect(group.length).toBe(1);                       // استبدال مش إضافة
  expect(group[0].tx.amount).toBe(500);
  expect(group[0].tx.kind).toBe('loan_out');
  expect(group[0].tx.date).toBe(OLD);                 // تاريخ الأصل محفوظ
  expect(repo.findByMessageId(9998).length).toBe(0);
});

test('v49.1: صيغة غلط أو مظروف مش موجود بالريبلاي = رسالة استخدام والقديم سليم', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const deps = d.deps;
  const OLD = DateUtils.today(-60);
  __mockFetchLog.calls = [];

  AppContext.commands().run('aside', deps,
    { chat: { id: 'test' }, message_id: 23997, text: '/aside غرزة 400 ' + OLD }, 'غرزة 400 ' + OLD);
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 23998, text: '/spend غرزة 100 ' + OLD }, 'غرزة 100 ' + OLD);
  const before = repo.getAll().length;

  // صيغة ناقصة → استخدام، من غير أي مسح
  d.handleCommandEditReply({ chat: { id: 'test' }, message_id: 23999,
    reply_to_message: { message_id: 23998 }, text: '/spend' });
  // غرض من غير مظروف → مكشوف، من غير أي مسح
  d.handleCommandEditReply({ chat: { id: 'test' }, message_id: 24000,
    reply_to_message: { message_id: 23998 }, text: '/spend مفيش-كده 100' });

  expect(repo.findByMessageId(23998).length).toBe(2); // المجموعة القديمة ملمستهاش
  expect(repo.getAll().length).toBe(before);          // ولا صف اتحرك
  const sent = __mockFetchLog.calls.map(function (c) { return c.payload; }).join('\n');
  expect(sent).toContain('الصيغة');
  expect(sent).toContain('مفيش مخصص');
});

test('v49.1: التعديل بالأمر بيحافظ على تاريخ الأصل، والتاريخ الصريح بيغلب', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const deps = d.deps;
  const D1 = DateUtils.today(-45), D2 = DateUtils.today(-40);

  AppContext.commands().run('aside', deps,
    { chat: { id: 'test' }, message_id: 24001, text: '/aside شبكة 900 ' + D1 }, 'شبكة 900 ' + D1);
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 24002, text: '/spend شبكة 300 ' + D1 }, 'شبكة 300 ' + D1);

  // من غير تاريخ → تاريخ الأصل
  d.handleCommandEditReply({ chat: { id: 'test' }, message_id: 24003,
    reply_to_message: { message_id: 24002 }, text: '/spend شبكة 600' });
  let group = repo.findByMessageId(24002);
  expect(group.filter(function (r) { return r.tx.kind === 'expense'; })[0].tx.date).toBe(D1);

  // بتاريخ صريح → التاريخ الجديد
  d.handleCommandEditReply({ chat: { id: 'test' }, message_id: 24004,
    reply_to_message: { message_id: 24002 }, text: '/spend شبكة 600 ' + D2 });
  group = repo.findByMessageId(24002);
  expect(group.filter(function (r) { return r.tx.kind === 'expense'; })[0].tx.date).toBe(D2);
});

test('v49.1: إعادة نفس الريبلاي (طابور المحاولات) مش بتضاعف', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const deps = d.deps;
  const OLD = DateUtils.today(-60);

  AppContext.commands().run('aside', deps,
    { chat: { id: 'test' }, message_id: 24005, text: '/aside قرطاسية 700 ' + OLD }, 'قرطاسية 700 ' + OLD);
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 24006, text: '/spend قرطاسية 100 ' + OLD }, 'قرطاسية 100 ' + OLD);

  const reply = { chat: { id: 'test' }, message_id: 24007,
                  reply_to_message: { message_id: 24006 }, text: '/spend قرطاسية 500' };
  d.handleCommandEditReply(reply);
  const after1 = repo.getAll().length;
  d.handleCommandEditReply(reply);                    // 🔁 نفس الريبلاي تاني
  const after2 = repo.getAll().length;

  expect(after2).toBe(after1);
  const group = repo.findByMessageId(24006);
  expect(group.length).toBe(2);
  expect(group.filter(function (r) { return r.tx.kind === 'expense'; })[0].tx.amount).toBe(500);
});

test('v49.1: أمر مش من أوامر التسجيل بالريبلاي بيشتغل عادي من غير تعديل', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const deps = d.deps;
  const OLD = DateUtils.today(-60);
  __mockFetchLog.calls = [];

  AppContext.commands().run('aside', deps,
    { chat: { id: 'test' }, message_id: 24008, text: '/aside كرسي 600 ' + OLD }, 'كرسي 600 ' + OLD);
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 24009, text: '/spend كرسي 150 ' + OLD }, 'كرسي 150 ' + OLD);
  const before = repo.getAll().length;

  // /today أمر قراية: ريبلاي بيه على المجموعة = تقرير عادي، مش تعديل
  d.dispatch({ chat: { id: 'test' }, message_id: 24010,
    reply_to_message: { message_id: 24009 }, text: '/today' }, 990002);

  expect(repo.findByMessageId(24009).length).toBe(2);  // المجموعة زي ما هي
  expect(repo.getAll().length).toBe(before);           // ولا صف اتزاد
  expect(repo.findByMessageId(24010).length).toBe(0);
});

test('v49.1: التصحيح السريع النصي «موبايل 1000» لمجموعة /spend بيرث ربط المظروف', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const deps = d.deps;
  const OLD = DateUtils.today(-60);

  AppContext.commands().run('aside', deps,
    { chat: { id: 'test' }, message_id: 24011, text: '/aside موبايل 1000 ' + OLD }, 'موبايل 1000 ' + OLD);
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 24012, text: '/spend موبايل 300 ' + OLD }, 'موبايل 300 ' + OLD);

  // العقل المحلي بيفهمها Personal 1000 من غير مصدر → الوراثة بتكمل الربط
  const ret = d.handleEditReply({ chat: { id: 'test' }, message_id: 24013,
    reply_to_message: { message_id: 24012 }, text: 'موبايل 1000' });

  expect(ret).toBe(true);
  const group = repo.findByMessageId(24012);
  expect(group.length).toBe(2);                       // مصروف + فك تخصيص
  const exp = group.filter(function (r) { return r.tx.kind === 'expense'; })[0].tx;
  expect(exp.amount).toBe(1000);
  expect(exp.source).toBe('earmark:موبايل');          // الربط اتبورّث مش ضاع
  expect(AppContext.finance().holdsBook().marks['موبايل'].EGP).toBe(0);
});

test('v49.1: تصحيح سريع لغرض تاني (قهوة) مش بيرث مظروف الموبايل', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const deps = d.deps;
  const OLD = DateUtils.today(-60);

  AppContext.commands().run('aside', deps,
    { chat: { id: 'test' }, message_id: 24014, text: '/aside تابلت 1000 ' + OLD }, 'تابلت 1000 ' + OLD);
  AppContext.commands().run('spend', deps,
    { chat: { id: 'test' }, message_id: 24015, text: '/spend تابلت 300 ' + OLD }, 'تابلت 300 ' + OLD);

  // «قهوة 100» = Outings ≠ تصنيف غرض التابلت → على العداد، والمظروف محدوش دعوة
  d.handleEditReply({ chat: { id: 'test' }, message_id: 24016,
    reply_to_message: { message_id: 24015 }, text: 'قهوة 100' });

  const group = repo.findByMessageId(24015);
  const exp = group.filter(function (r) { return r.tx.kind === 'expense'; })[0].tx;
  expect(exp.amount).toBe(100);
  expect(exp.category).toBe('Outings');
  expect(exp.source).toBe('');                        // من غير وراثة غلط
  expect(AppContext.finance().holdsBook().marks['تابلت'].EGP).toBe(1000);   // المظروف رجع كله محجوز
});
