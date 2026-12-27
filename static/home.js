var COCA_LEVELS = window.COCA_LEVELS || [
  { words:100,  stage:'🟩', rank:'Odkrywca',         pct:'~50%',  power:'Rozpoznajesz strukturę zdania. Przetrwasz na lotnisku, zamówisz kawę i zapytasz o drogę.' },
  { words:300,  stage:'🟩', rank:'Komunikator',       pct:'~60%',  power:'Opisujesz siebie i rodzinę. W obcym kraju nie zginiesz, a sprzedawca zrozumie czego chcesz.' },
  { words:600,  stage:'🟩', rank:'Operator',          pct:'~70%',  power:'Robisz zakupy online, rozumiesz proste instrukcje, rezerwujesz hotel przez telefon.' },
  { words:900,  stage:'🟨', rank:'Lokalny Bywalec',   pct:'~78%',  power:'Zaczynasz small talk. Potrafisz powiedzieć co robiłeś w weekend i wyrazić emocje.' },
  { words:1200, stage:'🟨', rank:'Autonomiczny',      pct:'~83%',  power:'Komunikacyjna niezależność! Znasz 83% słów w codziennych rozmowach. Przełom B1.' },
  { words:1500, stage:'🟨', rank:'Konsument Mediów',  pct:'~86%',  power:'Rozumiesz memy, TikTok, posty na Insta i artykuły na portalach bez słownika.' },
  { words:1650, stage:'🟦', rank:'Analityk Kontekstu', pct:'~88%',  power:'Oglądasz zagraniczny YouTube bez napisów. Dobrze wyłapujesz sens zdań.' },
  { words:1800, stage:'🟦', rank:'Obywatel Świata',   pct:'~90%',  power:'Oglądasz filmy i seriale. Naturalna dyskusja o planach i opiniach.' },
  { words:1950, stage:'🟦', rank:'Strateg Językowy',  pct:'~91%',  power:'Przełom B2+! Posiadasz szeroki zasób synonimów i zwrotów konwersacyjnych.' },
  { words:2100, stage:'🟦', rank:'Biznesmen',         pct:'~92%',  power:'Piszesz maile w pracy, uczestniczysz w spotkaniach międzynarodowych, prowadzisz negocjacje.' },
  { words:2250, stage:'🟦', rank:'Ekspert Contentu',  pct:'~93.5%',power:'Czytasz biografie, poradniki i artykuły naukowe. Rozumiesz niuanse.' },
  { words:2400, stage:'🟥', rank:'Krytyk Tekstu',     pct:'~94.5%',power:'Czytasz felietony prasowe i eseje. Trafnie wyłapujesz kontekst.' },
  { words:2550, stage:'🟥', rank:'Pożeracz Książek',  pct:'~95.5%',power:'Czytasz kryminały i powieści w oryginale, oglądasz Netflixa bez słownika.' },
  { words:2700, stage:'🟥', rank:'Retor & Dyskutant', pct:'~96.5%',power:'Zawiła ironia, zażarte debaty i obrona własnych poglądów.' },
  { words:2850, stage:'🟥', rank:'Słowotwórca',       pct:'~97.5%',power:'Swobodne operowanie aluzjami, idiomami i humorem słownym.' },
  { words:3000, stage:'👑', rank:'Elita COCA',         pct:'~98%',  power:'98% codziennego języka — pełny sukces komunikacyjny!' },
  { words:3300, stage:'👑', rank:'Erudyta',           pct:'~99%',  power:'Pełna swoboda akademicka. Podcasty naukowe, debaty i niuanse polityczne.' },
];

function getLocalIso(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

var Home = window.Home || {
  _tutStep: 0,
  _levelsOpen: false,
  _stats: null,

  renderStreakTracker(streakData, historyData) {
    const gridEl = document.getElementById('streakDaysGrid');
    const statusEl = document.getElementById('streakTodayStatus');
    const countEl = document.getElementById('streakCount');
    if (!gridEl) return;

    const streakVal = streakData?.current_streak || 0;
    if (countEl) countEl.textContent = streakVal;

    const daysArr = [];
    const dayNames = ['Nd', 'Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb'];
    const today = new Date();
    const todayIso = getLocalIso(today);
    const historyDays = new Set((historyData || []).filter(h => (h.xp || 0) > 0).map(h => h.day));
    const isTodayDone = historyDays.has(todayIso);

    if (statusEl) {
      if (isTodayDone) {
        statusEl.className = 'stk-status-badge status-done';
        statusEl.innerHTML = '✅ Dzisiejszy trening zaliczony!';
      } else {
        statusEl.className = 'stk-status-badge status-warning';
        statusEl.innerHTML = '⚡ Zrób ćwiczenie, by zachować serię!';
      }
    }

    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(today.getDate() - i);
      const iso = getLocalIso(d);
      const name = dayNames[d.getDay()];
      const isCurrentDay = (i === 0);
      const isDone = historyDays.has(iso);

      let statusClass = 'day-missed';
      let icon = '⚪';
      if (isDone) {
        statusClass = 'day-done';
        icon = '✅';
      } else if (isCurrentDay) {
        statusClass = 'day-today-pending';
        icon = '🔥';
      }

      daysArr.push(`
        <div class="stk-day-pill ${statusClass} ${isCurrentDay ? 'is-today' : ''}" title="${iso}">
          <span class="stk-day-name">${isCurrentDay ? 'Dziś' : name}</span>
          <span class="stk-day-icon">${icon}</span>
          <span class="stk-day-date">${d.getDate()}</span>
        </div>
      `);
    }

    gridEl.innerHTML = daysArr.join('');
  },

  openSuperpowerModal() {
    if (typeof openClassifyMilestoneModalFromUser === 'function') {
      openClassifyMilestoneModalFromUser();
    } else {
      const modal = document.getElementById('classifyMilestoneModal');
      if (modal) modal.classList.remove('hidden');
    }
  },

  closeSuperpowerModal() {
    if (typeof closeClassifyMilestoneModal === 'function') {
      closeClassifyMilestoneModal();
    } else {
      const modal = document.getElementById('classifyMilestoneModal');
      if (modal) modal.classList.add('hidden');
    }
  },

  async load(stats) {
    if (!stats) {
      try { stats = await API.get('/api/stats'); } catch(e) {}
    }
    this._stats = stats;
    // Greeting
    const user = JSON.parse(localStorage.getItem('em_user') || '{}');
    // Adi dynamic messages based on time and context
    const hour = new Date().getHours();
    const adiMsgs = hour < 8
      ? ['Adi widzi, że uczysz się z samego rana — szacunek! 🌅','Poranna nauka to najlepsza nauka — Adi to potwierdza!']
      : hour < 12
      ? ['Adi jest ciekawy ile nauczysz się dzisiaj! 🃏','Dobry początek dnia — Adi śledzi Twój postęp!']
      : hour < 18
      ? ['Adi obserwuje Twój popołudniowy progres 📊','Popołudniowa sesja — Adi kibicuje Tobie!']
      : ['Adi docenia wieczorną naukę — tak trzymaj! 🌙','Wieczorna sesja to niezły nawyk — Adi jest pod wrażeniem!'];
    const adiMsg = adiMsgs[Math.floor(Math.random() * adiMsgs.length)];
    const adiEl = document.getElementById('adiHomeMsg');
    if (adiEl) adiEl.innerHTML = `🃏 <em>${adiMsg}</em>`;
    const greetEl = document.getElementById('adiGreeting');
    if (greetEl) greetEl.textContent = hour < 12 ? 'Dzień dobry! Gotowy na naukę?' : hour < 18 ? 'Miłego popołudnia! Uczymy się?' : 'Dobry wieczór! Czas na trening!';

    const nameEl = document.getElementById('homeUsername');
    if (nameEl) nameEl.textContent = Session.username || user.username || 'Kursant';

    if (stats) {
      // Refresh Header XP & Streak
      document.getElementById('xpDisplay').textContent = (stats.xp || 0) + ' XP';
      const streakBadge = document.getElementById('streakBadge');
      const streakVal = (stats.streak && typeof stats.streak === 'object') ? (stats.streak.current_streak ?? 0) : (stats.streak ?? 0);
      if (streakBadge) streakBadge.textContent = '🔥 ' + streakVal;

      // Streak
      const strVal = stats.streak?.current_streak || 0;
      const strEl = document.getElementById('homeStreak');
      if (strEl) {
        strEl.textContent = strVal;
        const pill = strEl.parentElement;
        if (pill && pill.classList.contains('home-streak-pill')) {
          pill.innerHTML = `🔥 <span id="homeStreak">${strVal}</span> ${strVal === 1 ? 'dzień' : 'dni'}`;
        }
      }
      // XP bar
      const xp = stats.xp || 0;
      const lvl = stats.level || 1;
      const xpInLvl = xp % 500;
      document.getElementById('homeXP').textContent = xp + ' XP';
      document.getElementById('homeLvl').textContent = 'Poziom ' + lvl;
      const fill = document.getElementById('homeXpFill');
      if (fill) fill.style.width = Math.round(xpInLvl / 500 * 100) + '%';
    }

    // SRS count
    let srsCount = 0;
    try {
      const sc = await API.get('/api/stats/srs-count');
      srsCount = sc?.count || 0;
      // na home
      const hc = document.getElementById('homeSRSCount');
      if (hc) {
        if (srsCount > 0) {
          hc.textContent = srsCount;
          hc.classList.remove('hidden');
        } else {
          hc.classList.add('hidden');
        }
      }
      // na exercises
      const desc = document.getElementById('srsDesc');
      if (desc && srsCount > 0) desc.innerHTML = `<span class="srs-due-badge">${srsCount}</span> do powtórki`;
    } catch(e) {}

    // Daily quests
    try {
      const quests = await API.get('/api/quests');
      const questsEl = document.getElementById('homeQuestsList');
      if (questsEl && quests && quests.length) {
        const done = quests.filter(q => q.completed).length;
        const badge = document.getElementById('homeQuestsBadge');
        if (badge) badge.textContent = `${done}/${quests.length} ukończone`;
        questsEl.innerHTML = quests.map((q) => {
          const rawPct = Math.min(100, Math.round(q.progress / q.target * 100));
          const fillPct = Math.min(100, Math.max(q.progress > 0 ? 3 : 0, rawPct));
          const isDone = q.completed;
          return `<div class="quest-card ${isDone ? 'quest-done' : ''}" onclick="Home.handleQuestClick('${q.quest_type}')" style="cursor: pointer;" title="Kliknij, aby przejść do zadania">
            <div class="quest-top">
              <span class="quest-icon">${q.icon}</span>
              <div class="quest-info">
                <div class="quest-desc">${q.description}</div>
                <div class="quest-prog-text">${q.progress}/${q.target}</div>
              </div>
              <div class="quest-xp">${isDone ? '✅' : ''}+${q.xp_reward} XP</div>
            </div>
            <div class="quest-bar-wrap">
              <div class="quest-bar-fill" style="width:${fillPct}%"></div>
            </div>
          </div>`;
        }).join('');
      }
    } catch(e) {}

    // Weekly Challenges on Home
    try {
      const wRes = await API.get('/api/weekly_challenges');
      const wEl = document.getElementById('homeWeeklyList');
      const wBadge = document.getElementById('homeWeeklyBadge');
      if (wRes && wRes.challenges && wEl) {
        if (wBadge) wBadge.textContent = `${wRes.days_left} d. do resetu`;
        wEl.innerHTML = wRes.challenges.map((c) => {
          const rawPct = Math.min(100, Math.round((c.progress / c.target) * 100));
          const fillPct = Math.min(100, Math.max(c.progress > 0 ? 3 : 0, rawPct));
          const isDone = c.completed;
          return `<div class="quest-card ${isDone ? 'quest-done' : ''}" style="border-left:3px solid #f59e0b;margin-bottom:8px">
            <div class="quest-top">
              <span class="quest-icon">${c.icon || '🏅'}</span>
              <div class="quest-info">
                <div class="quest-desc" style="font-weight:600">${c.description}</div>
                <div class="quest-prog-text">${c.progress}/${c.target}</div>
              </div>
              <div class="quest-xp" style="color:#f59e0b">${isDone ? '✅ ' : ''}+${c.xp_reward} XP</div>
            </div>
            <div class="quest-bar-wrap">
              <div class="quest-bar-fill" style="width:${fillPct}%;background:linear-gradient(90deg, #f59e0b, #a855f7)"></div>
            </div>
          </div>`;
        }).join('');
      }
    } catch(e) {}

    // Daily XP History on Home
    try {
      const history = await API.get('/api/stats/history?days=7');
      const histEl = document.getElementById('homeActivityHistory');
      const todayXpEl = document.getElementById('homeTodayXp');
      
      // Render visual 7-day streak calendar tracker
      this.renderStreakTracker(stats?.streak, history);

      if (histEl && history) {
        if (!history.length) {
          histEl.innerHTML = '<p style="text-align:center;color:var(--text3);font-size:13px">Brak danych — zrób pierwsze ćwiczenie dzisiaj!</p>';
        } else {
          const sorted = [...history].reverse();
          const todayIso = getLocalIso(new Date());
          const todayEntry = history.find(h => h.day === todayIso);
          const todayXpVal = todayEntry ? (todayEntry.xp || 0) : 0;
          this._todayXp = todayXpVal;
          if (todayXpEl) todayXpEl.textContent = `Dzisiaj: +${todayXpVal} XP`;
          this._updateDailyGoalBar(todayXpVal, typeof AdiShop !== 'undefined' ? AdiShop.state : null);
          
          const maxXp = Math.max(...sorted.map(h => h.xp || 1), 1);
          histEl.innerHTML = sorted.map(h => {
            const xp = h.xp || 0;
            const barH = Math.max(10, Math.round((xp / maxXp) * 55));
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
    } catch(e) {}

    // Render COCA levels
    this.renderLevels(stats?.znam || 0);
    await this.loadPromoSuggestions();

    // Vocab counts on home
    if (stats) {
      const znam = stats.znam || 0;
      const troche = stats.troche || 0;
      const nie = stats.nie_znam || 0;
      const total = znam + troche + nie;
      const el = id => document.getElementById(id);
      
      if (el('homeTotalWords')) el('homeTotalWords').textContent = total + ' / 3000 słów';

      // Pionowe słupki wykresu
      const maxVal = Math.max(znam, troche, nie, 1);
      
      const colZnam = el('colZnam');
      if (colZnam) colZnam.style.height = Math.round((znam / maxVal) * 100) + '%';
      if (el('valZnam')) el('valZnam').textContent = znam;

      const colTroche = el('colTroche');
      if (colTroche) colTroche.style.height = Math.round((troche / maxVal) * 100) + '%';
      if (el('valTroche')) el('valTroche').textContent = troche;

      const colNie = el('colNie');
      if (colNie) colNie.style.height = Math.round((nie / maxVal) * 100) + '%';
      if (el('valNie')) el('valNie').textContent = nie;

      // Wskaźnik kołowy (progress ring) powiązany z Supermocami
      let currentLvl = { words: 0, stage: '⚪', rank: 'Początkujący', power: 'Sklasyfikuj pierwsze słowa, aby odblokować supermoc!' };
      let nextLvl = COCA_LEVELS[0];

      for (let i = 0; i < COCA_LEVELS.length; i++) {
        if (znam >= COCA_LEVELS[i].words) {
          currentLvl = COCA_LEVELS[i];
          nextLvl = COCA_LEVELS[i + 1] || null;
        } else {
          break;
        }
      }

      let milestonePct = 0;
      let milestoneText = '';
      if (!nextLvl) {
        milestonePct = 100;
        milestoneText = `Osiągnąłeś maksymalny stopień! (${znam} słów)`;
      } else {
        const startWords = currentLvl.words;
        const endWords = nextLvl.words;
        const range = endWords - startWords;
        const progress = znam - startWords;
        milestonePct = Math.min(100, Math.max(0, Math.round((progress / range) * 100)));
        milestoneText = `Następny cel: ${nextLvl.rank} (${znam}/${nextLvl.words} słów)`;
      }

      if (el('ringProgressText')) el('ringProgressText').textContent = milestonePct + '%';
      const fillEl = el('ringProgressFill');
      if (fillEl) fillEl.setAttribute('stroke-dasharray', `${milestonePct}, 100`);

      if (el('spRank')) el('spRank').innerHTML = `${currentLvl.stage} ${currentLvl.rank}`;
      if (el('spPower')) el('spPower').textContent = currentLvl.power;
      if (el('spNextMilestone')) el('spNextMilestone').textContent = milestoneText;

      // Dynamic Ścieżka Dnia (Przewodnik w cyklach)
      const unclassifiedCount = Math.max(0, 3000 - total);
      this._srsCount = srsCount;
      this._unclassifiedCount = unclassifiedCount;
      this._totalClassified = total;

      const quickSrsCount = el('homeQuickSrsCount');
      if (quickSrsCount) quickSrsCount.textContent = srsCount > 0 ? `(${srsCount})` : '';
      this.renderDailyPath(total, srsCount);

      // Adi satisfaction based on today's activity (both classified words and exercise XP)
      const todayCls = stats.today_classified || 0;
      const todayXpVal = this._todayXp || 0;
      let satData;
      if (todayCls === 0 && todayXpVal === 0) {
        satData = { e:'😴', t:'Adi czeka aż zaczniesz…', s:'Zrób pierwszą lekcję albo sklasyfikuj kilka słów!' };
      } else if (todayCls >= 30 || todayXpVal >= 150) {
        satData = { e:'🤩', t:'Adi jest zachwycony!', s:`Świetny dzień! ${todayXpVal} XP i ${todayCls} nowych słów.` };
      } else if (todayCls >= 15 || todayXpVal >= 80) {
        satData = { e:'😄', t:'Adi jest pod wrażeniem!', s:`Bardzo mocny trening dzisiaj (+${todayXpVal} XP)!` };
      } else if (todayCls >= 5 || todayXpVal >= 30) {
        satData = { e:'😊', t:'Adi jest zadowolony z Twojej pracy!', s:`Dobra passa dzisiaj (+${todayXpVal} XP)!` };
      } else {
        satData = { e:'🙂', t:'Niezły start!', s:`Masz już dziś +${todayXpVal} XP — idź za ciosem!` };
      }
      if (el('adiSatEmoji')) el('adiSatEmoji').textContent = satData.e;
      if (el('adiSatTitle')) el('adiSatTitle').textContent = satData.t;
      if (el('adiSatSub'))   el('adiSatSub').textContent   = satData.s;

      if (typeof AdiShop !== 'undefined') {
        AdiShop.refreshState().then(sh => {
          const fc = el('homeShopFreezeCount');
          const sc = el('homeShopShieldCount');
          if (fc) fc.textContent = sh.streak_freezes || 0;
          if (sc) sc.textContent = sh.combo_shields || 0;
          this._updateDailyGoalBar(this._todayXp || 0, sh);
        });
      }
    }

    // Tutorial for new users (skip if COCA onboarding modal is already open)
    try {
      const statsData = stats || await API.get('/api/stats');
      const cocaOnb = document.getElementById('cocaOnboarding');
      const cocaVisible = cocaOnb && !cocaOnb.classList.contains('hidden');
      if (!localStorage.getItem('tutorial_v1_done') && (statsData.total_classified || 0) < 5 && !cocaVisible) {
        setTimeout(() => {
          const stillHidden = !document.getElementById('cocaOnboarding') || document.getElementById('cocaOnboarding').classList.contains('hidden');
          if (stillHidden) this.showTutorial();
        }, 800);
      }
    } catch(e) {}
  },

  renderLevels(userZnam) {
    const el = document.getElementById('homeLevels');
    if (!el) return;
    el.innerHTML = COCA_LEVELS.map(lv => {
      const isReached = userZnam >= lv.words;
      const isCurrent = COCA_LEVELS.filter(l => userZnam >= l.words).length === COCA_LEVELS.indexOf(lv) + 1
        || (userZnam < lv.words && COCA_LEVELS.findIndex(l => userZnam < l.words) === COCA_LEVELS.indexOf(lv));
      const isNext = !isReached && COCA_LEVELS.filter(l => userZnam < l.words)[0]?.words === lv.words;
      return `<div class="coca-level-card ${isReached ? 'lvl-reached' : ''} ${isNext ? 'lvl-next' : ''}">
        <div class="lvl-left">
          <div class="lvl-stage">${lv.stage}</div>
          <div class="lvl-words">${lv.words} słów</div>
          <div class="lvl-pct">${lv.pct}</div>
        </div>
        <div class="lvl-body">
          <div class="lvl-rank">${lv.rank}${isNext ? ' ← <em>Twój cel</em>' : ''}${isReached ? ' ✓' : ''}</div>
          <div class="lvl-power">${lv.power}</div>
        </div>
      </div>`;
    }).join('');
  },

  toggleLevels() {
    const el = document.getElementById('homeLevels');
    const tog = document.getElementById('homeLevelToggle');
    if (!el) return;
    this._levelsOpen = !this._levelsOpen;
    el.classList.toggle('hidden', !this._levelsOpen);
    if (tog) tog.textContent = this._levelsOpen ? '▲ zwiń' : '▼ rozwiń';
  },

  openSuperpowerModal() {
    openClassifyMilestoneModalFromUser();
  },

  closeSuperpowerModal() {
    closeClassifyMilestoneModal();
  },

  /* ── TUTORIAL ── */
  showTutorial() {
    const ov = document.getElementById('tutorialOverlay');
    if (ov) ov.classList.remove('hidden');
  },

  tutGoTo(step) {
    this._tutStep = step;
    document.querySelectorAll('.tut-step').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.tut-dot').forEach((d, i) => d.classList.toggle('active', i === step));
    const target = document.querySelector(`.tut-step[data-step="${step}"]`);
    if (target) target.classList.add('active');
    const lastStep = 5;
    document.getElementById('tutPrev').style.display = step > 0 ? 'inline-flex' : 'none';
    const nextBtn = document.getElementById('tutNext');
    nextBtn.textContent = step === lastStep ? '🚀 Zacznij!' : 'Dalej →';
    if (step === lastStep) nextBtn.onclick = () => this.tutDone();
    else nextBtn.onclick = () => this.tutNav(1);
  },

  tutNav(dir) {
    const next = Math.max(0, Math.min(5, this._tutStep + dir));
    this.tutGoTo(next);
  },

  DAILY_PATH_POOL: [
    { preset: 'node1', type: 'smart_mix', label: 'Rozgrzewka & SRS',   short: 'Rozgrzewka', icon: '🧠', desc: 'SRS + Quiz + Audio + Mini-Pary (~2 min)' },
    { preset: 'node2', type: 'smart_mix', label: 'Słówka w akcji',          short: 'W akcji',    icon: '⚡', desc: 'SRS + Quiz + Pary + Rozsypanka + Pisownia' },
    { preset: 'node3', type: 'smart_mix', label: 'Słuch i refleks',         short: 'Słuch',      icon: '🔊', desc: 'SRS + 2× Audio + Quiz + Mini-Pary' },
    { preset: 'node4', type: 'smart_mix', label: 'Rozsypanka i pisownia',   short: 'Rozsypanka', icon: '🔤', desc: 'SRS + Quiz + Pary + Rozsypanka + Pisownia' },
    { preset: 'node5', type: 'smart_mix', label: 'Finał cyklu',        short: 'Finał',      icon: '🏆', desc: 'Pełny miks wszystkich typów + bonus +15 XP' }
  ],

  _dpKey() {
    const uid = localStorage.getItem('uid') || '1';
    return `daily_path_v2_${uid}`;
  },

  _generateDailyPathCycle(cycleNum, lastPreset = null) {
    const core = this.DAILY_PATH_POOL.slice(0, 4);
    const finale = this.DAILY_PATH_POOL[4];
    const shuffled = [...core];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    if (lastPreset && shuffled[0].preset === lastPreset) {
      [shuffled[0], shuffled[1]] = [shuffled[1], shuffled[0]];
    }
    const ordered = [...shuffled, finale];
    return {
      cycle: cycleNum,
      stepIdx: 0,
      lastPreset: lastPreset || null,
      steps: ordered.map(p => ({ preset: p.preset, type: 'smart_mix', done: false }))
    };
  },

  getDailyPathState() {
    try {
      const raw = localStorage.getItem(this._dpKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.steps) && parsed.steps.length === 5 && parsed.steps[0].preset) {
          return parsed;
        }
      }
    } catch (_) {}
    const fresh = this._generateDailyPathCycle(1, null);
    this._saveDailyPathState(fresh);
    return fresh;
  },

  _saveDailyPathState(state) {
    try { localStorage.setItem(this._dpKey(), JSON.stringify(state)); } catch (_) {}
  },

  _getPoolMeta(preset) {
    return this.DAILY_PATH_POOL.find(p => p.preset === preset) || this.DAILY_PATH_POOL[0];
  },

  renderDailyPath(totalClassified, srsCount) {
    const el = id => document.getElementById(id);
    const badge = el('dpCycleBadge');
    const title = el('macTitle');
    const sub = el('macSubtitle');
    const track = el('dpTrack');
    const ctaText = el('dpCtaText');
    const meta = el('macProgressInfo');
    const shuffleBtn = el('dpShuffleBtn');

    if (totalClassified < 5) {
      if (badge) badge.textContent = '🚀 START NAUKI';
      if (title) title.textContent = 'Poznaj pierwsze słowa';
      if (sub) sub.textContent = `Sklasyfikuj pierwsze 5 słów COCA, aby odblokować Mapę Nauki (${totalClassified}/5)`;
      if (track) track.innerHTML = '';
      if (ctaText) ctaText.textContent = '▶ Zacznij klasyfikację';
      if (meta) meta.textContent = `Sklasyfikowano: ${totalClassified} / 3000`;
      if (shuffleBtn) shuffleBtn.classList.add('hidden');
      return;
    }

    if (shuffleBtn) shuffleBtn.classList.remove('hidden');
    const st = this.getDailyPathState();
    const activeIdx = Math.min(st.stepIdx, st.steps.length - 1);
    const activeStep = st.steps[activeIdx];
    const activeMeta = this._getPoolMeta(activeStep.preset);

    if (badge) badge.textContent = `🗺️ ROZDZIAŁ • CYKL #${st.cycle}`;
    if (title) title.textContent = `${activeMeta.icon} ${activeMeta.label}`;
    if (sub) {
      const srsHint = srsCount > 0 ? ` • ${srsCount} SRS czeka` : '';
      sub.textContent = `Lekcja ${activeIdx + 1}/${st.steps.length} • ${activeMeta.desc}${srsHint}`;
    }
    if (ctaText) ctaText.textContent = `▶ Kontynuuj: ${activeMeta.label}`;
    if (meta) {
      const left = st.steps.length - activeIdx;
      meta.textContent = left === 1
        ? 'Ostatnia lekcja cyklu • Skrzynka +15 XP 🎁'
        : `~2 min • Pozostało ${left} lekcji do bonusu +15 XP`;
    }

    // Pionowa, wężowata mapa jak w Duolingo (zygzak S)
    if (track) {
      const offsets = [0, 56, 82, 24, -42];
      const rowsHtml = st.steps.map((s, idx) => {
        const m = this._getPoolMeta(s.preset);
        const cls = s.done ? 'done' : idx === activeIdx ? 'active' : 'upcoming';
        const iconTxt = s.done ? '✓' : m.icon;
        const clickAttr = idx === activeIdx ? 'onclick="Home.startNextAction()"' : '';
        const bubbleHtml = idx === activeIdx
          ? `<div class="dp-bubble">${activeIdx === 0 ? 'START' : 'KONTYNUUJ'}</div>`
          : '';
        const offsetPx = offsets[idx] || 0;
        const connector = idx < st.steps.length - 1
          ? `<div class="dp-snake-conn ${s.done ? 'done' : ''}"></div>`
          : '';
        return `
          <div class="dp-snake-row" style="--dp-x:${offsetPx}px">
            <div class="dp-snake-item ${cls}" ${clickAttr} title="${m.label} — ${m.desc}">
              ${bubbleHtml}
              <div class="dp-snake-node">${iconTxt}</div>
              <div class="dp-snake-lbl">${m.short}</div>
            </div>
          </div>
          ${connector}`;
      }).join('');

      const chestDone = st.stepIdx >= st.steps.length;
      track.innerHTML = `
        <div class="dp-snake">
          ${rowsHtml}
          <div class="dp-snake-chest ${chestDone ? 'done' : ''}">
            <span>🎁</span>
            <small>Skrzynka cyklu • +15 XP</small>
          </div>
        </div>`;
    }
  },

  rerollDailyPathStep(ev) {
    if (ev) { ev.stopPropagation(); ev.preventDefault(); }
    const st = this.getDailyPathState();
    const idx = Math.min(st.stepIdx, st.steps.length - 1);
    const curPreset = st.steps[idx].preset;
    const candidates = this.DAILY_PATH_POOL.filter(p => p.preset !== curPreset);
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    st.steps[idx] = { preset: picked.preset, type: 'smart_mix', done: false };
    this._saveDailyPathState(st);
    this.renderDailyPath(this._totalClassified || 5, this._srsCount || 0);
  },

  onExerciseCompleted(exType, startOpts = null) {
    if (exType !== 'smart_mix') return null;
    if ((this._totalClassified || 0) < 5 && !localStorage.getItem(this._dpKey())) return null;
    const st = this.getDailyPathState();
    const idx = Math.min(st.stepIdx, st.steps.length - 1);
    const cur = st.steps[idx];
    if (!cur) return null;

    cur.done = true;
    st.stepIdx = idx + 1;
    st.lastPreset = cur.preset;

    if (st.stepIdx >= st.steps.length) {
      const finishedCycle = st.cycle;
      const nextCycle = this._generateDailyPathCycle(finishedCycle + 1, cur.preset);
      this._saveDailyPathState(nextCycle);
      return { stepCompleted: true, cycleCompleted: true, cycleNum: finishedCycle, bonusXp: 15 };
    }
    this._saveDailyPathState(st);
    return { stepCompleted: true, cycleCompleted: false, cycleNum: st.cycle, stepIdx: st.stepIdx };
  },

  toggleMoreStats() {
    const body = document.getElementById('homeMoreStatsBody');
    const arrow = document.getElementById('homeMoreStatsArrow');
    if (!body) return;
    const isHidden = body.classList.toggle('hidden');
    if (arrow) arrow.textContent = isHidden ? '▼' : '▲';
  },

  startNextAction() {
    if ((this._totalClassified || 0) < 5) {
      UI.goTo('classify');
    } else {
      const st = this.getDailyPathState();
      const idx = Math.min(st.stepIdx, st.steps.length - 1);
      const step = st.steps[idx];
      const meta = this._getPoolMeta(step ? step.preset : 'node1');
      Exercise.start('smart_mix', {
        preset: meta.preset,
        title: `${meta.icon} ${meta.label}`,
        pathStepIdx: idx
      });
    }
  },

  _updateDailyGoalBar(todayXp, shopState) {
    const goal = typeof AdiShop !== 'undefined' ? AdiShop.getDailyGoal() : 100;
    const pct = Math.min(100, Math.round((todayXp / goal) * 100));
    const txt = document.getElementById('homeDailyGoalText');
    const fill = document.getElementById('homeDailyGoalFill');
    const chestBtn = document.getElementById('homeDailyChestBtn');
    if (txt) txt.textContent = `${todayXp} / ${goal} XP (${pct}%)`;
    if (fill) fill.style.width = pct + '%';
    if (chestBtn) {
      const claimed = shopState && shopState.chest_claimed_today;
      if (todayXp >= goal && !claimed) {
        chestBtn.classList.remove('hidden');
      } else {
        chestBtn.classList.add('hidden');
      }
    }
  },

  handleQuestClick(questType) {
    if (!questType) return;
    switch (questType) {
      case 'classify':
      case 'promote_words':
        UI.goTo('classify');
        break;
      case 'session':
        UI.goTo('exercises');
        break;
      case 'speed_round':
      case 'srs':
      case 'match_pairs':
      case 'fill_blank':
      case 'super_quiz':
      case 'quick_challenge':
      case 'daily_fact':
      case 'sentence_builder':
      case 'hands_free':
      case 'rpg_adventure':
      case 'dialogue':
      case 'voice_coach':
      case 'sentence_translation':
      case 'debate_it':
      case 'smart_mix':
        Exercise.start(questType);
        break;
      default:
        UI.goTo('exercises');
    }
  },

  async loadPromoSuggestions() {
    const slot = document.getElementById('homePromoSuggestions');
    if (!slot || typeof Exercise === 'undefined' || !Exercise.renderPromoSuggestionsHtml) return;
    try {
      const list = await API.get('/api/words/promotion-suggestions');
      slot.innerHTML = Array.isArray(list) && list.length
        ? Exercise.renderPromoSuggestionsHtml(list, 'home')
        : '';
    } catch (_) {
      slot.innerHTML = '';
    }
  },

  tutDone() {
    localStorage.setItem('tutorial_v1_done', '1');
    const ov = document.getElementById('tutorialOverlay');
    if (ov) { ov.style.opacity = '0'; setTimeout(() => ov.classList.add('hidden'), 300); }
  },
};

window.Home = Home;
window.COCA_LEVELS = COCA_LEVELS;
