// ═══════════════ Models ═══════════════
// Layer: Domain · Transaction and ExtractionResult
class Transaction {
  constructor(f) {
    this.date = f.date;
    this.amount = Number(f.amount) || 0;
    this.currency = f.currency || 'EGP';
    this.kind = CONFIG.KINDS[f.kind] ? f.kind : 'expense';   // any odd value → expense
    this.person = canonicalPerson(f.person);                 // ✅ f.person, not rawPerson
    this.category = f.category || 'Other';
    // 🤝✋ v47: holds also carry a person name, and earmarks pass the purpose through as-is
    if (this.kind.indexOf('loan') !== -1 || this.kind.indexOf('repay') !== -1 ||
        this.kind.indexOf('hold') !== -1 || this.kind.indexOf('earmark') !== -1) {
      this.category = canonicalPerson(this.category);        // ✅ any casing and any position for PERSON_MAP
    }
    this.note = f.note || '';
    this.rawText = f.rawText || '';
    this.messageId = f.messageId || '';
    this.createdAt = f.createdAt || new Date();
    // 💰 v49: the funding source · '' = your own money (the counter) · 'loan' = borrowed money
    //    'earmark:<purpose>' = from an earmark · any other value is accepted here and sanitized in linkEarmarks
    this.source = String(f.source || '').slice(0, 60);
    // ❌ v51: the cancellation reference · only kind='void' rows use it (the cancelled group's message id)
    this.voidRef = String(f.voidRef || '').slice(0, 30);
    // 🗂️ v51: a category the AI does not know → «Other» + a review flag (never stored in the sheet,
    //    it only shows in the save reply so you can fix it by reply if it is wrong)
    this.needsReview = false;
  }

  static fromGemini(data, rawText, messageId) {
    const tx = new Transaction({
      date: DateUtils.normalizeIso(data.date),
      amount: data.amount, currency: data.currency, kind: data.kind,
      person: data.person,                     // ✅ new: if Gemini sends a separate person field
      category: data.category, note: data.note, source: data.source,
      rawText: rawText, messageId: messageId
    });
    // 🗂️ v51: the closed gate (design plan §5.3) · expenses and income only:
    //    a category outside the closed list → «Other» + ⚠️ review, never an invented name
    //    (debts, holds and earmarks have no list: their category holds a person or a purpose)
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
      source: row[9] || '',   // 💰 v49: old rows lack the column → normal counter row
      voidRef: row[10] || ''  // ❌ v51: cancellation rows link here to their original group
    });
    // note: fromRow deliberately does no validation · old rows stay as they are
  }

  get isCashIn()   { return CONFIG.KINDS[this.kind].cash > 0; }
  get isDebtOnMe() { return this.kind === 'loan_in' || this.kind === 'repay_out'; }

    // ✨ v51: the line is HTML-formatted (bold amount) · every user text is escaped
    //    so HTML tags can never break the message. Messages carrying this line come with parse_mode HTML
  displayLine(lang) {
    const k = CONFIG.KINDS[this.kind];
    let line = k.icon + ' ' + (k.sign ? k.sign + ' ' : '') +
               '<b>' + TextUtils.fmt(this.amount) + '</b> ' + this.currency +
               ' · ' + TextUtils.esc(this.category);
    if (this.note) line += ' (' + TextUtils.esc(this.note) + ')';
    if (this.kind !== 'income' && this.kind !== 'expense')
      line += ' · ' + I18n.t(k.strKey, lang);
    // 💰 v49: the funding-source badge · loan spending is off the counter, earmark spending counts inside the reserved
    if (this.kind === 'expense' && this.source === 'loan')
      line += ' · ' + I18n.t('srcLoan', lang);
    else if (this.kind === 'expense' && String(this.source).indexOf('earmark') === 0)
      line += ' · ' + I18n.t('srcEarmark', lang);
    // 🅿️ v63: a captured preauth carries its badge · the real spend of a hold that was already reserved
    else if (this.kind === 'expense' && String(this.source).indexOf('preauth:') === 0)
      line += ' · ' + I18n.t('srcPreauth', lang);
    // 💳 v68: a settled card purchase carries its badge · the real spend of the bill that was already reserved
    else if (this.kind === 'expense' && String(this.source).indexOf('card:') === 0)
      line += ' · ' + I18n.t('srcCard', lang);
    // 🗂️ v51: an «Other» category from the AI carries a review flag until you fix it by reply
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
    // 🗑️ v51: a free-text delete request that reached the AI from the correction path → the same cancellation engine
    this.delete = !!parsed.delete;
    // 🔗 v71: the reason-link hint - «جمعية هي نفس جمعية معايا» rides as pairs of the
    //    reasons AS WRITTEN (the 02:04 hint died as «تمام، فهمت» while nothing was saved);
    //    the dispatcher absorbs them into HOLD_REASON_LINKS, rows or no rows
    this.holdLinks = (parsed.hold_links || [])
      .filter(function (p) { return Array.isArray(p) && typeof p[0] === 'string' &&
        typeof p[1] === 'string' && p[0].trim() && p[1].trim(); })
      .map(function (p) { return [p[0].trim().slice(0, 40), p[1].trim().slice(0, 40)]; })
      .slice(0, 5);
    this.transactions = (parsed.transactions || [])
      .filter(t => t && Number(t.amount) > 0)
      .map(t => Transaction.fromGemini(t, rawText, messageId));
  }
}
