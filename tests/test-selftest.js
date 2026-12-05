// ═══ v53: /selftest · عينات الانحدار dry-run ═══
// الدكتور بيفحص التوصيلات، السلفتيست بيفحص المنطق: كل عينة رسالة حقيقية اتعلمت
// منها أو لازم تفضل شغالة، مع النتيجة المتوقعة. من غير كتابة ومن غير AI.

test('runSelfTest: كل العينات خضرا في البيئة الافتراضية', function () {
  const r = runSelfTest();
  expect(r.failed).toBe(0);
  expect(r.total).toBeGreaterThanOrEqual(19);
  expect(r.passed).toBe(r.total);
});

test('runSelfTest: عينة بتقع بتتقال بالاسم والتفاصيل (مش صمت)', function () {
  SELFTEST_SAMPLES.push({ kind: 'test', name: 'عينة تجريبية غلططة',
    check: function () { want(1 === 2, 'got 1, want 2'); } });
  const r = runSelfTest();
  SELFTEST_SAMPLES.pop();
  expect(r.failed).toBe(1);
  const bad = r.results.filter(function (x) { return !x.ok; })[0];
  expect(bad.name).toBe('عينة تجريبية غلططة');
  expect(bad.detail).toBe('got 1, want 2');
  const report = selfTestReport(r, 'ar');
  expect(report.indexOf('❌ عينة تجريبية غلططة')).not.toBe(-1);
  expect(report.indexOf('got 1, want 2')).not.toBe(-1);
  expect(report.indexOf('1 عينة وقعت')).not.toBe(-1);
});

test('/selftest: الأمر بيبعت التقرير للشات ومسجل في المنيو', function () {
  __mockFetchLog.calls = [];
  const deps = AppContext.dispatcher().deps;
  AppContext.commands().run('selftest', deps, { chat: { id: 'test' }, message_id: 31300 }, '');
  const sends = __mockFetchLog.calls.filter(function (c) { return c.url.indexOf('sendMessage') !== -1; });
  const payload = sends[sends.length - 1].payload;
  expect(payload.indexOf('Self-Test')).not.toBe(-1);
  expect(payload.indexOf('عينات خضرا')).not.toBe(-1);
  expect(payload.indexOf('ميتا iOS من غير سنة')).not.toBe(-1);
  const menu = CONFIG.COMMAND_MENU.filter(function (c) { return c.command === 'selftest'; });
  expect(menu.length).toBe(1);
});

test('runSelfTest: dry-run فعلاً · مفيش صف جديد في الشيت بعد التشغيل', function () {
  const before = AppContext.txRepo().getAll().length;
  runSelfTest();
  expect(AppContext.txRepo().getAll().length).toBe(before);
});
