/* ── Smart Mix: Trening Dnia (SRS + Szybki Quiz + Bonus XP) ── */
Object.assign(Exercise, {
  async startSmartMix() {
    const token = this._sessionToken;
    if (this.smTimeout) { clearTimeout(this.smTimeout); this.smTimeout = null; }
    this._smSteps = [];
    this.xpEarned = 0;

    let srsDue = [];
    let quizPool = [];
    try {
      const [srsRes, mcRes] = await Promise.all([
        API.get('/api/exercise/srs'),
        API.get('/api/exercise/multiple_choice')
      ]);
      srsDue = Array.isArray(srsRes) ? srsRes : [];
      quizPool = Array.isArray(mcRes) ? mcRes : [];
    } catch (e) {
      console.warn('SmartMix load error:', e);
    }

    if (this._sessionToken !== token) return;

    const srsSlice = srsDue.slice(0, 3).map(card => ({ kind: 'srs', item: card }));
    const usedWords = new Set(srsSlice.map(s => (s.item.word || '').toLowerCase()));
    const quizFiltered = quizPool.filter(w => !usedWords.has((w.word || '').toLowerCase()));
    const quizSlice = (quizFiltered.length >= 4 ? quizFiltered : quizPool)
      .slice(0, Math.max(3, 7 - srsSlice.length))
      .map(w => ({ kind: 'quiz', item: w }));

    this._smSteps = [...srsSlice, ...quizSlice];
    this.idx = 0;
    this.score = 0;
    this.total = this._smSteps.length;
    this.startTime = Date.now();
    this.setScore();

    if (!this._smSteps.length) {
      document.getElementById('modalBody').innerHTML = `
        <div style="text-align:center;padding:36px 20px">
          <div style="font-size:48px;margin-bottom:12px">📖</div>
          <h3 style="color:var(--text1);margin-bottom:8px">Brak słów do Treningu Dnia</h3>
          <p style="color:var(--text3);font-size:14px;margin-bottom:18px">Sklasyfikuj najpierw przynajmniej 5 słów w zakładce „Nowe”.</p>
          <button class="btn btn-primary" onclick="Exercise.close();UI.goTo('classify')">Poznaj nowe słowa 🚀</button>
        </div>`;
      return;
    }

    this.renderSmartMixStep();
  },

  renderSmartMixStep() {
    if (this.idx >= this._smSteps.length) {
      this._smShowResult();
      return;
    }
    const step = this._smSteps[this.idx];
    const pct = Math.round((this.idx / this._smSteps.length) * 100);
    const headerBar = `
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px">
        <span style="font-size:11px;padding:3px 9px;border-radius:10px;background:${step.kind === 'srs' ? 'rgba(139,92,246,0.2)' : 'rgba(16,185,129,0.2)'};color:${step.kind === 'srs' ? '#c4b5fd' : '#34d399'};font-weight:700">
          ${step.kind === 'srs' ? '🧠 Powtórka SRS' : '⚡ Szybki Quiz'}
        </span>
        <div style="flex:1;background:rgba(255,255,255,0.06);border-radius:4px;height:5px;overflow:hidden">
          <div style="width:${pct}%;height:100%;background:linear-gradient(90deg,#10b981,#6366f1);transition:width 0.35s"></div>
        </div>
        <span style="color:var(--text3);font-size:11px">${this.idx + 1}/${this._smSteps.length}</span>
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
              <button class="btn btn-primary" style="background:linear-gradient(135deg,#10b981,#06b6d4)" onclick="Exercise._smRateSrs(${c.srs_id}, 4)">😊 Pamiętam!</button>
            </div>
          </div>
          <button id="smRevealBtn" class="btn btn-primary" style="width:100%;margin-top:18px" onclick="document.getElementById('smSrsBack').classList.remove('hidden');this.classList.add('hidden')">Pokaż tłumaczenie</button>
        </div>`;
    } else {
      const w = step.item;
      setTimeout(() => Speech.speak(w.word), 200);
      document.getElementById('modalBody').innerHTML = `
        ${headerBar}
        <div class="sq-card" style="margin-bottom:14px">
          <div class="sq-word-section">
            <div class="sq-word">${w.word}</div>
            <button class="sq-speak-btn" onclick="Speech.speak('${w.word.replace(/'/g, "\\'")}')">🔊 Odsłuchaj słówko</button>
          </div>
        </div>
        <div class="mc-options" id="smOptions">
          ${w.options.map((opt, i) => `
            <button class="mc-option" id="smo${i}" onclick="Exercise._smQuizAnswer('${opt.replace(/'/g, "\\'")}','${(w.translation || '').replace(/'/g, "\\'")}',${w.id},${i})">
              ${opt}
            </button>
          `).join('')}
        </div>`;
    }
    this.setScore();
  },

  async _smRateSrs(srsId, quality) {
    const token = this._sessionToken;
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
    this.smTimeout = this.later(() => {
      this.idx++;
      this.renderSmartMixStep();
    }, 650);
  },

  _smQuizAnswer(chosen, correct, wordId, optionIdx) {
    const token = this._sessionToken;
    const ok = chosen === correct;
    if (ok) this.score++;
    this.recordAnswer(ok);
    this.setScore();

    const chosenBtn = document.getElementById('smo' + optionIdx);
    if (chosenBtn) chosenBtn.classList.add(ok ? 'correct' : 'wrong');
    if (!ok) {
      document.querySelectorAll('#smOptions .mc-option').forEach(b => {
        if (b.textContent.trim() === correct) b.classList.add('correct');
      });
    }
    document.querySelectorAll('#smOptions .mc-option').forEach(b => b.disabled = true);
    this.reportWordResult(wordId, ok);

    this.smTimeout = this.later(() => {
      this.idx++;
      this.renderSmartMixStep();
    }, ok ? 850 : 1400);
  },

  _smShowResult() {
    // Award Smart Mix completion bonus (+25 XP) via comboBonusXp so /api/session adds it once
    this.comboBonusXp = (this.comboBonusXp || 0) + 25;
    if (typeof GameFX !== 'undefined') {
      GameFX.playFanfare();
      GameFX.confetti(48);
    }
    this.showResult(' • Bonus Treningu Dnia +25 XP ⚡');
  }
});
