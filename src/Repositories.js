// ═══════════════ المستودعات ═══════════════
// الطبقة: Data · طبقة وصول الشيت لكل التابات الثمانية
const TOKEN_SCRUB = /bot\d+:[A-Za-z0-9_-]{20,}/g;
class SheetRepository {
  constructor(name, headers) { this.name = name; this.headers = headers; }
  open() {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(this.name);
    if (!sh) {
      sh = ss.insertSheet(this.name);
      sh.appendRow(this.headers);
      sh.setFrozenRows(1);
    }
    return sh;
  }
  readAll() {
    const sh = this.open(), last = sh.getLastRow();
    return last < 2 ? [] : sh.getRange(2, 1, last - 1, this.headers.length).getValues();
  }
  append(row) { this.open().appendRow(row); }
  lastRow() { return this.open().getLastRow(); }
}

class TransactionRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.TX, CONFIG.TX_HEADERS); this._memo = null; }
  // 👁 v51: القراية الحية · كل التقارير والعدادات والدفاتر شمالها الصفوف الملغاة
  //    (الأصل لسه في الشيت، بس صف الإلغاء الجنبه بيخرجها من كل الحسابات)
  getAll() {
    if (this._memo) return this._memo;
    const all = this.readAll().map(r => Transaction.fromRow(r));
    const voided = {};
    all.forEach(t => {
      if (t.kind === 'void' && String(t.voidRef || '')) voided[String(t.voidRef)] = true;
    });
    this._memo = all.filter(t => t.kind !== 'void' && !voided[String(t.messageId)]);
    return this._memo;
  }
  // 📝 v51: القراية الكاملة بالملغي · للباكاب والمراجعة (الأصل + الإلغاء مع بعض)
  getAllRaw() {
    return this.readAll().map(r => Transaction.fromRow(r));
  }
  add(tx) { this.append(tx.toRow()); this._memo = null; }

  // 🔁 هل الرسالة دي متسجلة قبل كده؟ (عمود Message ID، نفس الرسالة عمرها ما تتسجل مرتين)
  //    ❌ v51: صفوف الإلغاء مش بتتحسب · رسالة «امسح» مش معاملة عشان تتكرر
  existsByMessageId(mid) {
    if (!mid) return false;
    const rows = this.readAll();
    for (let i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i][3]) === 'void') continue;
      if (Number(rows[i][7]) === Number(mid)) return true;
    }
    return false;
  }

  // ♻️ كل صفوف الرسالة دي + أرقام صفوفها في الشيت، عشان التعديل بالريبلاي
  //    ❌ v51: صفوف الإلغاء مستثناة · ريبلاي على رسالة الإلغاء نفسها = إضافة عادية
  findByMessageId(mid) {
    if (!mid) return [];
    const rows = this.readAll();
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][3]) === 'void') continue;
      if (Number(rows[i][7]) === Number(mid))
        out.push({ rowIndex: i + 2, tx: Transaction.fromRow(rows[i]) });
    }
    return out;
  }

  // ❌ v51: هل المجموعة دي ملغاة خلاص؟ (امسح تاني = رسالة طمأنة مش صفوف جديدة)
  isVoided(mid) {
    if (!mid) return false;
    const rows = this.readAll();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][3]) === 'void' &&
          String(rows[i][10] || '') === String(mid)) return true;
    }
    return false;
  }

  // ❌ v51: صفوف الإلغاء المرتبطة بمجموعة (للتنضيف مع التعديل: الجديد يحل محل الكل)
  findVoidRows(refMid) {
    if (!refMid) return [];
    const rows = this.readAll();
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][3]) === 'void' &&
          String(rows[i][10] || '') === String(refMid))
        out.push({ rowIndex: i + 2, tx: Transaction.fromRow(rows[i]) });
    }
    return out;
  }

  // ❌ v51: محرك الإلغاء · لكل صف أصلي بيتسجل صف «void» مرآة بيه بنفس البيانات
  //    وبمرجع المجموعة في Void Ref، فالفلوس بترجع في كل الحسابات (خصم أو إيداع)
  //    والأصل بيفضل في الشيت · الفعل وإلغاؤه متسجلين للمراجعة
  voidGroup(rows, refMid, requestMid) {
    (rows || []).forEach(r => {
      const t = r && r.tx ? r.tx : r;
      this.add(new Transaction({
        date: t.date, amount: t.amount, currency: t.currency, kind: 'void',
        category: t.category, note: t.note, rawText: t.rawText,
        messageId: requestMid || '', voidRef: String(refMid || '')
      }));
    });
  }

  // ↩️ v51: آخر مجموعة حية (لـ /undo) · آخر صف حي وكل صفوف رسالته
  lastLiveGroup() {
    const live = this.getAll();
    if (!live.length) return null;
    const last = live[live.length - 1];
    const mid = String(last.messageId || '');
    if (!mid) return { mid: null, rows: [{ tx: last }] };   // صف قديم من غير معرف
    return { mid: mid, rows: this.findByMessageId(mid) };
  }

  // 🗑️ مسح صفوف بعينها، بالعكس من تحت لفوق عشان الأرقام ماتبطلش تزحّف
  deleteRows(rows) {
    const sh = this.open();
    rows.slice().sort((a, b) => b.rowIndex - a.rowIndex)
      .forEach(r => sh.deleteRow(r.rowIndex));
    this._memo = null;
  }

  deleteLast() {
    const sh = this.open();
    if (sh.getLastRow() < 2) return null;
    const tx = Transaction.fromRow(sh.getRange(sh.getLastRow(), 1, 1, this.headers.length).getValues()[0]);
    sh.deleteRow(sh.getLastRow());
    this._memo = null;
    return tx;
  }
}

class CategoryRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.CATEGORIES, ['Category']); this._memo = null; }
  getAll() {
    if (this._memo) return this._memo;
    this._memo = this.readAll().map(r => String(r[0]).trim()).filter(String);
    return this._memo;
  }
}

class BudgetRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.BUDGETS, ['Category', 'Monthly Limit']); }
  getAll() {
    const limits = {};
    this.readAll().forEach(r => { if (r[0] && Number(r[1]) > 0) limits[String(r[0]).trim()] = Number(r[1]); });
    return limits;
  }
}

class PromptRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.PROMPTS, ['Key', 'Prompt']); }
  get(key, fallback) {
    const rows = this.readAll();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === key) return String(rows[i][1]);
    }
    this.append([key, fallback]);
    return fallback;
  }
  set(key, value) {
    const sh = this.open(), last = sh.getLastRow();
    if (last >= 2) {
      const data = sh.getRange(2, 1, last - 1, 2).getValues();
      for (let i = 0; i < data.length; i++) {
        if (String(data[i][0]).trim() === key) {
          sh.getRange(i + 2, 2).setValue(value);
          return true;
        }
      }
    }
    this.append([key, value]);
    return true;
  }
}
class RunwayRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.RUNWAY, CONFIG.RUNWAY_HEADERS); }

  // ⏳ v47: العداد اللي يومه عدّى مش عداد شغال، حتى لو الصف لسه مكتوب «active»
  _rowActive(row) {
    if (String(row[0]) !== 'active') return false;
    const end = DateUtils.normalizeIso(DateUtils.normalizeCell(row[2]));
    return end >= DateUtils.today();
  }

  getActive() {
    const rows = this.readAll();
    for (let i = rows.length - 1; i >= 0; i--) {
      if (this._rowActive(rows[i])) {
        return {
          start: DateUtils.normalizeIso(DateUtils.normalizeCell(rows[i][1])),
          end:   DateUtils.normalizeIso(DateUtils.normalizeCell(rows[i][2])),
          amount: Number(rows[i][3]) || 0
        };
      }
    }
    return null;
  }

  // هل فيه صفوف عداد أصلًا؟ (عشان نفرّق «القديم خلص» عن «عمره ما اشتغل»)
  hasAny() { return this.readAll().length > 0; }

  set(start, end, amount) {
    this.closeAll();
    this.append(['active', start, end, amount, new Date()]);
  }

  // 🛫 v47: عداد شهر جديد من تاريخ القبض لنفس يوم الشهر الجاي
  openFromIncome(date, amount) {
    const end = DateUtils.addMonthsIso(date, 1);
    this.set(date, end, amount);
    return { start: date, end: end, amount: amount };
  }

  // 🛫 بيتنادى من FinanceService.save مع كل دخل:
  //    مفيش عداد شغال → افتح واحد جديد من الدخل ده. عداد شغال → الدخل بيتحسب جواه عادي
  maybeOpenFromIncome(incomes) {
    if (!incomes || !incomes.length) return null;
    if (this.getActive()) return null;
    let first = incomes[0].date || DateUtils.today();
    incomes.forEach(function (t) { if (t.date && t.date < first) first = t.date; });
    const total = incomes.reduce(function (s, t) { return s + (Number(t.amount) || 0); }, 0);
    return this.openFromIncome(first, total);
  }

  // 💵 القبض الصح: عمود Amount بيتحسب من شيت المعاملات نفسه، مش رقم جامد.
  //    بتناديه كل حفظ/تعديل/مسح وأمر /runway والـ doctor، فالشيت صادق دايماً
  refreshAmount(txRepo) {
    try {
      const rows = this.readAll();
      for (let i = rows.length - 1; i >= 0; i--) {
        if (!this._rowActive(rows[i])) continue;   // ⏳ المنتهي مش بيتحدث
        const start = DateUtils.normalizeIso(DateUtils.normalizeCell(rows[i][1]));
        const end   = DateUtils.normalizeIso(DateUtils.normalizeCell(rows[i][2]));
        let inSince = 0;
        txRepo.getAll().forEach(t => {
          if (t.date < start || t.date > end) return;
          if (t.kind === 'income') inSince += t.amount;
        });
        const sh = this.open();
        sh.getRange(i + 2, 4).setValue(inSince);   // Amount = القبض الفعلي
        sh.getRange(i + 2, 5).setValue(new Date()); // Updated At
        return inSince;
      }
      return null;   // مفيش عداد شغال
    } catch (e) { return null; }
  }

  closeAll() {
    const sh = this.open(), last = sh.getLastRow();
    if (last < 2) return;
    const data = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < data.length; i++)
      if (String(data[i][0]) === 'active') sh.getRange(i + 2, 1).setValue('done');
  }
}

// 📝 اللوق الجديد: structured + بيسجل كل حاجة + Rotation بأرشفة في درايف
class LogRepository extends SheetRepository {
  constructor() {
    super(CONFIG.SHEETS.LOG, CONFIG.LOG_HEADERS);
    this.backup = null;              // بتتوصل متأخر (عشان مفيش دايرة تعريف)
  }
  attachBackup(backup) { this.backup = backup; }

  info(event, details, opts) { this.write('INFO',  event, 'OK',   details, opts); }
  warn(event, details, opts) { this.write('WARN',  event, 'WARN', details, opts); }
  // نفس توقيع النسخة القديمة، عشان الكلاينتس القديمة تشتغل زي ما هي
  error(eng, userMsg, orig) {
    this.write('ERROR', 'ERROR', 'FAIL', String(eng) + ' | ' + String(userMsg), { raw: orig });
  }

  write(level, event, status, details, opts) {
    opts = opts || {};
    try {
      this.append([
        new Date(), level, event, status,
        opts.updateId || '', opts.lang || '',
        String(details || '').replace(TOKEN_SCRUB, '[SCRUBBED]'),
        String(opts.raw || '').replace(TOKEN_SCRUB, '[SCRUBBED]')
      ]);
    } catch (x) {}
    this.trim();
  }

  // ♻️ Rotation: الشيت بيفضل خفيف، والأقدم بيتأرشف في درايف قبل مسحه
  trim() {
    try {
      const sh = this.open(), last = sh.getLastRow();
      if (last <= CONFIG.LOG_MAX_ROWS) return;
      const removeCount = last - CONFIG.LOG_TRIM_TO;
      const old = sh.getRange(2, 1, removeCount, this.headers.length).getValues();
      if (this.backup) this.backup.archiveLog(old);
      sh.deleteRows(2, removeCount);
    } catch (x) {}
  }

  clear() {
    const sh = this.open();
    if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
  }
  count() { return Math.max(0, this.lastRow() - 1); }
  recent(n) {
    const sh = this.open(), last = sh.getLastRow();
    if (last < 2) return [];
    const size = Math.min(n, last - 1);
    return sh.getRange(last - size + 1, 1, size, 3).getValues().reverse();
  }
}
