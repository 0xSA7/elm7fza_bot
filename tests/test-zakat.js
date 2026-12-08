// ═══ v62: اختبارات حاسبة الزكاة (/zakat) ═══
// الوعاء = النقدية (العداد الصادق والمخصصات راجعة جوه) + الدهب + أصول تانية
// + اللي ليك − اللي عليك · النصاب 85 جرام × سعر الجرام · الواجب 2.5% لو الوعاء وصله.

let __zkSeq = 0;
function zkFakeProps() {
  const store = {};
  return {
    getProperty: function (k) { return (k in store) ? store[k] : null; },
    setProperty: function (k, v) { store[k] = String(v); },
    deleteProperty: function (k) { delete store[k]; }
  };
}
function zkSandbox() {
  __zkSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'Zakat SB' + __zkSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'Zakat SB' + __zkSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'Zakat SB' + __zkSeq + ' BUD';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway);
  return { txRepo: txRepo, runway: runway, fin: fin, props: zkFakeProps() };
}
function zkDeps(sb) {
  const sent = [];
  return {
    sent: sent, propsStore: sb.props,
    telegram: { send: function (chat, text, extra) { sent.push(String(text)); } },
    lang: AppContext.lang(), finance: sb.fin, props: sb.props,
    log: AppContext.logRepo()
  };
}
function zkAdd(sb, o) {
  sb.txRepo.add(new Transaction(Object.assign({ date: DateUtils.today() }, o)));
}
// دورة صاحب الشيت: باقي 9,760 + مخصص موبايل 1,000 (فلوسه هو) + أمانة 500 (مش فلوسه)
function zkOwnerCycle(sb) {
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 25500);
  zkAdd(sb, { amount: 25500, kind: 'income', category: 'Salary', messageId: 63001 });
  zkAdd(sb, { amount: 3690, kind: 'expense', category: 'Food', messageId: 63002 });
  zkAdd(sb, { amount: 12050, kind: 'repay_out', category: 'Vendor', messageId: 63003 });
  zkAdd(sb, { amount: 1000, kind: 'earmark', category: 'موبايل', messageId: 63004 });
  zkAdd(sb, { amount: 500, kind: 'hold_in', category: 'Friend', messageId: 63005 });
}
const zkMsg = { chat: { id: 1 }, message_id: 900 };

test('v62: مركز الزكاة من الشيت · المخصصات بترجع جوه والأمانات لأ', function () {
  const sb = zkSandbox();
  zkOwnerCycle(sb);
  const pos = sb.fin.zakatPosition();
  // الباقي = 25,500 − 3,690 − 12,050 − 1,500 (مخصص + أمانة محجوزين) = 8,260
  // النقدية للزكاة = 8,260 + 1,000 (المخصص فلوس صاحبه) = 9,260 · الأمانة مش داخلة
  expect(pos.earmarked).toBe(1000);
  expect(pos.cash).toBe(9260);
  expect(pos.hasCycle).toBe(true);
});

test('v62: السلف والديون · اللي ليك بيزيد واللي عليك بيخصم', function () {
  const sb = zkSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 8000);
  zkAdd(sb, { amount: 8000, kind: 'income', category: 'Salary', messageId: 63010 });
  // سلفة لصاحب 2,000 (ليك) ودين 3,000 (عليك)
  zkAdd(sb, { amount: 2000, kind: 'loan_out', category: 'Friend', messageId: 63011 });
  zkAdd(sb, { amount: 3000, kind: 'loan_in', category: 'Vendor', messageId: 63012 });
  const pos = sb.fin.zakatPosition();
  // الباقي = 8,000 − 2,000 (السلفة نزلت من العداد) = 6,000 · ليك 2,000 · عليك 3,000
  expect(pos.cash).toBe(6000);
  expect(pos.dueEgp).toBe(2000);
  expect(pos.owedEgp).toBe(3000);
});

test('v62: المعادلة كاملة · 7,260 كاش + 50 جرام × 4200 + 5,000 أصول + 2,000 ليك = 224,260', function () {
  const sb = zkSandbox();
  zkOwnerCycle(sb);
  zkAdd(sb, { amount: 2000, kind: 'loan_out', category: 'Friend', messageId: 63013 });
  const d = zkDeps(sb);
  zakatCommand(d, zkMsg, 'سعر 4200');
  zakatCommand(d, zkMsg, 'دهب 50');
  zakatCommand(d, zkMsg, 'أصول 5000');
  zakatCommand(d, zkMsg, '');
  const rep = d.sent[d.sent.length - 1];
  // الكاش = الباقي 6,260 (السلفة نزلت من العداد) + المخصص 1,000 = 7,260 · ليك 2,000
  // الوعاء = 7,260 + 210,000 + 5,000 + 2,000 − 0 = 224,260
  expect(rep.indexOf('224,260') !== -1).toBe(true);
  // النصاب = 85 × 4,200 = 357,000 · تحت النصاب بـ 132,740
  expect(rep.indexOf('357,000') !== -1).toBe(true);
  expect(rep.indexOf('132,740') !== -1).toBe(true);
  expect(rep.indexOf('مفيش زكاة') !== -1).toBe(true);
});

test('v62: فوق النصاب · الزكاة 2.5% بالظبط', function () {
  const sb = zkSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 8000);
  zkAdd(sb, { amount: 8000, kind: 'income', category: 'Salary', messageId: 63020 });
  const d = zkDeps(sb);
  zakatCommand(d, zkMsg, 'price 5000');
  zakatCommand(d, zkMsg, 'gold 20');        // 100,000 دهب + 8,000 كاش = 108,000 > النصاب 425,000؟ لأ
  zakatCommand(d, zkMsg, 'gold 90');        // 450,000 + 8,000 = 458,000 > 425,000 ✓
  zakatCommand(d, zkMsg, '');
  const rep = d.sent[d.sent.length - 1];
  expect(rep.indexOf('458,000') !== -1).toBe(true);
  expect(rep.indexOf('11,450') !== -1).toBe(true);       // 2.5% من 458,000
  expect(rep.indexOf('الواجبة') !== -1).toBe(true);
});

test('v62: الكاش اليدوي بيتجاهل حساب الشيت · وreset بيفضّي كل حاجة', function () {
  const sb = zkSandbox();
  zkOwnerCycle(sb);
  const d = zkDeps(sb);
  zakatCommand(d, zkMsg, 'سعر 4200');
  zakatCommand(d, zkMsg, 'كاش 8000');
  zakatCommand(d, zkMsg, '');
  let rep = d.sent[d.sent.length - 1];
  expect(rep.indexOf('(يدوي)') !== -1).toBe(true);
  // 8,000 + صفر دهب + صفر أصول = 8,000 · تحت النصاب 357,000
  expect(rep.indexOf('8,000') !== -1).toBe(true);
  expect(sb.props.getProperty('ZAKAT_CASH')).toBe('8000');
  zakatCommand(d, zkMsg, 'reset');
  expect(sb.props.getProperty('ZAKAT_CASH')).toBe(null);
  expect(sb.props.getProperty('ZAKAT_PRICE')).toBe(null);
  // بعد التصفير: طلب السعر من الأول
  zakatCommand(d, zkMsg, '');
  rep = d.sent[d.sent.length - 1];
  expect(rep.indexOf('سعر') !== -1).toBe(true);
});

test('v62: من غير سعر · الطلب واضح، ومن غير دورة · النقدية صفر بس الحسبة بتشتغل', function () {
  const sb = zkSandbox();                    // مفيش دورة ولا أسعار
  const d = zkDeps(sb);
  zakatCommand(d, zkMsg, '');
  expect(d.sent[0].indexOf('سعر') !== -1).toBe(true);
  // سعر بس من غير دورة: كاش = 0 والوعاء = الدهب بس
  zakatCommand(d, zkMsg, 'price 4000');
  zakatCommand(d, zkMsg, 'gold 100');        // 400,000 · النصاب 340,000
  zakatCommand(d, zkMsg, '');
  const rep = d.sent[d.sent.length - 1];
  expect(rep.indexOf('400,000') !== -1).toBe(true);
  expect(rep.indexOf('10,000') !== -1).toBe(true);       // 2.5%
  expect(rep.indexOf('مفيش دورة') !== -1).toBe(true);    // مصدر النقدية مذكور
});

test('v62: الفورمات الغلط بترد بالاستخدام · والفيتشر مقفول بيرفض', function () {
  const sb = zkSandbox();
  zkOwnerCycle(sb);
  const d = zkDeps(sb);
  zakatCommand(d, zkMsg, 'سعر اربعة الاف');   // مش رقم
  expect(d.sent[d.sent.length - 1].indexOf('/zakat') !== -1).toBe(true);
  zakatCommand(d, zkMsg, 'hobba 100');        // مفتاح مش معروف
  expect(d.sent[d.sent.length - 1].indexOf('/zakat') !== -1).toBe(true);
  FeatureFlags.set('zakat', false);
  zakatCommand(d, zkMsg, 'سعر 4200');
  FeatureFlags.set('zakat', true);
  const last = d.sent[d.sent.length - 1];
  expect(last.indexOf('/features') !== -1).toBe(true);
  expect(sb.props.getProperty('ZAKAT_PRICE')).toBe(null);   // مفيش كتابة والفيتشر مقفول
});
