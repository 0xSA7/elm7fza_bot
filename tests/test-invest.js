// ═══ v67: اختبارات الاستثمار (/invest /sell /value) ═══
// فلوس بقت أصل: بينزل من المتاح (مش من معدل الحرق)، البيع بيرجعه، والقيم السوقية
// في تاب تقييمات append-only بتتحسب في اللوحة بآخر قيمة لكل أصل.
// التغطية: التوصيل، العداد، الطية، اللوحة، التقييم، البيع والمقفول بربح،
// الفلل مقفول، والفهم.

let __ivSeq = 0;
function ivSandbox() {
  __ivSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'Invest SB' + __ivSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'Invest SB' + __ivSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'Invest SB' + __ivSeq + ' BUD';
  const valsRepo = new InvestmentValuesRepository();
  valsRepo.name = 'Invest SB' + __ivSeq + ' VALS';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway, null, valsRepo);
  return { txRepo: txRepo, runway: runway, fin: fin, vals: valsRepo };
}
function ivDeps(sb) {
  const sent = [];
  return {
    sent: sent,
    telegram: { send: function (chat, text, extra) { sent.push(String(text)); } },
    lang: AppContext.lang(), finance: sb.fin, props: AppContext.props(),
    txRepo: sb.txRepo, log: AppContext.logRepo(),
    investvalsRepo: sb.vals,
    backup: { markDirty: function () {} }
  };
}
const ivMsg = { chat: { id: 1 }, message_id: 995 };
let __ivMid = 3000;
function ivNext() { __ivMid++; return { chat: { id: 1 }, message_id: __ivMid }; }

test('v67: التوصيل · الأنواع والتاب والأوامر والفيتشر', function () {
  expect(CONFIG.KINDS.invest && CONFIG.KINDS.divest).toBeTruthy();
  expect(CONFIG.KINDS.invest.cash).toBe(-1);                 // خارج من الجيب
  expect(CONFIG.KINDS.divest.cash).toBe(1);                  // راجع للجيب
  expect(CONFIG.INVEST_KINDS).toEqual(['invest', 'divest']);
  expect(CONFIG.SHEETS.INVESTVALS).toBe('Investments');
  expect(CONFIG.INVESTVAL_HEADERS.length).toBe(5);
  expect(typeof InvestmentValuesRepository).toBe('function');
  expect(typeof AppContext.investmentValuesRepo().latest).toBe('function');
  const map = AppContext.commands().map;
  expect(typeof map.invest).toBe('function');
  expect(typeof map.sell).toBe('function');
  expect(typeof map.value).toBe('function');
  expect(typeof investCommand).toBe('function');
  expect(typeof sellCommand).toBe('function');
  expect(typeof valueCommand).toBe('function');
  const menu = CONFIG.COMMAND_MENU.map(function (c) { return c.command; });
  expect(menu.indexOf('invest')).not.toBe(-1);
  expect(menu.indexOf('sell')).not.toBe(-1);
  expect(menu.indexOf('value')).not.toBe(-1);
  expect(FeatureFlags.isEnabled('investments')).toBe(true);
  expect(CONFIG.FEATURES.OPTIONAL.investments.soon === undefined).toBe(true);
  expect(TX_EDIT_CMDS.indexOf('invest')).not.toBe(-1);
  expect(TX_EDIT_CMDS.indexOf('sell')).not.toBe(-1);
  expect(TX_EDIT_CMDS.indexOf('value')).toBe(-1);            // القيّمة مش حركة
});

test('v67: العداد · الاستثمار بينزل من المتاح من غير ما يتحسب صرف', function () {
  const sb = ivSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 10000);
  const base = sb.fin.runwayStatus();
  const d = ivDeps(sb);
  investCommand(d, ivNext(), 'دهب 5000');
  const st = sb.fin.runwayStatus();
  expect(st.remaining).toBe(base.remaining - 5000);
  expect(st.spentSince).toBe(0);                              // مش استهلاك
  expect(st.burn).toBe(base.burn);                            // معدل الحرق زي ما هو
  expect(st.investNet).toBe(-5000);
  // والبيع بيرجعه
  sellCommand(d, { chat: { id: 1 }, message_id: 996 }, 'دهب 2000');
  const st2 = sb.fin.runwayStatus();
  expect(st2.remaining).toBe(base.remaining - 3000);
  expect(st2.investNet).toBe(-3000);
});

test('v67: الفهم · اسم من كذا كلمة وأرقام عربية وفاصلة الآلاف', function () {
  let e = parseAssetEntry('دهب 5000');
  expect(e.name).toBe('دهب');
  expect(e.amount).toBe(5000);
  e = parseAssetEntry('مساحة ذهب 8000');                      // اسم من كلمتين
  expect(e.name).toBe('مساحة ذهب');
  e = parseAssetEntry('صندوق ١٥,٠٠٠');                        // أرقام عربية + فاصلة
  expect(e.amount).toBe(15000);
  e = parseAssetEntry('شهادة استثمار 20000');
  expect(e.name).toBe('شهادة استثمار');
  expect(parseAssetEntry('دهب')).toBe(null);                  // مفيش مبلغ
  expect(parseAssetEntry('5000')).toBe(null);                 // مفيش اسم
});

test('v67: الطية · التكلفة والبيع والقيمة من التقييمات', function () {
  const sb = ivSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 10000);
  const d = ivDeps(sb);
  investCommand(d, ivNext(), 'دهب 5000');
  investCommand(d, ivNext(), 'صندوق X 2000');
  sellCommand(d, ivNext(), 'دهب 3000');
  // قيمة سوقية للدهب
  valueCommand(d, ivNext(), 'دهب 4200');
  const book = sb.fin.investBook(sb.vals.latest());
  const gold = book.assets.filter(function (a) { return a.name === 'دهب'; })[0];
  expect(gold.invested).toBe(5000);
  expect(gold.cost).toBe(2000);                                // بعد بيع 3000
  expect(gold.value).toBe(4200);
  expect(book.costTotal).toBe(4000);
  expect(book.valueTotal).toBe(6200);                          // 4200 + 2000 (الصندوق بالتكلفة)
  // تاب التقييمات: حدث واحد، آخر قيمة هي الشغالة
  expect(sb.vals.events().length).toBe(1);
  valueCommand(d, ivNext(), 'دهب 4500');
  expect(sb.vals.events().length).toBe(2);                    // append-only: الحدثين موجودين
  expect(sb.vals.latest()['دهب'].value).toBe(4500);           // والأخير هو الشغال
});

test('v67: اللوحة · التكلفة والقيمة والربح والمقفول بنتيجته', function () {
  const sb = ivSandbox();
  const d = ivDeps(sb);
  expect(sb.fin.investReport().indexOf('مفيش استثمارات مسجلة') !== -1).toBe(true);
  investCommand(d, ivNext(), 'دهب 5000');
  investCommand(d, ivNext(), 'صندوق X 2000');
  let board = sb.fin.investReport();
  expect(board.indexOf('دهب') !== -1).toBe(true);
  expect(board.indexOf('5,000') !== -1).toBe(true);
  expect(board.indexOf('/value') !== -1).toBe(true);           // لسه من غير قيمة
  valueCommand(d, ivNext(), 'دهب 6500');
  board = sb.fin.investReport();
  expect(board.indexOf('1,500') !== -1).toBe(true);           // الربح 6500-5000
  expect(board.indexOf('30%') !== -1).toBe(true);              // النسبة
  // مقفول بربح: باع أكتر مما اشترى
  investCommand(d, ivNext(), 'شهادة 5000');
  sellCommand(d, ivNext(), 'شهادة 6000');
  board = sb.fin.investReport();
  expect(board.indexOf('مقفول') !== -1).toBe(true);
  expect(board.indexOf('1,000') !== -1).toBe(true);           // الربح المحقق
});

test('v67: القيمة · الرد فيه الربح على التكلفة لو الأصل معروف', function () {
  const sb = ivSandbox();
  const d = ivDeps(sb);
  investCommand(d, ivNext(), 'دهب 5000');
  valueCommand(d, ivNext(), 'دهب 6500');
  const out = d.sent[d.sent.length - 1];
  expect(out.indexOf('قيمة') !== -1).toBe(true);
  expect(out.indexOf('1,500') !== -1).toBe(true);              // الربح
  expect(out.indexOf('30%') !== -1).toBe(true);
  // أصل مش في الدفتر: القيمة بتتسجل بدون سطر ربح
  valueCommand(d, ivNext(), 'بيتك 300000');
  const out2 = d.sent[d.sent.length - 1];
  expect(out2.indexOf('300,000') !== -1).toBe(true);
});

test('v67: توحيد الأسماء · «دهب» و«الدهب» أصل واحد، الكتابة المختلفة أصل مختلف', function () {
  expect(normAssetName('الدهب')).toBe(normAssetName('دهب'));
  expect(normAssetName('ذهب')).not.toBe(normAssetName('دهب'));  // د ≠ ذ: كتابة مختلفة
  expect(normAssetName('صندوق X')).toBe(normAssetName('صندوق x'));
  const sb = ivSandbox();
  const d = ivDeps(sb);
  investCommand(d, ivNext(), 'دهب 5000');
  investCommand(d, ivNext(), 'الدهب 1000');                      // نفس الأصل
  sellCommand(d, ivNext(), 'دهب 2000');
  const book = sb.fin.investBook({});
  expect(book.assets.length).toBe(1);                          // اتحولوا لأصل واحد
  expect(book.assets[0].invested).toBe(6000);
  expect(book.assets[0].cost).toBe(4000);
});

test('v67: الفلل مقفول · الرفض المهذب من غير أي كتابة', function () {
  const sb = ivSandbox();
  const d = ivDeps(sb);
  FeatureFlags.set('investments', false);
  investCommand(d, ivNext(), 'دهب 5000');
  sellCommand(d, ivNext(), 'دهب 2000');
  valueCommand(d, ivNext(), 'دهب 5000');
  const built = buildTxCommand(d, ivNext(), 'دهب 5000', 'invest');
  expect(built && built.error).toBeTruthy();
  FeatureFlags.set('investments', true);
  expect(d.sent.length).toBe(3);
  d.sent.forEach(function (out) { expect(out.indexOf('/features') !== -1).toBe(true); });
  expect(sb.txRepo.getAllRaw().length).toBe(0);
  expect(sb.vals.events().length).toBe(0);                    // ولا تقييم اتكتب
});

test('v67: التعديل بالريبلاي · /invest و /sell مسجلين كمحررات المجموعة', function () {
  const sb = ivSandbox();
  const d = ivDeps(sb);
  const builtIn = buildTxCommand(d, ivNext(), 'دهب 5000', 'invest');
  expect(builtIn.transactions[0].kind).toBe('invest');
  const builtOut = buildTxCommand(d, ivNext(), 'دهب 2000', 'sell');
  expect(builtOut.transactions[0].kind).toBe('divest');
});

test('v67: ساندبوكس من غير التقييمات (قبل v67) · لوحة شغالة من غير قيم', function () {
  const txRepo = new TransactionRepository();
  txRepo.name = 'Invest NoRepo TX';
  const fin = new FinanceService(txRepo, new BudgetRepository(), AppContext.lang(),
                                 new RunwayRepository());
  expect(fin.investBook().assets.length).toBe(0);
  expect(fin.investReport().indexOf('مفيش استثمارات مسجلة') !== -1).toBe(true);
  // والكاش باك والكارت في نفس الساندبوكس القديم: مفيش انفجار
  expect(typeof fin.cardBook === 'function').toBe(true);
});

test('v67: مرايا المحاكاة · الاستثمار خارج والبيع داخل زي العداد', function () {
  const fin = AppContext.finance();
  const out = fin.rowsCashDelta([
    new Transaction({ date: DateUtils.today(), kind: 'invest', category: 'دهب', amount: 5000 })
  ]);
  expect(out.delta).toBe(-5000);
  const back = fin.rowsCashDelta([
    new Transaction({ date: DateUtils.today(), kind: 'divest', category: 'دهب', amount: 2000 })
  ]);
  expect(back.delta).toBe(2000);
});
