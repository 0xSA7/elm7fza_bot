// ═══════════════ The local brain ═══════════════
// Layer: Intelligence · locally confirmed patterns with no AI: zero tokens, zero latency
// zero tokens; 100% confirmed cases run locally, and any doubt is handed to the AI

class IntentRouter {
    constructor(langService, finance) {
    this.lang = langService;
    this.finance = finance;
    this.greetings = CONFIG.INTENTS.GREETINGS.map(w => this.norm(w));
    this.qWords = CONFIG.INTENTS.QUESTION_WORDS.map(w => this.norm(w));
    this.topics = CONFIG.INTENTS.TOPICS.map(t => ({
      cmd: t.cmd, words: t.words.map(w => this.norm(w))
    }));
    this.quickMap = {};
    Object.keys(CONFIG.INTENTS.QUICK_MAP).forEach(k => {
      this.quickMap[this.norm(k)] = CONFIG.INTENTS.QUICK_MAP[k];
    });
    // 🔧 normalize the verb and unit lists with the same norm(), so alef-maqsura/yaa and other variants match
    this.spendVerbs = (CONFIG.INTENTS.SPEND_VERBS || []).map(w => this.norm(w));
    this.incomeVerbs = (CONFIG.INTENTS.INCOME_VERBS || []).map(w => this.norm(w));
    this.skipTokens = {};
    (CONFIG.INTENTS.UNITS || []).concat(CONFIG.INTENTS.PREPS || [])
      .forEach(w => { this.skipTokens[this.norm(w)] = true; });
    }

  // 🧠 v51: the personal dictionary (CATEGORY_HINTS) · a live lookup, not stored in the constructor:
  //    a rule learned from a correction in this execution must work on the next message immediately
  //    (the source itself is memoized per execution, so reading it is cheap)
  personalHint(word) {
    try {
      const hints = (typeof getCategoryHints === 'function') ? getCategoryHints() : {};
      const keys = Object.keys(hints);
      for (let i = 0; i < keys.length; i++) {
        if (this.norm(keys[i]) === word) return hints[keys[i]];
      }
    } catch (e) {}
    return null;
  }

  // text normalization: Arabic→Latin digits, strip diacritics, unify alef, split "480ج"→"480 ج"
  norm(s) {
    return String(s || '')
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
      .toLowerCase()
      .replace(/[\u064B-\u0652\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/(\d+(?:[.,]\d+)?)(ج|جنيه|egp)/g, '$1 $2')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .replace(/ة/g, 'ه')    
      .trim();
  }

  // matching by words (one or two consecutive), not substring
  hasAny(tokens, list) {
    const set = {};
    list.forEach(w => { set[w] = true; });
    for (let i = 0; i < tokens.length; i++) {
      if (set[tokens[i]]) return true;
      if (i + 1 < tokens.length && set[tokens[i] + ' ' + tokens[i + 1]]) return true;
    }
    return false;
  }

  // outputs: null = leave it to the AI
  // {type:'greeting'} | {type:'command',cmd} | {type:'tx',transactions}
  try(text) {
    if (!text) return null;
    const raw = String(text).trim();
    const t = this.norm(raw);
    if (!t) return null;

    // 1️⃣ greetings, exact match only
    if (this.greetings.indexOf(t) !== -1) return { type: 'greeting' };

    // 2️⃣ data questions: no digits + a question word + a known topic
    if (!/[0-9]/.test(t)) {
      const tokens = t.split(' ');
      const hasQ = raw.indexOf('?') !== -1 || raw.indexOf('؟') !== -1 ||
                   this.hasAny(tokens, this.qWords);
      if (hasQ) {
        for (let i = 0; i < this.topics.length; i++) {
          if (this.hasAny(tokens, this.topics[i].words)) {
            return { type: 'command', cmd: this.topics[i].cmd };
          }
        }
      }
    }

    // 3️⃣ quick entry
    return this.quickEntry(t);
  }

  quickEntry(t) {
    // 🔥 the flexible parser: "spent 20 on food" / "paid 60 for transport"
    const flexible = this.parseFlexibleExpense(t);
    if (flexible) return flexible;

    // quick income: "earned 500" / "salary 8000"
    let m = t.match(/^(كسبت|حسنت|قبضت|مرتب|salary|earned)\s+(\d+(?:\.\d+)?)$/);
    if (m) return { type: 'tx', transactions: [new Transaction({
      date: DateUtils.today(), amount: Number(m[2]), kind: 'income',
      category: (m[1] === 'مرتب' || m[1] === 'salary') ? 'Salary' : 'Free Money'
    })] };

    // short formats: "50 transport" / "transport 50"
    m = t.match(/^(\d+(?:\.\d+)?)\s+(\S+)$/);
    if (m) return this.expenseTx(Number(m[1]), m[2]);
    m = t.match(/^(\S+)\s+(\d+(?:\.\d+)?)$/);
    if (m) return this.expenseTx(Number(m[2]), m[1]);

    return null;
  }

  // strip the definite article from the start of a word
  stripAl(w) {
    if (!w || w.length < 4) return w;
    if (w.indexOf('ال') === 0) return w.slice(2);
    return w;
  }

  // 🔥 the flexible parser: understands the varied Egyptian expense formats
    parseFlexibleExpense(t) {
    const tokens = t.split(' ').filter(Boolean);
    if (tokens.length < 2 || tokens.length > 6) return null;

    let amount = null, numCount = 0;
    for (const tk of tokens) {
      if (/^\d+([.,]\d+)?$/.test(tk)) {
        numCount++;
        if (numCount > 1) return null;
        amount = Number(tk.replace(',', '.'));
      }
    }
    if (!amount || amount <= 0) return null;

    let category = null;
    let isIncome = false;

    for (const tk of tokens) {
      if (/^\d+/.test(tk)) continue;
      if (this.spendVerbs.indexOf(tk) !== -1) continue;
      if (this.incomeVerbs.indexOf(tk) !== -1) { isIncome = true; continue; }
      if (this.skipTokens[tk]) continue;

      const stripped = this.stripAl(tk);
      // 🧠 v51: the personal dictionary first, then the built-in (your correction beats the default)
      let cat = this.personalHint(tk) || this.personalHint(stripped) ||
                this.quickMap[tk] || this.quickMap[stripped] || null;

      if (!cat) {
        for (let ci = 0; ci < CONFIG.DEFAULT_CATEGORIES.length; ci++) {
          const c = CONFIG.DEFAULT_CATEGORIES[ci];
          if (c.toLowerCase() === tk || c.toLowerCase() === stripped) {
            cat = c;
            break;
          }
        }
      }

      if (cat) {
        if (category) return null;
        category = cat;
      } else {
        return null;
      }
    }

    if (!category) return null;

    return { type: 'tx', transactions: [new Transaction({
      date: DateUtils.today(),
      amount: amount,
      kind: isIncome ? 'income' : 'expense',
      category: isIncome && (category === 'Food' || category === 'Other')
        ? 'Free Money' : category
    })] };
  }
  expenseTx(amount, word) {
    // 🧠 v51: the personal dictionary first (learned from your corrections), then the built-in
    const stripped = this.stripAl(word);
    const cat = this.personalHint(word) || this.personalHint(stripped) ||
      this.quickMap[word] || this.quickMap[stripped] ||
      CONFIG.DEFAULT_CATEGORIES.filter(c => c.toLowerCase() === word)[0] || null;
    if (!cat) return null;
    return { type: 'tx', transactions: [new Transaction({
      date: DateUtils.today(), amount: amount, kind: 'expense', category: cat
    })] };
  }
}
