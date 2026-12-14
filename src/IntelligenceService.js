// ═══════════════ Intelligence service ═══════════════
// Layer: Intelligence · the extraction prompt + CORRECTION MODE for reply edits
class IntelligenceService {
  constructor(gemini, promptRepo, categoryRepo, telegram, finance, langService) {
    this.gemini = gemini;
    this.prompts = promptRepo;
    this.categories = categoryRepo;
    this.telegram = telegram;
    this.finance = finance;
    this.lang = langService;
  }


    template() {
    if (this._tpl) return this._tpl;
    const cats = this.categories.getAll().join(',') || 'Food,Other';
    this._tpl =
      'Smart bilingual finance accountant (Egyptian Arabic / MSA / English). Today: {TODAY} ({DAY}).\n' +
      '{CONTEXT}\n' +
      'Return ONLY JSON: {"is_transaction":true,"transactions":[{"amount":0,"currency":"EGP","kind":"expense","category":"","date":"YYYY-MM-DD","note":"","source":""}],"reply":""}\n' +
      'Return ONLY JSON: {"is_transaction":true,"transactions":[{"amount":0,"currency":"EGP","kind":"expense","category":"","date":"YYYY-MM-DD","note":"","source":""}],"runway_until":null,"reply":""}\n' +
      'kind: expense=صرفت/شريت/دفعت | income=money he keeps (كسبت/مرتب/هدية kept) | loan_in=سلفة he must repay (parents\' money=loan_in unless explicitly هدية he keeps) | repay_out=he repaid debt (سددت/رجعت لبويا) | loan_out=he lent someone (سلفت) | repay_in=he was repaid (ردوا له)\n' +
      'holdkinds: hold_in=someone LEFT money WITH him to keep (ساب عندي/امانة/وديعة: NOT his money, NOT a loan; handing it back later is hold_out, never a repayment) | hold_out=he handed held money back to its owner (سلمت/رجعت الامانة لصاحبها) | earmark=he sets aside HIS OWN money for a specific purpose (خصصت ١٠٠٠ للموبايل) | earmark_out=he released an earmark back to spendable (فكيت تخصيص الموبايل)\n' +
      // 💬 v69: the 12/12 incident - a debt-settling sentence answered «تمام» while nothing was
      //    recorded. The honesty rule: a movement-bearing message returns rows or ONE precise
      //    question, never a silent nod
      'honesty: a message that settles, hands back or changes an ALREADY-KNOWN debt or hold (X ملهوش حاجة عندي / خلاص سددت له / سابها عندي أمانة / رجعت له كل الفلوس) is a TRANSACTION: return the matching rows (repay_out/repay_in/hold_in/hold_out) with is_transaction=true, NEVER a bare acknowledgment. When the exact amount or side is genuinely unclear, reply=ONE short precise question (كم بالظبط؟ لمن ده؟) and transactions=[]. NEVER reply «تمام/تم» alone while recording nothing.\n' +
      // 🤝 v70: the 14/12 incident · «امتى خدت كل امانة وكل امانة كانت عمال اي؟» got a
      //    shrug («البيانات المسجلة مش موضحة») because the AI saw ONE total, never the rows.
      //    Now the Context carries the Holds ledger (date · person · amount · reason) and this
      //    rule makes the AI READ it instead of apologizing. And the wording stays honest:
      //    a debt settlement is never called a «رد أمانة».
      'holdquestions: when he asks WHEN a hold was taken, WHY it is held or WHO it belongs to (امتى خدت امانة تيتة / الأمانة دي عمال اي / مين صاحبها), read the "Holds ledger" lines in the Context and answer with the REAL dates, amounts and reasons from them - NEVER say the data is unclear while the ledger is in the Context. A debt settlement (سددت/قفلت دين) is repay_out, NEVER «رد أمانة»; رجّع الأمانة = hold_out only.\n' +
      // 🤝 v71: the 14/12 incident, 01:41 - «انا برضو كنت رديت امانات عبدالرحمن الي هما 3000»
      //    wrote hold_out «عبدالرحمن» (he holds NOTHING) while «تيتة»'s «لعبد الرحمن» 3,000 sat
      //    open. The person of a hold return is the hold's OWNER, never the money's
      //    recipient - and when in doubt the AI asks, it never guesses.
      'holdreturn: hold_out\'s person is the hold\'s OWNER (the one who LEFT the money with him), NEVER the money\'s recipient: when the sentence names someone who is not an open holder in the Holds ledger, look for an open hold whose REASON mentions that name (تيتة +3,000 لعبد الرحمن = the money is تيتة\'s, given FOR عبد الرحمن) and return hold_out with تيتة as the person and the reason in the note (رد أمانة لعبد الرحمن). When no open hold\'s reason mentions the name → return is_transaction=false, transactions=[] and reply=ONE short precise question (مين صاحب الأمانة؟).\n' +
      // 🔗 v71: the 02:04 hint - «جمعية هي هي نفس جمعية معايا» - must become a saved
      //    link, not a nod. The AI returns the pair and the dispatcher stores it.
      'holdreasonlink: when he says two hold REASONS are the same thing (جمعية هي نفس جمعية معايا / الجمعية دي هي نفس اللي معايا), add root "hold_links":[["جمعية","جمعية معايا"]] with both reasons as written, keep the reply a one-line confirmation, and still record any transactions the message carries.\n' +
      'holdcategory: hold kinds→the person\'s name as written | earmark kinds→the purpose word as written (موبايل، العيادة). These never count as income, debt, or spending\n' +
      // 💳 v68 / 💰 v69: the card and investment kinds · STRICT on purpose: a debit purchase is
      //    a normal expense, and a gift of gold is Gifts - only the explicit words below qualify
      'cardkind: card=ONLY when he explicitly says CREDIT (شريته بالكريديت/بكارت السحد/credit card): the amount goes on the card bill, category=the item or purpose word as written | cashback=the card program returned money (كاش باك/استرداد من البنك) | invest=he moves his OWN money into an asset he still owns, ONLY with explicit saving/investing words (اشتريت دهب للادخار/شهادة/صندوق استثمار/سهم للادخار), category=the asset word as written | divest=he SOLD part or all of that investment (بعت الشهادة/بعت من الدهب), category=the asset word | when unsure of any of these → expense with the right category, never these kinds\n' +
      'category: expense→[' + cats + '] | income→Salary|Free Money|Own Money|Other | loan/repay/hold kinds→the person in ENGLISH always: Father, Mother, Brother, Sister, or friend\'s name as written. (Father=والدي/ابويا/بابا, Mother=امي/والدتي/ماما, Brother=اخويا) | earmark kinds→the purpose as written\n' +
      'closedlist: pick expense/income categories ONLY from the list above. If unsure → "Other" exactly. NEVER invent a category name\n' +
      'hints: أكل/غدا/عشا/مية→Food سوق/بقالة→Groceries مواصلات/أوبر/كريم/بنزين/توصيل→Transport كهربا/نت/غاز→Utilities خروجة/قهوة/شيشة/فرابية/قعدة→Outings سينما/العاب→Entertainment هدوم/جزمة→Clothes دوا/دكتور/عيادة/تحاليل/استشارة→Health دراسة/كتب/امتحان→Education إيجار/اثاث→Home عزومة/عزمت/ضيافة/وليمة→Gifts (treating people, NOT his own food) هدية/هدايا/عيد/مولد→Gifts موبايل/شنطة/نظارة/حلاقة→Personal{HINTS}\n' +
      'rules: EGP default; date≤today (امبارح=yesterday, اول الشهر=1st, month names = this year); word-numbers→digits (تلتمية=300); split multi-transactions; amounts>0; NEVER round amounts (28.66 stays 28.66, not 29); reply in user\'s language, confirmations ≤10 words\n' +
      'source: ""=paid from his own money (default) | "loan"=paid with borrowed money (اشتريت بفلوس السلفة/اشتريته بفلوس امي اللي استلفتها: the loan itself is its own loan_in row, the purchase gets source="loan" and must NEVER touch his salary counter) | "earmark:<purpose>"=paid from money he already reserved for that purpose (من المخصص/اللي حجزته للموبايل: use the exact purpose word from the Earmarked list in Context). Normal spending always ""\n' +
      'hist: record past-dated transactions with their REAL dates. Loans from OLD untracked cash (فلوس قديمة/خارج المحاسبة) → loan_out_off (debt book only, zero financial effect). Old pre-tracking debts on him → loan_in_off\n' +
      'runway: if the user says this money must last until a date ("لازم يكفيني/دي لحد" + "آخر/أول الشهر الجاي" or explicit date) → root "runway_until":"YYYY-MM-DD" (آخر الشهر الجاي = last day of NEXT month). Otherwise null\n' +
      'ex: "كان معايا فلوس قديمة ومنها سلفت صاحبي ٢٠٠ يوم ٢٨ أغسطس" → loan_out_off, category صاحبي, correct past date\n' +
      'ex: "حسن ساب عندي ٥٠٠ج امانة" → hold_in, category حسن | "سلمت حسن الأمانة ٥٠٠" → hold_out, category حسن | "خصصت ١٠٠٠ للموبايل" → earmark, category موبايل\n' +
      'ex: "رديت أمانة عبد الرحمن الـ٣٠٠٠" with تيتة +3,000 (لعبد الرحمن) in the ledger → hold_out, category تيتة, note رد أمانة لعبد الرحمن\n' +
      'if no transaction (question/chat): transactions=[] and reply=answer from the Context above. For questions about specific spending (what did I spend on X, when did I buy Y), quote the actual transactions from Context with dates and notes. If data is insufficient, say so briefly and suggest /search or /last.\n';
    return this._tpl;
  }

  buildPrompt(text, opts) {
    opts = opts || {};
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const tpl = this.prompts.get(CONFIG.PROMPT_KEY, this.template());
    let p = tpl
      .replace('{TODAY}', DateUtils.today())
      .replace('{DAY}', days[new Date().getDay()])
      .replace('{HINTS}', this.personalHintsLine())
      .replace('{CONTEXT}', this.contextLine(text, !!opts.voice));
    if (!opts.voice) p += '\nUser message: ' + text;
    return p;
  }

  // 🧠 v51: the personal dictionary (design plan §5.4) · rules learned from the
  //    user's own corrections · sent up to the AI to use, and they override the built-in hints
  personalHintsLine() {
    try {
      const hints = (typeof getCategoryHints === 'function') ? getCategoryHints() : {};
      const words = Object.keys(hints).slice(0, 30);
      if (!words.length) return '';
      return '\nuserhints (learned from HIS OWN corrections, they override the hints above): ' +
        words.map(w => w + '→' + hints[w]).join(' ');
    } catch (e) { return ''; }
  }

  // a message with digits → most likely a transaction → we save context tokens
  // voice is pre-emptied → the context is always present
  // 🧑‍🤝‍🧑 the people list must ride along in both cases; without it the AI
  //    spells your friend's name in English while you recorded it in Arabic, and it becomes a new person
  // 🤝 v71: a hold movement is the exception - «رديت امانات عبدالرحمن ٣٠٠٠» carried digits
  //    (3000) so the whole context was dropped, the AI never saw the Holds ledger, and
  //    the return landed on the recipient («عبدالرحمن», who holds nothing) instead of the
  //    owner («تيتة», whose reason says «لعبد الرحمن»). Hold words keep the ledger riding:
  //    a hold row's person can only be named honestly against the book.
  contextLine(text, isVoice) {
    const people = this.knownPeopleLine();
    if (!isVoice && text && /[0-9٠-٩]/.test(text) && !mentionsHolds(text))
      return 'Context: (transaction expected; no data context needed)' + people;
    return 'Context: ' + this.finance.compactContextForAi() + people;
  }

  // 🧑‍🤝‍🧑 the names recorded in the book: one small line (~30 tokens) rides with every call:
  //    when a message had digits the whole context used to be dropped, and the AI never saw
  //    that this person was recorded, so it invented a new spelling and created a new person
  knownPeopleLine() {
    try {
      const book = this.finance.debtBook();
      const people = Object.keys(book.owed).concat(Object.keys(book.due))
        .filter(function (p, i, arr) { return arr.indexOf(p) === i; })
        .slice(0, 15);
      if (!people.length) return '';
      return '\nPeople already in the debt book: ' + people.join(', ') +
        '. For any loan/repay/repayment: if the person is one of these (same human, ANY spelling or transliteration, e.g. حسن=Hassan=hassan), you MUST reuse the exact spelling from this list. Only use a different new name if he truly mentions a new person.';
    } catch (e) { return ''; }
  }

  // 📝 text: one call, a transaction or a question answered
  //    v48: a forward takes the original's date so «امبارح» in an old message is resolved to its own time
  processText(text, messageId, opts) {
    opts = opts || {};
    let prompt = this.buildPrompt(text);
    if (opts.forwardDate) {
      prompt += '\nNote: the user message is FORWARDED and was originally sent on ' + opts.forwardDate +
        '. Resolve relative dates (امبارح/انهارده/بكره) and any day/month mentions relative to THAT date,' +
        ' and record the transactions with their original dates.';
    }
    const parsed = this.gemini.generate([{ text: prompt }], { context: text });
    return new ExtractionResult(parsed, text, messageId);
  }

  // 📥 v48: bulk import · a batch of lines in one call
  //    every line is a movement with its real date (an old paper note or gathered messages)
  processImport(lines, messageId) {
    const text = lines.map(function (l, i) { return (i + 1) + '. ' + l; }).join('\n');
    const prompt = this.buildPrompt(text) +
      '\n\nIMPORT MODE: the "User message" above is a BATCH of numbered lines, one movement per line, ' +
      'imported from an old paper notebook or old messages. Extract EVERY line as a separate transaction ' +
      'with is_transaction=true. Dates like 20/11 or 20/11/2026 are the REAL past dates (day/month; add the ' +
      'current year if missing; if that would make a future date, use the previous year). ' +
      'Lines with no clear movement: skip them silently.';
    const parsed = this.gemini.generate([{ text: prompt }], { context: '[Import]' });
    return new ExtractionResult(parsed, lines.join('\n'), messageId);
  }

  // 📜 v52: WhatsApp history · a batch of lines whose date context was resolved from the chat headers
  //    resolveHistoryDates removed the WhatsApp meta and headers and dated every line;
  //    we send the date inside the line: «1. [2026-11-30] 130ج breakfast»
  processHistory(items, messageId) {
    const parsed = this.gemini.generate([{ text: this.buildHistoryPrompt(items) }], { context: '[History]' });
    return new ExtractionResult(parsed, items.map(function (it) { return it.line; }).join('\n'), messageId);
  }

  // v53: the history prompt on its own, so /selftest can assert it without an AI call
  buildHistoryPrompt(items) {
    const text = items.map(function (it, i) {
      return (i + 1) + '. [' + (it.date || DateUtils.today()) + '] ' + it.line;
    }).join('\n');
    return this.buildPrompt(text) +
      '\n\nHISTORY MODE: the "User message" above is a BATCH of numbered lines pasted from an OLD chat ' +
      'history (the user\'s own log, e.g. a WhatsApp export). WhatsApp metadata ([time, date] Name:) and ' +
      'date headers (30/11) were already removed. Each line starts with [YYYY-MM-DD]: that is the date ' +
      'the movement happened (resolved from the chat\'s date headers); use it as the transaction date ' +
      'UNLESS the line itself explicitly states a different date. Extract EVERY line that contains a real ' +
      'movement as a separate transaction with is_transaction=true. Lines with no clear movement ' +
      '(greetings, words without amounts, half sentences like "قبضت" alone): skip them silently. ' +
      'Salary remainder lines (باقي/تكملة المرتب) → income, category Salary, keep the given date. ' +
      'The context sentence in parentheses (like "اجمعه على المرتب القديم") is an instruction to the ' +
      'system, not a transaction: ignore it and just record the income.';
  }

  // ♻️ a reply correction: the fix text + the original message text + the rows recorded from it
  //    → the model returns the complete new list (including the unchanged ones)
  processCorrection(replyText, originalText, currentRows, messageId) {
    const rowsStr = currentRows.map(function (t) {
      return t.kind + ' | ' + t.category + ' | ' + t.amount + ' ' + (t.currency || 'EGP') +
             ' | ' + t.date + (t.note ? ' | ' + t.note : '') +
             ' | source=' + (t.source || '');
    }).join('\n');
    const prompt = this.buildPrompt(replyText) +
      '\n\nCORRECTION MODE: the "User message" above is a REPLY the user sent to his own older recorded message, to FIX it.\n' +
      'Original message he replied to: "' + String(originalText).slice(0, 400) + '"\n' +
      'Rows currently recorded from it (kind | category | amount currency | date | note | source):\n' + rowsStr + '\n' +
      'Rules: "transactions" must be the COMPLETE corrected list of ALL items of that original message; keep every unchanged item exactly as recorded (same kind/category/amount/date/note/source), apply his fix, keep each original date unless his reply explicitly gives a new date, keep each original source field exactly as recorded, and set is_transaction=true.\n' +
      // 💬 v69: the kind itself may be what was wrong (the 12/12 log: «دي أمانة مش سلفة»)
      'Kind change: when his fix says the KIND itself was wrong (دي أمانة مش سلفة → hold_in, ده مرتب مش سلفة → income, دي رجعت فلوس مش صرف → repay_in/hold_out), change that item\'s kind to the correct one from the kind rules above, keeping its name/amount/date.\n' +
      'If his reply asks to DELETE/CANCEL the rows (امسح/احذف/الغي/شيلها even inside a long free sentence), return {"is_transaction":true,"delete":true,"transactions":[],"reply":"short confirmation"} and nothing will be recorded.\n' +
      'If his reply is clearly NOT a correction of these rows, return is_transaction=false with a short reply in his language.';
    const parsed = this.gemini.generate([{ text: prompt }], { context: '[Correction]' });
    return new ExtractionResult(parsed, replyText, messageId);
  }

  // 🎙️ voice: transcription + extraction in one call (they used to be two)
  processVoice(fileId, messageId) {
    const b64 = Utilities.base64Encode(this.telegram.downloadFile(fileId).getBytes());
    const parsed = this.gemini.generate([
      { inline_data: { mime_type: 'audio/ogg', data: b64 } },
      { text: 'Input is a VOICE message. Add "transcript":"<verbatim transcript in its language>" to the JSON, then extract transactions from the transcript.\n\n' +
              this.buildPrompt('', { voice: true }) }
    ], { context: '[Voice]' });
    const transcript = String(parsed.transcript || '').trim();
    return {
      transcript: transcript,
      result: new ExtractionResult(parsed, transcript || '[voice]', messageId)
    };
  }

  // 📸 photo: as-is, one call
  extractReceipt(fileId, caption, messageId) {
    const b64 = Utilities.base64Encode(this.telegram.downloadFile(fileId).getBytes());
    const parsed = this.gemini.generate([
      { inline_data: { mime_type: 'image/jpeg', data: b64 } },
      { text: this.buildPrompt('(receipt photo attached)') + '\nExtract the receipt items as transactions.' }
    ], { context: caption || '[Receipt]' });
    return new ExtractionResult(parsed, caption || '[receipt photo]', messageId);
  }
}

// 🤝 v71: does the sentence talk about holds? («امانة/امانات/وديعة» - normalized, so
//    «أمانة/امانة/الأمانة» all match). A hold return carries digits AND these words - the
//    digits alone used to drop the whole AI context and the return landed on the money's
//    recipient instead of its owner (the 14/12 incident). One regex, zero tokens.
function mentionsHolds(text) {
  return /امانه|امانات|وديعه/.test(normBoardText(String(text || '')));
}
