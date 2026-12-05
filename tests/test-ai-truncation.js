// ═══ v52.1: اختبارات حارس القطع (truncation guard) ═══
// حادثة 4/12: الموديل كان بيقطع الرد JSON في نصه، النص المقطوع بيتحلل {} والبوت
// بيرد «مش متأكد قصدك» على رسالة سليمة (وأمانة ضاعت). الحارس:
//   1. الحركات الكاملة بتتنقذ من النص المقطوع
//   2. مفيش حاجة كاملة → إعادة محاولة بنفس الموديل بميزانية أعرض
//   3. لسه مقطوع → TruncatedError عابرة → الموديل الاحتياطي ثم الطابور

// ── mock for UrlFetchApp.fetch inside the vm context (restored after each test) ──
const __realFetch = UrlFetchApp.fetch;
function withGeminiReply(responses, fn) {
  let i = 0;
  const calls = [];
  UrlFetchApp.fetch = function (url, options) {
    calls.push({ url: String(url), payload: JSON.parse(options.payload) });
    const r = responses[Math.min(i, responses.length - 1)];
    i++;
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify(r) };
  };
  try { return { out: fn(calls), calls: calls }; }
  finally { UrlFetchApp.fetch = __realFetch; }
}
function cand(text, finish) {
  return { candidates: [{ finishReason: finish || 'STOP', content: { parts: [{ text: text }] } }] };
}
function stubLog() {
  const events = [];
  return {
    events: events,
    warn: function (ev, detail) { events.push(ev); },
    error: function (ev, detail) { events.push(ev); },
    info: function (ev, detail) { events.push(ev); }
  };
}
const CUT_TWO_OBJECTS =
  '{"is_transaction":true,"transactions":[{"amount":130,"kind":"expense","category":"Food","date":"2026-11-30",' +
  '"note":"فطار وغدا"},{"amount":6500,"kind":"repay_out","category":"FarryStore","date":"2026-11-30","not';

// ── salvageTruncatedJson: the unit ──
test('salvageTruncatedJson: النص المقطوع في تاني حركة → الأولى كاملة تتنقذ والتانية بتترمي', function () {
  const r = salvageTruncatedJson(CUT_TWO_OBJECTS);
  expect(r).not.toBeNull();
  expect(r.is_transaction).toBe(true);
  expect(r.transactions.length).toBe(1);
  expect(r.transactions[0].amount).toBe(130);
  expect(r.transactions[0].category).toBe('Food');
});

test('salvageTruncatedJson: علامة } جوه نص الملاحظة مش بتكسر العد', function () {
  const text = '{"transactions":[{"amount":50,"note":"قال لي } وخد"}{"amount":30,"note":"قا';
  const r = salvageTruncatedJson(text);
  expect(r.transactions.length).toBe(1);
  expect(r.transactions[0].note).toBe('قال لي } وخد');
});

test('salvageTruncatedJson: مفيش حاجة كاملة أو مفيش مصفوفة → null (مش اختراع)', function () {
  expect(salvageTruncatedJson('{"is_transaction":true,"transactions":[{"amount":130,"kind":"ex')).toBeNull();
  expect(salvageTruncatedJson('{"is_transaction":false,"reply":"تمام"}')).toBeNull();
  expect(salvageTruncatedJson('')).toBeNull();
});

test('salvageTruncatedJson: JSON كامل أصلاً → كل الحركات زي ما هي', function () {
  const full = '{"is_transaction":true,"transactions":[' +
    '{"amount":1,"category":"Food"},{"amount":2,"category":"Food"},' +
    '{"amount":3,"category":"Transport"}],"reply":"ok"}';
  const r = salvageTruncatedJson(full);
  expect(r.transactions.length).toBe(3);
  expect(r.transactions[2].category).toBe('Transport');
});

// ── GeminiClient: the cut reply never reaches the user as «مش متأكد» ──
test('GeminiClient: مقطوع وفيه حركة كاملة → بتتنقذ وبتترجع (مفيش استثناء)', function () {
  const log = stubLog();
  const client = new GeminiClient('k', log);
  const r = withGeminiReply([cand(CUT_TWO_OBJECTS, 'MAX_TOKENS')], function () {
    return client.generate([{ text: 'p' }], { context: 't' });
  });
  expect(r.out.transactions.length).toBe(1);
  expect(r.out.transactions[0].amount).toBe(130);
  expect(r.calls.length).toBe(1);                         // ما كملناش لميزانية أعرض: فيه حاجة كاملة
  expect(log.events.indexOf('GEMINI_SALVAGED')).not.toBe(-1);
});

test('GeminiClient: مقطوع قبل أي حركة كاملة → إعادة محاولة أعرض بنفس الموديل قبل البديل', function () {
  const log = stubLog();
  const client = new GeminiClient('k', log);
  client.models = ['gemini-test'];                       // موديل واحد بس عشان العد يبقى واضح
  let err = null;
  const r = withGeminiReply([cand('{"is_transaction":true,"transactions":[{"amo', 'MAX_TOKENS')], function (calls) {
    try { client.generate([{ text: 'p' }], {}); } catch (e) { err = e; }
    return calls;
  });
  expect(err instanceof TruncatedError).toBe(true);
  expect(r.calls.length).toBe(2);                        // الميزانية العادية ثم العريضة
  expect(r.calls[0].payload.generationConfig.maxOutputTokens).toBe(CONFIG.GEMINI.MAX_OUTPUT_TOKENS);
  expect(r.calls[1].payload.generationConfig.maxOutputTokens).toBe(CONFIG.GEMINI.MAX_OUTPUT_TOKENS_RETRY);
  expect(log.events.indexOf('MODEL_RETRY_WIDE')).not.toBe(-1);
});

test('GeminiClient: الثانية العريضة جابت حركة كاملة → بترجع ومفيش استثناء', function () {
  const log = stubLog();
  const client = new GeminiClient('k', log);
  client.models = ['gemini-test'];
  const r = withGeminiReply([
    cand('{"is_transaction":true,"transactions":[{"amo', 'MAX_TOKENS'),
    cand('{"is_transaction":true,"transactions":[{"amount":75,"kind":"expense","category":"Food"}],"reply":""}', 'STOP')
  ], function () {
    return client.generate([{ text: 'p' }], {});
  });
  expect(r.out.transactions.length).toBe(1);
  expect(r.out.transactions[0].amount).toBe(75);
  expect(r.calls.length).toBe(2);
});

test('GeminiClient: رد «مش معاملة» كامل بيقولها وبيترجع زي ما هو (مش قطع)', function () {
  const log = stubLog();
  const client = new GeminiClient('k', log);
  client.models = ['gemini-test'];
  const r = withGeminiReply([
    cand('{"is_transaction":false,"transactions":[],"reply":"تمام، ملخص؟"}', 'STOP')
  ], function () {
    return client.generate([{ text: 'p' }], {});
  });
  expect(r.out.is_transaction).toBe(false);
  expect(r.out.reply).toBe('تمام، ملخص؟');
  expect(r.calls.length).toBe(1);
});

test('GeminiClient: TruncatedError عابرة (بتروح للموديل البديل والطابور زي الضغط)', function () {
  const e = new TruncatedError('cut');
  expect(e instanceof HighDemandError).toBe(true);
  expect(isTransient(e)).toBe(true);
  expect(e.message.indexOf('OUTPUT_TRUNCATED')).toBe(0);
});

test('Config: الميزانية اترفعت ومفيش رجوع لـ 1500 (حارس الانحدار)', function () {
  expect(CONFIG.GEMINI.MAX_OUTPUT_TOKENS >= 4096).toBe(true);
  expect(CONFIG.GEMINI.MAX_OUTPUT_TOKENS_RETRY > CONFIG.GEMINI.MAX_OUTPUT_TOKENS).toBe(true);
});
