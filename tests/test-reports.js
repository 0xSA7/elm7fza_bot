// ═══ v54: الكشف، مرور الشهر، أوضاع البحث ═══
let __rptSeq = 0;
function reportsSandbox() {
  const txRepo = new TransactionRepository();
  txRepo.name = 'Reports SB ' + (++__rptSeq) + ' TX';
  const fin = new FinanceService(txRepo, AppContext.budgetRepo(), AppContext.lang(), null);
  return { txRepo: txRepo, fin: fin };
}
function rTx(sb, kind, amount, offset, category, note) {
  sb.txRepo.add(new Transaction({ date: DateUtils.today(offset), amount: amount, kind: kind,
    category: category || (kind === 'expense' ? 'Food' : kind === 'income' ? 'Salary' : 'فلان'),
    note: note || '', messageId: Math.floor(Math.random() * 99999) + 500000, currency: 'EGP' }));
}

test('/statement: كشف كامل مع أقدم جزء غير مسدد', function () {
  const sb = reportsSandbox();
  rTx(sb, 'loan_in', 1000, -50, 'حسن');
  rTx(sb, 'repay_out', 400, -10, 'حسن');
  rTx(sb, 'loan_in', 200, -5, 'حسن');
  const out = sb.fin.statementReport('حسن');
  expect(out.indexOf('كشف حساب')).not.toBe(-1);
  expect(out.indexOf('اللي عليا: 800')).not.toBe(-1);           // 1000 − 400 + 200
  // أقدم جزء: من قرض الـ1000 (من 50 يوم) والرصيد من بعده لسه بيشمل جزء منه
  expect(out.indexOf('أقدم جزء غير مسدد عمرو 50 يوم')).not.toBe(-1);
  expect(out.indexOf('اللي ليا')).toBe(-1);                     // مفيش اللي ليا
});

test('/statement: شخص بالعيلة بيتوحد، ومجهود بالاسم الغلط بيقول مفيش', function () {
  const sb = reportsSandbox();
  rTx(sb, 'loan_in', 500, -3, 'امي');
  expect(sb.fin.statementReport('ماما').indexOf('اللي عليا: 500')).not.toBe(-1);
  expect(sb.fin.statementReport('حد مش موجود').indexOf('مفيش أي حركة')).not.toBe(-1);
  expect(sb.fin.statementReport('').indexOf('اكتب الاسم')).not.toBe(-1);
});

test('/statement: كشف بالعكس (اللي ليا) مع عمر أقدم جزء محصلش', function () {
  const sb = reportsSandbox();
  rTx(sb, 'loan_out', 300, -40, 'صاحبي');
  rTx(sb, 'repay_in', 100, -2, 'صاحبي');
  const out = sb.fin.statementReport('صاحبي');
  expect(out.indexOf('اللي ليا: 200')).not.toBe(-1);
  expect(out.indexOf('أقدم جزء محصلش عمرو 40 يوم')).not.toBe(-1);
});

test('/report: الشهر ده مقابل اللي فات + أعلى البنود + معدل الحرق', function () {
  const sb = reportsSandbox();
  const prev15 = DateUtils.month(-1) + '-15';   // يوم ثابت في الشهر اللي فات (مش إزاحة أيام)
  sb.txRepo.add(new Transaction({ date: prev15, amount: 1000, kind: 'expense', category: 'Food', note: 'أكل كبير', messageId: 610000, currency: 'EGP' }));
  sb.txRepo.add(new Transaction({ date: prev15, amount: 500, kind: 'expense', category: 'Transport', note: '', messageId: 610001, currency: 'EGP' }));
  rTx(sb, 'expense', 300, -3, 'Food');
  rTx(sb, 'expense', 700, -1, 'Personal', 'موبايل');
  const out = sb.fin.monthlyReport();
  expect(out.indexOf(DateUtils.month(-1))).not.toBe(-1);
  expect(out.indexOf('صرف الشهر اللي فات: 1,500')).not.toBe(-1);
  expect(out.indexOf('الشهر ده: 1,000')).not.toBe(-1);
  expect(out.indexOf('-33%')).not.toBe(-1);                     // 1000 vs 1500
  expect(out.indexOf('موبايل')).not.toBe(-1);                   // أعلى البنود
  expect(out.indexOf('ج/يوم')).not.toBe(-1);                    // معدل الحرق
});

test('/search: رقم = بحث بالمبلغ، تاريخ = بحث باليوم، كلمة زي ما هي', function () {
  const sb = reportsSandbox();
  rTx(sb, 'expense', 300, -3, 'Food', 'غدا');
  rTx(sb, 'expense', 300, -1, 'Transport', 'مواصلات');
  rTx(sb, 'expense', 25, -1, 'Food', 'قهوة');
  const byAmount = sb.fin.search('300');
  expect(byAmount.split('•').length - 1).toBe(2);               // نتيجتين بالمبلغ بالظبط
  const d = DateUtils.today(-3);
  const byDate = sb.fin.search(Number(d.slice(8, 10)) + '/' + Number(d.slice(5, 7)));
  expect(byDate.indexOf(d)).not.toBe(-1);
  expect(byDate.split('•').length - 1).toBe(1);
  const byWord = sb.fin.search('مواصلات');
  expect(byWord.split('•').length - 1).toBe(1);
  expect(sb.fin.search('99999').indexOf('مفيش')).not.toBe(-1);
});

// ═══ v54.2: عمود Live · معادلات الداشبورد واعية بالإلغاء ═══
let __liveSeq = 0;
test('Live: العمود بيتضاف وبيتكتب معادلة لكل صف، والبناء الجديد بيمدها للصفوف الجديدة', function () {
  __liveSeq++;
  const repo = new TransactionRepository();
  repo.name = 'Live SB ' + __liveSeq;                 // شيت نضيف عشان الأرقام دقيقة
  repo.open();
  repo.add(new Transaction({ date: DateUtils.today(), amount: 100, kind: 'expense',
    category: 'Food', messageId: 620001 }));
  const sh = repo.open();
  AppContext.dashboard().ensureLiveColumn();
  // ensureLiveColumn بيشغل شيت Transactions العام؛ هنا بنفحص المنطق على الشيت الرملي عبر
  // إعادة بنائه بنفس الطريقة: العمود موجود ومعادلة الصف الأخير صح
  const txSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEETS.TX);
  expect(String(txSheet.getRange(1, 12).getValue())).toBe('Live');
  const last = txSheet.getLastRow();
  expect(String(txSheet.getRange(last, 12).getValue()))
    .toBe('=COUNTIF($K$2:$K$' + last + ',H' + last + ')=0');
  // الشيت الرملي نفسه: عمود ومفيش قيم بتتلمس
  expect(String(sh.getRange(1, 1).getValue())).toBe('Date');
  // 🧹 تنظيف: إلغاء المجموعة
  AppContext.dispatcher().handleEditReply({ chat: { id: 'test' },
    message_id: 620001 + 400, reply_to_message: { message_id: 620001 }, text: 'امسح' });
});

test('Live: كل معادلات الداشبورد فيها شرط العمود L', function () {
  const tx = AppContext.txRepo().open();
  AppContext.txRepo().add(new Transaction({ date: DateUtils.today(), amount: 10, kind: 'expense',
    category: 'Food', messageId: 620010 }));
  AppContext.dashboard().build();
  const dash = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEETS.DASHBOARD);
  let formulas = 0, withLive = 0;
  dash.getRange(1, 1, 40, 30).getValues().forEach(function (row) {
    row.forEach(function (v) {
      const s = String(v);
      if (s.indexOf('SUMIFS(') !== -1) {
        formulas++;
        if (s.indexOf('!$L:$L,TRUE') !== -1) withLive++;
      }
    });
  });
  expect(formulas).toBeGreaterThanOrEqual(10);
  expect(withLive).toBe(formulas);                    // كلها، مفيش استثناءات
  AppContext.dispatcher().handleEditReply({ chat: { id: 'test' },
    message_id: 620010 + 400, reply_to_message: { message_id: 620010 }, text: 'امسح' });
});

test('Live: tidySheets بتحافظ على العمود وmigrateToV54 idempotent', function () {
  const repo = AppContext.txRepo();
  repo.add(new Transaction({ date: DateUtils.today(), amount: 20, kind: 'expense',
    category: 'Food', messageId: 620020 }));
  const sh = repo.open();
  AppContext.dashboard().ensureLiveColumn();
  const lastRow = sh.getLastRow();
  const before = String(sh.getRange(lastRow, 12).getValue());
  expect(before.indexOf('COUNTIF')).not.toBe(-1);
  tidySheets();
  expect(String(sh.getRange(lastRow, 12).getValue())).toBe(before);   // محفوظ
  expect(String(sh.getRange(1, 12).getValue())).toBe('Live');
  migrateToV54();
  migrateToV54();
  expect(String(sh.getRange(1, 12).getValue())).toBe('Live');
  AppContext.dispatcher().handleEditReply({ chat: { id: 'test' },
    message_id: 620020 + 400, reply_to_message: { message_id: 620020 }, text: 'امسح' });
});

// ═══ v54.3: مفاتيح الفيتشرات ═══
test('FeatureFlags: الافتراضي والتوجل والاستمرار ورفض الأساسيات والجاي', function () {
  FeatureFlags.reset();
  expect(FeatureFlags.isEnabled('statements')).toBe(true);      // افتراضي شغال
  expect(FeatureFlags.isEnabled('investments')).toBe(true);     // v67: بقى حقيقي وشغال
  expect(FeatureFlags.set('investments', false)).toBe(true);
  expect(FeatureFlags.isEnabled('investments')).toBe(false);     // اتقفل
  expect(FeatureFlags.set('investments', true)).toBe(true);     // ورجع
  expect(FeatureFlags.isEnabled('parsing')).toBe(true);         // أساس: شغال دايماً
  expect(FeatureFlags.set('statements', false)).toBe(true);
  expect(FeatureFlags.isEnabled('statements')).toBe(false);     // اتقفل
  expect(FeatureFlags.set('statements', true)).toBe(true);
  expect(FeatureFlags.isEnabled('statements')).toBe(true);
  expect(FeatureFlags.set('parsing', false)).toBe('core');      // ميتقفلش
  expect(FeatureFlags.isEnabled('parsing')).toBe(true);
  expect(FeatureFlags.set('حاجة-مش-موجودة', true)).toBe('unknown');
  FeatureFlags.reset();
  expect(FeatureFlags.isEnabled('statements')).toBe(true);      // رجع الافتراضي
});

test('/features: القايمة والتوجل من الشات، والأمر المقفول بيرد بلطف', function () {
  FeatureFlags.reset();
  const deps = AppContext.dispatcher().deps;
  __mockFetchLog.calls = [];
  AppContext.commands().run('features', deps, { chat: { id: 'test' }, message_id: 640001 }, '');
  let out = __mockFetchLog.calls.filter(function (c) { return c.url.indexOf('sendMessage') !== -1; })
    .pop().payload;
  expect(out.indexOf('كشوف الحساب')).not.toBe(-1);
  expect(out.indexOf('✅ 📄')).not.toBe(-1);   // البادئة الشغالة
  expect(out.indexOf('الكريديت والكاش باك')).not.toBe(-1);   // v67: بقى فيتشر حقيقي على اللوحة
  expect(out.indexOf('الاستثمار')).not.toBe(-1);

  AppContext.commands().run('features', deps, { chat: { id: 'test' }, message_id: 640002 },
    'month_report off');
  out = __mockFetchLog.calls.filter(function (c) { return c.url.indexOf('sendMessage') !== -1; })
    .pop().payload;
  expect(out.indexOf('مرور الشهر')).not.toBe(-1);
  expect(out.indexOf('مقفول ⛔')).not.toBe(-1);

  AppContext.commands().run('report', deps, { chat: { id: 'test' }, message_id: 640003 }, '');
  out = __mockFetchLog.calls.filter(function (c) { return c.url.indexOf('sendMessage') !== -1; })
    .pop().payload;
  expect(out.indexOf('الفيتشر ده مقفول')).not.toBe(-1);         // مقفول بلطف

  AppContext.commands().run('features', deps, { chat: { id: 'test' }, message_id: 640004 },
    'month_report on');
  AppContext.commands().run('report', deps, { chat: { id: 'test' }, message_id: 640005 }, '');
  out = __mockFetchLog.calls.filter(function (c) { return c.url.indexOf('sendMessage') !== -1; })
    .pop().payload;
  expect(out.indexOf('مرور الشهر')).not.toBe(-1);               // رجع يشتغل
  FeatureFlags.reset();
});

test('تنبيه الشذوذ: ٣ أضعاف المتوسط بيفطّر، والمتوسط مطلوب ٣ أيام على الأقل', function () {
  const sb = reportsSandbox();
  [-13, -10, -7, -4].forEach(function (d, i) {
    sb.txRepo.add(new Transaction({ date: DateUtils.today(d), amount: 100, kind: 'expense',
      category: 'Food', messageId: 650000 + i, currency: 'EGP' }));
  });
  expect(sb.fin.anomalyLine()).toBe('');                        // مفيش صرف النهارده
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 250, kind: 'expense',
    category: 'Food', messageId: 650009, currency: 'EGP' }));
  expect(sb.fin.anomalyLine()).toBe('');                        // 250 < 3×100 → هادي
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 100, kind: 'expense',
    category: 'Food', messageId: 650010, currency: 'EGP' }));
  const line = sb.fin.anomalyLine();                            // 350 > 3×100 → يفطّر
  expect(line.indexOf('صرف النهارده 350')).not.toBe(-1);
  expect(line.indexOf('100ج/يوم')).not.toBe(-1);
  // يومين تاريخ بس (مش ٣) → مفيش إنذار مهما الصرف
  const sb2 = reportsSandbox();
  [-5, -2].forEach(function (d, i) {
    sb2.txRepo.add(new Transaction({ date: DateUtils.today(d), amount: 100, kind: 'expense',
      category: 'Food', messageId: 650010 + i, currency: 'EGP' }));
  });
  sb2.txRepo.add(new Transaction({ date: DateUtils.today(), amount: 5000, kind: 'expense',
    category: 'Food', messageId: 650012, currency: 'EGP' }));
  expect(sb2.fin.anomalyLine()).toBe('');
});
