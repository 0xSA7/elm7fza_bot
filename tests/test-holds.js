// ═══ v47: اختبارات الأمانات (فلوس الناس معايا) والمخصصات (فلوسي المحجوزة لغرض) ═══
// الأمانة مش دين ومش دخل: بترجع لصاحبها زي ما هي، والعداد بيشيلها من المصروف المتاح

// نفس أسماء test-person (اللي بييجي بعدنا بالترتيب) عشان التوحيد شغال من أول لحظة
PropertiesService.getScriptProperties().setProperty(
  'PERSON_ALIASES', JSON.stringify({ 'حسن': 'Hassan', 'حسني': 'Hassan' }));
__resetPersonCaches();

test('Config: الأنواع الأربعة الجديدة موجودة وzero cash وعندهم icons وstrKeys', function () {
  ['hold_in', 'hold_out', 'earmark', 'earmark_out'].forEach(function (k) {
    expect(CONFIG.KINDS[k]).toBeTruthy();
    expect(CONFIG.KINDS[k].icon.length > 0).toBe(true);
    expect(CONFIG.KINDS[k].strKey.length > 0).toBe(true);
    expect(CONFIG.KINDS[k].cash).toBe(0);   // مش دخل ولا صرف: صفر تأثير مالي مباشر
  });
  expect(CONFIG.HOLD_KINDS).toEqual(['hold_in', 'hold_out']);
  expect(CONFIG.EARMARK_KINDS).toEqual(['earmark', 'earmark_out']);
  expect(typeof migrateToV47).toBe('function');
});

test('Transaction: hold_in بيوحّد اسم الشخص (حسن → Hassan)', function () {
  const tx = Transaction.fromGemini(
    { amount: 500, kind: 'hold_in', category: 'حسن', note: 'امانة' }, 'حسن ساب عندي', 9500);
  expect(tx.kind).toBe('hold_in');
  expect(tx.category).toBe('Hassan');
});

test('Transaction: earmark بيعدي الغرض زي ما هو + round-trip من الشيت', function () {
  const tx = new Transaction({ date: '2026-11-20', amount: 1000, kind: 'earmark',
                               category: 'موبايل', currency: 'EGP' });
  expect(tx.category).toBe('موبايل');           // الغرض مش اسم شخص، بيعدي زي ما هو
  const back = Transaction.fromRow(tx.toRow());
  expect(back.kind).toBe('earmark');
  expect(back.category).toBe('موبايل');
  expect(back.amount).toBe(1000);
});

test('holdsBook: أمانة 500 وتسليم 200 → النشط 300 لكل عملة لوحدها', function () {
  const repo = AppContext.txRepo();
  repo.add(new Transaction({ date: '2026-11-20', amount: 500, kind: 'hold_in', category: 'Hassan', messageId: 9511 }));
  repo.add(new Transaction({ date: '2026-11-25', amount: 200, kind: 'hold_out', category: 'Hassan', messageId: 9512 }));
  repo.add(new Transaction({ date: '2026-11-26', amount: 28.66, kind: 'hold_in', category: 'Hassan',
                             currency: 'USD', messageId: 9513 }));
  const book = AppContext.finance().holdsBook();
  expect(book.holds['Hassan'].EGP).toBe(300);      // 500 - 200
  expect(book.holds['Hassan'].USD).toBe(28.66);    // الدولار خانة لوحده
});

test('holdsBook: مخصص 1000 وفك 300 → النشط 700', function () {
  const repo = AppContext.txRepo();
  repo.add(new Transaction({ date: '2026-11-20', amount: 1000, kind: 'earmark', category: 'موبايل', messageId: 9514 }));
  repo.add(new Transaction({ date: '2026-11-27', amount: 300, kind: 'earmark_out', category: 'موبايل', messageId: 9515 }));
  const book = AppContext.finance().holdsBook();
  expect(book.marks['موبايل'].EGP).toBe(700);
});

test('holdsReport: القسمين ورا بعض وأرقام كل عملة ظاهرة', function () {
  const rep = String(AppContext.finance().holdsReport());
  expect(rep.indexOf('أمانات')).not.toBe(-1);
  expect(rep.indexOf('مخصصات')).not.toBe(-1);
  expect(rep.indexOf('300 EGP')).not.toBe(-1);
  expect(rep.indexOf('28.66 USD')).not.toBe(-1);
});

test('الأمانات عمرها ما تدخل دفتر الديون', function () {
  const book = AppContext.finance().debtBook();
  // حسن عنده أمانات متسجلة فوق، لو دخلت الدفتر كانت هتظهر هنا
  expect(Object.keys(book.owed).indexOf('Hassan')).toBe(-1);
  expect(Object.keys(book.due).indexOf('Hassan')).toBe(-1);
});

test('العداد: الأمانة والمخصص بالجنيه بيخصموا من المتبقي، والدولار لأ', function () {
  const repo = AppContext.txRepo();
  const rw = AppContext.runwayRepo();
  const fin = AppContext.finance();
  // نافذة بعيدة عن بيانات باقي التيستات عشان الحسابات تفضل معزولة
  const s = DateUtils.today(40), e = DateUtils.today(70);
  rw.set(s, e, 0);
  repo.add(new Transaction({ date: s, amount: 1000, kind: 'income', category: 'Salary', messageId: 9516 }));
  repo.add(new Transaction({ date: s, amount: 200, kind: 'hold_in', category: 'Hassan', messageId: 9517 }));
  repo.add(new Transaction({ date: s, amount: 300, kind: 'earmark', category: 'موبايل', messageId: 9518 }));
  repo.add(new Transaction({ date: s, amount: 50, kind: 'hold_in', category: 'Zaki',
                             currency: 'USD', messageId: 9519 }));
  const st = fin.runwayStatus();
  expect(st.inSince).toBe(1000);
  expect(st.reserved).toBe(500);          // 200 أمانة + 300 مخصص، والدولار مش داخل
  expect(st.remaining).toBe(500);         // 1000 - 0 مصروف - 500 محجوز
  rw.closeAll();                          // نظافة للي جاي
});

test('الأوامر: الأوامر الستة الجديدة مسجلة في الرجستري', function () {
  const map = AppContext.commands().map;
  ['hold', 'unhold', 'aside', 'unaside', 'holds', 'plan'].forEach(function (c) {
    expect(typeof map[c]).toBe('function');
  });
});

test('/hold حسن 500 → صف hold_in باسم موحد، وإعادة نفس الرسالة مش بتكرر', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const deps = d.deps;
  const msg = { chat: { id: 'test' }, message_id: 9520, text: '/hold حسن 500' };
  AppContext.commands().run('hold', deps, msg, 'حسن 500');
  let rows = repo.findByMessageId(9520);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.kind).toBe('hold_in');
  expect(rows[0].tx.category).toBe('Hassan');
  expect(rows[0].tx.amount).toBe(500);
  // 🔒 إعادة نفس الأمر (إعادة محاولة من الطابور) مش بتسجل صف تاني
  AppContext.commands().run('hold', deps, msg, 'حسن 500');
  expect(repo.findByMessageId(9520).length).toBe(1);
});

test('/aside عيادة 1000 ثم /unaside عيادة 300 → النشط 700', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  AppContext.commands().run('aside', deps,
    { chat: { id: 'test' }, message_id: 9521, text: '/aside عيادة 1000' }, 'عيادة 1000');
  AppContext.commands().run('unaside', deps,
    { chat: { id: 'test' }, message_id: 9522, text: '/unaside عيادة 300' }, 'عيادة 300');
  const marks = AppContext.finance().holdsBook().marks['عيادة'];
  expect(marks.EGP).toBe(700);
});

test('البرومبت: فيه أنواع الأمانات والمخصصات وأمثلتها', function () {
  const p = String(AppContext.ai().buildPrompt('حسن ساب عندي ٥٠٠ج امانة'));
  expect(p.indexOf('hold_in')).not.toBe(-1);
  expect(p.indexOf('earmark')).not.toBe(-1);
  expect(p.indexOf('امانة')).not.toBe(-1);
  expect(p.indexOf('hold_out')).not.toBe(-1);
});
