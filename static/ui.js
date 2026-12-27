/* ── UI ── */
var UI = window.UI || {
  goTo(page) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('page-' + page).classList.add('active');
    const nb = document.getElementById('nav-' + page);
    if (nb) nb.classList.add('active');
    const titles = { home: 'Językowy AS', classify: 'Nowe słowa', lists: 'Moje listy', exercises: 'Ćwiczenia', stats: 'Postęp' };
    document.getElementById('pageTitle').textContent = titles[page] || '';
    if (page === 'home') Home.load();
    if (page === 'stats') Stats.load();
    if (page === 'lists') Lists.load();
    if (page === 'exercises') this.renderExercisesLayout();
  },

  DEFAULT_FAV_EXERCISES: ['smart_mix', 'super_quiz', 'srs', 'match_pairs', 'reader'],

  getFavExercises() {
    try {
      const saved = JSON.parse(localStorage.getItem('favorite_exercises') || 'null');
      if (Array.isArray(saved) && saved.length > 0) return saved.slice(0, 5);
    } catch (_) {}
    return [...this.DEFAULT_FAV_EXERCISES];
  },

  saveFavExercises(list) {
    localStorage.setItem('favorite_exercises', JSON.stringify(list));
  },

  toggleFavExercise(exId, ev) {
    if (ev) { ev.stopPropagation(); ev.preventDefault(); }
    let favs = this.getFavExercises();
    if (favs.includes(exId)) {
      if (favs.length <= 1) return; // Zostaw minimum 1 ulubione
      favs = favs.filter(id => id !== exId);
    } else {
      if (favs.length >= 5) favs.shift(); // Zamień najstarsze przypięcie (limit 5)
      favs.push(exId);
    }
    this.saveFavExercises(favs);
    this.renderExercisesLayout();
  },

  toggleMoreExercises() {
    const allCont = document.getElementById('exAllContainer');
    const arrow = document.getElementById('exMoreArrow');
    if (!allCont) return;
    const isHidden = allCont.classList.toggle('hidden');
    if (arrow) arrow.textContent = isHidden ? '▼' : '▲';
  },

  renderExercisesLayout() {
    const favGrid = document.getElementById('favExercisesGrid');
    const allCont = document.getElementById('exAllContainer');
    if (!favGrid || !allCont) return;

    // Zarejestruj raz oryginalne miejsce każdego kafelka
    if (!this._exRegistry) {
      this._exRegistry = {};
      allCont.querySelectorAll('.ex-card[data-ex]').forEach((card, idx) => {
        const id = card.dataset.ex;
        const parentGrid = card.closest('.ex-grid');
        card._origGrid = parentGrid;
        card._origOrder = idx;
        this._exRegistry[id] = card;
        if (!card.querySelector('.ex-fav-star')) {
          const star = document.createElement('span');
          star.className = 'ex-fav-star';
          star.title = 'Przypnij / odepnij z ulubionych';
          star.addEventListener('click', (ev) => this.toggleFavExercise(id, ev));
          card.appendChild(star);
        }
      });
    }

    const favs = this.getFavExercises().filter(id => this._exRegistry[id]);
    const favSet = new Set(favs);

    // Najpierw przywróć wszystkie nie-ulubione do ich oryginalnych grup w kolejności
    const nonFavs = Object.values(this._exRegistry)
      .filter(c => !favSet.has(c.dataset.ex))
      .sort((a, b) => a._origOrder - b._origOrder);

    nonFavs.forEach(card => {
      const star = card.querySelector('.ex-fav-star');
      if (star) { star.textContent = '☆'; star.classList.remove('active'); }
      card._origGrid.appendChild(card);
    });

    // Wstaw ulubione w kolejności użytkownika
    favs.forEach(id => {
      const card = this._exRegistry[id];
      const star = card.querySelector('.ex-fav-star');
      if (star) { star.textContent = '★'; star.classList.add('active'); }
      favGrid.appendChild(card);
    });

    // Ukryj puste nagłówki grup wewnątrz "Pozostałe tryby"
    allCont.querySelectorAll('.ex-grid[data-ex-grid]').forEach(grid => {
      const groupKey = grid.dataset.exGrid;
      const hasVisible = grid.children.length > 0;
      grid.classList.toggle('hidden', !hasVisible);
      const lbl = allCont.querySelector(`.ex-group-label[data-ex-group="${groupKey}"]`);
      if (lbl) lbl.classList.toggle('hidden', !hasVisible);
    });

    const moreCountEl = document.getElementById('exMoreCount');
    if (moreCountEl) moreCountEl.textContent = String(nonFavs.length);
  },

  getTheme() {
    const t = localStorage.getItem('app_theme') || 'light';
    return ['light', 'aurora', 'dark'].includes(t) ? t : 'light';
  },

  applyTheme(theme) {
    const t = ['light', 'aurora', 'dark'].includes(theme) ? theme : 'light';
    document.documentElement.dataset.theme = t;
    localStorage.setItem('app_theme', t);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#090d1a' : t === 'aurora' ? '#eefaf5' : '#f4f6fb');
    const btn = document.getElementById('themeToggleBtn');
    if (btn) {
      btn.textContent = t === 'light' ? '☀️' : t === 'aurora' ? '🌿' : '🌙';
      btn.title = t === 'light'
        ? 'Motyw: Antigravity Light (kliknij, aby zmienić)'
        : t === 'aurora'
        ? 'Motyw: Nordic Mint (kliknij, aby zmienić)'
        : 'Motyw: Tactile Dark (kliknij, aby zmienić)';
    }
    const sel = document.getElementById('settingsTheme');
    if (sel && sel.value !== t) sel.value = t;
  },

  cycleTheme() {
    const order = ['light', 'aurora', 'dark'];
    const cur = this.getTheme();
    const next = order[(order.indexOf(cur) + 1) % order.length];
    this.applyTheme(next);
  },

  openSettings() {
    const enabled = localStorage.getItem('gemini_api_enabled') !== 'false';
    const sfxEnabled = localStorage.getItem('sfx_enabled') !== 'false';
    const key = localStorage.getItem('gemini_api_key') || '';
    const dailyGoal = typeof AdiShop !== 'undefined' ? AdiShop.getDailyGoal() : 100;
    const enVoice = typeof Speech !== 'undefined' ? Speech.getEnVoicePref() : 'en-US-AriaNeural';
    const curTheme = this.getTheme();
    
    const enabledCheckbox = document.getElementById('settingsGeminiEnabled');
    const sfxCheckbox = document.getElementById('settingsSfxEnabled');
    const goalSelect = document.getElementById('settingsDailyGoal');
    const voiceSelect = document.getElementById('settingsEnVoice');
    const themeSelect = document.getElementById('settingsTheme');
    const keySection = document.getElementById('settingsGeminiKeySection');
    const keyInput = document.getElementById('settingsGeminiKey');

    enabledCheckbox.checked = enabled;
    if (sfxCheckbox) sfxCheckbox.checked = sfxEnabled;
    if (goalSelect) goalSelect.value = String(dailyGoal);
    if (voiceSelect) voiceSelect.value = enVoice;
    if (themeSelect) themeSelect.value = curTheme;
    keyInput.value = key;
    keySection.style.display = enabled ? 'block' : 'none';

    enabledCheckbox.onchange = (e) => {
      keySection.style.display = e.target.checked ? 'block' : 'none';
    };

    document.getElementById('settingsModal').classList.remove('hidden');
    this.updatePwaStatusInfo();
  },

  async updatePwaStatusInfo() {
    const infoEl = document.getElementById('pwaStatusInfo');
    if (!infoEl) return;
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    const secure = window.isSecureContext ? 'HTTPS/lokalny ✅' : 'Brak HTTPS ❌';
    let swStatus = 'brak wsparcia';
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (window._swRegError) swStatus = `błąd (${window._swRegError})`;
        else if (reg && reg.active) swStatus = 'aktywny ✅';
        else if (reg && (reg.installing || reg.waiting)) swStatus = 'instaluje się…';
        else swStatus = 'niezarejestrowany';
      } catch (_) { swStatus = 'błąd odczytu'; }
    }
    const promptState = isStandalone
      ? 'zainstalowana 🎉'
      : (window._deferredPwaPrompt ? 'gotowa do instalacji ✅' : 'użyj menu przeglądarki');
    infoEl.textContent = `PWA: ${promptState} • SW: ${swStatus} • ${secure}`;
  },

  closeSettings() {
    document.getElementById('settingsModal').classList.add('hidden');
  },

  saveSettings() {
    const enabled = document.getElementById('settingsGeminiEnabled').checked;
    const sfxCheckbox = document.getElementById('settingsSfxEnabled');
    const goalSelect = document.getElementById('settingsDailyGoal');
    const voiceSelect = document.getElementById('settingsEnVoice');
    const key = document.getElementById('settingsGeminiKey').value.trim();
    localStorage.setItem('gemini_api_enabled', enabled ? 'true' : 'false');
    if (sfxCheckbox) localStorage.setItem('sfx_enabled', sfxCheckbox.checked ? 'true' : 'false');
    if (goalSelect && typeof AdiShop !== 'undefined') AdiShop.setDailyGoal(goalSelect.value);
    if (voiceSelect) localStorage.setItem('tts_en_voice', voiceSelect.value);
    localStorage.setItem('gemini_api_key', key);
    alert('Ustawienia zapisane pomyślnie! 💾');
    this.closeSettings();
    if (typeof Home !== 'undefined' && document.getElementById('page-home')?.classList.contains('active')) Home.load();
  },

  testEnVoice() {
    const voiceSelect = document.getElementById('settingsEnVoice');
    if (voiceSelect) localStorage.setItem('tts_en_voice', voiceSelect.value);
    Speech.speak('Hello! Welcome back to your English training session.');
  }
};

/* ── Stats ── */
const Stats = {
  async load() {
    const [d, lb, history, exercises, hardest, review, promotions, vocabChart, quests, achievements] = await Promise.all([
      API.get('/api/stats'),
      API.get('/api/leaderboard'),
      API.get('/api/stats/history?days=14'),
      API.get('/api/stats/exercises'),
      API.get('/api/stats/hardest'),
      API.get('/api/stats/review'),
      API.get('/api/stats/promotions'),
      API.get('/api/stats/vocab-chart'),
      API.get('/api/quests'),
      API.get('/api/achievements'),
    ]);

    // Misje Dzienne
    const questsEl = document.getElementById('questsList');
    if (questsEl && quests && quests.length) {
      const done = quests.filter(q => q.completed).length;
      const badge = document.getElementById('questsBadge');
      if (badge) badge.textContent = `${done}/${quests.length} ukończone`;
      questsEl.innerHTML = quests.map(q => {
        const pct = Math.min(100, Math.round(q.progress / q.target * 100));
        const isDone = q.completed;
        return `<div class="quest-card ${isDone ? 'quest-done' : ''}">
          <div class="quest-top">
            <span class="quest-icon">${q.icon}</span>
            <div class="quest-info">
              <div class="quest-desc">${q.description}</div>
              <div class="quest-prog-text">${q.progress}/${q.target}</div>
            </div>
            <div class="quest-xp">${isDone ? '✅' : ''}+${q.xp_reward} XP</div>
          </div>
          <div class="quest-bar-wrap">
            <div class="quest-bar-fill" style="width:${pct}%"></div>
          </div>
        </div>`;
      }).join('');
    }

    // Odznaki
    const badgesEl = document.getElementById('badgesGrid');
    if (badgesEl && achievements && achievements.length) {
      const earnedCount = achievements.filter(b => b.earned).length;
      const badgeLabel = document.getElementById('badgesEarned');
      if (badgeLabel) badgeLabel.textContent = `${earnedCount}/${achievements.length} zdobytych`;
      badgesEl.innerHTML = achievements.map(b => `
        <div class="badge-item ${b.earned ? 'badge-earned' : 'badge-locked'}" title="${b.desc}${b.earned_at ? '\nZdobyta: ' + b.earned_at.slice(0,10) : ''}">
          <div class="badge-icon">${b.earned ? b.icon : '🔒'}</div>
          <div class="badge-name">${b.name}</div>
          ${b.earned ? '<div class="badge-check">✓</div>' : ''}
        </div>`).join('');
    }

    // Główne liczby
    document.getElementById('stZnam').textContent = d.znam;
    document.getElementById('stTroche').textContent = d.troche;
    document.getElementById('stNie').textContent = d.nie_znam;
    document.getElementById('stXP').textContent = d.xp;
    document.getElementById('xpDisplay').textContent = d.xp + ' XP';
    document.getElementById('levelBadge').textContent = d.level;
    document.getElementById('streakBadge').textContent = `🔥 ${d.streak.current_streak}`;
    document.getElementById('stStreak').textContent = d.streak.current_streak;
    document.getElementById('stLongest').textContent = `Rekord: ${d.streak.longest_streak} dni`;

    // Postęp COCA
    const pct = d.coca_total > 0 ? Math.round(d.coca_classified / d.coca_total * 100) : 0;
    document.getElementById('cocaBar').style.width = pct + '%';
    document.getElementById('cocaLabel').textContent = `${d.coca_classified} / ${d.coca_total} słów COCA`;

    // CEFR na podstawie liczby znanych słów COCA (realistyczne progi)
    const zn = d.znam;
    let cefr = 'A1';
    if (zn >= 3000) cefr = 'C2';
    else if (zn >= 2000) cefr = 'C1';
    else if (zn >= 1300) cefr = 'B2+';
    else if (zn >= 800)  cefr = 'B2';
    else if (zn >= 400)  cefr = 'B1';
    else if (zn >= 150)  cefr = 'A2';
    document.getElementById('cefrBadge').textContent = cefr;

    // Wykres znajomości słownika
    const vcEl = document.getElementById('vocabChart');
    if (vcEl && vocabChart && vocabChart.length) {
      const tierNames = { top100:'TOP 100', top500:'TOP 101–500', top1000:'TOP 501–1000', top2000:'TOP 1001–2000', top3000:'TOP 2001–3000' };
      vcEl.innerHTML = vocabChart.map(t => {
        const classified = t.znam + t.troche + t.nie_znam;
        const pctZ = t.total > 0 ? (t.znam / t.total * 100).toFixed(0) : 0;
        const pctT = t.total > 0 ? (t.troche / t.total * 100).toFixed(0) : 0;
        const pctN = t.total > 0 ? (t.nie_znam / t.total * 100).toFixed(0) : 0;
        const pctU = t.total > 0 ? Math.max(0, 100 - pctZ - pctT - pctN) : 100;
        return `<div class="vc-row">
          <div class="vc-label">
            <span class="vc-tier">${tierNames[t.label] || t.label}</span>
            <span class="vc-count">${t.znam}/${t.total} znanych</span>
          </div>
          <div class="vc-bar-wrap">
            <div class="vc-bar">
              <div class="vc-seg vc-green"  style="width:${pctZ}%" title="✅ Znam: ${t.znam}"></div>
              <div class="vc-seg vc-yellow" style="width:${pctT}%" title="⚠️ Trochę: ${t.troche}"></div>
              <div class="vc-seg vc-red"    style="width:${pctN}%" title="❌ Nie znam: ${t.nie_znam}"></div>
              <div class="vc-seg vc-gray"   style="width:${pctU}%" title="Nieskl.: ${t.total - classified}"></div>
            </div>
            <span class="vc-pct">${pctZ}%</span>
          </div>
        </div>`;
      }).join('') + `
      <div class="vc-legend">
        <span class="vc-leg-item"><span class="vc-dot vc-green"></span>Znam</span>
        <span class="vc-leg-item"><span class="vc-dot vc-yellow"></span>Trochę</span>
        <span class="vc-leg-item"><span class="vc-dot vc-red"></span>Nie znam</span>
        <span class="vc-leg-item"><span class="vc-dot vc-gray"></span>Nieskl.</span>
      </div>`;
    }


    // Historia aktywności (mini wykres słupkowy)
    const histEl = document.getElementById('activityHistory');
    if (histEl) {
      if (!history.length) {
        histEl.innerHTML = '<p style="text-align:center;color:var(--text3);font-size:13px">Brak danych — zacznij ćwiczyć!</p>';
      } else {
        // Odwróć kolejność: dziś po lewej, przeszłość po prawej
        const sortedHistory = [...history].reverse();
        const maxXp = Math.max(...sortedHistory.map(h => h.xp || 1), 1);
        histEl.innerHTML = sortedHistory.map(h => {
          const xp = h.xp || 0;
          const barH = Math.max(8, Math.round((xp / maxXp) * 60));
          const color = xp >= 100 ? 'var(--green)' : xp >= 30 ? 'var(--yellow)' : xp > 0 ? 'var(--red)' : 'var(--border)';
          const day = h.day ? h.day.slice(5) : '';
          const label = xp > 0 ? xp + ' XP' : '—';
          return `<div class="hist-bar-wrap" title="${h.day}: ${xp} XP">
            <div class="hist-acc">${label}</div>
            <div class="hist-bar" style="height:${barH}px;background:${color}"></div>
            <div class="hist-label">${day}</div>
          </div>`;
        }).join('');
      }
    }


    // Awanse słów
    const statusLabel = { NIE_ZNAM:'❌ Nie znam', TROCHE:'⚠️ Trochę', ZNAM:'✅ Znam' };
    const statusColor = { NIE_ZNAM:'var(--red)', TROCHE:'var(--yellow)', ZNAM:'var(--green)' };
    const promoTotalsEl = document.getElementById('promotionTotals');
    const promoFeedEl = document.getElementById('promotionFeed');
    if (promoTotalsEl) {
      const tot = promotions.totals || [];
      // Filtruj tylko awanse (nie degradacje)
      const upgrades = tot.filter(t =>
        (t.from_status==='NIE_ZNAM' && t.to_status==='TROCHE') ||
        (t.from_status==='NIE_ZNAM' && t.to_status==='ZNAM') ||
        (t.from_status==='TROCHE' && t.to_status==='ZNAM')
      );
      const downgrades = tot.filter(t =>
        (t.from_status==='ZNAM' && (t.to_status==='TROCHE'||t.to_status==='NIE_ZNAM')) ||
        (t.from_status==='TROCHE' && t.to_status==='NIE_ZNAM')
      );
      const totalPromos = upgrades.reduce((s,t)=>s+t.cnt,0);
      if (!tot.length) {
        promoTotalsEl.innerHTML = '<p style="color:var(--text3);font-size:13px;text-align:center">Brak awansów — przenieś słowo na wyższą listę!</p>';
      } else {
        promoTotalsEl.innerHTML = `<div class="promo-summary">
          <div class="promo-total-big">${totalPromos} <span>awansów łącznie</span></div>
          <div class="promo-total-rows">` +
          upgrades.map(t => `<div class="promo-total-row promo-up">
            <span style="color:${statusColor[t.from_status]}">${statusLabel[t.from_status]}</span>
            <span class="promo-arrow">→</span>
            <span style="color:${statusColor[t.to_status]}">${statusLabel[t.to_status]}</span>
            <span class="promo-cnt">${t.cnt}x</span>
          </div>`).join('') +
          downgrades.map(t => `<div class="promo-total-row promo-down">
            <span style="color:${statusColor[t.from_status]}">${statusLabel[t.from_status]}</span>
            <span class="promo-arrow">↓</span>
            <span style="color:${statusColor[t.to_status]}">${statusLabel[t.to_status]}</span>
            <span class="promo-cnt">${t.cnt}x</span>
          </div>`).join('') +
          '</div></div>';
      }
    }
    if (promoFeedEl) {
      const rec = promotions.recent || [];
      if (!rec.length) {
        promoFeedEl.innerHTML = '';
      } else {
        const statusIcon = { NIE_ZNAM:'❌', TROCHE:'⚠️', ZNAM:'✅' };
        promoFeedEl.innerHTML = '<div class="promo-feed-title">Ostatnie 15 zmian:</div>' +
          rec.map(p => {
            const isUp = (p.from_status==='NIE_ZNAM'&&(p.to_status==='TROCHE'||p.to_status==='ZNAM'))||(p.from_status==='TROCHE'&&p.to_status==='ZNAM');
            return `<div class="promo-feed-row ${isUp?'promo-feed-up':'promo-feed-down'}">
              <span class="promo-word">${p.word_text}</span>
              <span class="promo-change">${statusIcon[p.from_status]}${isUp?'→':'↓'}${statusIcon[p.to_status]}</span>
              <span class="promo-date">${p.day}</span>
            </div>`;
          }).join('');
      }
    }

    // Dokładność per ćwiczenie
    const exNames = {
      flashcards:'🃏 Fiszki', multiple_choice:'🎯 Wybór', fill_blank:'✍️ Test pisowni',
      match_pairs:'🔗 Pary', speed_round:'⚡ Speed Round', context:'🧩 Kontekst AI',
      super_quiz:'🏆 Super-Quiz', quick_challenge:'⏱️ Szybkie Wyzwanie',
      srs:'🧠 Powtórka SRS', sentence_builder:'🔤 Budowanie zdań',
      daily_fact:'🧪 Ciekawostka Dnia', rpg_adventure:'⚔️ Przygoda RPG',
      dialogue:'💬 Symulator Dialogu', debate_it:'⚖️ Debate It!',
      sentence_translation:'🗣️ Tłumaczenie Zdań', voice_coach:'🎙️ Trener Wymowy',
      hands_free:'🎧 Audionauka', smart_mix:'⚡ Trening Dnia', reader:'📖 Czytnik tekstu'
    };
    const visibleEx = (exercises || []).filter(e => e.exercise_type && !e.exercise_type.endsWith('_reward'));
    const exEl = document.getElementById('exerciseStats');
    if (exEl) {
      if (!visibleEx.length) {
        exEl.innerHTML = '<p style="color:var(--text3);font-size:13px;text-align:center">Brak sesji ćwiczeń</p>';
      } else {
        exEl.innerHTML = visibleEx.map(e => {
          const acc = Math.min(100, e.accuracy || 0);
          const color = acc >= 70 ? 'var(--green)' : acc >= 40 ? 'var(--yellow)' : 'var(--red)';
          return `<div class="ex-stat-row">
            <span class="ex-stat-name">${exNames[e.exercise_type] || e.exercise_type}</span>
            <div class="ex-stat-bar-wrap"><div class="ex-stat-bar" style="width:${acc}%;background:${color}"></div></div>
            <span class="ex-stat-pct" style="color:${color}">${acc}%</span>
          </div>`;
        }).join('');
      }
    }

    // Najtrudniejsze słowa
    const hardEl = document.getElementById('hardestWords');
    if (hardEl) {
      if (!hardest.length) {
        hardEl.innerHTML = '<p style="color:var(--text3);font-size:13px;text-align:center">Ćwicz więcej aby zobaczyć statystyki!</p>';
      } else {
        hardEl.innerHTML = hardest.map(w => {
          const acc = w.accuracy ?? 0;
          const color = acc >= 70 ? 'var(--green)' : acc >= 40 ? 'var(--yellow)' : 'var(--red)';
          return `<div class="word-stat-row">
            <div><span class="word-stat-word">${w.word}</span><span class="word-stat-trans">${w.translation}</span></div>
            <span class="word-stat-acc" style="color:${color}">${acc}% (${w.review_count}x)</span>
          </div>`;
        }).join('');
      }
    }

    // Słowa do powtórki
    const revEl = document.getElementById('reviewWords');
    if (revEl) {
      if (!review.length) {
        revEl.innerHTML = '<p style="color:var(--green);font-size:13px;text-align:center">✅ Wszystko pod kontrolą!</p>';
      } else {
        revEl.innerHTML = review.map(w => `
          <div class="word-stat-row">
            <div>
              <span class="word-stat-word">${w.word}</span>
              <span class="word-stat-trans">${w.translation}</span>
            </div>
            <span class="word-stat-acc" style="color:var(--red)">${w.accuracy}% ⚠️</span>
          </div>`).join('');
      }
    }

    // Leaderboard
    const medals = ['🥇', '🥈', '🥉'];
    document.getElementById('leaderboard').innerHTML = lb.map((u, i) => `
      <div class="lb-item ${u.id == Session.userId ? 'me' : ''}">
        <div class="lb-rank">${medals[i] || (i + 1)}</div>
        <div class="lb-name">${u.username} ${u.id == Session.userId ? '(Ty)' : ''}</div>
        <div><div class="lb-xp">${u.xp} XP</div><div class="lb-level">${u.level} • Zna: ${u.znam_count || 0}</div></div>
      </div>`).join('');
  }
};

/* ── Classify ── */
/* ── Classify ── */
const Classify = {
  batch: [],
  idx: 0,
  batchStats: { ZNAM: 0, TROCHE: 0, NIE_ZNAM: 0, skipped: 0 },
  async load() {
    const uid = localStorage.getItem('uid') || 'guest';
    const seen = localStorage.getItem(`coca_onboarding_seen_${uid}`);
    if (!seen) {
      document.getElementById('cocaOnboarding').classList.remove('hidden');
      return;
    }
    const container = document.getElementById('classifyCards');
    if (container) {
      container.innerHTML = '<div style="text-align:center;padding:40px"><div class="spinner" style="margin:auto"></div></div>';
    }
    try {
      this.batch = await API.get('/api/classify/batch?n=15');
      this.idx = 0;
      this.batchStats = { ZNAM: 0, TROCHE: 0, NIE_ZNAM: 0, skipped: 0 };
      API.get('/api/stats').then(s => {
        const tot = (s.znam || 0) + (s.troche || 0) + (s.nie_znam || 0);
        const lbl = document.getElementById('classifyTotalCountLabel');
        if (lbl) lbl.textContent = tot;
      }).catch(() => {});
      this.render();
    } catch(e) {
      console.error("Failed to load classify batch:", e);
    }
  },
  closeOnboarding() {
    const uid = localStorage.getItem('uid') || 'guest';
    localStorage.setItem(`coca_onboarding_seen_${uid}`, '1');
    document.getElementById('cocaOnboarding').classList.add('hidden');
    this.load();
  },
  async render() {
    const container = document.getElementById('classifyCards');
    const done = document.getElementById('classifyDone');
    const info = document.getElementById('classifyInfo');
    
    if (this.batch && this.batch.length > 0 && this.idx >= this.batch.length) {
      this.showSummary();
      return;
    }

    if (!this.batch || !this.batch.length) {
      if (container) container.innerHTML = '';
      if (info) info.textContent = '';
      if (done) done.classList.remove('hidden');
      return;
    }
    
    if (done) done.classList.add('hidden');
    const w = this.batch[this.idx];
    if (info) info.textContent = `Słowo ${this.idx + 1} z ${this.batch.length}`;
    
    const progressPct = Math.round((this.idx / this.batch.length) * 100);
    const progressBar = document.getElementById('classifyProgressBar');
    if (progressBar) progressBar.style.width = progressPct + '%';

    const r = w.frequency_rank;
    const color =
      r <= 300  ? '#f97316' :
      r <= 500  ? '#eab308' :
      r <= 1000 ? '#22c55e' :
      r <= 2000 ? '#3b82f6' :
      r <= 3000 ? '#a855f7' : '#6b7280';
    const rankLabel = r && r < 9999 ? `#${r}` : '?';

    // Auto speak only if classify page is actively visible
    if (document.getElementById('page-classify')?.classList.contains('active')) {
      setTimeout(() => Speech.speak(w.word), 150);
    }

    if (container) {
      container.innerHTML = `
        <div class="classify-card single-classify-card">
          <div class="cc-meta">
            <span class="cc-rank" style="background:${color}22;color:${color}" title="Ranking COCA">${rankLabel}</span>
          </div>
          <div class="cc-word-section">
            <div class="cc-word">${w.word}</div>
            <button class="sq-speak-btn" onclick="Speech.speak('${w.word.replace(/'/g,"\\'")}');">🔊 Odsłuchaj</button>
          </div>
          <div class="cc-translation-section">
            <div class="cc-translation">${w.translation}</div>
            <div id="classifySentenceBox" style="margin:8px 0;text-align:center">
              <button class="btn btn-outline" style="font-size:12px;padding:5px 12px;border-radius:18px;color:#a855f7;border-color:rgba(168,85,247,0.4);background:rgba(168,85,247,0.08)" onclick="Classify.loadSentence('${w.word.replace(/'/g,"\\'")}','${(w.translation||'').replace(/'/g,"\\'")}')">
                💡 Wygeneruj zdanie przykładowe (AI)
              </button>
            </div>
          </div>
          <div class="cc-btns single-row">
            <button class="btn-znam" onclick="Classify.classifyClick('${w.word.replace(/'/g,"\\'")}','${w.translation.replace(/'/g,"\\\\'")}','ZNAM')">✅ Znam</button>
            <button class="btn-troche" onclick="Classify.classifyClick('${w.word.replace(/'/g,"\\'")}','${w.translation.replace(/'/g,"\\\\'")}','TROCHE')">⚠️ Trochę</button>
            <button class="btn-nie" onclick="Classify.classifyClick('${w.word.replace(/'/g,"\\'")}','${w.translation.replace(/'/g,"\\\\'")}','NIE_ZNAM')">❌ Nie znam</button>
          </div>
          <button class="btn-skip" style="margin-top:20px;width:100%" onclick="Classify.skipClick('${w.word.replace(/'/g,"\\'")}')">⏭️ Pomiń to słowo</button>
        </div>
      `;
    }
  },
  async loadSentence(word, translation) {
    const box = document.getElementById('classifySentenceBox');
    if (!box) return;
    box.innerHTML = '<div class="spinner spinner-small" style="margin:6px auto"></div><span style="font-size:11px;color:var(--text3)">Gemini generuje zdanie...</span>';
    try {
      const s = await API.get(`/api/gemini/sentence?word=${encodeURIComponent(word)}&translation=${encodeURIComponent(translation||'')}`);
      box.innerHTML = `
        <div style="background:rgba(168,85,247,0.1);border-left:3px solid #a855f7;padding:8px 10px;border-radius:8px;margin-top:6px;font-size:12px;text-align:left">
          <div style="color:var(--text1);font-weight:600">"${s.sentence}"</div>
          <div style="color:var(--text3);font-size:11px;margin-top:2px">${s.sentence_pl}</div>
        </div>`;
    } catch(e) {
      box.innerHTML = '<div style="color:var(--red);font-size:11px;margin-top:4px">Nie udało się pobrać zdania.</div>';
    }
  },
  classifyClick(word, translation, status) {
    if (!this.batchStats) {
      this.batchStats = { ZNAM: 0, TROCHE: 0, NIE_ZNAM: 0, skipped: 0 };
    }
    this.batchStats[status]++;

    const lbl = document.getElementById('classifyTotalCountLabel');
    if (lbl) {
      let cur = parseInt(lbl.textContent) || 0;
      lbl.textContent = cur + 1;
    }

    // Fire API call in background
    API.post('/api/classify/word', { word, translation, status }).then(res => {
      if (res && res.xp > 0) showXP(`+${res.xp} XP`);
      if (res && res.milestone) {
        showClassifyMilestone(res.milestone.count);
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
    }).catch(e => console.error("Classify error:", e));

    // Advance immediately
    this.idx++;
    this.render();
  },
  skipClick(word) {
    if (!this.batchStats) {
      this.batchStats = { ZNAM: 0, TROCHE: 0, NIE_ZNAM: 0, skipped: 0 };
    }
    this.batchStats.skipped++;

    // Fire API call in background
    API.post('/api/classify/skip', { word }).catch(e => console.error("Skip error:", e));
    
    // Advance immediately
    this.idx++;
    this.render();
  },
  showSummary() {
    const container = document.getElementById('classifyCards');
    const info = document.getElementById('classifyInfo');
    if (info) info.textContent = "Podsumowanie partii";
    
    // update progress bar to 100%
    const progressBar = document.getElementById('classifyProgressBar');
    if (progressBar) progressBar.style.width = '100%';

    const stats = this.batchStats || { ZNAM: 0, TROCHE: 0, NIE_ZNAM: 0, skipped: 0 };
    if (container) {
      container.innerHTML = `
        <div class="classify-card single-classify-card summary-card" style="text-align:center; padding: 30px 20px; width:100%;">
          <div style="font-size:52px; margin-bottom: 16px;">🎯</div>
          <h2 style="color:var(--text1); margin-bottom: 8px; font-weight:800; font-size:24px;">Świetnie!</h2>
          <p style="color:var(--text3); font-size:15px; margin-bottom: 24px;">Kolejna porcja słów została sklasyfikowana.</p>
          
          <div style="display:flex; flex-direction:column; gap:12px; margin-bottom: 30px; text-align: left; max-width: 280px; width:100%; margin-left: auto; margin-right: auto;">
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom: 1px solid var(--surface2); padding-bottom: 8px;">
              <span style="color:var(--green); font-weight:600;">✅ Znam</span>
              <strong style="color:var(--text1); font-size:18px;">${stats.ZNAM}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom: 1px solid var(--surface2); padding-bottom: 8px;">
              <span style="color:var(--yellow); font-weight:600;">⚠️ Trochę</span>
              <strong style="color:var(--text1); font-size:18px;">${stats.TROCHE}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom: 1px solid var(--surface2); padding-bottom: 8px;">
              <span style="color:var(--red); font-weight:600;">❌ Nie znam</span>
              <strong style="color:var(--text1); font-size:18px;">${stats.NIE_ZNAM}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; padding-bottom: 8px;">
              <span style="color:var(--text3); font-weight:600;">⏭️ Pominięte</span>
              <strong style="color:var(--text1); font-size:18px;">${stats.skipped}</strong>
            </div>
          </div>
          
          <button class="btn btn-primary" style="width:100%; font-size:16px; padding:14px; border-radius:12px;" onclick="Classify.loadNextBatch()">
            Kolejna partia (15 słówek) ➔
          </button>
        </div>
      `;
    }
  },
  async loadNextBatch() {
    const container = document.getElementById('classifyCards');
    const info = document.getElementById('classifyInfo');
    if (info) info.textContent = "Wczytywanie kolejnej partii...";
    if (container) container.innerHTML = '<div style="text-align:center;padding:40px"><div class="spinner" style="margin:auto"></div></div>';
    try {
      this.batch = await API.get('/api/classify/batch?n=15');
      this.idx = 0;
      this.batchStats = { ZNAM: 0, TROCHE: 0, NIE_ZNAM: 0, skipped: 0 };
      this.render();
    } catch(e) {
      console.error("Failed to fetch next classify batch:", e);
    }
  }
};

/* ── Lists ── */
const Lists = {
  currentStatus: 'NIE_ZNAM',
  _syncActiveTab() {
    const status = this.currentStatus || 'NIE_ZNAM';
    document.querySelectorAll('#page-lists .tab').forEach(t => {
      const oc = t.getAttribute('onclick') || '';
      const isMatch = status === '__learned__'
        ? oc.includes('showLearned')
        : oc.includes(`'${status}'`);
      t.classList.toggle('active', isMatch);
    });
  },
  async load(preserveScroll = false) {
    if (!this.currentStatus) this.currentStatus = 'NIE_ZNAM';
    const winY = preserveScroll ? window.scrollY : 0;
    const pageEl = document.getElementById('page-lists');
    const pageTop = (preserveScroll && pageEl) ? pageEl.scrollTop : 0;

    this._syncActiveTab();
    const q = (document.getElementById('searchInput')?.value || '').trim();
    if (q) {
      await this.search(q);
    } else if (this.currentStatus === '__learned__') {
      const words = await API.get('/api/words/learned');
      this.renderLearnedList(words);
    } else {
      await this.fetchAndRender(this.currentStatus);
    }
    await this.loadCounts();

    if (preserveScroll) {
      requestAnimationFrame(() => {
        window.scrollTo(0, winY);
        if (pageEl) pageEl.scrollTop = pageTop;
      });
    }
  },
  async loadCounts() {
    try {
      const [stats, learned] = await Promise.all([
        API.get('/api/stats'),
        API.get('/api/words/learned')
      ]);
      const elNie = document.getElementById('countNieZnam');
      const elTroche = document.getElementById('countTroche');
      const elZnam = document.getElementById('countZnam');
      const elLearned = document.getElementById('learnedCount');
      if (elNie) elNie.textContent = stats ? (stats.nie_znam ?? 0) : 0;
      if (elTroche) elTroche.textContent = stats ? (stats.troche ?? 0) : 0;
      if (elZnam) elZnam.textContent = stats ? (stats.znam ?? 0) : 0;
      if (elLearned) elLearned.textContent = learned ? learned.length : 0;
    } catch(e) {
      console.warn("Failed to load list counts:", e);
    }
  },
  async loadLearnedCount() {
    await this.loadCounts();
  },
  switch(btn, status) {
    document.querySelectorAll('#page-lists .tab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    this.currentStatus = status;
    document.getElementById('searchInput').value = '';
    this.fetchAndRender(status);
    this.loadCounts();
  },
  async showLearned(btn) {
    document.querySelectorAll('#page-lists .tab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    this.currentStatus = '__learned__';
    document.getElementById('searchInput').value = '';
    const words = await API.get('/api/words/learned');
    this.renderLearnedList(words);
    this.loadCounts();
  },
  async fetchAndRender(status) {
    const words = await API.get('/api/words?status=' + status);
    this.renderList(words);
  },
  _rankHtml(w) {
    const rank = w.frequency_rank && w.frequency_rank < 9999 ? w.frequency_rank : null;
    if (!rank) return '';
    const c = rank <= 300 ? '#f97316' : rank <= 500 ? '#eab308' : rank <= 1000 ? '#22c55e' : rank <= 2000 ? '#3b82f6' : rank <= 3000 ? '#a855f7' : '#6b7280';
    return ` <span class="wi-rank" style="color:${c};font-size:11px;font-weight:600;opacity:0.85">#${rank}</span>`;
  },
  renderList(words) {
    const el = document.getElementById('wordsList');
    if (!words.length) { el.innerHTML = '<p style="text-align:center;color:var(--text3);padding:40px">Brak słów</p>'; return; }
    el.innerHTML = words.map(w => `
      <div class="word-item" onclick="WordModal.open(${w.id},'${w.word.replace(/'/g,"\\'")}','${(w.translation||'').replace(/'/g,"\\'")}','${w.status}')">
        <div><div class="wi-word">${w.word}${this._rankHtml(w)}</div><div class="wi-trans">${w.translation || '—'}</div></div>
        <div class="wi-dot dot-${w.status}"></div>
      </div>`).join('');
  },
  renderLearnedList(words) {
    const el = document.getElementById('wordsList');
    if (!words.length) {
      el.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text3)"><div style="font-size:48px">🎓</div><p style="margin-top:12px">Jeszcze żadne słowo nie zostało wyuczone przez ćwiczenia.<br><small>Gdy przeniesiesz słowo z NIE_ZNAM lub TROCHĘ do ZNAM — pojawi się tutaj.</small></p></div>';
      return;
    }
    el.innerHTML = `<div style="padding:10px 0 4px;color:var(--text2);font-size:12px;font-weight:600">${words.length} wyuczonych słów — od najnowszego</div>` +
      words.map(w => {
        const acc = w.review_count > 0 ? Math.round(w.correct_count / w.review_count * 100) : null;
        const dateStr = w.learned_at ? w.learned_at.slice(0,10) : '';
        return `<div class="word-item learned-item" onclick="WordModal.open(${w.id},'${w.word.replace(/'/g,"\\'")}','${(w.translation||'').replace(/'/g,"\\'")}','${w.status}')">
          <div>
            <div class="wi-word">${w.word}${this._rankHtml(w)} <span class="learned-tag">🎓</span></div>
            <div class="wi-trans">${w.translation || '—'}</div>
            <div class="wi-meta">${dateStr}${acc !== null ? ` · ${acc}% poprawności` : ''}</div>
          </div>
          <div class="wi-dot dot-ZNAM"></div>
        </div>`;
      }).join('');
  },
  async search(q) {
    if (this.currentStatus === '__learned__') {
      if (!q) { const words = await API.get('/api/words/learned'); this.renderLearnedList(words); return; }
      const words = await API.get('/api/words/learned');
      this.renderLearnedList(words.filter(w => w.word.toLowerCase().includes(q.toLowerCase()) || (w.translation||'').toLowerCase().includes(q.toLowerCase())));
      return;
    }
    if (!q) { this.fetchAndRender(this.currentStatus); return; }
    // Przekazuj aktualny status do wyszukiwania — słowo musi być w tej liście
    const url = '/api/words/search?q=' + encodeURIComponent(q) + '&status=' + encodeURIComponent(this.currentStatus);
    this.renderList(await API.get(url));
  },
  async exportPDF() {
    const [znam, troche, nieZnam, learned, stats] = await Promise.all([
      API.get('/api/words?status=ZNAM'),
      API.get('/api/words?status=TROCHE'),
      API.get('/api/words?status=NIE_ZNAM'),
      API.get('/api/words/learned'),
      API.get('/api/stats')
    ]);

    const username = Session.username || 'Kursant';
    const today = new Date().toISOString().slice(0, 10);

    const renderTable = (title, icon, list, color, isLearned=false) => {
      if (!list || !list.length) return `<h3 style="color:${color};margin-top:20px">${icon} ${title} (0 słów)</h3><p style="color:#666;font-size:13px">Brak słów w tej kategorii.</p>`;
      const rows = list.map((w, i) => {
        const acc = w.review_count > 0 ? Math.round(w.correct_count / w.review_count * 100) : null;
        const extraCol = isLearned 
          ? `<td style="padding:6px 10px;border-bottom:1px solid #eee;color:#666;font-size:12px">${w.learned_at ? w.learned_at.slice(0,10) : ''}${acc !== null ? ` (${acc}% poprawność)` : ''}</td>` 
          : `<td style="padding:6px 10px;border-bottom:1px solid #eee;color:#888;font-size:12px;text-align:right">#${w.frequency_rank || '?'}</td>`;
        
        return `
          <tr>
            <td style="padding:6px 10px;border-bottom:1px solid #eee;font-weight:600;width:40px;color:#888">${i+1}.</td>
            <td style="padding:6px 10px;border-bottom:1px solid #eee;font-weight:700;font-size:15px;color:#111">${w.word}</td>
            <td style="padding:6px 10px;border-bottom:1px solid #eee;color:#444">${w.translation || '—'}</td>
            ${extraCol}
          </tr>
        `;
      }).join('');

      return `
        <h3 style="color:${color};margin-top:24px;border-bottom:2px solid ${color};padding-bottom:4px">${icon} ${title} (${list.length} słów)</h3>
        <table style="width:100%;border-collapse:collapse;margin-top:8px">
          <thead>
            <tr style="background:#f4f4f6;text-align:left;font-size:12px;color:#666">
              <th style="padding:6px 10px">#</th>
              <th style="padding:6px 10px">Słowo EN</th>
              <th style="padding:6px 10px">Tłumaczenie PL</th>
              <th style="padding:6px 10px;${isLearned ? '' : 'text-align:right'}">${isLearned ? 'Data wyuczenia / Statystyka' : 'Rank COCA'}</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    };

    const html = `
      <!DOCTYPE html>
      <html lang="pl">
      <head>
        <meta charset="UTF-8">
        <title>Językowy AS - Raport Słownika (${username})</title>
        <style>
          body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 30px; color: #111; background: #fff; }
          .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #6366f1; padding-bottom: 12px; margin-bottom: 20px; }
          .title { font-size: 24px; font-weight: 800; color: #4338ca; margin: 0; }
          .meta { font-size: 13px; color: #666; }
          .stats-grid { display: flex; gap: 10px; margin-bottom: 20px; }
          .stat-box { background: #f8fafc; border: 1px solid #e2e8f0; padding: 10px 12px; border-radius: 8px; flex: 1; text-align: center; }
          .stat-val { font-size: 20px; font-weight: bold; }
          @media print {
            body { padding: 0; }
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="no-print" style="margin-bottom: 20px; text-align: right;">
          <button onclick="window.print()" style="padding: 10px 20px; background: #4338ca; color: white; border: none; border-radius: 6px; font-weight: bold; cursor: pointer;">🖨️ Zapisz jako PDF / Drukuj</button>
        </div>
        <div class="hdr">
          <div>
            <h1 class="title">🃏 Językowy AS — Raport Słownika</h1>
            <div class="meta">Użytkownik: <strong>${username}</strong> &nbsp;•&nbsp; Data: ${today}</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:18px;font-weight:bold;color:#4338ca">${stats?.xp || 0} XP</div>
            <div style="font-size:12px;color:#666">${stats?.level || 'Początkujący'}</div>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-box"><div class="stat-val" style="color:#8b5cf6">${learned.length}</div><div style="font-size:11px;color:#666">🎓 Poznałem</div></div>
          <div class="stat-box"><div class="stat-val" style="color:#16a34a">${znam.length}</div><div style="font-size:11px;color:#666">✅ Znam</div></div>
          <div class="stat-box"><div class="stat-val" style="color:#d97706">${troche.length}</div><div style="font-size:11px;color:#666">⚠️ Trochę</div></div>
          <div class="stat-box"><div class="stat-val" style="color:#dc2626">${nieZnam.length}</div><div style="font-size:11px;color:#666">❌ Nie znam</div></div>
        </div>

        ${renderTable('Poznałem (Wyuczone w ćwiczeniach)', '🎓', learned, '#8b5cf6', true)}
        ${renderTable('Znam', '✅', znam, '#16a34a')}
        ${renderTable('Trochę', '⚠️', troche, '#d97706')}
        ${renderTable('Nie znam', '❌', nieZnam, '#dc2626')}

        <script>
          setTimeout(() => { window.print(); }, 500);
        </script>
      </body>
      </html>
    `;

    const printWin = window.open('', '_blank');
    if (printWin) {
      printWin.document.write(html);
      printWin.document.close();
    } else {
      alert('Zezwól na wyskakujące okienka w przeglądarce, aby wygenerować PDF!');
    }
  }
};

/* ── Word Modal ── */
const WordModal = {
  wordId: null, word: '', translation: '',
  async open(id, word, translation, status) {
    this.wordId = id; this.word = word; this.translation = translation;
    document.getElementById('wmWord').textContent = word;
    document.getElementById('wmTranslation').textContent = translation || '(brak tłumaczenia)';
    const sentenceEl = document.getElementById('wmSentence');
    if (sentenceEl) {
      if (translation) {
        sentenceEl.innerHTML = `
          <div style="margin-top:10px;text-align:center">
            <button class="btn btn-outline" style="font-size:12px;padding:6px 14px;border-radius:18px;color:#a855f7;border-color:rgba(168,85,247,0.4);background:rgba(168,85,247,0.08)" onclick="WordModal.loadSentence()">
              💡 Wygeneruj zdanie przykładowe (AI)
            </button>
          </div>`;
      } else {
        sentenceEl.textContent = '';
      }
    }
    document.getElementById('wordModal').classList.remove('hidden');
  },
  async loadSentence() {
    const sentenceEl = document.getElementById('wmSentence');
    if (!sentenceEl || !this.word) return;
    sentenceEl.innerHTML = '<div class="spinner spinner-small" style="margin:8px auto"></div><span style="font-size:12px;color:var(--text3)">Gemini generuje zdanie...</span>';
    try {
      const s = await API.get(`/api/gemini/sentence?word=${encodeURIComponent(this.word)}&translation=${encodeURIComponent(this.translation||'')}`);
      sentenceEl.innerHTML = `
        <div style="background:rgba(168,85,247,0.1);border-left:3px solid #a855f7;padding:10px 12px;border-radius:8px;margin-top:10px;font-size:13px;text-align:left">
          <div style="color:var(--text1);font-weight:600">"${s.sentence}"</div>
          <div style="color:var(--text3);font-size:12px;margin-top:4px">${s.sentence_pl}</div>
        </div>`;
    } catch(e) {
      sentenceEl.innerHTML = '<div style="color:var(--red);font-size:12px;margin-top:8px">Nie udało się pobrać zdania.</div>';
    }
  },
  close() { document.getElementById('wordModal').classList.add('hidden'); },
  speak() { Speech.speak(this.word); },
  async setStatus(status) {
    const res = await API.post(`/api/words/${this.wordId}/status`, { status });
    this.close();
    await Lists.load(true);
    // Pokaż XP popup jeśli był awans
    if (res && res.xp > 0) {
      const mult = res.multiplier > 1 ? ` 🔥×${res.multiplier}` : '';
      showXP(`+${res.xp} XP${mult}`);
      // Aktualizuj licznik XP w nagłówku
      const xpEl = document.getElementById('xpDisplay');
      if (xpEl && res.total_xp) xpEl.textContent = res.total_xp + ' XP';
    }
    // Pokaż milestone jeśli osiągnięty
    if (res && res.milestone) {
      setTimeout(() => showMilestone(res.milestone.count, res.milestone.bonus), 800);
    }
  },
  async deleteWord() {
    if (confirm(`Czy na pewno chcesz usunąć słowo "${this.word}" ze wszystkich swoich list? (Słowo wróci do puli nieznanych/nowych)`)) {
      await API.post(`/api/words/${this.wordId}/delete`);
      this.close();
      await Lists.load(true);
    }
  }
};

function showXP(text) {
  const el = document.createElement('div');
  el.className = 'xp-popup';
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1600);
}

function showMilestone(count, bonus) {
  const el = document.createElement('div');
  el.className = 'milestone-popup';
  el.innerHTML = `🏆 Milestone!<br><strong>${count} wyuczonych słów!</strong><br>+${bonus} XP bonus!`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}


var CLASSIFY_MILESTONES = [
  { words: 50,   rank: 'Początkujący Start', stage: '🌱', cefr: 'A1', power: 'Pierwsze 50 najczęstszych słów! Potrafisz witać się i rozumieć podstawy.' },
  { words: 100,  rank: 'Odkrywca',           stage: '🟩', cefr: 'A1', power: 'Rozpoznajesz strukturę zdania. Przetrwasz na lotnisku, zamówisz kawę i zapytasz o drogę.' },
  { words: 150,  rank: 'Odważny Samouk',     stage: '🟩', cefr: 'A1+', power: 'Rozumiesz proste pytania, potrafisz odpowiedzieć na podstawowe zwroty.' },
  { words: 200,  rank: 'Stały Bywalec',      stage: '🟩', cefr: 'A1+', power: 'Znasz najczęstsze czasowniki i przymiotniki. Czytasz tablice informacyjne.' },
  { words: 250,  rank: 'Ćwierć Tysiąca',     stage: '🟩', cefr: 'A2', power: 'Prawie połowa top 500! Swobodniej poruszasz się w codziennych komunikatach.' },
  { words: 300,  rank: 'Komunikator',         stage: '🟩', cefr: 'A2', power: 'Opisujesz siebie i rodzinę. W obcym kraju nie zginiesz, a sprzedawca zrozumie czego chcesz.' },
  { words: 400,  rank: 'Operator Pisemny',   stage: '🟩', cefr: 'A2+', power: 'Piszesz proste wiadomości, składasz zamówienia i rozumiesz e-maile.' },
  { words: 500,  rank: 'Pół Tysiąca',         stage: '🟩', cefr: 'A2+', power: 'Przełomowy kamień milowy! Znasz 500 najpopularniejszych słów w języku angielskim.' },
  { words: 600,  rank: 'Operator',            stage: '🟩', cefr: 'B1', power: 'Robisz zakupy online, rozumiesz proste instrukcje, rezerwujesz hotel przez telefon.' },
  { words: 750,  rank: 'Średniozaawansowany',stage: '🟨', cefr: 'B1', power: 'Rozumiesz teksty piosenek, proste wywiady i wypowiedzi w necie.' },
  { words: 900,  rank: 'Lokalny Bywalec',     stage: '🟨', cefr: 'B1', power: 'Zaczynasz small talk. Potrafisz powiedzieć co robiłeś w weekend i wyrazić emocje.' },
  { words: 1000, rank: 'Tysiącznik COCA',     stage: '🟨', cefr: 'B1+', power: '85% codziennego języka angielskiego pod Twoją kontrolą!' },
  { words: 1200, rank: 'Autonomiczny',        stage: '🟨', cefr: 'B1+', power: 'Komunikacyjna niezależność! Znasz 83% słów w codziennych rozmowach.' },
  { words: 1500, rank: 'Konsument Mediów',    stage: '🟨', cefr: 'B2', power: 'Rozumiesz memy, TikTok, posty na Insta i artykuły na portalach bez słownika.' },
  { words: 1650, rank: 'Analityk Kontekstu',  stage: '🟦', cefr: 'B2', power: 'Oglądasz zagraniczny YouTube bez napisów. Dobrze wyłapujesz sens zdań.' },
  { words: 1800, rank: 'Obywatel Świata',     stage: '🟦', cefr: 'B2', power: 'Oglądasz filmy i seriale. Naturalna dyskusja o planach i opiniach.' },
  { words: 1950, rank: 'Strateg Językowy',    stage: '🟦', cefr: 'B2+', power: 'Przełom B2+! Posiadasz szeroki zasób synonimów i zwrotów konwersacyjnych.' },
  { words: 2100, rank: 'Biznesmen',           stage: '🟦', cefr: 'B2+', power: 'Piszesz maile w pracy, uczestniczysz w spotkaniach międzynarodowych.' },
  { words: 2250, rank: 'Ekspert Contentu',    stage: '🟦', cefr: 'C1', power: 'Czytasz biografie, poradniki i artykuły naukowe. Rozumiesz niuanse.' },
  { words: 2400, rank: 'Krytyk Tekstu',       stage: '🟥', cefr: 'C1', power: 'Czytasz felietony prasowe i eseje. Trafnie wyłapujesz kontekst.' },
  { words: 2550, rank: 'Pożeracz Książek',    stage: '🟥', cefr: 'C1+', power: 'Czytasz kryminały i powieści w oryginale, oglądasz Netflixa bez słownika.' },
  { words: 2700, rank: 'Retor & Dyskutant',   stage: '🟥', cefr: 'C1+', power: 'Zawiła ironia, zażarte debaty i obrona własnych poglądów.' },
  { words: 2850, rank: 'Słowotwórca',         stage: '🟥', cefr: 'C2', power: 'Swobodne operowanie aluzjami, idiomami i humorem słownym.' },
  { words: 3000, rank: 'Elita COCA',           stage: '👑', cefr: 'C2', power: '98% codziennego języka — pełny sukces komunikacyjny!' }
];

function showClassifyMilestone(count, forceUserTrigger = false) {
  const modal = document.getElementById('classifyMilestoneModal');
  if (!modal) return;

  // Calculate current level
  let currentLevel = CLASSIFY_MILESTONES[0];
  for (let i = 0; i < CLASSIFY_MILESTONES.length; i++) {
    if (count >= CLASSIFY_MILESTONES[i].words) {
      currentLevel = CLASSIFY_MILESTONES[i];
    }
  }

  // Header texts
  const titleEl = document.getElementById('cmmTitle');
  const countEl = document.getElementById('cmmCount');
  const rankEl = document.getElementById('cmmLevelRank');
  const powerEl = document.getElementById('cmmLevelPower');

  if (titleEl) {
    titleEl.textContent = forceUserTrigger
      ? `Twój aktualny postęp w klasyfikacji!`
      : `Świetna robota! Kolejne 50 słów przeanalizowane!`;
  }
  if (countEl) countEl.textContent = count;
  if (rankEl) rankEl.textContent = `${currentLevel.stage} ${currentLevel.rank} (CEFR ${currentLevel.cefr})`;
  if (powerEl) powerEl.textContent = currentLevel.power;

  // Build ladder list
  const ladderEl = document.getElementById('cmmLadderList');
  if (ladderEl) {
    ladderEl.innerHTML = CLASSIFY_MILESTONES.map(m => {
      const isPassed = count >= m.words;
      const isCurrent = currentLevel.words === m.words;
      const isLocked = count < m.words && !isCurrent;

      let statusBadge = '';
      if (isCurrent) {
        statusBadge = `<span class="cmm-item-badge">👈 TWÓJ OBECNY PRÓG</span>`;
      } else if (isPassed) {
        statusBadge = `<span class="cmm-item-badge">✓ ZALICZONE (${m.words} słów)</span>`;
      } else {
        const left = m.words - count;
        statusBadge = `<span class="cmm-item-badge">🔒 Cel: ${m.words} słów (${left} pozostało)</span>`;
      }

      return `
        <div class="cmm-ladder-item ${isCurrent ? 'current' : isPassed ? 'passed' : 'locked'}">
          <div class="cmm-item-hdr">
            <span class="cmm-item-title">${m.stage} ${m.rank} (CEFR ${m.cefr})</span>
            ${statusBadge}
          </div>
          <div class="cmm-item-desc">${m.power}</div>
        </div>
      `;
    }).join('');
  }

  // Ensure accordion state is closed by default unless user toggles
  if (ladderEl) ladderEl.classList.add('hidden');
  const toggleIcon = document.getElementById('cmmToggleIcon');
  if (toggleIcon) toggleIcon.textContent = '▼ rozwiń';

  modal.classList.remove('hidden');
}

function toggleMilestoneLadder() {
  const ladderEl = document.getElementById('cmmLadderList');
  const toggleIcon = document.getElementById('cmmToggleIcon');
  if (!ladderEl) return;
  const isHidden = ladderEl.classList.contains('hidden');
  if (isHidden) {
    ladderEl.classList.remove('hidden');
    if (toggleIcon) toggleIcon.textContent = '▲ zwiń';
  } else {
    ladderEl.classList.add('hidden');
    if (toggleIcon) toggleIcon.textContent = '▼ rozwiń';
  }
}

function closeClassifyMilestoneModal() {
  const modal = document.getElementById('classifyMilestoneModal');
  if (modal) modal.classList.add('hidden');
}

async function openClassifyMilestoneModalFromUser() {
  try {
    const stats = await API.get('/api/stats');
    const count = (stats.znam || 0) + (stats.troche || 0) + (stats.nie_znam || 0);
    showClassifyMilestone(count, true);
  } catch(e) {
    showClassifyMilestone(50, true);
  }
}

function showQuestComplete(q) {
  if (typeof GameFX !== 'undefined') GameFX.playFanfare();
  const el = document.createElement('div');
  el.className = 'quest-complete-popup';
  el.innerHTML = `
    <div class="qcp-icon">${q.icon}</div>
    <div class="qcp-body">
      <div class="qcp-title">Adi docenia Twój wysiłek! 💪</div>
      <div class="qcp-desc">${q.desc}</div>
      <div class="qcp-xp">+${q.xp} XP</div>
    </div>`;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('qcp-show'), 10);
  setTimeout(() => { el.classList.remove('qcp-show'); setTimeout(() => el.remove(), 400); }, 4000);
}

function showBadgeEarned(badge) {
  if (typeof GameFX !== 'undefined') { GameFX.playFanfare(); GameFX.confetti(36); }
  const el = document.createElement('div');
  el.className = 'badge-earned-popup';
  el.innerHTML = `
    <div class="bep-glow"></div>
    <div class="bep-icon">${badge.icon}</div>
    <div class="bep-body">
      <div class="bep-label">🃏 Adi przyznaje Ci odznakę!</div>
      <div class="bep-name">${badge.name}</div>
      <div class="bep-desc">${badge.desc}</div>
    </div>`;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('bep-show'), 10);
  setTimeout(() => { el.classList.remove('bep-show'); setTimeout(() => el.remove(), 500); }, 5000);
}

function showWeeklyChallengeComplete(w) {
  if (typeof GameFX !== 'undefined') { GameFX.playFanfare(); GameFX.confetti(40); }
  const el = document.createElement('div');
  el.className = 'weekly-complete-popup';
  el.innerHTML = `
    <div class="wcp-icon">${w.icon || '🏅'}</div>
    <div class="wcp-body">
      <div class="wcp-title">Wyzwanie Tygodnia Ukończone! 🌟</div>
      <div class="wcp-desc">${w.desc || w.description}</div>
      <div class="wcp-xp">+${w.xp || w.xp_reward} XP</div>
    </div>`;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('wcp-show'), 10);
  setTimeout(() => { el.classList.remove('wcp-show'); setTimeout(() => el.remove(), 400); }, 4000);
}

window.showWeeklyChallengeComplete = showWeeklyChallengeComplete;
window.showClassifyMilestone = showClassifyMilestone;
window.toggleMilestoneLadder = toggleMilestoneLadder;
window.closeClassifyMilestoneModal = closeClassifyMilestoneModal;
window.openClassifyMilestoneModalFromUser = openClassifyMilestoneModalFromUser;
