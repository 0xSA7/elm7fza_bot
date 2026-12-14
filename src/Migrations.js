// ═══════════════ Migrations ═══════════════
// Layer: Entry/one-time · old-data conversions, run manually once from the editor
// 🔄 run once after updating: converts old data to English
function migrateToEnglish() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1) Transactions: headers + every Arabic category (even ones recorded after a previous migration)
  const tx = ss.getSheetByName('Transactions');
  if (tx) {
    if (String(tx.getRange(1, 1).getValue()).trim() === 'التاريخ') {
      tx.getRange(1, 1, 1, CONFIG.TX_HEADERS.length).setValues([CONFIG.TX_HEADERS]);
    }
    const last = tx.getLastRow();
    if (last >= 2) {
      const data = tx.getRange(2, 1, last - 1, 9).getValues();
      let changed = 0;
      for (let r = 0; r < data.length; r++) {
        const en = CONFIG.CATEGORY_AR_EN[String(data[r][4]).trim()];
        if (en) { data[r][4] = en; changed++; }
      }
      if (changed) {
        tx.getRange(2, 1, last - 1, 9).setValues(data);
        Logger.log('Translated ' + changed + ' categories → English');
      }
    }
  }

  // 2) Categories and Budgets
  ['Categories', 'Budgets'].forEach(function (name) {
    const sh = ss.getSheetByName(name);
    if (!sh || sh.getLastRow() < 2) return;
    const last = sh.getLastRow();
    const data = sh.getRange(2, 1, last - 1, 2).getValues();
    for (let r = 0; r < data.length; r++) {
      const en = CONFIG.CATEGORY_AR_EN[String(data[r][0]).trim()];
      if (en) data[r][0] = en;
    }
    sh.getRange(2, 1, last - 1, 2).setValues(data);
  });

  // 3) the Log
  const log = ss.getSheetByName('Log');
  if (log) {
    if (log.getLastRow() > 1) log.deleteRows(2, log.getLastRow() - 1);
    log.getRange(1, 1, 1, CONFIG.LOG_HEADERS.length).setValues([CONFIG.LOG_HEADERS]);
  }

  // 4) clear the old Arabic prompt so an English one regenerates
  //    (if you never edited the prompt by hand, just run it)
  const pr = ss.getSheetByName('Prompts');
  if (pr && pr.getLastRow() >= 2) {
    const data = pr.getRange(2, 1, pr.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === CONFIG.PROMPT_KEY) { pr.deleteRow(i + 2); break; }
    }
  }

  AppContext.dashboard().build();
  AppContext.backup().syncTransactions();
  Logger.log('Migration done ✅');
}

function migrateStorage() {
  const b = AppContext.backup();
  const clean = b.cleanup();        // removes old-format backup files
  const n = b.syncTransactions();   // and creates the new compressed one
  const s = b.stats();
  Logger.log('Cleanup: ' + clean.removed + ' files (' + clean.freedKB + ' KB)');
  Logger.log('Synced: ' + n + ' tx');
  Logger.log('Folder now: ' + s.files + ' files, ' + s.sizeKB + ' KB');
  AppContext.telegram().send(AppContext.secrets().chatId,
    '🗜️ التخزين اتحول للنظام المضغوط ✅\n' +
    'اتمسح: ' + clean.removed + ' ملف قديم (' + clean.freedKB + ' KB)\n' +
    'المعاملات: ' + n + ' متزامنة\n' +
    'حجم الفولدر دلوقتي: ' + s.sizeKB + ' KB');
}

// 💳 run once after updating: converts old data to the new accounting system
function migrateToV27() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tx = ss.getSheetByName('Transactions');
  let fixed = 0;

  if (tx && tx.getLastRow() >= 2) {
    const last = tx.getLastRow();
    const data = tx.getRange(2, 1, last - 1, 9).getValues();
    for (let r = 0; r < data.length; r++) {
      if (String(data[r][3]) !== 'income') continue;   // incomes only
      const text = (String(data[r][5]) + ' ' + String(data[r][6])).toLowerCase();
      if (/والدي|ابي|ابويا|بويا|بابا|father|dad/.test(text)) {
        data[r][3] = 'loan_in'; data[r][4] = 'Father'; fixed++;
      } else if (/والدتي|امي|اميا|ماما|mother|mom/.test(text)) {
        data[r][3] = 'loan_in'; data[r][4] = 'Mother'; fixed++;
      } else if (/هدية|هديه|gift/.test(text)) {
        data[r][4] = 'Free Money'; fixed++;
      } else if (/كارت|معايا قبل|رصيد|card/.test(text)) {
        data[r][4] = 'Own Money'; fixed++;
      }
    }
    tx.getRange(2, 1, last - 1, 9).setValues(data);
  }

  // new categories if missing
  const cats = ss.getSheetByName('Categories');
  if (cats) {
    const existing = cats.getLastRow() < 2 ? [] :
      cats.getRange(2, 1, cats.getLastRow() - 1, 1).getValues().map(r => String(r[0]).trim());
    CONFIG.DEFAULT_CATEGORIES.forEach(c => {
      if (existing.indexOf(c) === -1) cats.appendRow([c]);
    });
  }

  AppContext.dashboard().build();
  AppContext.backup().syncTransactions();
  Logger.log('V27 migration: ' + fixed + ' rows fixed ✅');
  AppContext.telegram().send(AppContext.secrets().chatId,
    '💳 <b>الميجريشن خلصت!</b>\n' + fixed + ' حركة اتعادلت (سلف والديك + الهدية + الرصيد).\n' +
    'ابعت /debts وشوف دفترك الجديد 👀', { parse_mode: 'HTML' });
}
// ⚡ run once: clears the old big prompt so the new compact one regenerates
function migrateToV28() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pr = ss.getSheetByName('Prompts');
  if (pr && pr.getLastRow() >= 2) {
    const data = pr.getRange(2, 1, pr.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === CONFIG.PROMPT_KEY) { pr.deleteRow(i + 2); break; }
    }
  }
  Logger.log('V28 done: البرومبت المضغوط هيتولد مع أول رسالة ✅');
}

// 🧠 run once after updating: clears the stored prompt so it regenerates with the hardened rules
function migrateToV29() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pr = ss.getSheetByName('Prompts');
  if (pr && pr.getLastRow() >= 2) {
    const data = pr.getRange(2, 1, pr.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === CONFIG.PROMPT_KEY) { pr.deleteRow(i + 2); break; }
    }
  }
  Logger.log('V29 done: البرومبت المقوى هيتولد مع أول رسالة ✅');
}
// 🔧 run once: unifies family names across all old transactions
function fixPersonNames() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tx = ss.getSheetByName('Transactions');
  if (!tx || tx.getLastRow() < 2) return;

  const last = tx.getLastRow();
  const data = tx.getRange(2, 1, last - 1, 9).getValues();
  let fixed = 0;

  for (let r = 0; r < data.length; r++) {
    const kind = String(data[r][3]);
    if (kind.indexOf('loan') !== -1 || kind.indexOf('repay') !== -1) {
      const old = String(data[r][4] || '').trim();
      const mapped = canonicalPerson(old);          // ✅ the name lives in data[r][4], not row.person
      if (mapped && mapped !== old) { data[r][4] = mapped; fixed++; }
    }
  }
  if (fixed > 0) tx.getRange(2, 1, last - 1, 9).setValues(data);

  AppContext.backup().syncTransactions();
  AppContext.telegram().send(AppContext.secrets().chatId,
    '🔧 اتحول ' + fixed + ' اسم عيلة للإنجليزي (امي→Mother)\n/debts وشوف الدفتر الموحد 👀');
  Logger.log('Fixed ' + fixed + ' person names');
}

// ✈️ run once after updating: clears the stored prompt so it regenerates with the new runway rule
function migrateToV31() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pr = ss.getSheetByName('Prompts');
  if (pr && pr.getLastRow() >= 2) {
    const data = pr.getRange(2, 1, pr.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === CONFIG.PROMPT_KEY) { pr.deleteRow(i + 2); break; }
    }
  }
  Logger.log('V31 done: البرومبت بقاعدة العداد هيتولد مع أول رسالة ✅');
}

// 🔒 v43: store friend names in Script Properties (your data stays in your account, never in the code)
// run once from the Apps Script editor after replacing the example with your real names.
// format: { "every Arabic spelling": "the unified name written to the sheet" }
// nothing to do after later edits: the names cache refreshes on every execution.
function setPersonAliases() {
  const aliases = {
    'مثال-بالعربي': 'Example',
    'مثال-تهجئة-تانية': 'Example'
  };
  PropertiesService.getScriptProperties().setProperty(
    'PERSON_ALIASES', JSON.stringify(aliases));
  Logger.log('PERSON_ALIASES saved: ' + Object.keys(aliases).length + ' spellings');
}

// 🤝 v47: run once after updating: clears the stored prompt so it regenerates
//    with the new holds/earmarks rules (hold_in / earmark)
function migrateToV47() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pr = ss.getSheetByName('Prompts');
  if (pr && pr.getLastRow() >= 2) {
    const data = pr.getRange(2, 1, pr.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === CONFIG.PROMPT_KEY) { pr.deleteRow(i + 2); break; }
    }
  }
  Logger.log('V47 done: برومبت الأمانات والمخصصات هيتولد مع أول رسالة ✅');
}

// 🎁 v48: move treats and hospitality from «Food» to «Gifts» ·
//    owner decision: treating people merged with gifts into one category
//    the function is pure so tests can check it; the migration is a thin wrapper around it
function reclassifyTreats(rows) {
  const RX = /(عزوم[ةه]|عزومات|عزمت|ضياف[ةه]|وليم[ةه])/;
  let changed = 0;
  rows.forEach(function (r) {
    if (String(r[3]) !== 'expense' || String(r[4]) !== 'Food') return;
    if (RX.test(String(r[5]) + ' ' + String(r[6]))) { r[4] = 'Gifts'; changed++; }
  });
  return { rows: rows, changed: changed };
}

// 🎁 run once after updating: old treats move to the right category + the prompt regenerates
function migrateToV48() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tx = ss.getSheetByName('Transactions');
  let moved = 0;

  // 🛡️ v48.1: an old hand-made validation list on the category column (E) rejected writes
  //    and broke the whole migration (the E195 incident). We clear any rules from the write
  //    columns A:I entirely before any setValues · that rule never came from the code
  if (tx) tx.getRange(1, 1, tx.getMaxRows(), 9).clearDataValidations();

  if (tx && tx.getLastRow() >= 2) {
    const last = tx.getLastRow();
    const data = tx.getRange(2, 1, last - 1, 9).getValues();
    const res = reclassifyTreats(data);
    if (res.changed) {
      tx.getRange(2, 1, last - 1, 9).setValues(res.rows);
      moved = res.changed;
    }
  }

  // the stored prompt is cleared so it regenerates with the new hints
  // (treats→Gifts + no rounding + forward rules)
  const pr = ss.getSheetByName('Prompts');
  if (pr && pr.getLastRow() >= 2) {
    const data = pr.getRange(2, 1, pr.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === CONFIG.PROMPT_KEY) { pr.deleteRow(i + 2); break; }
    }
  }

  AppContext.dashboard().build();
  AppContext.backup().syncTransactions();
  try { AppContext.backup().snapshotSpreadsheet(); } catch (e) {}   // 📸 a copy before anything else
  Logger.log('V48 done: ' + moved + ' عزومة اتنقلت من Food لـ Gifts ✅');
  AppContext.telegram().send(AppContext.secrets().chatId,
    '🎁 <b>v48 جاهزة</b>\n' + moved + ' حركة عزومات اتنقلت من «أكل» لـ «هدايا»\n' +
    'جديد: /salary و /cycle و /import (سطور أو ملف CSV) و الفوروارد والباكاب الكامل',
    { parse_mode: 'HTML' });
}

// 🧹 v48.1: count of validation rules over the transaction write columns (the doctor uses it)
//    zero = no closed list that can reject a save or a migration
function txValidationCount() {
  const tx = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Transactions');
  if (!tx) return 0;
  const rules = tx.getRange(1, 1, tx.getMaxRows(), 9).getDataValidations();
  let n = 0;
  for (let i = 0; i < rules.length; i++)
    for (let j = 0; j < rules[i].length; j++)
      if (rules[i][j]) n++;
  return n;
}

// 💰 v49: run once after updating · the funding-source column (Source) is added
//    safely to an old sheet: additive only, old rows keep '' (on the counter)
function migrateToV49() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tx = ss.getSheetByName('Transactions');
  let added = false;

  try { AppContext.backup().snapshotSpreadsheet(); } catch (e) {}   // 📸 a copy first

  if (tx) {
    // 🛡️ same v48.1 protection: any old hand-made validation on the write columns is cleared
    tx.getRange(1, 1, tx.getMaxRows(), 10).clearDataValidations();

    // column ten (J) = Source · if the old sheet ends at column nine, we add it
    if (tx.getMaxColumns() < 10) tx.insertColumnsAfter(9, 10 - tx.getMaxColumns());
    const head = tx.getRange(1, 10).getValue();
    if (String(head).trim() !== 'Source') {
      tx.getRange(1, 10).setValue('Source');
      added = true;
    }
  }

  // the stored prompt is cleared so it regenerates with the funding-source rules
  // (loan purchases off the counter + earmark linking)
  const pr = ss.getSheetByName('Prompts');
  if (pr && pr.getLastRow() >= 2) {
    const data = pr.getRange(2, 1, pr.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === CONFIG.PROMPT_KEY) { pr.deleteRow(i + 2); break; }
    }
  }

  AppContext.dashboard().build();
  AppContext.backup().syncTransactions();
  Logger.log('V49 done: عمود Source ' + (added ? 'اتضاف' : 'موجود') + ' · البرومبت هيتجدد مع أول رسالة ✅');
  AppContext.telegram().send(AppContext.secrets().chatId,
    '💰 <b>v49 جاهزة</b>\n' +
    'مصدر التمويل لكل مصروف: عداد / مخصص / سلفة\n' +
    'جديد: /spend (صرف من مخصص) و /envelopes (أرصدة المظاريف)\n' +
    'الصرف من فلوس السلفة بقى بره عداد المرتب خالص',
    { parse_mode: 'HTML' });
}

// 🧹 v48.1: run from the editor if "violates the data validation rules" ever appears again
//    clears old rules from the transaction write columns (all of A:I, even below the last row,
//    so the daily save never falls into them either) and reports on the other tabs
function clearLegacyValidations() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tx = ss.getSheetByName('Transactions');
  if (!tx) { Logger.log('مفيش شيت Transactions'); return; }

  tx.getRange(1, 1, tx.getMaxRows(), 9).clearDataValidations();
  Logger.log('✅ Transactions: كل قواعد الفاليديشن اتشالت من A:I');

  ss.getSheets().forEach(function (sh) {
    if (sh.getName() === 'Transactions') return;
    const rules = sh.getRange(1, 1, sh.getMaxRows(), Math.min(sh.getMaxColumns(), 9)).getDataValidations();
    let n = 0;
    for (let i = 0; i < rules.length; i++)
      for (let j = 0; j < rules[i].length; j++)
        if (rules[i][j]) n++;
    if (n > 0) Logger.log('⚠️ «' + sh.getName() + '»: ' + n + ' خلية عندها فاليديشن · لو مش بتحتاجها بلّغنا ونشيلها');
  });
  Logger.log('clearLegacyValidations تمت · شغّل migrateToV48 تاني لو كنت بتعمله');
}

// ❌ v51: run once after updating · the cancellation-reference column (Void Ref) is added safely
//    to an old sheet: additive only, and every old row stays exactly as it is (live).
//    without this column void rows cannot link back to their group, so the money cannot return.
function migrateToV51() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tx = ss.getSheetByName('Transactions');
  let added = false;

  try { AppContext.backup().snapshotSpreadsheet(); } catch (e) {}   // 📸 a copy first

  if (tx) {
    // 🛡️ same v48.1 protection: any old hand-made validation on the write columns is cleared
    tx.getRange(1, 1, tx.getMaxRows(), 11).clearDataValidations();

    // column eleven (K) = Void Ref · if the old sheet ends at column ten, we add it
    if (tx.getMaxColumns() < 11) tx.insertColumnsAfter(10, 11 - tx.getMaxColumns());
    const head = tx.getRange(1, 11).getValue();
    if (String(head).trim() !== 'Void Ref') {
      tx.getRange(1, 11).setValue('Void Ref');
      added = true;
    }
  }

  // the stored prompt is cleared so it regenerates with the v51 rules:
  // (the closed list + wider dictionary + your personal dictionary if it has learned rules)
  const pr = ss.getSheetByName('Prompts');
  if (pr && pr.getLastRow() >= 2) {
    const data = pr.getRange(2, 1, pr.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === CONFIG.PROMPT_KEY) { pr.deleteRow(i + 2); break; }
    }
  }

  AppContext.dashboard().build();
  AppContext.backup().syncTransactions();
  Logger.log('V51 done: عمود Void Ref ' + (added ? 'اتضاف' : 'موجود') + ' · البرومبت هيتجدد مع أول رسالة ✅');
  AppContext.telegram().send(AppContext.secrets().chatId,
    '❌ <b>v51 جاهزة</b>\n' +
    '«امسح» بقى إلغاء: الأصل بيفضل في الشيت وصف إلغاء بيتسجل جنبه والفلوس بترجع\n' +
    'جديد: /undo إلغاء · /hints القاموس المتعلم من تصحيحاتك\n' +
    'قاموس أوسع محلي + الـ AI ممنوع يخترع تصنيفات',
    { parse_mode: 'HTML' });
}

// 🧹 v52.1: one-time tidy-up of the tabs. Run from the editor (setup() calls it too).
//    Header rows bold + frozen, sensible column widths, date/number formats on the
//    Transactions tab, and everything to the right of the real columns cleared: old
//    formatting and leftover rules live there and inflate every read. Idempotent,
//    never touches cell values.
function tidySheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tx = ss.getSheetByName(CONFIG.SHEETS.TX);
  if (tx) {
    const n = CONFIG.TX_HEADERS.length;
    tx.setFrozenRows(1);
    const head = tx.getRange(1, 1, 1, n);
    head.setFontWeight('bold');
    head.setBackground('#f1f3f4');
    tx.setColumnWidth(1, 100);   // Date
    tx.setColumnWidth(2, 95);    // Amount
    tx.setColumnWidth(5, 120);   // Category
    tx.setColumnWidth(6, 240);   // Note
    tx.setColumnWidth(7, 220);   // Original Message
    tx.setColumnWidth(9, 135);   // Created At
    const last = tx.getLastRow();
    if (last >= 2) {
      tx.getRange(2, 1, last - 1, 1).setNumberFormat('yyyy-mm-dd');
      tx.getRange(2, 2, last - 1, 1).setNumberFormat('#,##0.##');
      tx.getRange(2, 9, last - 1, 1).setNumberFormat('yyyy-mm-dd hh:mm');
    }
    // Old formatting and stray validation rules right of the real columns.
    // 🧹 v54: column L holds the Live formulas (void-aware dashboard) and must survive.
    const liveCol = String(tx.getRange(1, 12).getValue()).trim() === 'Live' ? 13 : n + 1;
    if (tx.getMaxColumns() >= liveCol)
      tx.getRange(1, liveCol, tx.getMaxRows(), tx.getMaxColumns() - liveCol + 1).clear();
  }
  [CONFIG.SHEETS.LOG, CONFIG.SHEETS.RETRY, CONFIG.SHEETS.RUNWAY, CONFIG.SHEETS.PROMPTS,
   CONFIG.SHEETS.CATEGORIES, CONFIG.SHEETS.BUDGETS].forEach(function (name) {
    const sh = ss.getSheetByName(name);
    if (!sh) return;
    sh.setFrozenRows(1);
    const cols = Math.min(sh.getMaxColumns(), 8);
    if (cols > 0) sh.getRange(1, 1, 1, cols).setFontWeight('bold');
  });
  AppContext.logRepo().info('TIDY', 'headers, widths, number formats; empty right columns cleared');
  Logger.log('tidySheets done ✅');
}

// 🧹 v54: run once after updating · adds the Live column (L) to Transactions: a formula per
//    row, TRUE when no void row points at its message id, so every dashboard formula counts
//    only live rows exactly like the bot's getAll(). The dashboard refreshes the formulas on
//    every build, so this migration just needs to exist for the first run.
function migrateToV54() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  try { AppContext.backup().snapshotSpreadsheet(); } catch (e) {}   // 📸 a copy first
  AppContext.dashboard().build();          // ensures the Live column + rebuilds all formulas
  AppContext.logRepo().info('MIGRATION', 'v54: Live column + void-aware dashboard formulas');
  Logger.log('V54 done: Live column added, dashboard rebuilt ✅');
  AppContext.telegram().send(AppContext.secrets().chatId,
    '📊 <b>v54 جاهزة</b>\n' +
    'عمود Live اتضاف: معادلات الداشبورد بتحسب الصفوف الحية بس (زي البوت بالظبط)\n' +
    'شغّل <b>/dashboard</b> مرة من تليجرام بعد التحديث',
    { parse_mode: 'HTML' });
}

// 💳 v67: one-time prompt reset · the card/cashback/invest/divest rules (the cardkind line)
//    live in the template, but the Prompts tab still carries the old stored prompt. Clearing
//    the row makes the next message regenerate it with the new rules - the same v51 move.
//    /doctor's investments check watches for the 'cardkind' marker and names this function.
function migrateToV67() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pr = ss.getSheetByName('Prompts');
  let cleared = false;
  if (pr && pr.getLastRow() >= 2) {
    const data = pr.getRange(2, 1, pr.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === CONFIG.PROMPT_KEY) { pr.deleteRow(i + 2); cleared = true; break; }
    }
  }
  AppContext.logRepo().info('MIGRATION', 'v67: prompt cleared for the cardkind rules');
  Logger.log('V67 done: البرومبت هيتجدد مع أول رسالة ✅');
  AppContext.telegram().send(AppContext.secrets().chatId,
    '💳 <b>v67 جاهزة</b>\n' +
    'البرومبت اتفرغ عشان يتجدد بقواعد الكريديت والاستثمار\n' +
    'الكريديت: /card /cardpay /cashback · الاستثمار: /invest /sell /value',
    { parse_mode: 'HTML' });
  return cleared;
}

// 💬 v69: one-time prompt reset · the honesty rules (a debt-settling sentence is a
//    transaction, never a bare «تمام») and the kind-change correction rule live in the
//    template, but the Prompts tab still carries the old stored prompt. Clearing the row
//    makes the next message regenerate it with the new rules - the same v51/v67 move.
//    /doctor's board check watches for the 'honesty' marker and names this function.
function migrateToV69() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pr = ss.getSheetByName('Prompts');
  let cleared = false;
  if (pr && pr.getLastRow() >= 2) {
    const data = pr.getRange(2, 1, pr.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === CONFIG.PROMPT_KEY) { pr.deleteRow(i + 2); cleared = true; break; }
    }
  }
  AppContext.logRepo().info('MIGRATION', 'v69: prompt cleared for the honesty + kind-change rules');
  Logger.log('V69 done: البرومبت هيتجدد مع أول رسالة ✅');
  AppContext.telegram().send(AppContext.secrets().chatId,
    '💬 <b>v69 جاهزة</b>\n' +
    'البرومبت اتفرغ عشان يتجدد بقواعد الأمانة (حركة الديون بترجع صفوف مش «تمام»)\n' +
    'لوحة الديون: /debts · رد على الكارت بالعربي والدفتر يتحدث\n' +
    'كارت المركز: /status · حالة النظام بقت /system',
    { parse_mode: 'HTML' });
  return cleared;
}

// 🤝 v70: one-time prompt reset · the holdquestions rule (a WHEN/WHY/WHO question about
//    holds reads the Holds ledger from the Context instead of apologizing, and a debt
//    settlement is never called a hold return) lives in the template, but the Prompts
//    tab still carries the old stored prompt. Clearing the row makes the next message
//    regenerate it with the new rules - the same v51/v67/v69 move.
//    /doctor's board check watches for the 'holdquestions' marker and names this function.
function migrateToV70() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pr = ss.getSheetByName('Prompts');
  let cleared = false;
  if (pr && pr.getLastRow() >= 2) {
    const data = pr.getRange(2, 1, pr.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === CONFIG.PROMPT_KEY) { pr.deleteRow(i + 2); cleared = true; break; }
    }
  }
  AppContext.logRepo().info('MIGRATION', 'v70: prompt cleared for the holdquestions rules');
  Logger.log('V70 done: البرومبت هيتجدد مع أول رسالة ✅');
  AppContext.telegram().send(AppContext.secrets().chatId,
    '🤝 <b>v70 جاهزة</b>\n' +
    'الأمانة ليها سجل: سجل أمانات كل واحد بمواعيدها وأسبابها: /holds تيتة\n' +
    'كارت الأمانات بيتكلم: رد عليه بـ«سلمتها ٥٠٠» أو «سابت عندي كمان ٣٠٠»\n' +
    'والـ AI بقى شايف صفوف الأمانات نفسها مش الرقم بس',
    { parse_mode: 'HTML' });
  return cleared;
}

// 🤝 v71: one-time prompt reset · the holdreturn rule (a hold return's person is the
//    hold's OWNER, never the money's recipient; when no open hold matches, the AI asks
//    «مين صاحب الأمانة؟» instead of guessing) and the holdreasonlink rule (a
//    «جمعية هي نفس جمعية معايا» hint returns hold_links pairs the dispatcher saves) both live in
//    the template, but the Prompts tab still carries the v70 stored prompt. Clearing the
//    row makes the next message regenerate it - the same v51/v67/v69/v70 move.
//    /doctor's board check watches for the 'holdreturn' marker and names this function.
function migrateToV71() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pr = ss.getSheetByName('Prompts');
  let cleared = false;
  if (pr && pr.getLastRow() >= 2) {
    const data = pr.getRange(2, 1, pr.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === CONFIG.PROMPT_KEY) { pr.deleteRow(i + 2); cleared = true; break; }
    }
  }
  AppContext.logRepo().info('MIGRATION', 'v71: prompt cleared for the holdreturn + holdreasonlink rules');
  Logger.log('V71 done: البرومبت هيتجدد مع أول رسالة ✅');
  AppContext.telegram().send(AppContext.secrets().chatId,
    '🤝 <b>v71 جاهزة</b>\n' +
    'رد الأمانة بيقفل أمانة مفتوحة بس: الاسم اللي مبيعندوش أمانة بيدور على صاحب الأمانة الحقيقي ولو مش متأكد بيسأل\n' +
    '«جمعية هي نفس جمعية معايا» بتتحفظ ربط والسجل بيجمعهم في سطر واحد\n' +
    'قفلت اللي حصل امبارح: ابعت الرسالة تاني والدفتر يتظبط',
    { parse_mode: 'HTML' });
  return cleared;
}

// 🔐 v53.1: one-time scrub of bot tokens that already sit in the Log tab. The v53 audit
//    found rows older than TOKEN_SCRUB (POLL errors carried the full getUpdates URL).
//    Rewrites every matching cell in place with the same scrub the logger applies now,
//    keeps the rows, idempotent. Run once from the editor while /doctor's log check is
//    red; rotating the token afterwards is the careful move (the Drive log archives
//    from that era still hold the old value).
function scrubLogTokens() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEETS.LOG);
  if (!sh) return 0;
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const range = sh.getRange(2, 1, last - 1, CONFIG.LOG_HEADERS.length);
  const values = range.getValues();
  let hits = 0;
  for (let r = 0; r < values.length; r++) {
    for (let c = 0; c < values[r].length; c++) {
      const v = values[r][c];
      if (typeof v === 'string' && BOT_TOKEN_PATTERN.test(v)) {
        values[r][c] = v.replace(BOT_TOKEN_PATTERN, '[token]').replace(TOKEN_SCRUB, 'bot[token]');
        hits++;
      }
    }
  }
  if (hits) range.setValues(values);
  Logger.log('scrubLogTokens: ' + hits + ' cell(s) scrubbed');
  return hits;
}
