// ═══════════════ النماذج ═══════════════
// الطبقة: Domain · Transaction و ExtractionResult
class Transaction {
  constructor(f) {
    this.date = f.date;
    this.amount = Number(f.amount) || 0;
    this.currency = f.currency || 'EGP';
    this.kind = CONFIG.KINDS[f.kind] ? f.kind : 'expense';   // أي قيمة غريبة → expense
    this.person = canonicalPerson(f.person);                 // ✅ f.person مش rawPerson
    this.category = f.category || 'Other';
    // 🤝✋ v47: الأمانات كمان ليها اسم شخص، والمخصصات الغرض بيعدي زي ما هو
    if (this.kind.indexOf('loan') !== -1 || this.kind.indexOf('repay') !== -1 ||
        this.kind.indexOf('hold') !== -1 || this.kind.indexOf('earmark') !== -1) {
      this.category = canonicalPerson(this.category);        // ✅ أي casing + أي مكان للـ PERSON_MAP
    }
    this.note = f.note || '';
    this.rawText = f.rawText || '';
    this.messageId = f.messageId || '';
    this.createdAt = f.createdAt || new Date();
    // 💰 v49: مصدر التمويل · '' = من فلوسك (العداد) · 'loan' = من فلوس سلفة
    //    'earmark:<الغرض>' = من مخصص · أي قيمة تانية بتتقبل هنا وتتطهر في linkEarmarks
    this.source = String(f.source || '').slice(0, 60);
    // ❌ v51: مرجع الإلغاء · بس صفوف kind='void' بتستخدمه (رقم رسالة المجموعة الملغاة)
    this.voidRef = String(f.voidRef || '').slice(0, 30);
    // 🗂️ v51: تصنيف مش معروف من الـ AI → «غيره» + علامة مراجعة (مش بيتخزن في الشيت،
    //    بيظهر بس في رد الحفظ عشان تعدله بالريبلاي لو غلط)
    this.needsReview = false;
  }

  static fromGemini(data, rawText, messageId) {
    const tx = new Transaction({
      date: DateUtils.normalizeIso(data.date),
      amount: data.amount, currency: data.currency, kind: data.kind,
      person: data.person,                     // ✅ جديد: لو جيميناي بعت person منفصل
      category: data.category, note: data.note, source: data.source,
      rawText: rawText, messageId: messageId
    });
    // 🗂️ v51: البوابة المغلقة (خطة التصميم §5.3) · المصاريف والدخل بس:
    //    تصنيف مش في القايمة المقفولة → «غيره» + ⚠️ مراجعة، مش اسم مخترع
    //    (ديون وأمانات ومخصصات مالهاش قايمة: الفئة فيها اسم شخص أو غرض)
    if ((tx.kind === 'expense' || tx.kind === 'income') && !isKnownCategory(tx.category)) {
      tx.category = 'Other';
      tx.needsReview = true;
    }
    return tx;
  }

  static fromRow(row) {
    return new Transaction({
      date: DateUtils.normalizeCell(row[0]),
      amount: row[1], currency: row[2],
      kind: CONFIG.KINDS[row[3]] ? row[3] : 'expense',
      category: row[4], note: row[5], rawText: row[6],
      messageId: row[7], createdAt: row[8],
      source: row[9] || '',   // 💰 v49: الصفوف القديمة مالهاش العمود → عداد عادي
      voidRef: row[10] || ''  // ❌ v51: صفوف الإلغاء بتربط هنا بالمجموعة الأصلية
    });
    // ملاحظة: fromRow ما بيعملش فاليديشن عمداً · الصفوف القديمة زي ما هي
  }

  get isCashIn()   { return CONFIG.KINDS[this.kind].cash > 0; }
  get isDebtOnMe() { return this.kind === 'loan_in' || this.kind === 'repay_out'; }

  // ✨ v51: السطر بيتنسق HTML (المبلغ عريض) · كل نص من المستخدم بيتعمله esc
  //    عشان وسوم HTML عمرها ما تكسر الرسالة. الرسايل اللي بتشيل السطر ده بتيجي parse_mode HTML
  displayLine(lang) {
    const k = CONFIG.KINDS[this.kind];
    let line = k.icon + ' ' + (k.sign ? k.sign + ' ' : '') +
               '<b>' + TextUtils.fmt(this.amount) + '</b> ' + this.currency +
               ' · ' + TextUtils.esc(this.category);
    if (this.note) line += ' (' + TextUtils.esc(this.note) + ')';
    if (this.kind !== 'income' && this.kind !== 'expense')
      line += ' · ' + I18n.t(k.strKey, lang);
    // 💰 v49: شارة مصدر التمويل · الصرف من سلفة بره العداد، ومن المخصص محسوب في المحجوز
    if (this.kind === 'expense' && this.source === 'loan')
      line += ' · ' + I18n.t('srcLoan', lang);
    else if (this.kind === 'expense' && String(this.source).indexOf('earmark') === 0)
      line += ' · ' + I18n.t('srcEarmark', lang);
    // 🗂️ v51: تصنيف «غيره» من الـ AI عليه علامة مراجعة لحد ما تعدله بالريبلاي
    if (this.needsReview) line += ' · ⚠️ ' + I18n.t('reviewMark', lang);
    if (this.date !== DateUtils.today()) line += ' 📅 ' + this.date;
    return line;
  }

  toRow() {
    return [this.date, this.amount, this.currency, this.kind, this.category,
            this.note, this.rawText, this.messageId, this.createdAt, this.source, this.voidRef];
  }
}

class ExtractionResult {
  constructor(parsed, rawText, messageId) {
    parsed = parsed || {};
    this.isTransaction = !!parsed.is_transaction;
    this.reply = parsed.reply || '';
    this.runwayUntil = parsed.runway_until || null;   // ✈️ "لحد آخر الشهر الجاي"
    // 🗑️ v51: طلب مسح بصيغة حرة وصل للـ AI من مسار التصحيح → نفس محرك الإلغاء
    this.delete = !!parsed.delete;
    this.transactions = (parsed.transactions || [])
      .filter(t => t && Number(t.amount) > 0)
      .map(t => Transaction.fromGemini(t, rawText, messageId));
  }
}
