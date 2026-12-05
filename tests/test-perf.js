// ═══ v53: مقياس الأداء ═══
// القياس رقم مش إحساس: السجل بيتخزن في Script Properties، سطر الملخص اليومي
// بيظهر بس لو القراءة بطأت، والدكتور بيرقى لو القراءة عدت 10 ثواني (وقت الأرشفة)

test('PerfMeter: record/read roundtrip بالمللي ثانية والتفاصيل', function () {
  PerfMeter.record('unitTest', 1234.6, '9 tx');
  const v = PerfMeter.read('unitTest');
  expect(v.ms).toBe(1235);
  expect(v.extra).toBe('9 tx');
  expect(typeof v.at).toBe('string');
  PropertiesService.getScriptProperties().deleteProperty('PERF_LAST');
});

test('PerfMeter.footer: هادي تحت العتبة، وبينبه فوقها', function () {
  PerfMeter.record('dailySummary', 500, '9 tx');
  expect(PerfMeter.footer('ar')).toBe('');
  PerfMeter.record('dailySummary', 2000, '9 tx');
  const f = PerfMeter.footer('ar');
  expect(f.indexOf('2000ms')).not.toBe(-1);
  expect(f.indexOf('9 tx')).not.toBe(-1);
  expect(PerfMeter.footer('en').indexOf('summary read took')).not.toBe(-1);
  PropertiesService.getScriptProperties().deleteProperty('PERF_LAST');
});

test('PerfMeter.line: مفيش قياس بيقولها، وفيه قياس بيقول الرقم والوقت', function () {
  PropertiesService.getScriptProperties().deleteProperty('PERF_LAST');
  expect(PerfMeter.line('nothing', 'ar')).toBe('لسه مفيش قياس');
  PerfMeter.record('nothing', 42);
  expect(PerfMeter.line('nothing', 'ar').indexOf('42ms')).not.toBe(-1);
  PropertiesService.getScriptProperties().deleteProperty('PERF_LAST');
});

test('dailySummary: بيقيس القراءة وبيخزنها (والسطر الهادي مش بيظهر لما تكون سريعة)', function () {
  __mockFetchLog.calls = [];
  PropertiesService.getScriptProperties().deleteProperty('PERF_LAST');
  dailySummary();
  const v = PerfMeter.read('dailySummary');
  expect(v !== null).toBe(true);
  expect(typeof v.ms).toBe('number');
  expect(v.extra.indexOf('tx')).not.toBe(-1);
  const sends = __mockFetchLog.calls.filter(function (c) { return c.url.indexOf('sendMessage') !== -1; });
  const payload = sends[sends.length - 1].payload;
  expect(payload.indexOf('⏱')).toBe(-1);              // قراءة سريعة في الاختبارات = مفيش سطر
  PropertiesService.getScriptProperties().deleteProperty('PERF_LAST');
});
