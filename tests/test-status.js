// ═══ v69: اختبارات كارت المركز واللوحة اللي بتتكلم ═══
// /status بقت كارت المركز: الدورة والمحجوز والديون والأمانات وفاتورة الكارت والاستثمارات
// والالتزامات · /system بقت تقرير النظام القديم · واللوحة: رد على كارت /debts بالعربي
// (سددت/جمعت/ملهوش حاجة/أمانة/امسح) = كتابة حقيقية أو سؤال واحد محدد · حادثة 12/12
// («عبدالرحمن ملهوش حاجة عندي» اتجاوبت «تمام» ومفيش حاجة اتسجلت) مستحيلة تتعاد.

let __stSeq = 0;
function stSandbox() {
  __stSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'Status SB' + __stSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'Status SB' + __stSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'Status SB' + __stSeq + ' BUD';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway);
  return { txRepo: txRepo, runway: runway, fin: fin, budgetRepo: budgetRepo };
}
function stDeps(sb) {
  const sent = [];
  let seq = 830000;
  return {
    sent: sent,
    telegram: { send: function (chat, text, extra) { sent.push({ id: ++seq, text: String(text) }); return seq; } },
    lang: AppContext.lang(), finance: sb.fin, props: AppContext.props(),
    txRepo: sb.txRepo, log: AppContext.logRepo(),
    backup: { markDirty: function () {}, stats: function () { return { files: 0, sizeKB: 0 }; } },
    brain: new IntentRouter(AppContext.lang(), sb.fin),
    ai: { processCorrection: function () { throw new Error('no AI in the board path'); },
         processText: function () { return { isTransaction: false, transactions: [], reply: 'العفو 🙌' }; } },
    runway: sb.runway, chatId: 'test', sheetUrl: 'https://sheet.test',
    notifier: { maybeNotify: function () {} }, deduper: { seen: function () { return false; }, mark: function () {} },
    buttons: new ButtonRouter()
  };
}
function stBoard(sb, d, rows) {
  rows.forEach(function (r) { sb.txRepo.add(r); });
  debtsBoardCommand(d, { chat: { id: 'test' }, message_id: 83090 });
  return d.sent[d.sent.length - 1].id;   // الكارت المسجل هدف رد
}
function stClear() {
  try { AppContext.props().deleteProperty('BOARD_LINKS'); } catch (e) {}
  try { AppContext.props().deleteProperty('AUDIT_LINKS'); } catch (e) {}
  __resetBoardLinksCache();
  __resetAuditLinksCache();
}

test('v69: كارت المركز · الدورة والمحجوز والديون في كارت واحد', function () {
  const sb = stSandbox();
  const today = DateUtils.today();
  sb.runway.set(today, DateUtils.today(20), 0);
  sb.txRepo.add(new Transaction({ date: today, kind: 'income', category: 'Salary', amount: 8000 }));
  sb.txRepo.add(new Transaction({ date: today, kind: 'expense', category: 'Food', amount: 1000 }));
  sb.txRepo.add(new Transaction({ date: today, kind: 'hold_in', category: 'حسن', amount: 500 }));
  sb.txRepo.add(new Transaction({ date: today, kind: 'loan_in', category: 'عبدالرحمن', amount: 400 }));
  sb.txRepo.add(new Transaction({ date: today, kind: 'loan_out', category: 'سالم', amount: 250 }));
  const card = sb.fin.positionReport();
  expect(card.indexOf('كارت المركز')).not.toBe(-1);
  expect(card.indexOf('6,250')).not.toBe(-1);          // 8000 - 1000 - 250 سلفة - 500 محجوز
  expect(card.indexOf('محجوز')).not.toBe(-1);
  expect(card.indexOf('500')).not.toBe(-1);            // تفصيل الأمانة
  expect(card.indexOf('اللي عليا')).not.toBe(-1);      // 400
  expect(card.indexOf('اللي ليا')).not.toBe(-1);       // 250
  expect(card.indexOf('/debts')).not.toBe(-1);          // التلميح
});

test('v69: كارت المركز · مفيش دورة = طلب المرتب مش صمت', function () {
  const sb = stSandbox();
  const card = sb.fin.positionReport();
  expect(card.indexOf('مفيش دورة')).not.toBe(-1);
  expect(card.indexOf('/salary')).not.toBe(-1);
});

test('v69: كارت المركز · فاتورة الكارت والاستثمارات والالتزامات لما يبقوا موجودين', function () {
  const sb = stSandbox();
  const today = DateUtils.today();
  sb.runway.set(today, DateUtils.today(20), 0);
  sb.txRepo.add(new Transaction({ date: today, kind: 'card', category: 'موبايل', amount: 3500 }));
  sb.txRepo.add(new Transaction({ date: today, kind: 'invest', category: 'ذهب', amount: 5000 }));
  const card = sb.fin.positionReport();
  expect(card.indexOf('فاتورة كارت مفتوحة')).not.toBe(-1);
  expect(card.indexOf('3,500')).not.toBe(-1);
  expect(card.indexOf('استثمارات')).not.toBe(-1);
});

test('v69: كارت المركز · كله صفر = مفيش أسطر فاضية، بس العنوان والطلب', function () {
  const sb = stSandbox();
  const card = sb.fin.positionReport();
  expect(card.indexOf('محجوز')).toBe(-1);
  expect(card.indexOf('استثمارات')).toBe(-1);
  expect(card.indexOf('اللي عليا')).toBe(-1);
});

test('v69: /system = تقرير النظام القديم · /status = الكارت لما العلم شغال', function () {
  const sb = stSandbox();
  const d = stDeps(sb);
  FeatureFlags.set('status_board', true);
  AppContext.commands().run('status', d, { chat: { id: 'test' }, message_id: 83100 }, '');
  expect(d.sent[0].text.indexOf('كارت المركز')).not.toBe(-1);
  AppContext.commands().run('system', d, { chat: { id: 'test' }, message_id: 83101 }, '');
  expect(d.sent[1].text.indexOf('System Status')).not.toBe(-1);
  expect(d.sent[1].text.indexOf('Version')).not.toBe(-1);
  FeatureFlags.set('status_board', false);
  AppContext.commands().run('status', d, { chat: { id: 'test' }, message_id: 83102 }, '');
  expect(d.sent[2].text.indexOf('System Status')).not.toBe(-1);   // العلم مقفول → القديم براحته
  FeatureFlags.set('status_board', true);
});

test('v69: اللوحة: «سددت عبدالرحمن ٢٠٠ج» بيكتب سداد حقيقي وب يقول الباقي', function () {
  stClear();
  const sb = stSandbox();
  const d = stDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  const boardMid = stBoard(sb, d, [
    new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500, messageId: 83001 })
  ]);
  disp.routeText({ chat: { id: 'test' }, message_id: 83110,
    reply_to_message: { message_id: boardMid }, text: 'سددت عبدالرحمن ٢٠٠ج' });
  const rows = sb.txRepo.findByMessageId(83110);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.kind).toBe('repay_out');
  expect(rows[0].tx.amount).toBe(200);
  expect(rows[0].tx.category).toBe('عبدالرحمن');
  expect(d.sent[d.sent.length - 1].text).toContain('300');      // الباقي
  const book = sb.fin.debtBook();
  expect(book.owed['عبدالرحمن'].EGP).toBe(300);
});

test('v69: اللوحة: «عبدالرحمن ملهوش حاجة عندي» بتقفل الحساب كله (حادثة 12/12)', function () {
  stClear();
  const sb = stSandbox();
  const d = stDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  const boardMid = stBoard(sb, d, [
    new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500, messageId: 83002 })
  ]);
  disp.routeText({ chat: { id: 'test' }, message_id: 83111,
    reply_to_message: { message_id: boardMid }, text: 'عبدالرحمن ملهوش حاجة عندي' });
  const rows = sb.txRepo.findByMessageId(83111);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.kind).toBe('repay_out');
  expect(rows[0].tx.amount).toBe(500);
  expect(d.sent[d.sent.length - 1].text).toContain('اتقفل الحساب');
  expect(sb.fin.debtBook().owed['عبدالرحمن'].EGP).toBe(0);
});

test('v69: اللوحة: «جمعت منه ٣٠٠» على اللي ليك', function () {
  stClear();
  const sb = stSandbox();
  const d = stDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  const boardMid = stBoard(sb, d, [
    new Transaction({ date: '2026-11-01', kind: 'loan_out', category: 'سالم', amount: 400, messageId: 83003 })
  ]);
  disp.routeText({ chat: { id: 'test' }, message_id: 83112,
    reply_to_message: { message_id: boardMid }, text: 'جمعت منه ٣٠٠' });
  const rows = sb.txRepo.findByMessageId(83112);
  expect(rows[0].tx.kind).toBe('repay_in');
  expect(rows[0].tx.amount).toBe(300);
  expect(sb.fin.debtBook().due['سالم'].EGP).toBe(100);
});

test('v69: اللوحة: «سابها عندي أمانة» = تحصيل + أمانة والعداد صادق', function () {
  stClear();
  const sb = stSandbox();
  const d = stDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  const today = DateUtils.today();
  sb.runway.set(today, DateUtils.today(20), 0);
  sb.txRepo.add(new Transaction({ date: today, kind: 'income', category: 'Salary', amount: 10000 }));
  const boardMid = stBoard(sb, d, [
    new Transaction({ date: today, kind: 'loan_out', category: 'سالم', amount: 500, messageId: 83004 })
  ]);
  const before = sb.fin.runwayStatus().remaining;   // بعد السلفة: 9,500 ناقص من الجيب
  disp.routeText({ chat: { id: 'test' }, message_id: 83113,
    reply_to_message: { message_id: boardMid }, text: 'سابها عندي أمانة' });
  const rows = sb.txRepo.findByMessageId(83113);
  expect(rows.length).toBe(2);   // repay_in + hold_in
  expect(sb.fin.debtBook().due['سالم'].EGP).toBe(0);
  const holds = sb.fin.holdsBook().holds['سالم'].EGP;
  expect(holds).toBe(500);
  // العداد: السلفة كانت نازلة → رجعت بالتحصيل → محجوزة بالأمانة = الصافي زي ما كان
  expect(sb.fin.runwayStatus().remaining).toBe(before);
});

test('v69: اللوحة: «امسح عبدالرحمن» بتلغي كل حركاته والفلوس بترجع', function () {
  stClear();
  const sb = stSandbox();
  const d = stDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  const boardMid = stBoard(sb, d, [
    new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500, messageId: 83005 }),
    new Transaction({ date: '2026-11-05', kind: 'loan_in', category: 'عبدالرحمن', amount: 300, messageId: 83006 })
  ]);
  const live = sb.txRepo.getAll().length;
  disp.routeText({ chat: { id: 'test' }, message_id: 83114,
    reply_to_message: { message_id: boardMid }, text: 'امسح عبدالرحمن كان غلط' });
  expect(sb.txRepo.getAll().length).toBe(live - 2);      // المجموعتين ماتوا
  expect(sb.txRepo.isVoided('83005')).toBe(true);
  expect(sb.txRepo.isVoided('83006')).toBe(true);
  expect(sb.fin.debtBook().owed['عبدالرحمن']).toBe(undefined);
  // تاني = مفيش حاجة جديدة
  const raw = sb.txRepo.getAllRaw().length;
  disp.routeText({ chat: { id: 'test' }, message_id: 83115,
    reply_to_message: { message_id: boardMid }, text: 'امسح عبدالرحمن' });
  expect(sb.txRepo.getAllRaw().length).toBe(raw);
  expect(d.sent[d.sent.length - 1].text).toContain('مفيش حركات دين حية');
});

test('v69: اللوحة: الاسم المجهول بيسأل بالأسماء، والمشتري بيسأل سداد ولا تحصيل', function () {
  stClear();
  const sb = stSandbox();
  const d = stDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  const boardMid = stBoard(sb, d, [
    new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500, messageId: 83007 }),
    new Transaction({ date: '2026-11-01', kind: 'loan_out', category: 'سالم', amount: 200, messageId: 83008 })
  ]);
  // اسم مش في الدفتر → السؤال بالقايمة، من غير أي كتابة
  disp.routeText({ chat: { id: 'test' }, message_id: 83116,
    reply_to_message: { message_id: boardMid }, text: 'سددت محمود ٥٠٠' });
  expect(sb.txRepo.findByMessageId(83116).length).toBe(0);
  expect(d.sent[d.sent.length - 1].text).toContain('محمود');
  expect(d.sent[d.sent.length - 1].text).toContain('عبدالرحمن');
  // شخص له وعليه → «سددت» مش كفاية؟ لأ: سددت على اللي عليا شغالة · المقصود here السؤال يظهر مع settled
  sb.txRepo.add(new Transaction({ date: '2026-11-01', kind: 'loan_out', category: 'عبدالرحمن', amount: 100, messageId: 83009 }));
  disp.routeText({ chat: { id: 'test' }, message_id: 83117,
    reply_to_message: { message_id: boardMid }, text: 'عبدالرحمن خلاص بيننا' });
  expect(sb.txRepo.findByMessageId(83117).length).toBe(0);
  expect(d.sent[d.sent.length - 1].text).toContain('تقصد سددت له ولا جمعت منه');
});

test('v69: اللوحة: مبلغ أكبر من الرصيد → سؤال محدد مش كتابة غلط', function () {
  stClear();
  const sb = stSandbox();
  const d = stDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  const boardMid = stBoard(sb, d, [
    new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500, messageId: 83010 })
  ]);
  disp.routeText({ chat: { id: 'test' }, message_id: 83118,
    reply_to_message: { message_id: boardMid }, text: 'سددت عبدالرحمن ٩٠٠' });
  expect(sb.txRepo.findByMessageId(83118).length).toBe(0);
  expect(d.sent[d.sent.length - 1].text).toContain('500');
  // العملة التانية: رصيد بالدولار ورقم بالجنيه → السؤال صريح
  const sb2 = stSandbox();
  const d2 = stDeps(sb2);
  const disp2 = new UpdateDispatcher(Object.assign({}, d2));
  const board2 = stBoard(sb2, d2, [
    new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'خالد', amount: 50, currency: 'USD', messageId: 83011 })
  ]);
  disp2.routeText({ chat: { id: 'test' }, message_id: 83119,
    reply_to_message: { message_id: board2 }, text: 'سددت خالد ٢٠٠' });
  expect(sb2.txRepo.findByMessageId(83119).length).toBe(0);
  expect(d2.sent[d2.sent.length - 1].text).toContain('USD');
});

test('v69: اللوحة: مفيش رصيد أصلاً = طمأنة، والوعد «لسه» عمره ما بيتسجل', function () {
  stClear();
  const sb = stSandbox();
  const d = stDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  const boardMid = stBoard(sb, d, [
    new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500, messageId: 83012 }),
    new Transaction({ date: '2026-11-02', kind: 'repay_out', category: 'عبدالرحمن', amount: 500, messageId: 83013 })
  ]);
  disp.routeText({ chat: { id: 'test' }, message_id: 83120,
    reply_to_message: { message_id: boardMid }, text: 'سددت عبدالرحمن ٥٠٠' });
  expect(sb.txRepo.findByMessageId(83120).length).toBe(0);
  expect(d.sent[d.sent.length - 1].text).toContain('مفيش بينكم أي رصيد');
  disp.routeText({ chat: { id: 'test' }, message_id: 83121,
    reply_to_message: { message_id: boardMid }, text: 'لسه ما سددتش له' });
  expect(sb.txRepo.findByMessageId(83121).length).toBe(0);
  expect(d.sent[d.sent.length - 1].text).toContain('مفتمتش');
});

test('v69: اللوحة: رد مكرر (إعادة من الطابور) عمره ما يكتب مرتين', function () {
  stClear();
  const sb = stSandbox();
  const d = stDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  const boardMid = stBoard(sb, d, [
    new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500, messageId: 83014 })
  ]);
  disp.routeText({ chat: { id: 'test' }, message_id: 83122,
    reply_to_message: { message_id: boardMid }, text: 'سددت عبدالرحمن ١٠٠' });
  const after = sb.txRepo.getAllRaw().length;
  disp.routeText({ chat: { id: 'test' }, message_id: 83122,
    reply_to_message: { message_id: boardMid }, text: 'سددت عبدالرحمن ١٠٠' });
  expect(sb.txRepo.getAllRaw().length).toBe(after);
  expect(sb.fin.debtBook().owed['عبدالرحمن'].EGP).toBe(400);
});

test('v69: اللوحة: كارت تأكيد الرد نفسه هدف رد (التصحيح على طول)', function () {
  stClear();
  const sb = stSandbox();
  const d = stDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  const boardMid = stBoard(sb, d, [
    new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500, messageId: 83015 })
  ]);
  disp.routeText({ chat: { id: 'test' }, message_id: 83123,
    reply_to_message: { message_id: boardMid }, text: 'سددت عبدالرحمن ٢٠٠' });
  const replyCard = d.sent[d.sent.length - 1].id;
  expect(resolveAuditLink(replyCard)).toBe('83123');
  // رد على كارت التأكيد بأمر تسجيل = استبدال المجموعة
  disp.dispatch({ chat: { id: 'test' }, message_id: 83124,
    reply_to_message: { message_id: replyCard }, text: '/repaid عبدالرحمن 350' }, 99924);
  const rows = sb.txRepo.findByMessageId(83123);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.amount).toBe(350);
});

test('v69: اللوحة: الرد على كارت مش مسجل = مسار طبيعي (مش لوحة)', function () {
  stClear();
  const sb = stSandbox();
  const d = stDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  stBoard(sb, d, [
    new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500, messageId: 83016 })
  ]);
  // رد على رسالة تانية عادية (مش كارت) ومش مجموعة → مسار النص العادي: كلام من غير رقم
  // بيرد للـ fallback المحلي (مش «مفهمتش قصدك من الرد ده» بتاعة اللوحة)
  disp.routeText({ chat: { id: 'test' }, message_id: 83125,
    reply_to_message: { message_id: 777000 }, text: 'شكراً على المتابعة' });
  expect(d.sent[d.sent.length - 1].text.indexOf('مفتمتش قصدك إيه من الرد ده')).toBe(-1);
});

test('v69: أعمدة اللوحة · العمر والرصيد لكل شخص ومفيش تسرّب أمانات', function () {
  const rows = [
    new Transaction({ date: '2026-10-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500, messageId: 1 }),
    new Transaction({ date: '2026-11-10', kind: 'repay_out', category: 'عبدالرحمن', amount: 200, messageId: 2 }),
    new Transaction({ date: '2026-12-05', kind: 'loan_in', category: 'عبدالرحمن', amount: 300, messageId: 3 }),
    new Transaction({ date: '2026-12-01', kind: 'hold_in', category: 'حسن', amount: 100, messageId: 4 })
  ];
  const open = boardOpenRows(rows);
  expect(open.owed['عبدالرحمن'].bal.EGP).toBe(600);
  expect(open.owed['عبدالرحمن'].since).toBe('2026-10-01');
  expect(open.owed['حسن']).toBe(undefined);
  expect(open.due['حسن']).toBe(undefined);
});
