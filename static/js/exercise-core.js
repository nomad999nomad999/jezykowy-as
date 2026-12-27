/* ── Reclassify bar helper ── */
function reclassifyBar(wordId, word) {
  return `<div class="reclassify-bar">
    <span>Przenieś:</span>
    <button style="background:var(--green-dim);color:var(--green)" onclick="Exercise.reclassify(${wordId},'ZNAM',this)">✅ Znam</button>
    <button style="background:var(--yellow-dim);color:var(--yellow)" onclick="Exercise.reclassify(${wordId},'TROCHE',this)">⚠️ Trochę</button>
    <button style="background:var(--red-dim);color:var(--red)" onclick="Exercise.reclassify(${wordId},'NIE_ZNAM',this)">❌ Nie znam</button>
  </div>`;
}

/* ── Exercises ── */
const Exercise = {
  type: null, data: [], idx: 0, score: 0, total: 0, startTime: 0, xpEarned: 0, _sessionToken: 0,
  combo: 0, maxCombo: 0, comboBonusXp: 0, _timers: [], _completed: false, _smSrsCount: 0,
  _promoCandidates: [], _pendingReviews: [],

  later(fn, ms) {
    const token = this._sessionToken;
    const id = setTimeout(() => {
      this._timers = this._timers.filter(t => t !== id);
      if (this._sessionToken !== token) return;
      fn();
    }, ms);
    this._timers.push(id);
    return id;
  },

  clearTimers() {
    (this._timers || []).forEach(clearTimeout);
    this._timers = [];
  },

  async start(type, opts = null) {
    this._sessionToken++;
    this.clearTimers();
    this.type = type; this._startOpts = opts; this.idx = 0; this.score = 0; this.total = 0; this.data = []; this.xpEarned = 0;
    this.combo = 0; this.maxCombo = 0; this.comboBonusXp = 0; this._completed = false; this._smSrsCount = 0;
    this._promoCandidates = []; this._pendingReviews = [];
    this.setScore();
    const titles = { super_quiz:'🏆 Super-Quiz', flashcards:'🎴 Fiszki', multiple_choice:'🎯 Wybór wielokrotny', fill_blank:'✍️ Test pisowni', match_pairs:'🔗 Dopasuj pary', speed_round:'⚡ Speed Round', context:'🧩 Kontekst AI', audio_quiz:'🔊 Audio Quiz', srs:'🧠 Powtórka SRS', hands_free:'🎧 Audionauka', quick_challenge:'⚡ Szybkie Wyzwanie', sentence_builder:'🔤 Budowanie zdań', daily_fact:'🧪 Ciekawostka Dnia', rpg_adventure:'⚔️ Przygoda RPG z AI', dialogue:'💬 Symulator Dialogu', voice_coach:'🎙️ Trener Wymowy AI', sentence_translation:'🗣️💬 Tłumaczenie Zdań', debate_it:'⚖️ Debate It! - Debata AI', smart_mix:'⚡ Trening Dnia (Smart Mix)', reader:'📖 Czytaj własny tekst' };
    document.getElementById('modalTitle').textContent = (opts && opts.title) ? opts.title : (titles[type] || type);
    document.getElementById('exerciseModal').classList.remove('hidden');
    document.getElementById('modalBody').innerHTML = '<div style="text-align:center;padding:40px"><div class="spinner" style="margin:auto"></div></div>';
    if (type === 'super_quiz') await this.startSuperQuiz();
    else if (type === 'smart_mix') await this.startSmartMix(opts || {});
    else if (type === 'reader') await this.startReader();
    else if (type === 'flashcards') await this.startFlashcards();
    else if (type === 'multiple_choice') await this.startMC();
    else if (type === 'fill_blank') await this.startFillBlank();
    else if (type === 'match_pairs') await this.startMatchPairs();
    else if (type === 'speed_round') await this.startSpeed();
    else if (type === 'context') await this.startContext();
    else if (type === 'audio_quiz') await this.startAudioQuiz();
    else if (type === 'srs') await this.startSRS();
    else if (type === 'hands_free') await this.startHandsFree();
    else if (type === 'quick_challenge') await this.startQuickChallenge();
    else if (type === 'sentence_builder') await this.startSentenceBuilder();
    else if (type === 'daily_fact') await this.startDailyFact();
    else if (type === 'rpg_adventure') await this.startRpgAdventure();
    else if (type === 'dialogue') await this.startDialogue();
    else if (type === 'voice_coach') await this.startVoiceCoach();
    else if (type === 'sentence_translation') await this.startSentenceTranslation();
    else if (type === 'debate_it') await this.startDebate();
  },


  async close() {
    this._sessionToken++;
    this.clearTimers();
    if (typeof GameFX !== 'undefined') GameFX.closePopover();
    if (this.sqTimeout) { clearTimeout(this.sqTimeout); this.sqTimeout = null; }
    if (this.srsTimeout) { clearTimeout(this.srsTimeout); this.srsTimeout = null; }
    if (this.smTimeout) { clearTimeout(this.smTimeout); this.smTimeout = null; }
    if (this.qcTimer) { clearInterval(this.qcTimer); this.qcTimer = null; }
    if (this.qcAnswerTimeout) { clearTimeout(this.qcAnswerTimeout); this.qcAnswerTimeout = null; }
    if (this.srTimer) { clearInterval(this.srTimer); this.srTimer = null; }
    if (this.srAnswerTimeout) { clearTimeout(this.srAnswerTimeout); this.srAnswerTimeout = null; }
    if (this.type === 'hands_free') {
      this.isPlaying = false;
      this.releaseWakeLock();
    }
    if (typeof Speech !== 'undefined') Speech.stop();
    document.getElementById('exerciseModal').classList.add('hidden');
    if (this.type && this.total > 0) {
      const dur = Math.round((Date.now() - this.startTime) / 1000);
      const isCompleted = this._completed || (['dialogue', 'hands_free', 'voice_coach', 'sentence_translation'].includes(this.type) && this.score > 0);
      // Pass accumulated xpEarned for SRS (earned per card), so sessions table records correct XP
      const sessionPayload = { type: this.type, words: this.total, correct: this.score, score: this.score, duration: dur, completed: isCompleted };
      if (this.xpEarned > 0) sessionPayload.xp_earned = this.xpEarned;
      if (this.comboBonusXp > 0) sessionPayload.combo_bonus = this.comboBonusXp;
      if (this._smSrsCount > 0) sessionPayload.srs_done = this._smSrsCount;
      let pathResult = null;
      if (isCompleted && typeof Home !== 'undefined' && Home.onExerciseCompleted) {
        pathResult = Home.onExerciseCompleted(this.type, this._startOpts);
        if (pathResult && pathResult.cycleCompleted) {
          sessionPayload.combo_bonus = Math.min(15, (sessionPayload.combo_bonus || 0) + (pathResult.bonusXp || 15));
        }
      }
      const res = await API.post('/api/session', sessionPayload);
      if (pathResult && pathResult.cycleCompleted) {
        if (typeof GameFX !== 'undefined') { GameFX.playFanfare(); GameFX.confetti(45); }
        if (typeof showXP === 'function') showXP(`🗺️ Cykl #${pathResult.cycleNum} ukończony! +${pathResult.bonusXp} XP`);
      }
      if (res && res.xp_earned) XP.show(res.xp_earned);
      if (res && res.total_xp !== undefined) {
        Session.xp = res.total_xp;
        localStorage.setItem('uxp', res.total_xp);
        const xpEl = document.getElementById('xpDisplay');
        if (xpEl) xpEl.textContent = res.total_xp + ' XP';
      }
      let delayAcc = 0;
      if (res && res.quests_done && res.quests_done.length > 0) {
        res.quests_done.forEach((q, i) => {
          setTimeout(() => showQuestComplete(q), i * 1200);
        });
        delayAcc += res.quests_done.length * 1200;
      }
      if (res && res.weekly_done && res.weekly_done.length > 0) {
        res.weekly_done.forEach((w, i) => {
          setTimeout(() => showWeeklyChallengeComplete(w), delayAcc + i * 1200);
        });
        delayAcc += res.weekly_done.length * 1200;
      }
      if (res && res.badges_earned && res.badges_earned.length > 0) {
        res.badges_earned.forEach((b, i) => {
          setTimeout(() => showBadgeEarned(b), delayAcc + i * 1500);
        });
      }
    }
    if (document.getElementById('page-home').classList.contains('active')) {
      Home.load();
    } else if (document.getElementById('page-stats').classList.contains('active')) {
      Stats.load();
    }
  },

  setScore() { document.getElementById('modalScore').textContent = `${this.score}/${this.total}`; },

  recordAnswer(ok) {
    if (ok) {
      this.combo = (this.combo || 0) + 1;
      if (this.combo > (this.maxCombo || 0)) this.maxCombo = this.combo;
      const bonus = (this.combo % 3 === 0) ? 1 : 0;
      if (bonus > 0) this.comboBonusXp = (this.comboBonusXp || 0) + bonus;
      if (typeof GameFX !== 'undefined') {
        GameFX.playCorrect(this.combo);
        if (this.combo >= 2) GameFX.showCombo(this.combo, bonus);
      }
    } else {
      if (this.combo >= 2 && typeof AdiShop !== 'undefined' && (AdiShop.state?.combo_shields || 0) > 0) {
        AdiShop.tryUseShield();
        if (typeof GameFX !== 'undefined') {
          GameFX.playPin();
          GameFX.showCombo(this.combo, 0, true);
        }
        return;
      }
      this.combo = 0;
      if (typeof GameFX !== 'undefined') GameFX.playWrong();
    }
  },

  showResult(extra='') {
    this._completed = true;
    this.clearTimers();
    document.querySelectorAll('.fx-combo-pill').forEach(el => el.remove());
    if (this.sqTimeout) { clearTimeout(this.sqTimeout); this.sqTimeout = null; }
    if (this.srTimer) { clearInterval(this.srTimer); this.srTimer = null; }
    if (this.srAnswerTimeout) { clearTimeout(this.srAnswerTimeout); this.srAnswerTimeout = null; }
    if (this.smTimeout) { clearTimeout(this.smTimeout); this.smTimeout = null; }
    if (this.type === 'hands_free') {
      this.releaseWakeLock();
    }
    const pct = this.total > 0 ? Math.round(this.score / this.total * 100) : 0;
    const emoji = pct >= 80 ? '🏆' : pct >= 50 ? '👍' : '💪';
    if (pct >= 80 && typeof GameFX !== 'undefined') {
      GameFX.playFanfare();
      GameFX.confetti(40);
    }
    const comboLine = (this.maxCombo >= 2)
      ? `<div style="margin-top:8px;font-size:13px;color:var(--amber);font-weight:700">🔥 Najlepsze Combo: x${this.maxCombo}${this.comboBonusXp > 0 ? ` (+${this.comboBonusXp} XP bonus)` : ''}</div>`
      : '';
    document.getElementById('modalBody').innerHTML = `
      <div class="result-screen">
        <div class="result-icon">${emoji}</div>
        <div class="result-score">${this.score}/${this.total}</div>
        <div class="result-label">${pct}% poprawnych${extra}</div>
        ${comboLine}
        <div id="promoSuggestionsSlot">${this.renderPromoSuggestionsHtml(this._promoCandidates, 'session')}</div>
        <button class="btn btn-primary" style="margin-top:24px" onclick="Exercise.start('${this.type}')">Zagraj ponownie</button>
        <button class="btn btn-outline" style="margin-top:8px" onclick="Exercise.close()">Zakończ</button>
      </div>`;
    this.refreshSessionPromoSlot();
  },

  reportWordResult(wordId, ok) {
    if (!wordId) return Promise.resolve(null);
    const p = API.post('/api/review_result', { word_id: wordId, correct: !!ok })
      .then(res => {
        this._recordPromoCandidate(res && res.promotion_candidate);
        return res;
      })
      .catch(() => null);
    if (!this._pendingReviews) this._pendingReviews = [];
    this._pendingReviews.push(p);
    return p;
  },

  _recordPromoCandidate(cand) {
    if (!cand || !cand.word_id) return;
    if (!this._promoCandidates) this._promoCandidates = [];
    const idx = this._promoCandidates.findIndex(c => c.word_id === cand.word_id);
    if (idx >= 0) this._promoCandidates[idx] = cand;
    else this._promoCandidates.push(cand);
  },

  async refreshSessionPromoSlot() {
    const token = this._sessionToken;
    const pending = this._pendingReviews ? [...this._pendingReviews] : [];
    if (pending.length) {
      await Promise.allSettled(pending);
    }
    if (this._sessionToken !== token) return;
    const slot = document.getElementById('promoSuggestionsSlot');
    if (slot) {
      slot.innerHTML = this.renderPromoSuggestionsHtml(this._promoCandidates, 'session');
    }
  },

  _promoLabel(status) {
    if (status === 'NIE_ZNAM') return '❌ Nie znam';
    if (status === 'TROCHE') return '⚠️ Trochę';
    if (status === 'ZNAM') return '✅ Znam';
    return status || '';
  },

  renderPromoSuggestionsHtml(candidates, scope = 'session') {
    if (!candidates || !candidates.length) return '';
    const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const rows = candidates.map(c => `
      <div class="promo-sug-row" id="promoRow-${scope}-${c.word_id}">
        <div class="promo-sug-info">
          <div class="promo-sug-word">
            <strong>${esc(c.word)}</strong>
            ${c.translation ? `<span class="promo-sug-tr">— ${esc(c.translation)}</span>` : ''}
          </div>
          <div class="promo-sug-meta">
            <span class="promo-sug-streak">🔥 ${c.correct_streak} bezbłędnych z rzędu</span>
            <span class="promo-sug-arrow">${this._promoLabel(c.from_status)} → ${this._promoLabel(c.to_status)}</span>
          </div>
        </div>
        <div class="promo-sug-actions">
          <button class="btn btn-primary promo-btn-accept" onclick="Exercise.acceptPromotion(${c.word_id}, '${c.to_status}', ${c.xp_reward || 15}, '${scope}')">
            ✅ Awansuj (+${c.xp_reward || 15} XP)
          </button>
          <button class="btn btn-outline promo-btn-snooze" onclick="Exercise.snoozePromotion(${c.word_id}, '${scope}')">
            ⏳ Zostaw jeszcze
          </button>
        </div>
      </div>`).join('');
    return `
      <div class="promo-sug-card" id="promoCard-${scope}">
        <div class="promo-sug-hdr">
          <span>🎓 Sugerowane awanse słów (${candidates.length})</span>
          <small>Zmienimy listę dopiero po Twoim potwierdzeniu</small>
        </div>
        ${rows}
      </div>`;
  },

  async acceptPromotion(wordId, toStatus, xpReward, scope = 'session') {
    const row = document.getElementById(`promoRow-${scope}-${wordId}`);
    if (row) row.querySelectorAll('button').forEach(b => b.disabled = true);
    try {
      const res = await API.post(`/api/words/${wordId}/status`, { status: toStatus });
      if (this._promoCandidates) {
        this._promoCandidates = this._promoCandidates.filter(c => c.word_id !== wordId);
      }
      if (res && res.total_xp !== undefined) {
        Session.xp = res.total_xp;
        localStorage.setItem('uxp', res.total_xp);
        const xpEl = document.getElementById('xpDisplay');
        if (xpEl) xpEl.textContent = res.total_xp + ' XP';
      }
      const gained = (res && res.xp) ? res.xp : (xpReward || 10);
      if (typeof XP !== 'undefined' && XP.show) XP.show(gained);
      else if (typeof showXP === 'function') showXP(`+${gained} XP`);
      if (typeof GameFX !== 'undefined' && GameFX.playFanfare) GameFX.playFanfare();
      if (row) {
        row.innerHTML = `<div class="promo-sug-done">✅ Przeniesiono na listę <strong>${this._promoLabel(toStatus)}</strong> (+${gained} XP)!</div>`;
      }
      if (scope === 'home' && typeof Home !== 'undefined' && Home.load) {
        setTimeout(() => Home.load(), 900);
      }
    } catch (_) {
      if (row) row.querySelectorAll('button').forEach(b => b.disabled = false);
    }
  },

  async snoozePromotion(wordId, scope = 'session') {
    const row = document.getElementById(`promoRow-${scope}-${wordId}`);
    if (row) row.querySelectorAll('button').forEach(b => b.disabled = true);
    try {
      await API.post(`/api/words/${wordId}/snooze-promotion`, {});
      if (this._promoCandidates) {
        this._promoCandidates = this._promoCandidates.filter(c => c.word_id !== wordId);
      }
      if (row) {
        row.innerHTML = `<div class="promo-sug-snoozed">⏳ Zostawiono na obecnej liście (licznik wyzerowany).</div>`;
      }
      if (scope === 'home') {
        setTimeout(() => {
          if (row) row.remove();
          const card = document.getElementById('promoCard-home');
          if (card && !card.querySelector('.promo-sug-row') && typeof Home !== 'undefined' && Home.loadPromoSuggestions) {
            Home.loadPromoSuggestions();
          }
        }, 800);
      }
    } catch (_) {
      if (row) row.querySelectorAll('button').forEach(b => b.disabled = false);
    }
  },

  async reclassify(wordId, status, btn) {
    await API.post(`/api/words/${wordId}/status`, { status });
    const bar = btn.closest('.reclassify-bar');
    if (bar) bar.innerHTML = `<span style="color:var(--green)">✅ Przeniesiono!</span>`;
  },

  /* ─ FLASHCARDS ─ */
};
