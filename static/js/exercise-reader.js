/* ── Interactive Text Reader (LingQ style) ── */
Object.assign(Exercise, {
  _readerSamples: [
    {
      title: '🚀 Przyszłość AI w codziennej pracy',
      text: 'Artificial intelligence is quietly transforming how people collaborate across the globe. Instead of replacing human creativity, modern tools automate repetitive tasks and give teams more time for deep strategic thinking. The real advantage belongs to curious professionals who continuously learn and adapt.'
    },
    {
      title: '☕ Poranny rytuał i produktywność',
      text: 'Many successful writers protect their first quiet hour every morning before checking messages. Having a clear routine reduces mental fatigue and helps you build steady momentum throughout the entire day.'
    },
    {
      title: '🌍 Podróż poza strefę komfortu',
      text: 'Traveling to an unfamiliar city forces you to observe small details, ask honest questions, and trust your instincts. Even brief conversations with strangers can expand your perspective and boost your confidence.'
    }
  ],

  async startReader() {
    const token = this._sessionToken;
    this._readerWordsMap = {};
    try {
      const words = await API.get('/api/words');
      if (this._sessionToken !== token) return;
      (Array.isArray(words) ? words : []).forEach(w => {
        if (w.word) this._readerWordsMap[w.word.toLowerCase()] = w;
      });
    } catch (_) {}

    this._readerRenderInput();
  },

  _readerRenderInput(initialText = '') {
    const samplesHtml = this._readerSamples.map((s, i) => `
      <button class="btn btn-outline" style="font-size:12px;padding:7px 10px;text-align:left" onclick="Exercise._readerUseSample(${i})">
        ${s.title}
      </button>`).join('');

    document.getElementById('modalBody').innerHTML = `
      <div style="padding:12px;max-width:520px;margin:0 auto">
        <div style="text-align:center;margin-bottom:12px">
          <div style="font-size:38px;margin-bottom:4px">📖</div>
          <h3 style="color:var(--text1);font-size:18px;margin-bottom:4px">Czytaj własny tekst (LingQ)</h3>
          <p style="color:var(--text3);font-size:12.5px">Wklej dowolny artykuł, fragment książki lub tekst po angielsku — pokażę Ci, ile słów już znasz, a nowe przypniesz jednym kliknięciem do SRS.</p>
        </div>
        <textarea id="readerInputText" class="login-input" rows="6" spellcheck="false" lang="en" style="width:100%;resize:vertical;line-height:1.5;font-size:14px;padding:12px" placeholder="Paste any English article, paragraph, or song lyrics here...">${initialText}</textarea>
        <button class="btn btn-primary" style="width:100%;margin-top:10px;padding:12px;font-size:15px" onclick="Exercise._readerAnalyze()">🔍 Analizuj i czytaj</button>
        <div style="margin-top:16px">
          <div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;margin-bottom:8px">Lub wybierz gotowy tekst startowy:</div>
          <div style="display:flex;flex-direction:column;gap:6px">${samplesHtml}</div>
        </div>
      </div>`;
  },

  _readerUseSample(idx) {
    const s = this._readerSamples[idx];
    if (!s) return;
    const ta = document.getElementById('readerInputText');
    if (ta) ta.value = s.text;
    this._readerAnalyze(s.text);
  },

  _readerAnalyze(directText) {
    const ta = document.getElementById('readerInputText');
    const raw = (directText !== undefined ? directText : (ta ? ta.value : '')).trim();
    if (!raw) return;
    this._readerCurrentText = raw;

    const map = this._readerWordsMap || {};
    const seen = new Set();
    let known = 0, learning = 0, unknown = 0;

    const tokensHtml = raw.split(/(\s+)/).map(tok => {
      if (/^\s+$/.test(tok)) return tok;
      const clean = tok.replace(/^[^a-zA-Z]+|[^a-zA-Z']+$/g, '');
      const esc = (typeof GameFX !== 'undefined') ? GameFX.escapeHtml(tok) : tok;
      if (clean.length < 2) return esc;
      const lower = clean.toLowerCase();
      const entry = map[lower];
      let cls = 'reader-word-new';
      if (entry) {
        if (entry.status === 'ZNAM') cls = 'reader-word-known';
        else cls = 'reader-word-learning';
      }
      if (!seen.has(lower)) {
        seen.add(lower);
        if (entry && entry.status === 'ZNAM') known++;
        else if (entry) learning++;
        else unknown++;
      }
      const safeJs = clean.replace(/'/g, "\\'");
      return `<span class="fx-clickable-word ${cls}" onclick="GameFX.inspectWord(this, '${safeJs}', event)">${esc}</span>`;
    }).join('');

    const totalUnique = seen.size || 1;
    const knownPct = Math.round((known / totalUnique) * 100);
    this.total = totalUnique;
    this.score = known;
    this.startTime = this.startTime || Date.now();
    this.setScore();

    document.getElementById('modalBody').innerHTML = `
      <div style="padding:10px;max-width:540px;margin:0 auto">
        <div style="background:rgba(255,255,255,0.04);border:1px solid var(--border);border-radius:12px;padding:12px;margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <strong style="font-size:13px;color:var(--text1)">📊 Zrozumienie słownictwa: ${knownPct}%</strong>
            <span style="font-size:11.5px;color:var(--text3)">${totalUnique} unikalnych słów</span>
          </div>
          <div style="height:6px;background:rgba(255,255,255,0.08);border-radius:4px;overflow:hidden;margin-bottom:8px">
            <div style="width:${knownPct}%;height:100%;background:linear-gradient(90deg,#10b981,#06b6d4)"></div>
          </div>
          <div style="display:flex;gap:10px;font-size:11.5px;flex-wrap:wrap">
            <span style="color:var(--green)">✅ Znam: ${known}</span>
            <span style="color:var(--yellow)">⚠️ W nauce: ${learning}</span>
            <span style="color:#a5b4fc">✨ Nowe: ${unknown}</span>
          </div>
        </div>

        <div class="df-fact-card" style="line-height:1.9;font-size:15.5px;color:var(--text1);margin-bottom:12px">
          ${tokensHtml}
          <div style="font-size:11px;color:var(--text3);margin-top:10px;text-align:center">
            💡 Kliknij dowolne słowo, żeby przetłumaczyć i dodać do 📌 SRS
          </div>
        </div>

        <div style="display:flex;gap:8px;margin-bottom:10px">
          <button class="btn btn-outline" style="flex:1" onclick="Speech.speak(Exercise._readerCurrentText, true, 0.9)">🔊 Czytaj tekst</button>
          <button class="btn btn-outline" style="flex:1" onclick="Speech.stop();Exercise._readerRenderInput(Exercise._readerCurrentText)">✏️ Zmień tekst</button>
        </div>
        <button class="btn btn-primary" style="width:100%;padding:12px" onclick="Exercise._readerFinish()">✅ Zakończ czytanie (+10 XP)</button>
      </div>`;
  },

  _readerFinish() {
    Speech.stop();
    this._completed = true;
    this.score = 1;
    this.total = 1;
    if (typeof GameFX !== 'undefined') {
      GameFX.playFanfare();
      GameFX.confetti(32);
    }
    this.showResult(' • Czytanie zaliczone 📖');
  }
});
