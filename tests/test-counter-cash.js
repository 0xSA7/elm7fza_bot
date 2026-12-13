// ═══ v53.3: العداد الصادق كاش + بدون سطر العداد في الردود ═══
// حادثة 5/12: الدورة 11-30 → 12-30 فيها مرتبين 25,500 وصرف 3,690 وسداد ديون 12,050،
// والعداد كان بيقول باقي 21,810 وسماح 838/يوم، والالحقيقة 9,760 و375/يوم.
// السبب: العداد كان شايف المرتب والمصاريف بس. دلوقتي كل حركة بتلمس الجيب بتتحسب:
// سداد دين وسلفة خارجة −، رجعت لي +، السلف الداخلة وصرفها بره العداد (v49 زي ما هي).

let __cashSb = 0, __cashSeq = 0;
function cashSandbox() {
  __cashSb++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'Cash SB' + __cashSb + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'Cash SB' + __cashSb + ' RW';
  const fin = new FinanceService(txRepo, AppContext.budgetRepo(), AppContext.lang(), runway);
  return { txRepo: txRepo, runway: runway, fin: fin };
}
function cashTx(sb, kind, amount, offset, extra) {
  const f = Object.assign({ date: DateUtils.today(offset || 0), amount: amount, kind: kind,
    category: kind === 'income' ? 'Salary' : (kind === 'expense' ? 'Food' : 'فلان'),
    messageId: 95000 + __cashSb * 100 + (++__cashSeq) }, extra || {});
  sb.txRepo.add(new Transaction(f));
}
function lastSent() {
  const sends = __mockFetchLog.calls.filter(function (c) { return c.url.indexOf('sendMessage') !== -1; });
  return sends.length ? sends[sends.length - 1].payload : '';
}

test('العداد الصادق: سيناريو صاحب الحساب · مرتبين 25,500 − صرف 3,690 − سداد 12,050 = 9,760', function () {
  const sb = cashSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 0);
  cashTx(sb, 'income', 12750, -5);                       // 11-30
  cashTx(sb, 'expense', 130 + 380 + 40 + 1015, -5);      // مصاريف يوم 30
  cashTx(sb, 'repay_out', 6500, -5);                     // سداد من الدورة اللي فاتت
  cashTx(sb, 'repay_out', 3050, -4);                     // 12-01
  cashTx(sb, 'expense', 35 + 50 + 30, -4);
  cashTx(sb, 'repay_out', 2500, -3);                     // 12-02
  cashTx(sb, 'expense', 135 + 145 + 30 + 50, -3);
  cashTx(sb, 'income', 12750, -2);                       // 12-03 باقي المرتب
  cashTx(sb, 'expense', 300 + 30 + 20, -2);
  cashTx(sb, 'expense', 1300, -1);                       // الموبايل

  const st = sb.fin.runwayStatus();
  expect(st.inSince).toBe(25500);                        // 💵 القبض (المرتب بس، السلف مش دخل)
  expect(st.spentSince).toBe(3690);                      // 💸 الصرف (استهلاك)
  expect(st.debtNet).toBe(-12050);                       // 💳 اللي خرج للديون
  expect(st.remaining).toBe(9760);                       // 💰 الحقيقة
  const days = Math.round((new Date(st.end) - new Date(DateUtils.today())) / 86400000) + 1;
  expect(Math.round(st.allowed)).toBe(Math.round(9760 / days));
  expect(st.icon).toBe('🔴');                             // معدل 615/يوم فوق السماح: إشارة صادقة
});

test('العداد الصادق: السلفة الداخلة وصرفها بره العداد (v49 زي ما هي)، والخارجة بتخصم والرجوع بيزيد', function () {
  const sb = cashSandbox();
  sb.runway.set(DateUtils.today(-2), DateUtils.today(+25), 0);
  cashTx(sb, 'income', 10000, -2);
  cashTx(sb, 'loan_in', 3500, -1);                       // استلاف جوه الدورة
  cashTx(sb, 'expense', 3500, -1, { source: 'loan' });   // الاتنين بره العداد
  let st = sb.fin.runwayStatus();
  expect(st.remaining).toBe(10000);
  expect(st.loanFunded).toBe(3500);
  expect(st.debtNet).toBe(0);

  cashTx(sb, 'loan_out', 500, -1);                       // سلف صاحب من فلوسي
  cashTx(sb, 'repay_in', 200, -1);                       // رجّع جزء
  st = sb.fin.runwayStatus();
  expect(st.debtNet).toBe(-300);
  expect(st.remaining).toBe(9700);
  expect(st.spentSince).toBe(0);                         // مفيش استهلاك: الحرق صفر
});

test('العداد الصادق: سداد بالدولار مش بيلمس عداد الجنيه، والأمانة بالجنيه محجوزة', function () {
  const sb = cashSandbox();
  sb.runway.set(DateUtils.today(-2), DateUtils.today(+25), 0);
  cashTx(sb, 'income', 5000, -2);
  cashTx(sb, 'repay_out', 28.66, -1, { currency: 'USD' });
  cashTx(sb, 'hold_in', 1000, -1);
  const st = sb.fin.runwayStatus();
  expect(st.debtNet).toBe(0);
  expect(st.reserved).toBe(1000);
  expect(st.remaining).toBe(4000);
});

test('/runway: تقرير فيه سطر الديون قبل الباقي، فيقدر يطابق الأرقام بعينه', function () {
  const sb = cashSandbox();
  sb.runway.set(DateUtils.today(-2), DateUtils.today(+25), 0);
  cashTx(sb, 'income', 25500, -2);
  cashTx(sb, 'expense', 3690, -1);
  cashTx(sb, 'repay_out', 12050, -1);
  const deps = AppContext.dispatcher().deps;
  deps.finance = sb.fin; deps.runway = sb.runway; deps.txRepo = sb.txRepo;
  __mockFetchLog.calls = [];
  try {
    AppContext.commands().run('runway', deps, { chat: { id: 'test' }, message_id: 31400 }, '');
  } finally {
    deps.finance = AppContext.finance(); deps.runway = AppContext.runwayRepo(); deps.txRepo = AppContext.txRepo();
  }
  const out = lastSent();
  expect(out.indexOf('الديون في الفترة')).not.toBe(-1);
  expect(out.indexOf('−12,050')).not.toBe(-1);
  expect(out.indexOf('الباقي: 9,760')).not.toBe(-1);
  expect(out.indexOf('القبض في الفترة: 25,500')).not.toBe(-1);
  expect(out.indexOf('الصرف: 3,690')).not.toBe(-1);
  // ترتيب الأسطر: الديون قبل الباقي
  expect(out.indexOf('الديون في الفترة') < out.indexOf('الباقي: 9,760')).toBe(true);
});

test('بدون سطر العداد: الحفظ والتعديل والإلغاء و/undo والـ /cycle من غير «✈️ باقي»', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const before = repo.getAll().length;
  AppContext.runwayRepo().set(DateUtils.today(-2), DateUtils.today(+25), 0);
  __mockFetchLog.calls = [];
  d.handleText({ chat: { id: d.deps.chatId }, message_id: 31401, text: 'اكل ٩٦٥١ج' });
  expect(lastSent().indexOf('✈️ باقي')).toBe(-1);
  expect(lastSent().indexOf('اتسجلت')).not.toBe(-1);

  d.handleEditReply({ chat: { id: 'test' }, message_id: 31402,
    reply_to_message: { message_id: 31401 }, text: '٩٦٥٢ج اكل' });
  expect(lastSent().indexOf('✈️ باقي')).toBe(-1);

  d.handleEditReply({ chat: { id: 'test' }, message_id: 31403,
    reply_to_message: { message_id: 31401 }, text: 'امسح' });
  expect(lastSent().indexOf('✈️ باقي')).toBe(-1);
  expect(repo.getAll().length).toBe(before);

  AppContext.commands().run('cycle', d.deps, { chat: { id: 'test' }, message_id: 31404 }, '');
  const cyc = lastSent();
  expect(cyc.indexOf('✈️ باقي')).toBe(-1);
  expect(cyc.indexOf('الباقي')).not.toBe(-1);            // الرقم موجود في سطر الصحة
  expect(cyc.indexOf('صحة الدورة')).not.toBe(-1);
  AppContext.runwayRepo().closeAll();
});

test('نسبة التوفير الصادقة: الدخل − الصرف − السداد (السلف مش توفير)', function () {
  const sb = cashSandbox();
  const fin = sb.fin;
  sb.runway.set(DateUtils.today(-2), DateUtils.today(+25), 0);
  cashTx(sb, 'income', 10000, -2);
  cashTx(sb, 'expense', 2000, -1);
  cashTx(sb, 'repay_out', 3000, -1);
  cashTx(sb, 'loan_in', 5000, -1);
  const out = fin.report('اختبار', function () { return true; });
  const m = out.match(/(\d+)%/);
  expect(m).not.toBeNull();
  expect(Number(m[1])).toBe(50);                          // (10000 − 2000 − 3000) / 10000
});

test('الداشبورد: بلوك الدورة فيه صافي الديون والمحجوز، والباقي = الدخل + الديون − الصرف − المحجوز', function () {
  AppContext.runwayRepo().set(DateUtils.today(-2), DateUtils.today(+25), 0);
  try {
    AppContext.dashboard().build();
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEETS.DASHBOARD);
    const col = sh.getRange(1, 11, 60, 1).getValues();
    let row = -1;
    for (let i = 0; i < col.length; i++)
      if (String(col[i][0]).indexOf('Current Cycle') !== -1) { row = i + 1; break; }
    expect(row).toBeGreaterThanOrEqual(1);
    const head = sh.getRange(row + 1, 11, 1, 12).getValues()[0].map(String);
    expect(head.indexOf('Debt Net')).not.toBe(-1);
    expect(head.indexOf('Reserved')).not.toBe(-1);
    expect(head.indexOf('From Loan')).not.toBe(-1);
    const f = sh.getRange(row + 2, 11, 1, 12).getValues()[0].map(String);
    const r = row + 2;
    expect(f[7]).toBe('=M' + r + '+O' + r + '-N' + r + '-P' + r);          // Left
    expect(f[4].indexOf('"loan_in"')).toBe(-1);                             // السلف الداخلة بره العداد
    expect(f[4].indexOf('"repay_out"')).not.toBe(-1);
    expect(f[4].indexOf('"repay_in"')).not.toBe(-1);
    expect(f[5].indexOf('"hold_in"')).not.toBe(-1);
    expect(f[6].indexOf('"loan"')).not.toBe(-1);                            // From Loan (معلوماتي)
  } finally {
    AppContext.runwayRepo().closeAll();
  }
});

test('syncMenu v53.3: ترتيب المنيو اتغير → بيتسجل من جديد بصمت، والمنيو القصير بيعلن', function () {
  const names = CONFIG.COMMAND_MENU.map(function (c) { return c.command; });
  let remote = names.slice(), sets = 0, sent = [];
  const tg = {
    api: function (method, body) {
      if (method === 'getMyCommands') return { ok: true, result: remote.map(function (c) { return { command: c }; }) };
      if (method === 'setMyCommands') { sets++; remote = body.commands.map(function (c) { return c.command; }); return { ok: true }; }
      return { ok: true };
    },
    send: function (chat, text) { sent.push(text); }
  };
  const vn = new VersionNotifier(PropertiesService.getScriptProperties(), tg, 'test');
  vn.syncMenu();
  expect(sets).toBe(0);                                  // نفس الترتيب ونفس العدد → مفيش حاجة
  remote = remote.slice(1).concat(remote.slice(0, 1));   // الترتيب اتغير (BotFather مثلاً)
  vn.syncMenu();
  expect(sets).toBe(1);                                  // رجّع ترتيب الكونفج
  expect(sent.length).toBe(0);                           // بصمت: العدد كامل
  expect(remote.join(',')).toBe(names.join(','));
  remote = remote.slice(0, 5);                           // منيو قصير → إصلاح + إعلان
  vn.syncMenu();
  expect(sets).toBe(2);
  expect(sent.length).toBe(1);
  expect(sent[0].indexOf(names.length + ' أمر')).not.toBe(-1);
  expect(remote.join(',')).toBe(names.join(','));        // رجع كامل ومرتب
});

test('v53.4: «الصافي» في التقارير بنفس معادلة العداد (متطابق مع /runway)', function () {
  const sb = cashSandbox();
  sb.runway.set(DateUtils.today(-2), DateUtils.today(+25), 0);
  cashTx(sb, 'income', 25500, -2);
  cashTx(sb, 'expense', 3690, -1);
  cashTx(sb, 'repay_out', 12050, -1);
  cashTx(sb, 'loan_in', 2000, -1);        // استلاف: يدخل الكاش مش الدخل
  const out = sb.fin.report('دورة', function () { return true; });
  const st = sb.fin.runwayStatus();
  const netLine = out.split('\n').filter(function (l) { return l.indexOf('صافي') !== -1; })[0];
  expect(netLine.indexOf('+' + TextUtils.fmt(st.remaining))).not.toBe(-1);   // نفس رقم العداد بالظبط
  expect(netLine.indexOf('+9,760')).not.toBe(-1);         // 25500 − 3690 − 12050 · الاستلاف بره الصافي
  expect(out.indexOf('+11,760')).toBe(-1);                // الاستلاف مش دخل ولا صافي
  expect(out.indexOf('استلفت: 2,000')).not.toBe(-1);     // بس ظاهر في قسم الديون
  expect(out.indexOf('الدخل (مرتب + إضافي): 25,500')).not.toBe(-1);   // الاستلاف مش دخل
  expect(out.indexOf('+21,810')).toBe(-1);                // الصيغة القديمة ماتت
  expect(out.indexOf('الدخل (مرتب + إضافي): 25,500')).not.toBe(-1);   // الاستلاف مش دخل
});

test('v53.4: المنيو · التسعة المشيلين مش موجودين والديون أول واحد', function () {
  const names = CONFIG.COMMAND_MENU.map(function (c) { return c.command; });
  expect(names.length).toBe(56);   // v54: +statement +report +features · v60: +budget · v61: +close · v62: +whatif +zakat · v63: +preauth +capture +release · v64: +audit · v66: +install +uninstall · v67: +card +cardpay +cashback +invest +sell +value +archive · v69: +system
  expect(names[0]).toBe('debts');
  expect(names.indexOf('budget')).not.toBe(-1);   // 🧮 v60: back on the menu with the hybrid engine
  ['week','top','category','import','debug','lang','getprompt','setprompt']
    .forEach(function (c) { expect(names.indexOf(c)).toBe(-1); });
  // الأوامر المشيلية لسه شغالة لو حد كتبها (الهاندلر موجود)
  const map = AppContext.commands().map;
  ['week','budget','top','category','import','debug','lang','getprompt','setprompt']
    .forEach(function (c) { expect(typeof map[c]).toBe('function'); });
});
