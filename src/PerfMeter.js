// ═══════════════ Performance meter ═══════════════
// Layer: Diagnostics · how long the sheet reads take, measured instead of felt.
//
// The Transactions tab grows with every import. Before v53 nobody knew how long a
// full read took, so "the bot is slow" was a feeling. PerfMeter records timings in
// Script Properties (PERF_LAST: a small JSON per label) and shows them where they
// matter: a footer line in the daily summary when a read gets slow, and the exact
// numbers in /doctor. Measurement only; nothing here changes behaviour.
const PERF_PROP = 'PERF_LAST';
const PERF_SLOW_MS = 1500;     // footer threshold: below this the daily summary stays quiet
const PERF_ALARM_MS = 10000;   // doctor threshold: at this point archiving is due (ARCHITECTURE.md)

const PerfMeter = {
  record(label, ms, extra) {
    try {
      const p = AppContext.props();
      const all = TextUtils.safeJson(p.getProperty(PERF_PROP));
      all[label] = { ms: Math.round(ms), at: DateUtils.today(), extra: String(extra || '').slice(0, 40) };
      p.setProperty(PERF_PROP, JSON.stringify(all));
    } catch (e) {}
  },

  read(label) {
    try {
      const all = TextUtils.safeJson(AppContext.props().getProperty(PERF_PROP));
      return (all && all[label]) || null;
    } catch (e) { return null; }
  },

  // Daily-summary footer: only when the read was slow, so the digest stays clean
  footer(lang) {
    const v = this.read('dailySummary');
    if (!v || v.ms < PERF_SLOW_MS) return '';
    return '\n\n⏱ ' + (lang === 'ar' ? 'قراءة الملخص خدت ' : 'summary read took ') +
      v.ms + 'ms' + (v.extra ? ' · ' + v.extra : '');
  },

  line(label, lang) {
    const v = this.read(label);
    if (!v) return lang === 'ar' ? 'لسه مفيش قياس' : 'no measurement yet';
    return v.ms + 'ms' + (v.extra ? ' · ' + v.extra : '') + ' · ' + v.at;
  }
};
