#!/usr/bin/env node
'use strict';

/**
 * run.js: مُشغّل الاختبارات المحلي
 * بيحاكي بيئة Apps Script بـ vm module ويشغّل الاختبارات
 * الاستخدام: node tests/run.js
 * الخروج بـ 1 لو فيه فشل → الـ CI يوقف الـ deploy
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

// ═══════════════ 1) محاكاة خدمات Apps Script ═══════════════

const mockSheetStore = {};

function mockSheet(name) {
  if (!mockSheetStore[name]) mockSheetStore[name] = { data: [], frozen: 0 };
  const store = mockSheetStore[name];

  function ensureRows(upto) {
    while (store.data.length < upto) store.data.push(new Array(12).fill(''));
  }

  return {
    getName: () => name,
    getSheetId: () => 12345,
    getLastRow: () => store.data.length + (store.frozen > 0 ? 0 : 0),
    appendRow: (row) => { store.data.push(row.slice()); },
    getRange: (row, col, numRows, numCols) => ({
      getValues: () => {
        const out = [];
        for (let i = 0; i < (numRows || 1); i++) {
          const r = store.data[row - 1 + i] || [];
          out.push(r.slice(col - 1, col - 1 + (numCols || 1)));
        }
        return out;
      },
      setValues: (vals) => {
        for (let i = 0; i < vals.length; i++) {
          ensureRows(row + i);
          for (let j = 0; j < vals[i].length; j++) {
            if (!store.data[row - 1 + i]) store.data[row - 1 + i] = [];
            store.data[row - 1 + i][col - 1 + j] = vals[i][j];
          }
        }
      },
      setValue: (val) => {
        ensureRows(row);
        if (!store.data[row - 1]) store.data[row - 1] = [];
        store.data[row - 1][col - 1] = val;
      },
      setFontWeight: () => {}
    }),
    deleteRow: (row) => { store.data.splice(row - 1, 1); },
    deleteRows: (row, count) => { store.data.splice(row - 1, count); },
    setFrozenRows: (n) => { store.frozen = n; },
    clear: () => { store.data = []; },
    getCharts: () => [],
    newChart: () => { throw new Error('charts غير مدعومة في الاختبارات'); },
    insertChart: () => {},
    removeChart: () => {},
    setColumnWidth: () => {}
  };
}

const mockProps = {};

// 💾 v48: فولدر درايف كامل الشكل · بيدعم النسخ اليومية والتنظيف
const mockDriveFolder = {
  _name: 'WalletBot DB',
  _id: 'mock-folder',
  _seq: 0,
  _files: {},   // id → { id, name, trashed }
  getId() { return this._id; },
  getName() { return this._name; },
  _live() {
    return Object.keys(this._files)
      .map(k => this._files[k])
      .filter(f => !f.trashed);
  },
  getFiles() {
    const live = this._live(); let i = 0;
    return { hasNext: () => i < live.length, next: () => mockDriveFile(live[i++]) };
  },
  getFilesByName(name) {
    const live = this._live().filter(f => f.name === name); let i = 0;
    return { hasNext: () => i < live.length, next: () => mockDriveFile(live[i++]) };
  },
  createFile(name) {
    // بيقبل اسم نص أو blob شايل اسمه (زي Drive: createFile(blob))
    const n = typeof name === 'string' ? name : (name && name._name) || 'blob';
    const id = 'file-' + (++this._seq);
    this._files[id] = { id: id, name: String(n), trashed: false };
    return mockDriveFile(this._files[id]);
  },
  // 📸 نسخة كاملة: بتنشئ ملف جديد بنفس الاسم في نفس الفولدر (زي Drive بالظبط)
  addCopy(name) { return this.createFile(name); }
};

// ملف درايف: الواجهة اللي BackupService بيستخدمها
function mockDriveFile(rec) {
  return {
    getId: () => rec.id,
    getName: () => rec.name,
    getSize: () => 1024,
    setTrashed: (v) => { rec.trashed = !!v; },
    setContent: () => {},
    makeCopy: (name, folder) => (folder || mockDriveFolder).addCopy(name)
  };
}

// 📄 محتوى الملف اللي هيترمل في اختبارات الصوت/الصور/CSV
const __mockDownload = { text: '' };

// 🔍 سجل كل نداءات UrlFetchApp (رسايل تليجرام بتيجي بعد الـ AI فبتغطيه ·
//    التيستز بتدور في السجل كله مش آخر نداء بس)
const __mockFetchLog = { calls: [] };

const mocks = {
  __mockDownload: __mockDownload,       // 📄 متاح للتيستز: محتوى الملف المترمل
  __mockFetchLog: __mockFetchLog,       // 🔍 متاح للتيستز: سجل نداءات UrlFetchApp
  mockDriveFolder: mockDriveFolder,     // 💾 متاح للتيستز: فولدر درايف الوهمي
  console: { log: () => {}, warn: () => {}, error: () => {} }, // كتم Apps Script logs
  Logger:  { log: () => {} },

  Session: { getScriptTimeZone: () => 'Africa/Cairo' },

  Utilities: {
    formatDate: (d, tz, fmt) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      if (fmt === 'yyyy-MM') return y + '-' + m;
      if (fmt === 'yyyy-MM-dd HH:mm:ss')
        return y + '-' + m + '-' + day + ' ' +
               String(d.getHours()).padStart(2, '0') + ':' +
               String(d.getMinutes()).padStart(2, '0') + ':00';
      if (fmt === "yyyy-MM-dd'T'HH:mm:ss")
        return y + '-' + m + '-' + day + 'T00:00:00';
      return y + '-' + m + '-' + day;
    },
    base64Encode: (s) => Buffer.from(s).toString('base64'),
    sleep: () => {},
    // 🗜️ البlobs بتحمل اسمها عشان writeCompressed يسمي الملف صح (زي GAS)
    newBlob: (content, type, name) => ({ _name: name || 'blob', getDataAsString: () => String(content) }),
    gzip: (blob, name) => ({ _name: name || 'blob.gz' }),
    ungzip: () => ({ getDataAsString: () => '' })
  },

  SpreadsheetApp: {
    getActiveSpreadsheet: () => ({
      getId: () => 'mock-spreadsheet-id',
      getUrl: () => 'https://sheets.example.com/fake',
      getSheetByName: (n) => mockSheetStore[n] ? mockSheet(n) : null,
      insertSheet: (n) => mockSheet(n)
    })
  },

  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => mockProps[k] !== undefined ? mockProps[k] : null,
      setProperty: (k, v) => { mockProps[k] = String(v); },
      deleteProperty: (k) => { delete mockProps[k]; }
    })
  },

  CacheService: {
    getScriptCache: () => ({
      get: () => null,
      put: () => {}
    })
  },

  LockService: {
    getScriptLock: () => ({
      tryLock: () => true,
      waitLock: () => true,
      releaseLock: () => {}
    })
  },

  ScriptApp: {
    getProjectTriggers: () => [],
    // سلسلة مرنة: أي ميثود بترجع نفسها و create بترجع تريجر وهمي (زي GAS)
    newTrigger: (fn) => {
      const chain = {
        timeBased: () => chain, afterDuration: () => chain, everyMinutes: () => chain,
        everyDays: () => chain, atHour: () => chain, nearMinute: () => chain,
        create: () => ({ getHandlerFunction: () => fn })
      };
      return chain;
    },
    deleteTrigger: () => {},
    getScriptId: () => 'mock-script-id',
    getOAuthToken: () => 'mock-google-token'
  },

  DriveApp: {
    // 💾 v48: فولدر درايف حقيقي شكلاً · بيدعم النسخ الكاملة (makeCopy) و
    //    التعداد بالاسم والحذف للطاشة، عشان اختبارات الباكاب الكامل
    getFoldersByName: (name) => {
      if (mockDriveFolder._name === name) return { hasNext: () => true, next: () => mockDriveFolder };
      return { hasNext: () => false };
    },
    createFolder: (name) => { mockDriveFolder._name = name; return mockDriveFolder; },
    getFolderById: (id) => mockDriveFolder,
    // الملف الأصلي (السبريدشيت نفسه) بيتعمله نسخ · دايماً موجود في الوهمي
    getFileById: (id) => mockDriveFile({ id: id, name: 'spreadsheet-copy-source', trashed: false })
  },

  UrlFetchApp: {
    fetch: (url, options) => {
      const u = String(url);
      __mockFetchLog.calls.push({
        url: u,
        payload: options && options.payload ? String(options.payload) : ''
      });
      // 📄 تحميل ملفات تليجرام (الصوت/الصور/CSV في الاختبارات)
      if (u.indexOf('/file/') !== -1)
        return { getResponseCode: () => 200, getContentText: () => __mockDownload.text,
                 getBlob: () => ({ getDataAsString: () => __mockDownload.text, getBytes: () => [] }) };
      if (u.indexOf('getFile') !== -1)
        return { getResponseCode: () => 200, getContentText: () => '{"ok":true,"result":{"file_path":"docs/file.csv"}}' };
      return { getResponseCode: () => 200, getContentText: () => '{"ok":true}' };
    }
  },

  Charts: { ChartType: { PIE: 'PIE', COLUMN: 'COLUMN', BAR: 'BAR', LINE: 'LINE' } },

  ContentService: { createTextOutput: () => ({}) }
};

// ═══════════════ 2) تحميل ملفات المشروع ═══════════════

const root = path.join(__dirname, '..');
const context = vm.createContext(mocks);

// الترتيب مهم، كل ملف بيعتمد على اللي قبله
// (على GAS نفسها الترتيب مش مهم: كل الملفات بتنزل في global scope واحد
//  ومفيش أي تنفيذ top-level بيعتمد على ملف تاني، بس نحافظ على نفس الترتيب هنا)
const loadOrder = [
  'src/Config.js', 'src/Strings.js', 'src/Changelog.js', 'src/Core.js', 'src/Models.js',
  'src/Repositories.js', 'src/IntentRouter.js', 'src/FinanceService.js', 'src/IntelligenceService.js',
  'src/TelegramClient.js', 'src/GeminiClient.js', 'src/Router.js', 'src/Commands.js',
  'src/RetryQueue.js', 'src/PollingEngine.js', 'src/DashboardService.js',
  'src/BackupService.js', 'src/GitHubWatcher.js', 'src/Migrations.js', 'src/AppContext.js', 'src/App.js'
];

for (const file of loadOrder) {
  const fp = path.join(root, file);
  if (fs.existsSync(fp)) {
    vm.runInContext(fs.readFileSync(fp, 'utf8'), context, { filename: file });
  }
}

// ═══ 2.5) قايمة كل ملفات الكود في src/: عشان اختبار حارس الشرطة الطويلة ═══
context.__repoFiles = [];
fs.readdirSync(path.join(root, 'src')).filter(f => f.endsWith('.js'))
  .forEach(f => context.__repoFiles.push({ name: 'src/' + f, body: fs.readFileSync(path.join(root, 'src', f), 'utf8') }));
fs.readdirSync(__dirname).filter(f => f.startsWith('test-') && f.endsWith('.js'))
  .forEach(f => context.__repoFiles.push({ name: 'tests/' + f, body: fs.readFileSync(path.join(__dirname, f), 'utf8') }));
['deploy.sh'].forEach(f => context.__repoFiles.push({ name: f, body: fs.readFileSync(path.join(root, f), 'utf8') }));
fs.readdirSync(path.join(root, '.ci'), { withFileTypes: true }).filter(d => d.isFile()).map(d => d.name)
  .forEach(f => context.__repoFiles.push({ name: '.ci/' + f, body: fs.readFileSync(path.join(root, '.ci', f), 'utf8') }));
const wfDir = path.join(root, '.github', 'workflows');
if (fs.existsSync(wfDir)) fs.readdirSync(wfDir).filter(f => f.endsWith('.yml'))
  .forEach(f => context.__repoFiles.push({ name: '.github/workflows/' + f, body: fs.readFileSync(path.join(wfDir, f), 'utf8') }));

// ═══════════════ 3) إطار الاختبار البسيط ═══════════════

vm.runInContext(`
  var __tests = [];
  var test = function(name, fn) { __tests.push({ name: name, fn: fn }); };
  var expect = function(actual) {
    return {
      toBe: function(exp) {
        if (actual !== exp)
          throw new Error('expected "' + JSON.stringify(exp) + '" got "' + JSON.stringify(actual) + '"');
      },
      toEqual: function(exp) {
        if (JSON.stringify(actual) !== JSON.stringify(exp))
          throw new Error('expected ' + JSON.stringify(exp) + ' got ' + JSON.stringify(actual));
      },
      toBeTruthy: function() {
        if (!actual) throw new Error('expected truthy, got: ' + JSON.stringify(actual));
      },
      toBeNull: function() {
        if (actual !== null) throw new Error('expected null, got: ' + JSON.stringify(actual));
      },
      toContain: function(exp) {
        if (String(actual).indexOf(exp) === -1)
          throw new Error('expected to contain "' + exp + '", got: ' + JSON.stringify(actual));
      },
      toBeGreaterThanOrEqual: function(exp) {
        if (!(actual >= exp))
          throw new Error('expected >= ' + exp + ', got: ' + actual);
      },
      get not() {
        var self = this;
        return {
          toBe: function(exp) {
            if (actual === exp) throw new Error('expected NOT to be "' + exp + '"');
          },
          toBeNull: function() {
            if (actual === null) throw new Error('expected NOT null');
          },
          toContain: function(exp) {
            if (String(actual).indexOf(exp) !== -1)
              throw new Error('expected NOT to contain "' + exp + '", but it does');
          }
        };
      }
    };
  };
`, context);

// ═══════════════ 4) تشغيل ملفات الاختبار ═══════════════

const testFiles = fs.readdirSync(__dirname)
  .filter(f => f.startsWith('test-') && f.endsWith('.js'))
  .sort();

let passed = 0, failed = 0;

for (const tf of testFiles) {
  console.log('\n📁 ' + tf.replace('test-', '').replace('.js', ''));
  vm.runInContext(fs.readFileSync(path.join(__dirname, tf), 'utf8'), context, { filename: tf });

  const tests = vm.runInContext('__tests.splice(0)', context);
  for (const t of tests) {
    try {
      t.fn();
      passed++;
      console.log('  ✅ ' + t.name);
    } catch (e) {
      failed++;
      console.log('  ❌ ' + t.name);
      console.log('     ' + e.message);
    }
  }
}

// ═══════════════ 5) النتيجة ═══════════════

console.log('\n' + '═'.repeat(50));
console.log('📊 ' + passed + ' passed | ' + failed + ' failed | ' + (passed + failed) + ' total');
if (failed > 0) {
  console.log('❌ TESTS FAILED، الـ deploy متوقف');
  process.exit(1);
}
console.log('✅ ALL TESTS PASSED');