// ═══ v52: اختبارات الباكاب الأسبوعي العميق ═══
// نسخة مستقلة بادئة wallet-weekly- والاحتفاظ بآخر 12 أسبوع،
// بعيد عن النسخة اليومية (wallet-snapshot- آخر 30 يوم) · التريجر weeklyBackup

function liveNamesByPrefix(prefix) {
  const names = [];
  const it = mockDriveFolder.getFiles();
  while (it.hasNext()) {
    const n = String(it.next().getName());
    if (n.indexOf(prefix) === 0) names.push(n);
  }
  return names;
}

test('weeklySnapshot: نسخة أسبوعية باسم اليوم وبادئة مستقلة', function () {
  const snap = AppContext.backup().weeklySnapshot();
  expect(snap.name).toBe(CONFIG.BACKUP.WEEKLY_PREFIX + DateUtils.today());
  expect(mockDriveFolder.getFilesByName(snap.name).hasNext()).toBe(true);
});

test('weeklySnapshot: تكرار نفس اليوم بيستبدل مش بيضاعف', function () {
  AppContext.backup().weeklySnapshot();
  AppContext.backup().weeklySnapshot();
  const same = liveNamesByPrefix(CONFIG.BACKUP.WEEKLY_PREFIX).filter(function (n) {
    return n === CONFIG.BACKUP.WEEKLY_PREFIX + DateUtils.today();
  });
  expect(same.length).toBe(1);
});

test('weeklySnapshot: الاحتفاظ بآخر 12 أسبوع بس', function () {
  // 16 أسبوع بأسماء متباعدة (من أسبوع لحد 16 أسبوع) → أقدم 4+ يمشوا
  for (let i = 1; i <= 16; i++) {
    mockDriveFolder.createFile(CONFIG.BACKUP.WEEKLY_PREFIX + DateUtils.today(-7 * i));
  }
  const res = AppContext.backup().weeklySnapshot();   // النسخة + التنظيم مع بعض
  const after = liveNamesByPrefix(CONFIG.BACKUP.WEEKLY_PREFIX);
  expect(after.length).toBe(CONFIG.BACKUP.WEEKLY_KEEP);
  expect(res.removed).toBeGreaterThanOrEqual(4);
});

test('الفصل التام: تنظيف الأسبوعي مبيمسش اليومي والعكس بالعكس', function () {
  const daily = CONFIG.BACKUP.SNAPSHOT_PREFIX + DateUtils.today();
  const weekly = CONFIG.BACKUP.WEEKLY_PREFIX + DateUtils.today();
  AppContext.backup().snapshotSpreadsheet();
  AppContext.backup().weeklySnapshot();

  // prune اليومي مبيشيلش الأسبوعي
  AppContext.backup().pruneSnapshots();
  expect(mockDriveFolder.getFilesByName(weekly).hasNext()).toBe(true);

  // prune الأسبوعي مبيشيلش اليومي
  AppContext.backup().pruneByPrefix(CONFIG.BACKUP.WEEKLY_PREFIX, CONFIG.BACKUP.WEEKLY_KEEP);
  expect(mockDriveFolder.getFilesByName(daily).hasNext()).toBe(true);

  // والتنظيف الدوري (cleanup) مبيمسش النوعين خالص
  AppContext.backup().cleanup();
  expect(mockDriveFolder.getFilesByName(daily).hasNext()).toBe(true);
  expect(mockDriveFolder.getFilesByName(weekly).hasNext()).toBe(true);
});

test('weeklyBackup: نقطة دخول التريجر بتعمل المزامنة + النسخة الأسبوعية', function () {
  PropertiesService.getScriptProperties().deleteProperty('LAST_SNAPSHOT_DAY');
  weeklyBackup();   // نفس الدالة اللي التريجر بيناديها
  // النسخة الأسبوعية موجودة والمعاملات متزامنة
  expect(mockDriveFolder.getFilesByName(
    CONFIG.BACKUP.WEEKLY_PREFIX + DateUtils.today()).hasNext()).toBe(true);
  expect(mockDriveFolder.getFilesByName(CONFIG.BACKUP.TX_FILE + '.gz').hasNext()).toBe(true);
  // 🗓️ النسخة الأسبوعية مستقلة عن علامة النسخة اليومية: maybeDailySnapshot لسه شغال
  expect(PropertiesService.getScriptProperties().getProperty('LAST_SNAPSHOT_DAY')).toBeNull();
});

test('الأمر history مسجل في الرجستري والمنيو', function () {
  expect(typeof AppContext.commands().map.history).toBe('function');
  const inMenu = CONFIG.COMMAND_MENU.some(function (c) { return c.command === 'history'; });
  expect(inMenu).toBe(true);
});

test('🩺 cycleHealth: مؤشرات صحة الدورة تحت /cycle', function () {
  // من غير عداد: سطر فاضي
  AppContext.runwayRepo().closeAll();
  expect(AppContext.finance().cycleHealth()).toBe('');

  // بعدد: العداد والسماح والتوقع وخدمة الدين
  const deps = AppContext.dispatcher().deps;
  AppContext.commands().run('salary', deps,
    { chat: { id: 'test' }, message_id: 31070, text: '/salary 5300' }, '5300');
  const out = AppContext.finance().cycleReport();
  expect(out.indexOf('صحة الدورة')).not.toBe(-1);
  expect(out.indexOf('ج/يوم')).not.toBe(-1);
  expect(out.indexOf('المتوقع آخر الدورة')).not.toBe(-1);
  expect(out.indexOf('خدمة الدين')).not.toBe(-1);

  // 🧹 تنظيف: إلغاء المرتب وقفل الدورة عشان ميلخبطش تيستات العداد اللي بعدي
  AppContext.dispatcher().handleEditReply({ chat: { id: 'test' }, message_id: 31071,
    reply_to_message: { message_id: 31070 }, text: 'امسح' });
  AppContext.runwayRepo().closeAll();
  expect(AppContext.txRepo().isVoided(31070)).toBe(true);
});

test('🩺 doctor: بيسلّم نفسه تريجر weeklyBackup لو ناقص', function () {
  // تريجرات pollUpdates و dailySummary موجودة والأسبوعي لأ → doctor يعمله لوحده
  const origTriggers = ScriptApp.getProjectTriggers;
  const origNewTrigger = ScriptApp.newTrigger;
  const created = [];
  ScriptApp.getProjectTriggers = function () {
    return [
      { getHandlerFunction: function () { return 'pollUpdates'; } },
      { getHandlerFunction: function () { return 'dailySummary'; } }
    ];
  };
  ScriptApp.newTrigger = function (fn) { created.push(fn); return origNewTrigger(fn); };
  try {
    doctor();   // الفحص الشامل بيكمل مهما كان، والإصلاح الذاتي بيحصل جواه
  } finally {
    ScriptApp.getProjectTriggers = origTriggers;
    ScriptApp.newTrigger = origNewTrigger;
  }
  expect(created.indexOf('weeklyBackup')).not.toBe(-1);
  expect(created.indexOf('dailySummary')).toBe(-1);   // الموجود مش بيتعمل تاني
});
