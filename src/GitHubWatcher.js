// ═══════════════ عين الـ Watcher (GHD) ═══════════════
// الطبقة: Watcher · غطاء احتياطي فوق خط النشر
//
// الفكرة: GitHub هو اللي بينادي (webhook) لما src/ تتغير، مش احنا نسأل كل شوية.
//   1) doPost يستلم الـ push: لو مفيش src/ في التغيير بيعدّي في سكوت.
//      لو فيه src/ بيسجّل الـ sha ويحجز فحص واحد بعد 20 دقيقة (تريجر one-shot بيمسح نفسه)
//   2) الفحص بيسأل GitHub: الـ run بتاع الـ sha ده عمل إيه؟
//        نجح                                        → تقرير تليجرام من هنا (التقرير انتقل من Actions v47) ويسجّل آخر sha مندبلوي
//        فشل بعد ما التيستز عدّت (auth/push/verify) → deploy احتياطي من هنا
//        مفيش run خالص (workflow تعطل أو GitHub وقع)  → deploy احتياطي من هنا
//        التيستز نفسها فشلت                        → إنذار بس، مفيش deploy (نفس قاعدة الـ Actions)
//   3) ghdHeartbeat مرة كل يوم: لو HEAD على GitHub غير آخر sha مندبلوي بيصحّى مرة واحدة لكل commit
//
// الأمان: Apps Script مش بيوصّله request headers، فـ HMAC مش ممكن تقنياً.
//        البديل: token سري في اللينك نفسه (GH_WEBHOOK_TOKEN).
//        قبل أي deploy احتياطي: snapshot كامل للكود الحالي على Drive (فولدر GHD snapshots)
//
// الإعداد (مرة واحدة، التفاصيل في docs/SETUP.md):
//   Script Properties: GH_PAT (fine-grained، read-only، صلاحية سنة) + GH_WEBHOOK_TOKEN
//   Deploy كـ Web app → حط الـ /exec?token=... في GitHub → Settings → Webhooks (push)
//   شغّل ghdSetup مرة من المحرر (بيعمل تريجر ghdHeartbeat اليومي)

const GHD_CFG = {
  REPO: '0xSA7/elm7fza_bot',   // ممكن تتجاوزها بـ Script Property GH_REPO
  BRANCH: 'main',
  WATCH_PATHS: ['src/'],       // الكود الفعّال بس: docs وtests وREADME مش بيزعلوا حاجة
  WORKFLOW_PATH: '.github/workflows/deploy.yml',
  CHECK_DELAY_MIN: 20,         // ندي الـ Actions فرصته الأول
  RECHECK_MIN: 10,             // لو الـ run لسه شغال نرجع نسأل بعد كده
  MAX_WAIT_MIN: 90,            // أقصى انتظار قبل ما نعمل deploy احتياطي
  AUTO_DEPLOY_ON_HEARTBEAT: false,   // الـ heartbeat اليومي بينبّه بس من غير deploy
  SNAPSHOT_FOLDER: 'GHD snapshots'
};

const GHD_P = {
  PENDING: 'ghd_pending_sha',
  PENDING_AT: 'ghd_pending_at',
  DEPLOYED: 'ghd_deployed_sha',
  ALERTED: 'ghd_alerted_sha'
};

const GitHubWatcher = {
  // ── إعدادات + Properties ──
  cfg: function () {
    const p = PropertiesService.getScriptProperties();
    const repo = p.getProperty('GH_REPO') || GHD_CFG.REPO;
    return Object.assign({}, GHD_CFG, { REPO: repo });
  },
  props: function () { return PropertiesService.getScriptProperties(); },

  // ── مدخل الويبهوك: App.doPost بيحوله هنا لو اللينك فيه ?token= ──
  handlePost: function (e) {
    const p = this.props();
    const token = (e && e.parameter && e.parameter.token) || '';
    const expected = p.getProperty('GH_WEBHOOK_TOKEN') || '';
    if (!expected || !token || token !== expected) {
      return this._out({ ok: false, error: 'bad token' });
    }
    let payload;
    try { payload = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
    catch (err) { return this._out({ ok: false, error: 'bad json' }); }

    // البرانش الغلط أو حذف برانش: مالناش دعوة
    if (!payload.ref || payload.ref !== 'refs/heads/' + this.cfg().BRANCH || !payload.after ||
        /^[0]+$/.test(payload.after)) {
      return this._out({ ok: true, action: 'ignored', reason: 'not main' });
    }
    if (!this.touchesWatchPaths(payload)) {
      return this._out({ ok: true, action: 'ignored', reason: 'no src change' });
    }
    // فيه src/: سجّل واستنى الـ Actions
    p.setProperty(GHD_P.PENDING, payload.after);
    p.setProperty(GHD_P.PENDING_AT, String(Date.now()));
    this.scheduleCheck(this.cfg().CHECK_DELAY_MIN);
    return this._out({ ok: true, action: 'scheduled', sha: payload.after, checkInMin: this.cfg().CHECK_DELAY_MIN });
  },

  // ── هل التغيير مسّ الكود الفعّال؟ ──
  touchesWatchPaths: function (payload) {
    const paths = this.cfg().WATCH_PATHS;
    const hit = function (list) {
      return (list || []).some(function (f) {
        return paths.some(function (w) { return String(f).indexOf(w) === 0; });
      });
    };
    const commits = payload.commits || [];
    for (let i = 0; i < commits.length; i++) {
      if (hit(commits[i].added) || hit(commits[i].modified) || hit(commits[i].removed)) return true;
    }
    // GitHub بيقصّ القايمة لـ 20 commit: لو فاضية والـ sha اتغيّر فالأضمن إننا نفترض إن فيه تغيير
    if (commits.length === 0 && payload.before && payload.after && payload.before !== payload.after) return true;
    return false;
  },

  // ── تريجر الفحص الواحد (one-shot): بينشأ وب يمسح نفسه بعد ما يشتغل ──
  scheduleCheck: function (minutes) {
    this.clearCheckTriggers();
    ScriptApp.newTrigger('ghdCheck').timeBased().afterDuration(minutes * 60 * 1000).create();
  },
  clearCheckTriggers: function () {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t && t.getHandlerFunction && t.getHandlerFunction() === 'ghdCheck') ScriptApp.deleteTrigger(t);
    });
  },

  // ── الفحص: بيرد بنص قصير عشان التيستز واللوج ──
  check: function () {
    const p = this.props();
    const cfg = this.cfg();
    const sha = p.getProperty(GHD_P.PENDING);
    this.clearCheckTriggers();
    if (!sha) return 'nothing pending';
    const startedAt = Number(p.getProperty(GHD_P.PENDING_AT) || Date.now());
    const elapsedMin = Math.round((Date.now() - startedAt) / 60000);

    const run = this.getRunForSha(sha);
    if (!run) {
      if (elapsedMin < cfg.MAX_WAIT_MIN) { this.scheduleCheck(cfg.RECHECK_MIN); return 'no run yet, recheck'; }
      return this.fallbackDeploy(sha, 'مفيش workflow run للـ sha ده خالص (workflow تعطل أو GitHub وقع)');
    }
    if (run.status !== 'completed') {
      if (elapsedMin < cfg.MAX_WAIT_MIN) { this.scheduleCheck(cfg.RECHECK_MIN); return 'run still ' + run.status + ', recheck'; }
      return this.fallbackDeploy(sha, 'الـ run فضل ' + run.status + ' أكتر من ' + cfg.MAX_WAIT_MIN + ' دقيقة');
    }
    if (run.conclusion === 'success') {
      this.reportSuccess(run, sha);
      this.markDeployed(sha);
      return 'actions deployed it, reported';
    }
    if (run.conclusion === 'cancelled') {
      this.alert('⚠️ Deploy ' + this.short(sha) + ' اتلغى في Actions.\n' + this.runLink(run) + '\nمفيش deploy مني، راجع بنفسك.');
      this.clearPending();
      return 'cancelled, alerted';
    }
    // فشل: التيستز عدّت ولا لأ؟
    if (this.testsStepPassed(run.id)) {
      return this.fallbackDeploy(sha, 'الـ run فشل بعد ما التيستز عدّت (مشكلة auth أو push أو verify)');
    }
    this.alert('🚨 الكود الجديد ' + this.short(sha) + ' التيستز بتاعته حمراء.\nمفيش deploy: لا من Actions ولا مني.\n' + this.runLink(run));
    this.clearPending();
    return 'tests failed, alert only';
  },

  // ── الـ watchdog اليومي: مرة واحدة لكل commit، من غير spam ──
  heartbeat: function () {
    const p = this.props();
    const cfg = this.cfg();
    const head = this.getBranchHead();
    if (!head) return 'github unreachable, silent';
    const deployed = p.getProperty(GHD_P.DEPLOYED);
    if (!deployed) { this.markDeployed(head); return 'bootstrap: deployed sha set'; }   // أول تشغيلة: نرصّ الحالة من غير ضجيج
    if (head === deployed) return 'in sync';
    const run = this.getRunForSha(head);
    if (run && run.status !== 'completed') return 'run still ' + run.status;
    if (run && run.conclusion === 'success') { this.reportSuccess(run, head); this.markDeployed(head); return 'actions deployed, reported'; }
    if (p.getProperty(GHD_P.ALERTED) === head) return 'already alerted for ' + this.short(head);
    if (cfg.AUTO_DEPLOY_ON_HEARTBEAT && (!run || this.testsStepPassed(run.id))) {
      p.setProperty(GHD_P.PENDING, head);
      p.setProperty(GHD_P.PENDING_AT, String(Date.now() - (cfg.MAX_WAIT_MIN + 1) * 60000));
      return this.fallbackDeploy(head, 'Heartbeat: HEAD مش مندبلوي والـ Actions ما عملتش حاجة');
    }
    const why = !run ? 'مفيش run خالص' : 'الـ run ' + run.conclusion;
    this.alert('🧭 Watchdog: HEAD على GitHub (' + this.short(head) + ') غير آخر deploy (' + this.short(deployed) + ') و' + why + '.\n' +
      (run ? this.runLink(run) : 'شغّل deploy يدوي أو شوف الـ Actions.') + '\n(التنبيه ده مرة واحدة لهذا الـ commit)');
    p.setProperty(GHD_P.ALERTED, head);
    return 'alerted once';
  },

  // ── Deploy احتياطي من GAS: snapshot للقديم → نزّل snapshot من GitHub → ارفع → تحقق ──
  fallbackDeploy: function (sha, reason) {
    const cfg = this.cfg();
    this.alert('🟠 Watcher: ' + reason + '.\nهعمل deploy احتياطي لـ ' + this.short(sha) + ' من GAS.');
    const snap = this.snapshotCurrent();
    if (!snap) {
      this.alert('🚨 ماقدرتش آخد snapshot للكود الحالي على Google (صلاحية script.projects ناقصة أو Google وقع). deploy اتأجل، ما فيش حاجة اتهامنت.');
      return 'snapshot failed, aborted';
    }
    const files = this.fetchSrcSnapshot(sha);
    if (!files || files.error) {
      this.alert('🚨 ماقدرتش نزّل src/ من GitHub لـ ' + this.short(sha) + ': ' + (files && files.error) + '. deploy اتأجل.');
      return 'snapshot download failed, aborted';
    }
    const res = this.deployToGoogle(files);
    if (!res.ok) {
      this.alert('🚨 رفع الكود لجوجل فشل أو التحقق ما طابقش (' + res.detail + ').\n Snapshot القديم موجود: ' + snap + '\nراجع يدوي.');
      return 'deploy failed: ' + res.detail;
    }
    this.markDeployed(sha);
    this.alert('✅ Deploy ناحية (fallback من GAS) · ' + files.length + ' ملف · ' + this.short(sha) +
      '\n☁️ مطابق 100% بعد التحقق · Snapshot القديم: ' + snap);
    return 'fallback deploy ok';
  },

  // ── GitHub API ──
  gh: function (method, path, opts) {
    const cfg = this.cfg();
    const pat = this.props().getProperty('GH_PAT') || '';
    const url = 'https://api.github.com/repos/' + cfg.REPO + path;
    const params = {
      method: method,
      muteHttpExceptions: true,
      headers: Object.assign({ 'Authorization': 'Bearer ' + pat, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, (opts && opts.headers) || {})
    };
    const r = UrlFetchApp.fetch(url, params);
    const text = r.getContentText();
    return { status: r.getResponseCode(), text: text, data: (opts && opts.raw) ? text : this._json(text) };
  },
  getBranchHead: function () {
    const r = this.gh('GET', '/branches/' + this.cfg().BRANCH);
    return (r.data && r.data.commit && r.data.commit.sha) || null;
  },
  getRunForSha: function (sha) {
    const r = this.gh('GET', '/actions/runs?head_sha=' + encodeURIComponent(sha) + '&per_page=20');
    const runs = (r.data && r.data.workflow_runs) || [];
    for (let i = 0; i < runs.length; i++) {
      if (runs[i].path === this.cfg().WORKFLOW_PATH) return runs[i];
    }
    return null;
  },
  testsStepPassed: function (runId) {
    const r = this.gh('GET', '/actions/runs/' + runId + '/jobs');
    const jobs = (r.data && r.data.jobs) || [];
    for (let j = 0; j < jobs.length; j++) {
      const steps = jobs[j].steps || [];
      for (let s = 0; s < steps.length; s++) {
        if (String(steps[s].name || '').toLowerCase().indexOf('run tests') !== -1) {
          return steps[s].conclusion === 'success';
        }
      }
    }
    return false;
  },
  runLink: function (run) { return '🔗 ' + (run && run.html_url ? run.html_url : 'Actions'); },

  // ── تقرير النجاح (v47: انتقل من خطوة .ci/notify.sh في Actions إلى هنا) ──
  // بيجيب بنفسه: رسالة الكوميت + رقم النسخة من Config.js عند الـ sha + عدد ملفات src/ + getMe
  // أفضل جهد: أي فشل في التجميع أو الإرسال مبيمنعش تسجيل الـ deploy
  // (النجاح متأكد أصلاً من verify بتاع Actions، والتقرير بس رفاهية فوقه)
  reportSuccess: function (run, sha) {
    try {
      const info = this.collectReportInfo(sha);
      const bot = this.botHealth();
      let text;
      if (bot.alive) {
        text = '✅ Deploy ناجح · Version ' + info.version +
          '\n\n📦 ' + this.short(sha) + ' · ' + info.msg +
          '\n☁️ Google Apps Script: ' + info.files + ' ملف وصلوا ومطابقين 100%' +
          '\n🤖 البوت @' + bot.name + ': حي وشغال' +
          '\n' + this.runLink(run);
      } else {
        // في Actions كان ده بيحوّل الـ run نفسها لحمرا؛ هنا الـ run بتفضل خضرا
        // (الكود وصل فعلاً) والمشكلة بتتعرض في التقرير بس
        text = '🟡 الكود وصل جوجل بس البوت مش بيرد!\n\n📦 ' + this.short(sha) + ' · ' + info.msg +
          ' · Version ' + info.version +
          '\n🤖 getMe فشل: راجع BOT_TOKEN أو الشبكة' +
          '\n' + this.runLink(run);
      }
      this.alert(text);
    } catch (e) { Logger.log('GHD: report failed (deploy recorded anyway): ' + e); }
  },
  collectReportInfo: function (sha) {
    const out = { msg: 'N/A', version: '?', files: '?' };
    const c = this.gh('GET', '/commits/' + encodeURIComponent(sha));
    if (c.status === 200 && c.data && c.data.commit && c.data.commit.message) {
      const first = String(c.data.commit.message).split('\n')[0].trim();
      if (first) out.msg = first;
    }
    const conf = this.gh('GET', '/contents/src/Config.js?ref=' + encodeURIComponent(sha),
      { raw: true, headers: { 'Accept': 'application/vnd.github.raw' } });
    if (conf.status === 200 && conf.data) {
      const m = String(conf.data).match(/VERSION:\s*([\d.]+)/);
      if (m) out.version = m[1];
    }
    const list = this.gh('GET', '/contents/src?ref=' + encodeURIComponent(sha));
    if (list.status === 200 && Array.isArray(list.data)) {
      out.files = list.data.filter(function (e) {
        return e && e.type === 'file' && (/\.js$/.test(e.name) || e.name === 'appsscript.json');
      }).length;
    }
    return out;
  },
  botHealth: function () {
    try {
      const token = this.props().getProperty('BOT_TOKEN') || '';
      if (!token) return { alive: false, name: '?' };
      const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/getMe', { muteHttpExceptions: true });
      const d = this._json(r.getContentText());
      if (d && d.ok && d.result && d.result.username) return { alive: true, name: d.result.username };
      return { alive: false, name: '?' };
    } catch (e) { return { alive: false, name: '?' }; }
  },
  fetchSrcSnapshot: function (sha) {
    const cfg = this.cfg();
    const list = this.gh('GET', '/contents/' + cfg.WATCH_PATHS[0].replace(/\/$/, '') + '?ref=' + encodeURIComponent(sha));
    if (list.status !== 200 || !Array.isArray(list.data)) return { error: 'HTTP ' + list.status + ' على src/' };
    const files = [];
    for (let i = 0; i < list.data.length; i++) {
      const entry = list.data[i];
      if (entry.type !== 'file') continue;
      const isJs = /\.js$/.test(entry.name);
      const isManifest = entry.name === 'appsscript.json';
      if (!isJs && !isManifest) continue;
      const f = this.gh('GET', '/contents/' + entry.path + '?ref=' + encodeURIComponent(sha),
        { raw: true, headers: { 'Accept': 'application/vnd.github.raw' } });
      if (f.status !== 200) return { error: 'HTTP ' + f.status + ' على ' + entry.path };
      files.push({ name: isJs ? entry.name.replace(/\.js$/, '') : 'appsscript', type: isJs ? 'SERVER_JS' : 'JSON', source: f.data });
    }
    return files.length ? files : { error: 'src/ فاضية' };
  },

  // ── Google Script API ──
  scriptApi: function (method, body) {
    const id = ScriptApp.getScriptId();
    const r = UrlFetchApp.fetch('https://script.googleapis.com/v1/projects/' + id + '/content', {
      method: method,
      muteHttpExceptions: true,
      contentType: 'application/json',
      headers: { 'Authorization': 'Bearer ' + ScriptApp.getOAuthToken() },
      payload: body ? JSON.stringify(body) : undefined
    });
    return { status: r.getResponseCode(), data: this._json(r.getContentText()) };
  },
  snapshotCurrent: function () {
    try {
      const cur = this.scriptApi('GET');
      if (cur.status !== 200 || !cur.data || !cur.data.files) return null;
      const it = DriveApp.getFoldersByName(this.cfg().SNAPSHOT_FOLDER);
      const folder = it.hasNext() ? it.next() : DriveApp.createFolder(this.cfg().SNAPSHOT_FOLDER);
      const d = new Date();
      const name = 'ghd-snapshot-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
        String(d.getDate()).padStart(2, '0') + '_' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + '.json';
      const f = folder.createFile(name, JSON.stringify(cur.data), 'application/json');
      return name;
    } catch (err) { return null; }
  },
  deployToGoogle: function (files) {
    const put = this.scriptApi('PUT', { files: files });
    if (put.status !== 200 || !put.data || put.data.error) {
      return { ok: false, detail: 'HTTP ' + put.status + ' ' + ((put.data && put.data.error && put.data.error.message) || '') };
    }
    // التحقق: ننزل تاني ونقارن بايت بايت
    const back = this.scriptApi('GET');
    if (back.status !== 200 || !back.data || !back.data.files) return { ok: false, detail: 'verify GET HTTP ' + back.status };
    const map = {};
    back.data.files.forEach(function (f) { map[f.name] = f.source; });
    const bad = [];
    files.forEach(function (f) { if (map[f.name] !== f.source) bad.push(f.name); });
    return bad.length ? { ok: false, detail: 'mismatch: ' + bad.join(', ') } : { ok: true };
  },

  // ── الحالة ──
  markDeployed: function (sha) {
    const p = this.props();
    p.setProperty(GHD_P.DEPLOYED, sha);
    this.clearPending();
  },
  clearPending: function () {
    const p = this.props();
    p.deleteProperty(GHD_P.PENDING);
    p.deleteProperty(GHD_P.PENDING_AT);
  },
  alert: function (text) {
    const p = this.props();
    const chatId = p.getProperty('MY_CHAT_ID');
    if (chatId) AppContext.telegram().send(chatId, text);
    Logger.log('GHD: ' + text);
  },
  short: function (sha) { return String(sha || '').slice(0, 7); },
  _json: function (text) { try { return JSON.parse(text); } catch (e) { return null; } },
  _out: function (obj) {
    const o = ContentService.createTextOutput(JSON.stringify(obj));
    if (o && o.setMimeType && ContentService.MimeType) o.setMimeType(ContentService.MimeType.JSON);
    return o;
  },

  // ── أوامر من المحرر ──
  setup: function () {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t && t.getHandlerFunction && t.getHandlerFunction() === 'ghdHeartbeat') ScriptApp.deleteTrigger(t);
    });
    ScriptApp.newTrigger('ghdHeartbeat').timeBased().atHour(10).nearMinute(0).everyDays(1).create();
    const msg = '👁 Watcher جاهز: تريجر ghdHeartbeat يومي الساعة 10.\n' +
      'الخطوة الباقية: Deploy كـ Web app، وحط اللينك في GitHub Webhooks (docs/SETUP.md).\n' + this.statusText();
    Logger.log(msg);
    const chatId = this.props().getProperty('MY_CHAT_ID');
    if (chatId) AppContext.telegram().send(chatId, msg);
    return msg;
  },
  statusText: function () {
    const p = this.props();
    const cfg = this.cfg();
    const triggers = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction ? t.getHandlerFunction() : '?'; });
    return 'GHD status:' +
      '\n• repo: ' + cfg.REPO + ' (' + cfg.BRANCH + ')' +
      '\n• GH_PAT: ' + (p.getProperty('GH_PAT') ? 'موجود' : 'ناقص') +
      '\n• GH_WEBHOOK_TOKEN: ' + (p.getProperty('GH_WEBHOOK_TOKEN') ? 'موجود' : 'ناقص') +
      '\n• pending: ' + (p.getProperty(GHD_P.PENDING) || 'لا') +
      '\n• deployed: ' + (p.getProperty(GHD_P.DEPLOYED) || 'لا') +
      '\n• triggers: ' + triggers.join(', ');
  }
};

// ── نقاط الدخول اللي التريجرز بتناديها ──
function ghdCheck() { return GitHubWatcher.check(); }
function ghdHeartbeat() { return GitHubWatcher.heartbeat(); }
function ghdSetup() { return GitHubWatcher.setup(); }
function ghdStatus() { var t = GitHubWatcher.statusText(); Logger.log(t); return t; }
