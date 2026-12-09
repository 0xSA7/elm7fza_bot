// ═══ v67: اختبارات الكريديت والكاش باك (/card /cardpay /cashback) ═══
// الشري بالكريديت بيجزّ من المتاح (جيب الحجوزات) من غير ما يتحسب صرف،
// وسداد الفاتورة بيفك الحجز وبيحوّل كل عملية لمصروف حقيقي في تصنيفها
// (نفس منطق القبط)، الأقدم الأول، والكاش باك فلوس راجعة عمرها ما دخل.
// التغطية: التوصيل، العداد، الطابور، التسديد كله وجزئي، اللوحة،
// الفلل مقفول، الزكاة، الملخص الليلي، والتعديل بالريبلاي.

let __cdSeq = 0;
function cdSandbox() {
  __cdSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'Card SB' + __cdSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'Card SB' + __cdSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'Card SB' + __cdSeq + ' BUD';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway);
  return { txRepo: txRepo, runway: runway, fin: fin };
}
function cdDeps(sb) {
  const sent = [];
  return {
    sent: sent,
    telegram: { send: function (chat, text, extra) { sent.push(String(text)); } },
    lang: AppContext.lang(), finance: sb.fin, props: AppContext.props(),
    txRepo: sb.txRepo, log: AppContext.logRepo(),
    backup: { markDirty: function () {} }
  };
}
function cdRunway(sb) {
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 8000);
}
let __cdMid = 2000;
function cdNext() { __cdMid++; return { chat: { id: 1 }, message_id: __cdMid }; }
const cdMsg = { chat: { id: 1 }, message_id: 990 };

test('v67: التوصيل · الأنواع والأوامر والمنيو والفيتشر', function () {
  expect(CONFIG.KINDS.card && CONFIG.KINDS.card_out && CONFIG.KINDS.cashback).toBeTruthy();
  expect(CONFIG.KINDS.card.cash).toBe(0);                    // جيب الحجوزات مش صرف
  expect(CONFIG.KINDS.cashback.cash).toBe(1);               // فلوس راجعة
  expect(CONFIG.CARD_KINDS).toEqual(['card', 'card_out']);
  const map = AppContext.commands().map;
  expect(typeof map.card).toBe('function');
  expect(typeof map.cardpay).toBe('function');
  expect(typeof map.cashback).toBe('function');
  expect(typeof cardCommand).toBe('function');
  expect(typeof cardpayCommand).toBe('function');
  expect(typeof cashbackCommand).toBe('function');
  const menu = CONFIG.COMMAND_MENU.map(function (c) { return c.command; });
  expect(menu.indexOf('card')).not.toBe(-1);
  expect(menu.indexOf('cardpay')).not.toBe(-1);
  expect(menu.indexOf('cashback')).not.toBe(-1);
  // الفيتشر بقى حقيقي على /features
  expect(FeatureFlags.isEnabled('credit_card')).toBe(true);
  expect(CONFIG.FEATURES.OPTIONAL.credit_card.soon === undefined).toBe(true);
  // والتعديل بالريبلاي شغال على /card (مش على التسديد)
  expect(TX_EDIT_CMDS.indexOf('card')).not.toBe(-1);
  expect(TX_EDIT_CMDS.indexOf('cardpay')).toBe(-1);
  // السلاسل موجودة بلغتين
  expect(I18n.t('cardUsage', 'ar').length > 10).toBe(true);
  expect(I18n.t('kCard', 'en').length > 3).toBe(true);
});

test('v67: العداد · الشراء بالكارت بينزل من المتاح من غير ما يتحسب صرف', function () {
  const sb = cdSandbox();
  cdRunway(sb);
  const base = sb.fin.runwayStatus();
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-2), amount: 3500, kind: 'card', category: 'موبايل', messageId: 1 }));
  const st = sb.fin.runwayStatus();
  expect(st.remaining).toBe(base.remaining - 3500);            // محجوز
  expect(st.spentSince).toBe(0);                              // لسه مفيش صرف
  expect(st.reserved).toBe(3500);                             // في جيب الحجوزات
  expect(st.cardNet).toBe(3500);
  // الخصم ده ظاهر في العداد: available ناقص، burn زي ما هو
  expect(st.burn).toBe(base.burn);
});

test('v67: العداد · التسديد بيفك الحجز وبيحسب الصرف مرة واحدة', function () {
  const sb = cdSandbox();
  cdRunway(sb);
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-2), amount: 3500, kind: 'card', category: 'موبايل', messageId: 1 }));
  const before = sb.fin.runwayStatus();
  // الفاتورة نزلت: فك الحجز + المصروف الحقيقي
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 3500, kind: 'card_out', category: 'موبايل', messageId: 2 }));
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 3500, kind: 'expense', category: 'Personal', note: 'موبايل', source: 'card:موبايل', messageId: 2 }));
  const st = sb.fin.runwayStatus();
  expect(st.remaining).toBe(before.remaining);                // المتاح زي ما هو: الحجز بقى صرف
  expect(st.spentSince).toBe(3500);                           // الصرف بقى حقيقي
  expect(st.reserved).toBe(0);
  expect(st.cardNet).toBe(0);
});

test('v67: الطابور · الفضة بتقفل أقدم عملية بنفس الغرض والعملة', function () {
  const rows = [
    new Transaction({ date: DateUtils.today(-3), kind: 'card', category: 'موبايل', amount: 1000, messageId: 1 }),
    new Transaction({ date: DateUtils.today(-1), kind: 'card', category: 'شاشة', amount: 2000, messageId: 2 }),
    new Transaction({ date: DateUtils.today(), kind: 'card_out', category: 'موبايل', amount: 1000, messageId: 3 }),
    new Transaction({ date: DateUtils.today(), kind: 'card', category: 'موبايل', amount: 3500, messageId: 4 })
  ];
  const open = cardOpenRows(rows);
  expect(open.length).toBe(2);
  expect(open[0].category).toBe('شاشة');
  expect(open[0].amount).toBe(2000);
  expect(open[1].amount).toBe(3500);
  // عملة تانية سيل منفصلة
  const fx = cardOpenRows([
    new Transaction({ date: DateUtils.today(), kind: 'card', category: 'موبايل', amount: 100, currency: 'USD', messageId: 5 }),
    new Transaction({ date: DateUtils.today(), kind: 'card', category: 'موبايل', amount: 1000, messageId: 6 })
  ]);
  expect(fx.length).toBe(2);                                  // مش بتاكل بعض
});

test('v67: التسديد · /cardpay من غير مبلغ بتقفل الفاتورة كلها', function () {
  const sb = cdSandbox();
  const d = cdDeps(sb);
  cdRunway(sb);
  cardCommand(d, cdMsg, 'موبايل 3500');
  cardCommand(d, cdMsg2(), 'شاشة 2000');
  const before = sb.fin.runwayStatus();
  cardpayCommand(d, cdNext(), '');
  const out = d.sent[d.sent.length - 1];
  expect(out.indexOf('الفاتورة اتقفلت') !== -1).toBe(true);
  expect(out.indexOf('2') !== -1).toBe(true);                  // عمليتين
  expect(out.indexOf('5,500') !== -1).toBe(true);              // المحصلة
  const st = sb.fin.runwayStatus();
  expect(st.reserved).toBe(0);                                // الحجز اتفك
  expect(st.spentSince).toBe(5500);                           // والصرف حقيقي دلوقتي
  expect(st.remaining).toBe(before.remaining);                // المحسوب مرة واحدة
  expect(sb.fin.cardBook().open.length).toBe(0);
  // المصاريف في تصنيفاتها الصح (موبايل → Personal من القاموس)
  const expenses = sb.txRepo.getAll().filter(function (t) { return t.kind === 'expense'; });
  expect(expenses.length).toBe(2);
  expect(expenses.some(function (t) { return t.source === 'card:موبايل' && t.category === 'Personal'; })).toBe(true);
});
function cdMsg2() { return { chat: { id: 1 }, message_id: 991 }; }

test('v67: التسديد الجزئي · الأقدم الأول والعملية بيتسدد كاملة', function () {
  const sb = cdSandbox();
  const d = cdDeps(sb);
  cdRunway(sb);
  cardCommand(d, cdMsg, 'موبايل 1000');
  cardCommand(d, cdMsg2(), 'شاشة 2000');
  cardCommand(d, cdMsg3(), 'لابتوب 3500');
  cardpayCommand(d, cdNext(), '3000');
  const out = d.sent[d.sent.length - 1];
  expect(out.indexOf('اتسدد 3,000') !== -1).toBe(true);        // 1000 + 2000
  expect(out.indexOf('3,500') !== -1).toBe(true);              // الباقي لسه محجوز
  const book = sb.fin.cardBook();
  expect(book.open.length).toBe(1);
  expect(book.open[0].amount).toBe(3500);
  expect(book.openEgp).toBe(3500);
  // مبلغ أقل من أقدم عملية: رفض واضح من غير كتابة
  cardpayCommand(d, cdNext(), '500');
  const refuse = d.sent[d.sent.length - 1];
  expect(refuse.indexOf('أقل من أقدم عملية') !== -1).toBe(true);
  expect(sb.fin.cardBook().open.length).toBe(1);              // ولا حاجة اتلمست
});
function cdMsg3() { return { chat: { id: 1 }, message_id: 992 }; }

test('v67: الدفع الزيادة · تحذير بفرق واضح', function () {
  const sb = cdSandbox();
  const d = cdDeps(sb);
  cardCommand(d, cdMsg, 'موبايل 1000');
  cardpayCommand(d, cdNext(), '1500');
  const out = d.sent[d.sent.length - 1];
  expect(out.indexOf('500') !== -1).toBe(true);                // الفرق
  expect(sb.fin.cardBook().open.length).toBe(0);
});

test('v67: الكاش باك · فلوس راجعة على المتاح من غير دخل', function () {
  const sb = cdSandbox();
  const d = cdDeps(sb);
  cdRunway(sb);
  const before = sb.fin.runwayStatus();
  cashbackCommand(d, cdMsg, '250 من البنك');
  const tx = sb.txRepo.getAll()[0];
  expect(tx.kind).toBe('cashback');
  expect(tx.amount).toBe(250);
  expect(tx.note).toBe('من البنك');
  const st = sb.fin.runwayStatus();
  expect(st.remaining).toBe(before.remaining + 250);           // رجع على المتاح
  expect(st.inSince).toBe(0);                                  // عمره ما دخل
  expect(st.cashbackNet).toBe(250);
  // لوحة الزكاة: الكاش باك جوه الفلوس الحية (مش دخل ولا مستحق)
  const z = sb.fin.zakatPosition();
  expect(z.cash).toBe(st.remaining + 0 + 0);                   // نفس المبلغ
});

test('v67: اللوحة · الفاتورة المفتوحة والكاش باك والملخص الليلي', function () {
  const sb = cdSandbox();
  const d = cdDeps(sb);
  cdRunway(sb);
  expect(sb.fin.cardReport().indexOf('مفيش عمليات كارت مفتوحة') !== -1).toBe(true);
  expect(sb.fin.cardDigestLine()).toBe('');                   // فاضي = مفيش سطر
  cardCommand(d, cdMsg, 'موبايل 3500');
  cashbackCommand(d, cdMsg2(), '120');
  const board = sb.fin.cardReport();
  expect(board.indexOf('موبايل') !== -1).toBe(true);
  expect(board.indexOf('3,500') !== -1).toBe(true);
  expect(board.indexOf('120') !== -1).toBe(true);             // كاش باك الدورة
  const digest = sb.fin.cardDigestLine();
  expect(digest.indexOf('3,500') !== -1).toBe(true);
  expect(digest.indexOf('/cardpay') !== -1).toBe(true);
});

test('v67: الفيتشر مقفول · الرفض المهذب من غير أي كتابة', function () {
  const sb = cdSandbox();
  const d = cdDeps(sb);
  FeatureFlags.set('credit_card', false);
  cardCommand(d, cdMsg, 'موبايل 3500');
  cardpayCommand(d, cdMsg, '');
  cashbackCommand(d, cdMsg, '250');
  // والبوت متصلهاش من باب التعديل بالريبلاي (الفلل لسه مقفول هنا)
  const built = buildTxCommand(d, cdMsg, 'موبايل 3500', 'card');
  expect(built && built.error).toBeTruthy();
  FeatureFlags.set('credit_card', true);
  expect(d.sent.length).toBe(3);
  d.sent.forEach(function (out) { expect(out.indexOf('/features') !== -1).toBe(true); });
  expect(sb.txRepo.getAllRaw().length).toBe(0);
});

test('v67: الزكاة · الفاتورة المفتوحة بتظهر كمستحقات بدون خصم مرتين', function () {
  const sb = cdSandbox();
  cdRunway(sb);
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-3), amount: 3500, kind: 'card', category: 'موبايل', messageId: 1 }));
  const z = sb.fin.zakatPosition();
  expect(z.cardDue).toBe(3500);                                // سطر الشفافية
  // الفلوس النقدية للزكاة = remaining + earmarks + preauths (المحجوز الكارتي شايل الديون)
  const st = sb.fin.runwayStatus();
  expect(z.cash).toBe(st.remaining);
  // بعد التسديد: مفيش مستحقات
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 3500, kind: 'card_out', category: 'موبايل', messageId: 2 }));
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 3500, kind: 'expense', category: 'Personal', source: 'card:موبايل', messageId: 2 }));
  expect(sb.fin.zakatPosition().cardDue).toBe(0);
});

test('v67: التعديل بالريبلاي · /card على عملية قديمة بيستبدلها', function () {
  const sb = cdSandbox();
  const d = cdDeps(sb);
  cdRunway(sb);
  cardCommand(d, cdMsg, 'موبايل 3500');
  // ريبلاي على نفس المجموعة بأمر تاني: buildTxCommand بيستبدل
  const built = buildTxCommand(d, cdMsg, 'موبايل 2000', 'card');
  expect(built.transactions.length).toBe(1);
  expect(built.transactions[0].amount).toBe(2000);
  expect(built.transactions[0].kind).toBe('card');
});

test('v67: القواعد النقية · settleCardRows خالصة ومترتبة', function () {
  const rows = [
    new Transaction({ date: DateUtils.today(-3), kind: 'card', category: 'موبايل', amount: 1000, messageId: 1 }),
    new Transaction({ date: DateUtils.today(-1), kind: 'card', category: 'شاشة', amount: 2000, messageId: 2 }),
    new Transaction({ date: DateUtils.today(), kind: 'card', category: 'لابتوب', amount: 3500, messageId: 3 })
  ];
  const all = settleCardRows(rows, null);
  expect(all.settle.length).toBe(3);
  expect(all.paid).toBe(6500);
  expect(all.left.length).toBe(0);
  expect(all.over).toBe(null);
  const part = settleCardRows(rows, 3000);
  expect(part.settle.map(function (t) { return t.amount; })).toEqual([1000, 2000]);
  expect(part.left.map(function (t) { return t.amount; })).toEqual([3500]);
  const over = settleCardRows(rows, 9000);
  expect(over.over).toBe(2500);
  const tiny = settleCardRows(rows, 500);
  expect(tiny.settle.length).toBe(0);
  expect(tiny.left.length).toBe(3);
});

test('v67: مرايا المحاكاة · rowsCashDelta نفس العداد بالظبط', function () {
  const fin = AppContext.finance();
  const rows = [
    new Transaction({ date: DateUtils.today(), kind: 'card', category: 'موبايل', amount: 3500 }),
    new Transaction({ date: DateUtils.today(), kind: 'cashback', category: 'Cashback', amount: 250 })
  ];
  expect(fin.rowsCashDelta(rows).delta).toBe(-3250);
  const released = fin.rowsCashDelta([
    new Transaction({ date: DateUtils.today(), kind: 'card_out', category: 'موبايل', amount: 3500 })
  ]);
  expect(released.delta).toBe(3500);
});
