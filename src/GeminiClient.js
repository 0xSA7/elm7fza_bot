// ═══════════════ Gemini client ═══════════════
// Layer: Client · API wrapper with fallback models and a truncation guard.
//
// v52.1 truncation guard (the 12/4 incident): flash models spend part of
// maxOutputTokens on hidden thinking, so a long JSON reply could be cut in the
// middle of an object. The cut text parsed as {} and the user got the fallback
// «مش متأكد قصدك» for a perfectly valid message (a hold_in message was lost).
// Flow now:
//   1. finishReason === MAX_TOKENS and the text is not usable JSON ->
//      salvage the whole transaction objects from the cut text;
//   2. nothing whole -> retry the SAME model once with the wide budget;
//   3. still cut -> TruncatedError (transient): next fallback model, then the
//      retry queue. A message never dies silently again.
class GeminiClient {
  constructor(apiKey, logRepo) {
    this.apiKey = apiKey;
    this.log = logRepo;
    this.models = [CONFIG.MODEL].concat(CONFIG.GEMINI.FALLBACK_MODELS || []);
  }

  // Tries every model in order; a busy one (429/503/truncated) moves to the next
  generate(parts, opts) {
    opts = opts || {};
    let lastError = null;

    for (let m = 0; m < this.models.length; m++) {
      const model = this.models[m];
      try {
        return this.attemptWithModel(model, parts, opts);
      } catch (e) {
        if (e instanceof HighDemandError) {
          if (m < this.models.length - 1) {
            this.log.warn('MODEL_FALLBACK', model + ' مشغول (' + e.message + ') → تجربة ' + this.models[m + 1], '');
          }
          lastError = e;
          continue;    // next model immediately, no waiting
        }
        throw e;       // a real error (not load) = stop here
      }
    }
    throw lastError;   // every model failed -> the retry queue takes it
  }

  // Two output budgets per model: the normal one, then the wide retry on truncation
  attemptWithModel(model, parts, opts) {
    const budgets = [CONFIG.GEMINI.MAX_OUTPUT_TOKENS, CONFIG.GEMINI.MAX_OUTPUT_TOKENS_RETRY];
    for (let b = 0; b < budgets.length; b++) {
      const res = this.fetchModel(model, parts, budgets[b], opts);
      const status = res.getResponseCode();
      const body = res.getContentText();

      if (status === 200) {
        try {
          return this.extract(res, opts.plainText);
        } catch (e) {
          if (!(e instanceof TruncatedError)) throw e;
          if (b === budgets.length - 1) throw e;    // even the wide budget was cut
          this.log.warn('MODEL_RETRY_WIDE',
            model + ' output cut at ' + budgets[b] + ' tokens → retrying with ' + budgets[b + 1], '');
        }
        continue;
      }

      const highDemand = status === 429 || status === 500 || status === 502 ||
                         status === 503 || status === 504 ||
                         body.indexOf('high demand') !== -1 ||
                         body.indexOf('RESOURCE_EXHAUSTED') !== -1;
      if (highDemand) throw new HighDemandError('HTTP ' + status + ' @ ' + model);

      const detail = (TextUtils.safeJson(body).error || {}).message || body.slice(0, 300);
      this.log.error('HTTP_' + status + '@' + model + '_' + detail, 'خطأ في الذكاء الاصطناعي', opts.context || '');
      throw new GeminiError(status, detail);
    }
    throw new TruncatedError('unreachable');   // defensive: the loop always returns or throws
  }

  // One HTTP call to generateContent with an explicit output budget
  fetchModel(model, parts, maxTokens, opts) {
    opts = opts || {};
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
                model + ':generateContent?key=' + this.apiKey;
    try {
      return UrlFetchApp.fetch(url, {
        method: 'post', contentType: 'application/json',
        payload: JSON.stringify({
          contents: [{ parts: parts }],
          generationConfig: {
            temperature: CONFIG.GEMINI.TEMPERATURE,
            maxOutputTokens: maxTokens,
            responseMimeType: opts.plainText ? 'text/plain' : 'application/json'
          }
        }),
        muteHttpExceptions: true
      });
    } catch (netErr) {
      // Network failure (DNS / address unavailable) behaves like load: fallback + queue
      throw new HighDemandError('NET: ' + String((netErr && netErr.message) || netErr).slice(0, 80) + ' @ ' + model);
    }
  }

  // A parsed reply counts as usable when the model said something we can act on
  usable(parsed) {
    return !!(parsed && (parsed.transactions || parsed.is_transaction ||
                         parsed.reply || parsed.delete));
  }

  extract(res, plainText) {
    const data = JSON.parse(res.getContentText());
    const cand = data.candidates && data.candidates[0];
    const part = cand && cand.content && cand.content.parts && cand.content.parts[0];
    const text = (part && part.text) || '';
    if (plainText) return text;

    const cut = !!(cand && cand.finishReason === 'MAX_TOKENS');
    const parsed = TextUtils.safeJson(text);
    if (this.usable(parsed)) {
      if (cut) this.log.warn('GEMINI_TRUNCATED', 'reply cut by maxOutputTokens but parsed whole', '');
      return parsed;
    }
    if (cut) {
      const salvaged = salvageTruncatedJson(text);
      if (salvaged) {
        this.log.warn('GEMINI_SALVAGED',
          salvaged.transactions.length + ' whole transaction(s) recovered from a cut reply', '');
        return salvaged;
      }
      this.log.warn('GEMINI_TRUNCATED', 'reply cut before any whole transaction',
        String(text).slice(0, 120));
      throw new TruncatedError('cut before any whole transaction');
    }
    this.log.warn('AI_EMPTY_RESULT', 'raw: ' + String(text).slice(0, 250), '');
    return parsed;
  }
}

// Output cut by the token budget. Transient: the next fallback model (or the retry
// queue) gets another chance, exactly like a busy server.
class TruncatedError extends HighDemandError {
  constructor(detail) {
    super(detail);
    this.name = 'TruncatedError';
    this.message = 'OUTPUT_TRUNCATED: ' + detail;
  }
}

// Salvage the whole {...} elements of the "transactions" array from a reply that
// was cut mid-output. The partial trailing object is dropped; nothing is invented.
// Returns a usable result object, or null when no whole transaction exists.
function salvageTruncatedJson(text) {
  const s = String(text || '');
  const key = s.indexOf('"transactions"');
  if (key === -1) return null;
  const open = s.indexOf('[', key);
  if (open === -1) return null;

  const items = [];
  let depth = 0, inStr = false, esc = false, start = -1;
  for (let i = open + 1; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; }
    else if (ch === '{') { if (depth === 0) start = i; depth++; }
    else if (ch === '}') {
      depth--;
      if (depth === 0 && start !== -1) {
        const obj = TextUtils.safeJson(s.slice(start, i + 1));
        if (obj && obj.amount !== undefined) items.push(obj);
        start = -1;
      }
      if (depth < 0) break;                 // malformed: bail out with what we have
    } else if (ch === ']' && depth === 0) {
      break;                                // array closed
    }
  }
  if (!items.length) return null;
  return { is_transaction: true, transactions: items, reply: '' };
}
