// ═══ v48: اختبارات الباكاب الكامل (نسخة Drive لكل التبويبات) ═══
// المعاملات كانت بتتزامن مضغوطة بس · دلوقتي فيه نسخة كاملة من ملف الشيت كله،
// نسخة يومية تلقائية والاحتفاظ بآخر 30

function liveSnapshotNames() {
  const names = [];
  const it = mockDriveFolder.getFiles();
  while (it.hasNext()) {
    const n = String(it.next().getName());
    if (n.indexOf(CONFIG.BACKUP.SNAPSHOT_PREFIX) === 0) names.push(n);
  }
  return names;
}

test('snapshot: نسخة كاملة باسم اليوم بتتعمل في فولدر الباكاب', function () {
  const snap = AppContext.backup().snapshotSpreadsheet();
  expect(snap.name).toBe(CONFIG.BACKUP.SNAPSHOT_PREFIX + DateUtils.today());
  // الملف فعلاً موجود في الفولدر
  expect(mockDriveFolder.getFilesByName(snap.name).hasNext()).toBe(true);
});

test('snapshot: تكرار نفس اليوم بيستبدل مش بيضاعف', function () {
  AppContext.backup().snapshotSpreadsheet();
  AppContext.backup().snapshotSpreadsheet();
  const today = liveSnapshotNames().filter(function (n) {
    return n === CONFIG.BACKUP.SNAPSHOT_PREFIX + DateUtils.today();
  });
  expect(today.length).toBe(1);   // نسخة واحدة لليوم مهما كررت /backup
});

test('pruneSnapshots: الاحتفاظ بآخر 30 نسخة بس', function () {
  // نعمل 35 نسخة بأيام مختلفة (أقدم 5 لازم يمشوا)
  for (let i = 0; i < 35; i++) {
    mockDriveFolder.createFile(CONFIG.BACKUP.SNAPSHOT_PREFIX + DateUtils.today(-100 + i));
  }
  const before = liveSnapshotNames().length;
  expect(before).toBeGreaterThanOrEqual(35);

  const res = AppContext.backup().pruneSnapshots();
  const after = liveSnapshotNames();
  expect(after.length).toBe(30);
  expect(res.removed).toBeGreaterThanOrEqual(5);
  // اللي فاضل هم الأحدث: مفيش أي اسم فيه أقدم 5 تواريخ
  after.sort();
  const oldest5 = [];
  for (let i = 0; i < 5; i++) oldest5.push(CONFIG.BACKUP.SNAPSHOT_PREFIX + DateUtils.today(-100 + i));
  oldest5.forEach(function (old) {
    expect(after.indexOf(old)).toBe(-1);
  });
});

test('cleanup: النسخ اليومية الكاملة عمرها ما بتتمسح من تنظيف اللوق', function () {
  const name = CONFIG.BACKUP.SNAPSHOT_PREFIX + DateUtils.today();
  AppContext.backup().cleanup();
  expect(mockDriveFolder.getFilesByName(name).hasNext()).toBe(true);   // لسه موجود
});

test('maybeDailySnapshot: نسخة واحدة في اليوم بالظبط', function () {
  const b = AppContext.backup();
  // علّم إن النهارده خلاص اتعملت
  PropertiesService.getScriptProperties().setProperty('LAST_SNAPSHOT_DAY', DateUtils.today());
  const out1 = b.maybeDailySnapshot();
  expect(out1).toBeNull();   // مفيش نسخة جديدة

  // يوم جديد → نسخة تانية بتتعمل والعلامة بتتحرك
  PropertiesService.getScriptProperties().setProperty('LAST_SNAPSHOT_DAY', DateUtils.today(-1));
  const out2 = b.maybeDailySnapshot();
  expect(out2).not.toBeNull();
  expect(out2.name).toBe(CONFIG.BACKUP.SNAPSHOT_PREFIX + DateUtils.today());
  expect(PropertiesService.getScriptProperties().getProperty('LAST_SNAPSHOT_DAY'))
    .toBe(DateUtils.today());
});

test('/backup: الأمر بيعمل نسخة كاملة + مزامنة مضغوطة في نفس الجولة', function () {
  const deps = AppContext.dispatcher().deps;
  const name = CONFIG.BACKUP.SNAPSHOT_PREFIX + DateUtils.today();
  AppContext.commands().run('backup', deps,
    { chat: { id: 'test' }, message_id: 9900, text: '/backup' }, '');
  expect(mockDriveFolder.getFilesByName(name).hasNext()).toBe(true);
  // والنسخة المضغوطة بتاعة المعاملات اتحكت برضه (transactions.jsonl.gz)
  expect(mockDriveFolder.getFilesByName(CONFIG.BACKUP.TX_FILE + '.gz').hasNext()).toBe(true);
});

test('dailySync: التريجر الصباحي بيعمل نسخة يومية + المزامنة المضغوطة', function () {
  PropertiesService.getScriptProperties().deleteProperty('LAST_SNAPSHOT_DAY');
  dailySync();   // نقطة دخول التريجر نفسها
  expect(PropertiesService.getScriptProperties().getProperty('LAST_SNAPSHOT_DAY'))
    .toBe(DateUtils.today());
  expect(mockDriveFolder.getFilesByName(
    CONFIG.BACKUP.SNAPSHOT_PREFIX + DateUtils.today()).hasNext()).toBe(true);
});
