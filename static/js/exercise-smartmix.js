/* ── Smart Mix: Mikro-Lekcja w stylu Duolingo (SRS + Quiz + Audio + Mini-Pary + 1 Zdanie + Pisownia + Poprawa błędów) ── */
Object.assign(Exercise, {
  _SM_PRESETS: {
    node1: { title: '🧠 Rozgrzewka & SRS',      srs: 2, quiz: 2, audio: 1, pairs: 1, sentence: 0, typing: 0 },
    node2: { title: '⚡ Słówka w akcji',         srs: 1, quiz: 2, audio: 0, pairs: 1, sentence: 1, typing: 1 },
    node3: { title: '🔊 Słuch i refleks',        srs: 1, quiz: 2, audio: 2, pairs: 1, sentence: 0, typing: 0 },
    node4: { title: '🔤 Rozsypanka i pisownia',  srs: 1, quiz: 1, audio: 0, pairs: 1, sentence: 1, typing: 2 },
    node5: { title: '🏆 Finał cyklu',            srs: 2, quiz: 1, audio: 1, pairs: 1, sentence: 1, typing: 1 },
    default: { title: '⚡ Trening Dnia (Mix)',   srs: 2, quiz: 2, audio: 1, pairs: 1, sentence: 1, typing: 0 }
  },

  async startSmartMix(opts = {}) {
    const token = this._sessionToken;
    if (this.smTimeout) { clearTimeout(this.smTimeout); this.smTimeout = null; }
    this._smSteps = [];
    this._smMistakes = [];
    this._smInReview = false;
    this._smSentenceCache = {};
    this._smPresetKey = (opts && opts.preset) || 'default';
    const preset = this._SM_PRESETS[this._smPresetKey] || this._SM_PRESETS.default;
    if (opts && opts.title) {
      document.getElementById('modalTitle').textContent = opts.title;
    } else if (preset.title) {
      document.getElementById('modalTitle').textContent = preset.title;
    }
    this.xpEarned = 0;

    let srsDue = [];
    let quizPool = [];
    let pairPool = [];
    try {
      const [srsRes, mcRes, mpRes] = await Promise.all([
        API.get('/api/exercise/srs'),
        API.get('/api/exercise/multiple_choice?n=14'),
        API.get('/api/exercise/match_pairs')
      ]);
      srsDue = Array.isArray(srsRes) ? srsRes : [];
      quizPool = Array.isArray(mcRes) ? mcRes : [];
      pairPool = Array.isArray(mpRes) ? mpRes : [];
    } catch (e) {
      console.warn('SmartMix load error:', e);
    }

    if (this._sessionToken !== token) return;

    const shuffle = arr => [...arr].sort(() => Math.random() - 0.5);
    const usedWords = new Set();
    const steps = [];

    // 1. SRS cards
    const srsCount = Math.min(preset.srs || 0, srsDue.length);
    for (let i = 0; i < srsCount; i++) {
      const card = srsDue[i];
      usedWords.add((card.word || '').toLowerCase());
      steps.push({ kind: 'srs', item: card });
    }

    const pickUnused = (pool, count) => {
      const fresh = pool.filter(w => w && w.word && !usedWords.has(w.word.toLowerCase()));
      const src = fresh.length >= count ? shuffle(fresh) : shuffle(pool);
      const out = [];
      for (const w of src) {
        if (out.length >= count) break;
        usedWords.add((w.word || '').toLowerCase());
        out.push(w);
      }
      return out;
    };

    // 2. Quiz ABCD
    const quizNeeded = (preset.quiz || 0) + Math.max(0, (preset.srs || 0) - srsCount);
    for (const w of pickUnused(quizPool, quizNeeded)) {
      if (w.options && w.options.length >= 2) steps.push({ kind: 'quiz', item: w });
    }

    // 3. Audio Quiz
    for (const w of pickUnused(quizPool, preset.audio || 0)) {
      if (w.options && w.options.length >= 2) steps.push({ kind: 'audio', item: w });
    }

    // 4. Mini Match Pairs (4 pary PL <-> EN)
    if ((preset.pairs || 0) > 0) {
      const mpSource = pairPool.length >= 3 ? pairPool : quizPool;
      const miniPairs = shuffle(mpSource).filter(w => w && w.word && w.translation).slice(0, 4);
      if (miniPairs.length >= 3) {
        steps.push({ kind: 'pairs', items: miniPairs });
      }
    }

    // 5. Budowanie 1 zdania (z prefetchem w tle!)
    if ((preset.sentence || 0) > 0) {
      const sentWords = pickUnused(quizPool, preset.sentence);
      for (const w of sentWords) {
        steps.push({ kind: 'sentence', item: w });
        this._smPrefetchSentence(w);
      }
    }

    // 6. Szybkie wpisanie słowa (Test pisowni — preferuj krótsze słowa 3-10 znaków)
    if ((preset.typing || 0) > 0) {
      const shortPool = quizPool.filter(w => w && w.word && /^[a-zA-Z]{3,11}$/.test(w.word.trim()));
      const typeWords = pickUnused(shortPool.length ? shortPool : quizPool, preset.typing);
      for (const w of typeWords) {
        steps.push({ kind: 'typing', item: w });
      }
    }

    this._smSteps = steps;
    this.idx = 0;
    this.score = 0;
    this.total = this._smSteps.length;
    this.startTime = Date.now();
    this.setScore();

    if (!this._smSteps.length) {
      document.getElementById('modalBody').innerHTML = `
        <div style="text-align:center;padding:36px 20px">
          <div style="font-size:48px;margin-bottom:12px">📖</div>
          <h3 style="color:var(--text1);margin-bottom:8px">Brak słów do Mikro-Lekcji</h3>
          <p style="color:var(--text3);font-size:14px;margin-bottom:18px">Sklasyfikuj najpierw przynajmniej 5 słów w zakładce „Nowe”.</p>
          <button class="btn btn-primary" onclick="Exercise.close();UI.goTo('classify')">Poznaj nowe słowa 🚀</button>
        </div>`;
      return;
    }

    this.renderSmartMixStep();
  },

  _smPrefetchSentence(w) {
    if (!w || !w.word) return Promise.resolve(null);
    const key = w.word.toLowerCase();
    if (!this._smSentenceCache[key]) {
      this._smSentenceCache[key] = API.get(
        `/api/gemini/sentence_builder?word=${encodeURIComponent(w.word)}&translation=${encodeURIComponent(w.translation || '')}`
      ).catch(() => null);
    }
    return this._smSentenceCache[key];
  },

  _smQueueMistake(step) {
    if (!step) return;
    if (step.isReview) {
      // W rundzie poprawy słowo wraca na koniec aż odpowiesz poprawnie
      this._smSteps.push({ ...step, isReview: true });
      return;
    }
    const id = step.item && step.item.id;
    if (!this._smMistakes.some(m => m.kind === step.kind && m.item && m.item.id === id)) {
      this._smMistakes.push({ ...step, isReview: true });
    }
  },

  _smNext(delayMs) {
    if (this.smTimeout) clearTimeout(this.smTimeout);
    this.smTimeout = this.later(() => {
      this.idx++;
      this.renderSmartMixStep();
    }, delayMs);
  },

  async renderSmartMixStep() {
    const token = this._sessionToken;
    if (this.idx >= this._smSteps.length) {
      // Runda poprawy błędów (jak w Duolingo!)
      if (!this._smInReview && this._smMistakes.length > 0) {
        this._smInReview = true;
        const count = this._smMistakes.length;
        this._smSteps = [...this._smSteps, ...this._smMistakes];
        this._smMistakes = [];
        document.getElementById('modalBody').innerHTML = `
          <div style="text-align:center;padding:42px 20px">
            <div style="font-size:56px;margin-bottom:12px">🔁</div>
            <h3 style="color:var(--text1);margin-bottom:8px">Poprawmy błędy z tej lekcji!</h3>
            <p style="color:var(--text2);font-size:14px">Jeszcze ${count} ${count === 1 ? 'słówko' : count < 5 ? 'słówka' : 'słówek'} do utrwalenia — dasz radę 💪</p>
          </div>`;
        this.smTimeout = this.later(() => this.renderSmartMixStep(), 1300);
        return;
      }
      this._smShowResult();
      return;
    }

    const step = this._smSteps[this.idx];
    const pct = Math.round((this.idx / this._smSteps.length) * 100);
    const isLight = ['light', 'aurora'].includes(document.documentElement.dataset.theme);
    const tagMap = isLight ? {
      srs:      { txt: '🧠 Powtórka SRS',  bg: '#ede9fe', col: '#5b21b6' },
      quiz:     { txt: '⚡ Szybki Quiz',    bg: '#dcfce7', col: '#15803d' },
      audio:    { txt: '🔊 Ze słuchu',      bg: '#dbeafe', col: '#1d4ed8' },
      pairs:    { txt: '🔗 Mini-Pary',      bg: '#fef3c7', col: '#b45309' },
      sentence: { txt: '🔤 Rozsypanka',     bg: '#fce7f3', col: '#be185d' },
      typing:   { txt: '✍️ Wpisz słowo',    bg: '#cffafe', col: '#0e7490' }
    } : {
      srs:      { txt: '🧠 Powtórka SRS',  bg: 'rgba(139,92,246,0.2)',  col: '#c4b5fd' },
      quiz:     { txt: '⚡ Szybki Quiz',    bg: 'rgba(16,185,129,0.2)',  col: '#34d399' },
      audio:    { txt: '🔊 Ze słuchu',      bg: 'rgba(59,130,246,0.2)',  col: '#93c5fd' },
      pairs:    { txt: '🔗 Mini-Pary',      bg: 'rgba(245,158,11,0.2)',  col: '#fcd34d' },
      sentence: { txt: '🔤 Rozsypanka',     bg: 'rgba(236,72,153,0.2)',  col: '#f9a8d4' },
      typing:   { txt: '✍️ Wpisz słowo',    bg: 'rgba(6,182,212,0.2)',   col: '#67e8f9' }
    };
    const tag = step.isReview
      ? (isLight ? { txt: '🔁 Poprawa błędu', bg: '#fee2e2', col: '#b91c1c' } : { txt: '🔁 Poprawa błędu', bg: 'rgba(239,68,68,0.22)', col: '#fca5a5' })
      : (tagMap[step.kind] || tagMap.quiz);

    const headerBar = `
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:14px">
        <span style="font-size:11px;padding:3px 9px;border-radius:10px;background:${tag.bg};color:${tag.col};font-weight:800;white-space:nowrap">${tag.txt}</span>
        <div style="flex:1;background:rgba(255,255,255,0.08);border-radius:99px;height:7px;overflow:hidden">
          <div style="width:${pct}%;height:100%;background:linear-gradient(90deg,#22c55e,#38bdf8);border-radius:99px;transition:width 0.35s"></div>
        </div>
        <span style="color:var(--text3);font-size:11px;font-weight:700">${this.idx + 1}/${this._smSteps.length}</span>
      </div>`;

    if (step.kind === 'srs') {
      const c = step.item;
      setTimeout(() => Speech.speak(c.word), 200);
      document.getElementById('modalBody').innerHTML = `
        ${headerBar}
        <div class="srs-card" style="text-align:center;padding:24px 16px">
          <div style="font-size:11px;color:var(--text3);text-transform:uppercase;letter-spacing:1px;margin-bottom:8px">Czy pamiętasz znaczenie?</div>
          <div class="srs-word" style="margin-bottom:10px">${c.word}</div>
          <button class="srs-speak" onclick="Speech.speak('${c.word.replace(/'/g, "\\'")}')">🔊</button>
          <div id="smSrsBack" class="hidden" style="margin-top:16px">
            <div class="srs-translation">${c.translation || '—'}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:14px">
              <button class="btn btn-outline" style="border-color:rgba(239,68,68,0.45);color:var(--red)" onclick="Exercise._smRateSrs(${c.srs_id}, 1)">😓 Jeszcze ćwiczę</button>
              <button class="btn btn-primary" style="background:linear-gradient(135deg,#22c55e,#10b981)" onclick="Exercise._smRateSrs(${c.srs_id}, 4)">😊 Pamiętam!</button>
            </div>
          </div>
          <button id="smRevealBtn" class="btn btn-primary" style="width:100%;margin-top:18px" onclick="document.getElementById('smSrsBack').classList.remove('hidden');this.classList.add('hidden')">Pokaż tłumaczenie</button>
        </div>`;
    } else if (step.kind === 'quiz' || step.kind === 'audio') {
      const w = step.item;
      const isAudio = step.kind === 'audio';
      setTimeout(() => Speech.speak(w.word), 220);
      document.getElementById('modalBody').innerHTML = `
        ${headerBar}
        <div class="sq-card" style="margin-bottom:14px">
          <div class="sq-word-section">
            ${isAudio
              ? `<div style="font-size:44px;margin-bottom:6px">🎧</div>
                 <div id="smAudioWordReveal" style="font-size:13px;color:var(--text3);margin-bottom:8px">Posłuchaj i wybierz znaczenie</div>`
              : `<div class="sq-word">${w.word}</div>`}
            <button class="sq-speak-btn" onclick="Speech.speak('${w.word.replace(/'/g, "\\'")}')">🔊 Odsłuchaj słówko</button>
          </div>
        </div>
        <div class="mc-options" id="smOptions">
          ${w.options.map((opt, i) => `
            <button class="mc-option" id="smo${i}" onclick="Exercise._smQuizAnswer('${opt.replace(/'/g, "\\'")}','${(w.translation || '').replace(/'/g, "\\'")}',${w.id},${i})">
              ${opt}
            </button>`).join('')}
        </div>`;
    } else if (step.kind === 'pairs') {
      const items = step.items || [];
      const shuffle = a => [...a].sort(() => Math.random() - 0.5);
      this._smPairSel = null;
      this._smPairMatched = 0;
      this._smPairTotal = items.length;
      const plItems = shuffle(items.map(w => ({ id: 'pl-' + w.id, text: w.translation || '—', type: 'pl', pair: w.id })));
      const enItems = shuffle(items.map(w => ({ id: 'en-' + w.id, text: w.word, type: 'en', pair: w.id })));
      const mk = item => `<div class="match-item" data-pair="${item.pair}" data-type="${item.type}" onclick="Exercise._smPairSelect(this)">${item.text}</div>`;
      document.getElementById('modalBody').innerHTML = `
        ${headerBar}
        <p style="text-align:center;color:var(--text2);font-size:13px;margin-bottom:10px">Połącz ${items.length} pary: 🇵🇱 po lewej ↔ 🇬🇧 po prawej</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <div style="display:flex;flex-direction:column;gap:8px">${plItems.map(mk).join('')}</div>
          <div style="display:flex;flex-direction:column;gap:8px">${enItems.map(mk).join('')}</div>
        </div>`;
    } else if (step.kind === 'sentence') {
      const w = step.item;
      this._smSbPlaced = [];
      this._smSbPool = [];
      this._smSbTarget = '';
      this._smSbWrongOnce = false;
      document.getElementById('modalBody').innerHTML = `
        ${headerBar}
        <div class="sq-card" style="text-align:center;padding:14px 16px;margin-bottom:12px">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:var(--text3);margin-bottom:6px">🇵🇱 Przetłumacz i ułóż z rozsypanki:</div>
          <div id="smSbPromptPl" style="font-size:16px;font-weight:800;color:var(--text1);line-height:1.4">Ładuję zdanie…</div>
          <div style="font-size:12px;color:var(--text3);margin-top:6px">Słówko kluczowe: <strong style="color:var(--accent)">${w.word}</strong> (${w.translation || '—'})</div>
        </div>
        <div id="smSbArea" class="sb-answer-area"><span style="color:var(--text3);font-size:13px;font-style:italic">Kliknij słowa poniżej, aby ułożyć zdanie…</span></div>
        <div id="smSbPool" class="sb-chip-pool" style="margin-top:10px">
          <div style="text-align:center;padding:14px"><div class="spinner" style="margin:auto"></div></div>
        </div>
        <div id="smSbFb" style="min-height:24px;text-align:center;margin-top:8px;font-size:13px;font-weight:700"></div>
        <div style="display:flex;gap:8px;margin-top:10px">
          <button class="btn btn-outline" style="flex:1" onclick="Exercise._smSbClear()">🔄 Wyczyść</button>
          <button class="btn btn-primary" style="flex:2" id="smSbCheckBtn" onclick="Exercise._smSbCheck()" disabled>✔ Sprawdź</button>
        </div>
        <button class="btn btn-outline" style="margin-top:8px;width:100%;font-size:12px;opacity:0.75" onclick="Exercise._smNext(100)">Pomiń →</button>`;

      const res = await this._smPrefetchSentence(w);
      if (this._sessionToken !== token) return;
      const cleanTr = w.translation ? w.translation.split(';')[0].split(',')[0].trim() : w.word;
      let sent = '';
      let sentPl = '';
      if (res && typeof res.sentence === 'string' && res.sentence.trim().split(/\s+/).length >= 3) {
        sent = res.sentence.trim();
        sentPl = (res.translation_pl || res.sentence_pl || '').trim();
      } else if (w.example_sentence && w.example_sentence.trim().split(/\s+/).length >= 3) {
        sent = w.example_sentence.trim();
        sentPl = (w.example_sentence_pl || '').trim();
      } else {
        sent = `I use ${w.word} every day.`;
        sentPl = `Używam słowa „${w.word}” (${cleanTr}) każdego dnia.`;
      }
      if (!sentPl || sentPl.startsWith('(offline')) {
        sentPl = `Ułóż poprawne zdanie ze słowem „${w.word}” (${cleanTr}).`;
      }
      const plEl = document.getElementById('smSbPromptPl');
      if (plEl) plEl.textContent = sentPl;
      this._smSbTarget = sent;
      const words = sent.replace(/[.,!?;:]+$/g, '').split(/\s+/).filter(Boolean);
      this._smSbPool = [...words].sort(() => Math.random() - 0.5);
      this._smSbRender();
    } else if (step.kind === 'typing') {
      const w = step.item;
      const cleanWord = (w.word || '').trim();
      const hint = cleanWord.length > 2 ? `${cleanWord[0]}${'•'.repeat(cleanWord.length - 1)} (${cleanWord.length} lit.)` : '';
      document.getElementById('modalBody').innerHTML = `
        ${headerBar}
        <div class="sq-card" style="text-align:center;padding:22px 16px;margin-bottom:14px">
          <div style="font-size:12px;color:var(--text3);margin-bottom:6px">Przetłumacz na angielski i wpisz:</div>
          <div style="font-size:22px;font-weight:900;color:var(--text1);margin-bottom:6px">${w.translation || '—'}</div>
          <div style="font-size:12px;color:#818cf8;font-weight:700">Podpowiedź: ${hint}</div>
        </div>
        <input id="smTypeInput" class="login-input" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
          placeholder="Wpisz angielskie słowo…" onkeydown="if(event.key==='Enter') Exercise._smTypeCheck()">
        <div id="smTypeFb" style="min-height:24px;text-align:center;margin:8px 0;font-size:13.5px;font-weight:700"></div>
        <button id="smTypeBtn" class="btn btn-primary" style="width:100%" onclick="Exercise._smTypeCheck()">✔ Sprawdź</button>`;
      setTimeout(() => { const inp = document.getElementById('smTypeInput'); if (inp) inp.focus(); }, 100);
    }
    this.setScore();
  },

  async _smRateSrs(srsId, quality) {
    document.querySelectorAll('#modalBody button').forEach(b => b.disabled = true);
    const ok = quality >= 3;
    if (ok) this.score++;
    this._smSrsCount = (this._smSrsCount || 0) + 1;
    this.recordAnswer(ok);
    this.setScore();
    try {
      const res = await API.post('/api/srs/result', { srs_id: srsId, quality });
      this._recordPromoCandidate(res && res.promotion_candidate);
    } catch (_) {}
    this._smNext(600);
  },

  _smQuizAnswer(chosen, correct, wordId, optionIdx) {
    const step = this._smSteps[this.idx];
    const ok = chosen === correct;
    if (ok && !step.isReview) this.score++;
    this.recordAnswer(ok);
    this.setScore();

    const rev = document.getElementById('smAudioWordReveal');
    if (rev && step && step.item) rev.innerHTML = `<strong style="font-size:20px;color:var(--text1)">${step.item.word}</strong>`;

    const chosenBtn = document.getElementById('smo' + optionIdx);
    if (chosenBtn) chosenBtn.classList.add(ok ? 'correct' : 'wrong');
    if (!ok) {
      document.querySelectorAll('#smOptions .mc-option').forEach(b => {
        if (b.textContent.trim() === correct) b.classList.add('correct');
      });
      this._smQueueMistake(step);
    }
    document.querySelectorAll('#smOptions .mc-option').forEach(b => b.disabled = true);
    if (!step.isReview) this.reportWordResult(wordId, ok);
    this._smNext(ok ? 800 : 1350);
  },

  _smPairSelect(el) {
    if (el.classList.contains('matched')) return;
    if (!this._smPairSel) { el.classList.add('selected'); this._smPairSel = el; return; }
    const a = this._smPairSel, b = el;
    if (a === b) { a.classList.remove('selected'); this._smPairSel = null; return; }
    if (a.dataset.type !== b.dataset.type && a.dataset.pair === b.dataset.pair) {
      a.classList.remove('selected'); a.classList.add('matched'); b.classList.add('matched');
      this._smPairMatched++;
      this.recordAnswer(true);
      this.reportWordResult(parseInt(a.dataset.pair, 10), true);
      this._smPairSel = null;
      if (this._smPairMatched >= this._smPairTotal) {
        this.score++;
        this.setScore();
        this._smNext(550);
      }
    } else {
      a.classList.remove('selected'); a.classList.add('wrong-flash'); b.classList.add('wrong-flash');
      this.recordAnswer(false);
      const pidA = parseInt(a.dataset.pair, 10);
      if (pidA) this.reportWordResult(pidA, false);
      setTimeout(() => { a.classList.remove('wrong-flash'); b.classList.remove('wrong-flash'); }, 450);
      this._smPairSel = null;
    }
  },

  _smSbRender() {
    const area = document.getElementById('smSbArea');
    const pool = document.getElementById('smSbPool');
    const btn = document.getElementById('smSbCheckBtn');
    if (!area || !pool) return;
    area.innerHTML = this._smSbPlaced.length
      ? this._smSbPlaced.map((w, i) => `<button class="sb-chip sb-chip-placed" onclick="Exercise._smSbRemove(${i})">${w}</button>`).join('')
      : '<span style="color:var(--text3);font-size:13px;font-style:italic">Ułóż zdanie z kafelków…</span>';
    pool.innerHTML = this._smSbPool.map((w, i) => `<button class="sb-chip" onclick="Exercise._smSbPick(${i})">${w}</button>`).join('');
    if (btn) btn.disabled = this._smSbPlaced.length === 0;
  },

  _smSbPick(i) {
    if (i < 0 || i >= this._smSbPool.length) return;
    this._smSbPlaced.push(this._smSbPool.splice(i, 1)[0]);
    this._smSbRender();
  },

  _smSbRemove(i) {
    if (i < 0 || i >= this._smSbPlaced.length) return;
    this._smSbPool.push(this._smSbPlaced.splice(i, 1)[0]);
    this._smSbRender();
  },

  _smSbClear() {
    this._smSbPool = [...this._smSbPool, ...this._smSbPlaced];
    this._smSbPlaced = [];
    this._smSbRender();
    const fb = document.getElementById('smSbFb');
    if (fb) fb.textContent = '';
  },

  _smSbCheck() {
    const step = this._smSteps[this.idx];
    const norm = s => (s || '').toLowerCase().replace(/[.,!?;:]+/g, '').replace(/\s+/g, ' ').trim();
    const ok = norm(this._smSbPlaced.join(' ')) === norm(this._smSbTarget);
    const fb = document.getElementById('smSbFb');
    this.recordAnswer(ok);
    if (ok) {
      if (!step.isReview) this.score++;
      this.setScore();
      if (step.item && step.item.id && !this._smSbWrongOnce && !step.isReview) {
        this.reportWordResult(step.item.id, true);
      }
      if (fb) { fb.textContent = '✅ Świetnie ułożone zdanie!'; fb.style.color = 'var(--green)'; }
      Speech.speak(this._smSbTarget);
      document.querySelectorAll('#modalBody .sb-chip, #smSbCheckBtn').forEach(b => b.disabled = true);
      this._smNext(1100);
    } else {
      if (!this._smSbWrongOnce && step.item && step.item.id && !step.isReview) {
        this._smSbWrongOnce = true;
        this.reportWordResult(step.item.id, false);
      }
      if (fb) { fb.innerHTML = `❌ Spróbuj jeszcze raz (wzór: <em>${this._smSbTarget}</em>)`; fb.style.color = 'var(--red)'; }
    }
  },

  _smTypeCheck() {
    const step = this._smSteps[this.idx];
    const inp = document.getElementById('smTypeInput');
    const fb = document.getElementById('smTypeFb');
    const btn = document.getElementById('smTypeBtn');
    if (!inp || !step || !step.item) return;
    const val = inp.value.trim().toLowerCase();
    const target = (step.item.word || '').trim().toLowerCase();
    const ok = val === target;
    inp.disabled = true;
    if (btn) btn.disabled = true;
    this.recordAnswer(ok);
    Speech.speak(step.item.word);
    if (ok) {
      if (!step.isReview) this.score++;
      this.setScore();
      inp.style.borderColor = 'var(--green)';
      if (fb) { fb.textContent = '✅ Perfekcyjna pisownia!'; fb.style.color = 'var(--green)'; }
    } else {
      inp.style.borderColor = 'var(--red)';
      if (fb) { fb.innerHTML = `❌ Poprawnie: <strong style="color:var(--green)">${step.item.word}</strong>`; fb.style.color = 'var(--red)'; }
      this._smQueueMistake(step);
    }
    if (!step.isReview) this.reportWordResult(step.item.id, ok);
    this._smNext(ok ? 950 : 1600);
  },

  _smShowResult() {
    this.comboBonusXp = (this.comboBonusXp || 0) + 15;
    if (typeof GameFX !== 'undefined') {
      GameFX.playFanfare();
      GameFX.confetti(48);
    }
    this.showResult(' • Mikro-Lekcja ukończona (+15 XP) ⚡');
  }
});
