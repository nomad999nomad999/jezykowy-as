/* ── GameFX: Web Audio SFX, Confetti, Combo & Clickable Word Pin-to-SRS ── */
const GameFX = {
  _audioCtx: null,
  _activePopover: null,
  _pinnedWords: new Set(),

  isSoundEnabled() {
    return localStorage.getItem('sfx_enabled') !== 'false';
  },

  _ctx() {
    if (!this.isSoundEnabled()) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this._audioCtx) {
      this._audioCtx = new AudioCtx();
    }
    if (this._audioCtx.state === 'suspended') {
      this._audioCtx.resume().catch(() => {});
    }
    return this._audioCtx;
  },

  _tone(freq, dur = 0.12, type = 'sine', delay = 0, vol = 0.14) {
    const ctx = this._ctx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(vol, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (_) {}
  },

  playCorrect(combo = 1) {
    // Pitch subtly climbs with combo up to +8 semitones
    const steps = Math.min(8, Math.max(0, combo - 1));
    const factor = Math.pow(2, steps / 12);
    this._tone(523.25 * factor, 0.11, 'triangle', 0, 0.13);
    this._tone(659.25 * factor, 0.16, 'triangle', 0.07, 0.14);
  },

  playWrong() {
    this._tone(240, 0.13, 'sawtooth', 0, 0.07);
    this._tone(185, 0.18, 'sawtooth', 0.09, 0.07);
  },

  playFanfare() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._tone(f, 0.22, 'triangle', i * 0.08, 0.14);
    });
  },

  playPin() {
    this._tone(660, 0.08, 'sine', 0, 0.12);
    this._tone(880, 0.14, 'sine', 0.06, 0.13);
  },

  confetti(count = 42) {
    const colors = ['#10b981', '#6366f1', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7'];
    const wrap = document.createElement('div');
    wrap.className = 'fx-confetti-layer';
    for (let i = 0; i < count; i++) {
      const p = document.createElement('span');
      p.className = 'fx-confetti-piece';
      const left = Math.random() * 100;
      const delay = Math.random() * 0.35;
      const dur = 1.4 + Math.random() * 0.9;
      const size = 6 + Math.random() * 6;
      p.style.left = left + 'vw';
      p.style.width = size + 'px';
      p.style.height = (size * 1.4) + 'px';
      p.style.background = colors[i % colors.length];
      p.style.animationDelay = delay + 's';
      p.style.animationDuration = dur + 's';
      wrap.appendChild(p);
    }
    document.body.appendChild(wrap);
    setTimeout(() => wrap.remove(), 2600);
  },

  showCombo(combo, bonusXp = 0, shielded = false) {
    if (combo < 2) return;
    document.querySelectorAll('.fx-combo-pill').forEach(el => el.remove());
    const el = document.createElement('div');
    const isMega = combo >= 8;
    const isHot = combo >= 5;
    el.className = 'fx-combo-pill' + (shielded ? ' fx-combo-shield' : isMega ? ' fx-combo-mega' : isHot ? ' fx-combo-hot' : '');
    if (shielded) {
      el.innerHTML = `🛡️ Tarcza obroniła Combo x${combo}!`;
    } else {
      const icon = isMega ? '💥' : isHot ? '⚡' : '🔥';
      const label = isMega ? 'MEGA COMBO' : 'COMBO';
      el.innerHTML = `${icon} ${label} x${combo}!${bonusXp > 0 ? ` <span class="fx-combo-xp">+${bonusXp} XP</span>` : ''}`;
    }
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 250);
    }, 1350);
  },

  escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  },

  /* Wraps English words so any word in AI text can be tapped to translate & pin to SRS */
  formatClickableText(text, highlightMap = {}) {
    if (!text) return '';
    return String(text).split(/(\s+)/).map(tok => {
      if (/^\s+$/.test(tok)) return tok;
      const clean = tok.replace(/^[^a-zA-Z]+|[^a-zA-Z']+$/g, '');
      if (clean.length < 2) return this.escapeHtml(tok);
      const lower = clean.toLowerCase();
      const isTarget = Boolean(highlightMap[lower]);
      const cls = isTarget ? 'fx-clickable-word fx-clickable-target' : 'fx-clickable-word';
      const safeClean = clean.replace(/'/g, "\\'");
      return `<span class="${cls}" onclick="GameFX.inspectWord(this, '${safeClean}', event)">${this.escapeHtml(tok)}</span>`;
    }).join('');
  },

  closePopover() {
    if (this._activePopover) {
      this._activePopover.remove();
      this._activePopover = null;
    }
  },

  async inspectWord(el, rawWord, ev) {
    if (ev) ev.stopPropagation();
    const word = String(rawWord || '').replace(/[^a-zA-Z']/g, '').toLowerCase();
    if (!word) return;
    this.closePopover();

    const pop = document.createElement('div');
    pop.className = 'fx-word-popover';
    pop.onclick = (e) => e.stopPropagation();
    const safeJs = word.replace(/'/g, "\\'");
    pop.innerHTML = `
      <div class="fx-pop-hdr">
        <strong class="fx-pop-word">${this.escapeHtml(word)}</strong>
        <div class="fx-pop-actions">
          <button class="fx-pop-speak" title="Wymowa" onclick="Speech.speak('${safeJs}')">🔊</button>
          <button class="fx-pop-close" title="Zamknij" onclick="GameFX.closePopover()">✕</button>
        </div>
      </div>
      <div class="fx-pop-trans" id="fxPopTrans">⏳ Szukam tłumaczenia…</div>
      <button class="fx-pop-pin" id="fxPopPinBtn" disabled>📌 Dodaj do SRS</button>
    `;
    document.body.appendChild(pop);
    this._activePopover = pop;

    // Position near clicked element within viewport
    const rect = el.getBoundingClientRect();
    const popW = 230;
    const left = Math.min(window.innerWidth - popW - 12, Math.max(12, rect.left));
    const top = (rect.bottom + 125 > window.innerHeight) ? Math.max(12, rect.top - 118) : (rect.bottom + 8);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';

    let translation = (window._wordTransCache && window._wordTransCache[word]) || '';
    if (!translation) {
      try {
        const res = await API.get(`/api/word/translate?word=${encodeURIComponent(word)}`);
        translation = (res && res.translation) ? res.translation : '';
        if (translation) {
          window._wordTransCache = window._wordTransCache || {};
          window._wordTransCache[word] = translation;
        }
      } catch (_) {}
    }

    if (this._activePopover !== pop) return;
    const transEl = pop.querySelector('#fxPopTrans');
    const pinBtn = pop.querySelector('#fxPopPinBtn');
    if (transEl) transEl.textContent = translation || 'Brak tłumaczenia';
    if (pinBtn) {
      if (this._pinnedWords.has(word)) {
        pinBtn.textContent = '✅ W kolejce SRS';
        pinBtn.classList.add('pinned');
      } else {
        pinBtn.disabled = false;
        pinBtn.onclick = () => this.pinWordToSrs(word, translation, pinBtn);
      }
    }
  },

  async pinWordToSrs(word, translation, btnEl) {
    const clean = String(word || '').replace(/[^a-zA-Z']/g, '').toLowerCase();
    if (!clean) return;
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = '⏳ Dodaję…'; }
    try {
      const res = await API.post('/api/words/pin-srs', { word: clean, translation: translation || '' });
      if (res && (res.ok || !res.error)) {
        this._pinnedWords.add(clean);
        this.playPin();
        if (btnEl) {
          btnEl.textContent = '✅ W kolejce SRS!';
          btnEl.classList.add('pinned');
        }
        return;
      }
    } catch (_) {}
    if (btnEl) { btnEl.disabled = false; btnEl.textContent = '❌ Spróbuj ponownie'; }
  }
};

document.addEventListener('click', () => GameFX.closePopover());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') GameFX.closePopover(); });
window.GameFX = GameFX;
