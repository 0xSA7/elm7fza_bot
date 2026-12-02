// ═══ v45: اختبارات عين الـ Watcher (GHD): غطاء النشر الاحتياطي ═══
// كل سيناريو من غير شبكة: UrlFetchApp وهمي بيرد حسب اللينك، والتريجرز والبروبيرتيز مسجلة
(function () {
  var origFetch = UrlFetchApp.fetch, origNew = ScriptApp.newTrigger,
      origGet = ScriptApp.getProjectTriggers, origDel = ScriptApp.deleteTrigger;

  // الحالة معمولة من التحميل (مش جوه reset) عشان الـ mock يفضل آمن لأي تيست يشتغل قبلنا
  var S = { calls: [], runs: [], jobs: [], head: 'HEAD1', tl: [], trig: [], lastAfter: 0,
            botAlive: true, commitMsg: 'v47: report from watcher',
            configRaw: 'var CONFIG = { VERSION: 47 }',
            google: { files: [{ name: 'App', type: 'SERVER_JS', source: 'old' }] } };
  function reset() {
    S.calls = []; S.runs = []; S.jobs = []; S.head = 'HEAD1'; S.tl = []; S.trig = []; S.lastAfter = 0;
    S.botAlive = true; S.commitMsg = 'v47: report from watcher';
    S.configRaw = 'var CONFIG = { VERSION: 47 }';
    S.google = { files: [{ name: 'App', type: 'SERVER_JS', source: 'old' }] };
    ['ghd_pending_sha', 'ghd_pending_at', 'ghd_deployed_sha', 'ghd_alerted_sha'].forEach(function (k) {
      PropertiesService.getScriptProperties().deleteProperty(k);
    });
    var p = PropertiesService.getScriptProperties();
    p.setProperty('GH_WEBHOOK_TOKEN', 't0k');
    p.setProperty('GH_PAT', 'pat');
    p.setProperty('MY_CHAT_ID', 'test');
    p.setProperty('BOT_TOKEN', 'x');
  }
  function resp(code, text) {
    return { getResponseCode: function () { return code; }, getContentText: function () { return text; } };
  }
  UrlFetchApp.fetch = function (url, opts) {
    opts = opts || {};
    S.calls.push({ url: url, method: opts.method || 'GET', payload: opts.payload || null });
    if (url.indexOf('api.telegram.org') !== -1) {
      // getMe بتاع تقرير النجاح: مش رسالة، فمش بيتسجل في S.tl
      if (url.indexOf('/getMe') !== -1)
        return resp(200, S.botAlive ? '{"ok":true,"result":{"username":"testbot"}}' : '{"ok":false,"error_code":401}');
      try { S.tl.push(JSON.parse(opts.payload).text); } catch (e) { S.tl.push('?'); }
      return resp(200, '{"ok":true}');
    }
    if (url.indexOf('/commits/') !== -1)
      return resp(200, JSON.stringify({ commit: { message: (S.commitMsg || '') + '\n\nbody' } }));
    if (url.indexOf('/contents/src/Config.js') !== -1) return resp(200, S.configRaw);
    if (url.indexOf('/branches/main') !== -1) return resp(200, JSON.stringify({ commit: { sha: S.head } }));
    if (url.indexOf('/actions/runs?') !== -1) return resp(200, JSON.stringify({ workflow_runs: S.runs }));
    if (url.indexOf('/jobs') !== -1) return resp(200, JSON.stringify({ jobs: [{ steps: S.jobs }] }));
    if (url.indexOf('/contents/src?') !== -1)
      return resp(200, JSON.stringify([{ name: 'App.js', path: 'src/App.js', type: 'file' }]));
    if (url.indexOf('/contents/src/') !== -1) return resp(200, 'new code');
    if (url.indexOf('script.googleapis.com') !== -1) {
      if ((opts.method || 'GET') === 'PUT') { S.google = JSON.parse(opts.payload); return resp(200, JSON.stringify(S.google)); }
      return resp(200, JSON.stringify(S.google));
    }
    // أي حاجة تانية (Gemini، تليجرام بتاع تيستات تانية...): الـ mock الأصلي بتاع الـ harness
    return origFetch(url, opts);
  };
  ScriptApp.newTrigger = function (fn) {
    var c = {
      timeBased: function () { return c; }, everyDays: function () { return c; },
      atHour: function () { return c; }, nearMinute: function () { return c; },
      afterDuration: function (ms) { S.lastAfter = ms; return c; },
      create: function () { var t = { getHandlerFunction: function () { return fn; } }; S.trig.push(t); return t; }
    };
    return c;
  };
  ScriptApp.getProjectTriggers = function () { return S.trig; };
  ScriptApp.deleteTrigger = function (t) { S.trig = S.trig.filter(function (x) { return x !== t; }); };
  ContentService.createTextOutput = function (text) { return { text: text, setMimeType: function () { return this; } }; };
  var W = GitHubWatcher;
  var P = GHD_P;
  function push(sha, files) {
    return { ref: 'refs/heads/main', before: 'bbbbbbb', after: sha,
             commits: [{ added: files.added || [], modified: files.modified || [], removed: files.removed || [] }] };
  }
  function post(payload, token) {
    var r = W.handlePost({ parameter: { token: token || 't0k' }, postData: { contents: JSON.stringify(payload) } });
    return JSON.parse(r.text);
  }
  function puts() { return S.calls.filter(function (c) { return c.method === 'PUT'; }).length; }
  function prop(k) { return PropertiesService.getScriptProperties().getProperty(k); }
  function setPending(sha, minutesAgo) {
    var p = PropertiesService.getScriptProperties();
    p.setProperty(P.PENDING, sha);
    p.setProperty(P.PENDING_AT, String(Date.now() - (minutesAgo || 0) * 60000));
  }
  var RUN_OK = { status: 'completed', conclusion: 'success', path: '.github/workflows/deploy.yml', id: 1, html_url: 'u1' };
  var RUN_BAD = { status: 'completed', conclusion: 'failure', path: '.github/workflows/deploy.yml', id: 2, html_url: 'u2' };

  test('GHD: توكن غلط → رفض ومن غير أي حجز', function () {
    reset();
    var r = post(push('S1', { added: ['src/X.js'] }), 'wrong');
    expect(r.ok).toBe(false);
    expect(S.trig.length).toBe(0);
    expect(prop(P.PENDING)).toBeNull();
  });

  test('GHD: push في docs بس → يتجاهل في سكوت (الكود الفعّال بس اللي يتحرك)', function () {
    reset();
    var r = post(push('S2', { modified: ['docs/USAGE.md', 'README.md', 'tests/test-x.js'] }));
    expect(r.action).toBe('ignored');
    expect(prop(P.PENDING)).toBeNull();
    expect(S.trig.length).toBe(0);
  });

  test('GHD: push على برانش مش main → يتجاهل', function () {
    reset();
    var pl = push('S2b', { added: ['src/X.js'] }); pl.ref = 'refs/heads/dev';
    expect(post(pl).reason).toBe('not main');
    expect(prop(P.PENDING)).toBeNull();
  });

  test('GHD: push مسّ src/ → يسجل الـ sha ويحجز فحص واحد بعد 20 دقيقة', function () {
    reset();
    var r = post(push('S3', { added: ['src/New.js'] }));
    expect(r.action).toBe('scheduled');
    expect(prop(P.PENDING)).toBe('S3');
    expect(S.trig.length).toBe(1);
    expect(S.trig[0].getHandlerFunction()).toBe('ghdCheck');
    expect(S.lastAfter).toBe(20 * 60 * 1000);
  });

  test('GHD: touchesWatchPaths: حذف ملف src أو force push بقايمة فاضية = تغيير', function () {
    expect(W.touchesWatchPaths({ commits: [{ removed: ['src/Old.js'] }] })).toBe(true);
    expect(W.touchesWatchPaths({ commits: [], before: 'a', after: 'b' })).toBe(true);
    expect(W.touchesWatchPaths({ commits: [{ modified: ['docs/A.md'] }] })).toBe(false);
  });

  test('GHD: الفحص → Actions نجح → تقرير تليجرام من هنا ويسجل الـ sha من غير deploy', function () {
    reset(); setPending('S4'); S.runs = [RUN_OK];
    expect(W.check()).toBe('actions deployed it, reported');
    expect(prop(P.DEPLOYED)).toBe('S4');
    expect(prop(P.PENDING)).toBeNull();
    expect(puts()).toBe(0);
    expect(S.tl.length).toBe(1);
    var rep = S.tl[0];
    expect(rep.indexOf('✅ Deploy ناجح') !== -1).toBe(true);
    expect(rep.indexOf('Version 47') !== -1).toBe(true);
    expect(rep.indexOf('@testbot') !== -1).toBe(true);
    expect(rep.indexOf('v47: report from watcher') !== -1).toBe(true);
    expect(rep.indexOf('1 ملف وصلوا') !== -1).toBe(true);
  });

  test('GHD: الفحص → Actions نجح بس getMe فشل → تقرير أصفر والـ deploy بيتسجل عادي', function () {
    reset(); setPending('S9'); S.runs = [RUN_OK]; S.botAlive = false;
    expect(W.check()).toBe('actions deployed it, reported');
    expect(prop(P.DEPLOYED)).toBe('S9');
    expect(puts()).toBe(0);
    expect(S.tl.length).toBe(1);
    expect(S.tl[0].indexOf('🟡 الكود وصل جوجل') !== -1).toBe(true);
    expect(S.tl[0].indexOf('getMe فشل') !== -1).toBe(true);
  });

  test('GHD: تقرير النجاح بيتسامح لو GitHub رجّعت بيانات ناقصة (الرسالة بتوصل على أي حال)', function () {
    reset(); setPending('S10'); S.runs = [RUN_OK];
    S.commitMsg = null; S.configRaw = 'no version here';
    expect(W.check()).toBe('actions deployed it, reported');
    expect(S.tl[0].indexOf('Version ?') !== -1).toBe(true);
    expect(S.tl[0].indexOf('N/A') !== -1).toBe(true);
    expect(prop(P.DEPLOYED)).toBe('S10');
  });

  test('GHD: الفحص → مفيش run والوقت خلص → deploy احتياطي من GAS', function () {
    reset(); setPending('S5', 120); S.runs = [];
    expect(W.check()).toBe('fallback deploy ok');
    expect(puts()).toBe(1);
    expect(S.google.files[0].source).toBe('new code');
    expect(prop(P.DEPLOYED)).toBe('S5');
    expect(S.tl.join('\n').indexOf('Deploy ناحية') !== -1).toBe(true);
    expect(S.trig.length).toBe(0);
  });

  test('GHD: الفحص → run فشل بعد ما التيستز عدّت → deploy احتياطي', function () {
    reset(); setPending('S6'); S.runs = [RUN_BAD]; S.jobs = [{ name: 'Run tests', conclusion: 'success' }];
    expect(W.check()).toBe('fallback deploy ok');
    expect(puts()).toBe(1);
  });

  test('GHD: الفحص → التيستز نفسها حمراء → إنذار بس، مفيش deploy لا من Actions ولا من هنا', function () {
    reset(); setPending('S7'); S.runs = [RUN_BAD]; S.jobs = [{ name: 'Run tests', conclusion: 'failure' }];
    expect(W.check()).toBe('tests failed, alert only');
    expect(puts()).toBe(0);
    expect(S.tl.join('\n').indexOf('حمراء') !== -1).toBe(true);
    expect(prop(P.PENDING)).toBeNull();
  });

  test('GHD: الفحص → مفيش run بس لسه في وقت → يعيد الحجز من غير deploy', function () {
    reset(); setPending('S8'); S.runs = [];
    expect(W.check()).toBe('no run yet, recheck');
    expect(puts()).toBe(0);
    expect(S.trig.length).toBe(1);
    expect(S.lastAfter).toBe(10 * 60 * 1000);
  });

  test('GHD: الفحص → run لسه شغال → يعيد الحجز', function () {
    reset(); setPending('S8b');
    S.runs = [{ status: 'in_progress', conclusion: null, path: '.github/workflows/deploy.yml', id: 3 }];
    expect(W.check()).toBe('run still in_progress, recheck');
    expect(puts()).toBe(0);
  });

  test('GHD: heartbeat → HEAD = آخر deploy → هادي', function () {
    reset(); PropertiesService.getScriptProperties().setProperty(P.DEPLOYED, 'HEAD1');
    S.head = 'HEAD1';
    expect(W.heartbeat()).toBe('in sync');
    expect(S.tl.length).toBe(0);
  });

  test('GHD: heartbeat → HEAD جديد والـ Actions نجح → تقرير وتسجيل (لو الويبهوك فات الفحص العادي)', function () {
    reset(); PropertiesService.getScriptProperties().setProperty(P.DEPLOYED, 'OLD');
    S.head = 'H2'; S.runs = [RUN_OK];
    expect(W.heartbeat()).toBe('actions deployed, reported');
    expect(prop(P.DEPLOYED)).toBe('H2');
    expect(S.tl.length).toBe(1);
    expect(S.tl[0].indexOf('✅ Deploy ناجح') !== -1).toBe(true);
  });

  test('GHD: heartbeat → HEAD جديد ومفيش run → تنبيه مرة واحدة بس لكل commit', function () {
    reset(); PropertiesService.getScriptProperties().setProperty(P.DEPLOYED, 'OLD');
    S.head = 'H3'; S.runs = [];
    expect(W.heartbeat()).toBe('alerted once');
    expect(W.heartbeat()).toBe('already alerted for H3');
    expect(S.tl.length).toBe(1);
  });

  test('GHD: heartbeat → أول تشغيلة من غير sha محفوظ → يرصّ الحالة من غير ضجيج', function () {
    reset(); S.head = 'BOOT';
    expect(W.heartbeat()).toBe('bootstrap: deployed sha set');
    expect(prop(P.DEPLOYED)).toBe('BOOT');
    expect(S.tl.length).toBe(0);
  });

  test('GHD: statusText بيقول ناقص وموجود صح', function () {
    reset();
    var t = W.statusText();
    expect(t.indexOf('GH_PAT: موجود') !== -1).toBe(true);
    expect(t.indexOf('GH_WEBHOOK_TOKEN: موجود') !== -1).toBe(true);
    expect(t.indexOf('0xSA7/elm7fza_bot') !== -1).toBe(true);
  });
})();
