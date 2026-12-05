// ═══ v53: فحوص الأمان في الدكتور ═══
// أربعة أسئلة نقيين قابلين للاختبار: الأسرار موجودة، مفيش توكن في اللوق،
// الشيت مش مشارك للعامة، والويب اب مقفول أو محمي بسر. الدكتور بيقول السبب والإصلاح.

const FAKE_TOKEN = '1234567890:' + 'A'.repeat(35);   // same shape as a real bot token, fake value

test('findBotTokenInRows: صف فيه شكل التوكن بيتعد، والنص المتنظف لا', function () {
  expect(findBotTokenInRows([['INFO', 'url https://api.telegram.org/bot' + FAKE_TOKEN + '/getUpdates']])).toBe(1);
  expect(findBotTokenInRows([['ERROR', 'POLL: bot[scrubbed]/getUpdates']])).toBe(0);
  expect(findBotTokenInRows([])).toBe(0);
  expect(findBotTokenInRows(null)).toBe(0);
  // صف واحد فيه التوكن مرتين = صف واحد
  expect(findBotTokenInRows([[FAKE_TOKEN, FAKE_TOKEN], ['نظيف', FAKE_TOKEN]])).toBe(2);
});

test('missingSecrets: بيرجع أسماء اللي فاضيين بس', function () {
  const props = {
    store: { BOT_TOKEN: 'x', GEMINI_API_KEY: '', MY_CHAT_ID: '  ' },
    getProperty: function (k) { return this.store[k] === undefined ? null : this.store[k]; }
  };
  expect(missingSecrets(props)).toEqual(['GEMINI_API_KEY', 'MY_CHAT_ID']);
  props.store.GEMINI_API_KEY = 'k'; props.store.MY_CHAT_ID = '1';
  expect(missingSecrets(props)).toEqual([]);
});

test('sharingLevel: ANYONE عام، باللينك لينك، الباقي مقيد، ومجهول لمجهول', function () {
  expect(sharingLevel('ANYONE')).toBe('PUBLIC');
  expect(sharingLevel('ANYONE_WITH_LINK')).toBe('LINK');
  expect(sharingLevel('PRIVATE')).toBe('RESTRICTED');
  expect(sharingLevel('ANYONE_IN_DOMAIN')).toBe('RESTRICTED');
  expect(sharingLevel(undefined)).toBe('UNKNOWN');
});

test('securityVerdicts: المشكلة بتتقال بالاسم، والسليم فضفاض', function () {
  const bad = securityVerdicts({ missing: ['BOT_TOKEN'], tokenRows: 2, sharing: 'LINK',
    webApp: 'enabled', webAppProtected: false });
  expect(bad.length).toBe(4);
  bad.forEach(function (v) { expect(v.problem).toBeTruthy(); });
  expect(bad[0].problem).toContain('BOT_TOKEN');
  expect(bad[1].problem).toContain('scrubLogTokens');
  expect(bad[2].problem).toContain('LINK');
  expect(bad[3].problem).toContain('WEBHOOK_SECRET');

  const good = securityVerdicts({ missing: [], tokenRows: 0, sharing: 'PRIVATE',
    webApp: 'enabled', webAppProtected: true });
  good.forEach(function (v) { expect(v.problem).toBe(''); });
  // الويب اب مقفول خالص = سليم حتى من غير سر
  securityVerdicts({ missing: [], tokenRows: 0, sharing: 'UNKNOWN', webApp: 'disabled', webAppProtected: false })
    .forEach(function (v) { expect(v.problem).toBe(''); });
});

test('scrubLogTokens: التوكن القديم في صفوف اللوق بيتمسح في مكانه والصفوف بتفضل', function () {
  const sh = AppContext.logRepo().open();
  sh.appendRow(['2026-10-10 23:55:16', 'ERROR', 'ERROR', 'FAIL', '', '', '',
    'POLL: Address unavailable: https://api.telegram.org/bot' + FAKE_TOKEN + '/getUpdates']);
  const rowsBefore = sh.getLastRow();
  const hits = scrubLogTokens();
  expect(hits).toBeGreaterThanOrEqual(1);
  expect(sh.getLastRow()).toBe(rowsBefore);                      // nothing deleted
  expect(findBotTokenInRows(AppContext.logRepo().readAll())).toBe(0);   // and nothing left
  expect(scrubLogTokens()).toBe(0);                               // idempotent
  sh.deleteRow(rowsBefore);                                       // 🧹 cleanup
});

test('collectSecurityAudit: بيجمع من الخدمات الحية ومن غير ما يقع لو خدمة ناقصة', function () {
  const a = collectSecurityAudit();
  expect(Array.isArray(a.missing)).toBe(true);
  expect(typeof a.tokenRows).toBe('number');
  expect(['UNKNOWN', 'PRIVATE', 'LINK', 'PUBLIC', 'RESTRICTED'].indexOf(a.sharing) === -1).toBe(false);
  expect(typeof a.webApp).toBe('string');
  expect(typeof a.webAppProtected).toBe('boolean');
});
