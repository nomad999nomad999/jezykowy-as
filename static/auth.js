/* ── Session ── */
const Session = {
  userId: null, username: null, xp: 0,
  load() {
    this.userId = parseInt(localStorage.getItem('uid')) || null;
    this.username = localStorage.getItem('uname') || null;
    this.xp = parseInt(localStorage.getItem('uxp')) || 0;
    return this.userId !== null;
  },
  save(uid, name, xp) {
    this.userId = uid; this.username = name; this.xp = xp;
    localStorage.setItem('uid', uid);
    localStorage.setItem('uname', name);
    localStorage.setItem('uxp', xp);
    localStorage.setItem('last_uname', name);
  },
  clear() {
    localStorage.removeItem('uid'); localStorage.removeItem('uname'); localStorage.removeItem('uxp');
    this.userId = null;
  }
};

/* ── API helper ── */
window.API = window.API || {
  async get(url) {
    const r = await fetch(url, { headers: { 'X-User-Id': Session.userId || '' } });
    return r.json();
  },
  async post(url, data) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': Session.userId || '' },
      body: JSON.stringify(data)
    });
    return r.json();
  }
};
const API = window.API;

/* ── Speech (Neural edge-tts + bezpieczny fallback przeglądarkowy) ── */
const Speech = {
  activeUtterance: null,
  activeAudio: null,
  _audioResolve: null,
  voices: [],

  init() {
    if (!window.speechSynthesis) return;
    this.loadVoices();
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = () => this.loadVoices();
    }
  },

  loadVoices() {
    if (!window.speechSynthesis) return;
    try {
      this.voices = window.speechSynthesis.getVoices() || [];
    } catch(e) {}
  },

  getEnVoicePref() {
    return localStorage.getItem('tts_en_voice') || 'en-US-AriaNeural';
  },

  stop() {
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.currentTime = 0;
        this.activeAudio.onended = null;
        this.activeAudio.onerror = null;
      } catch(e) {}
    }
    if (this._audioResolve) {
      const r = this._audioResolve;
      this._audioResolve = null;
      r();
    }
    if (window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch(e) {}
    }
    this.activeUtterance = null;
  },

  getVoice(langCode) {
    if (!this.voices || this.voices.length === 0) {
      this.loadVoices();
    }
    const isEn = langCode.toLowerCase().startsWith('en');
    const prefix = langCode.split('-')[0].toLowerCase();
    const candidates = this.voices.filter(v => {
      const vl = (v.lang || '').toLowerCase().replace('_', '-');
      return isEn ? vl.startsWith('en') : vl.startsWith(prefix);
    });
    if (!candidates.length) return null;
    // Preferuj głosy Natural / Neural / Google zamiast robotycznych lokalnych
    const ranked = [...candidates].sort((a, b) => {
      const score = (v) => {
        const n = (v.name || '').toLowerCase();
        const l = (v.lang || '').toLowerCase().replace('_', '-');
        let s = 0;
        if (n.includes('natural') || n.includes('neural') || n.includes('online')) s += 20;
        if (n.includes('google')) s += 15;
        if (l === langCode.toLowerCase()) s += 5;
        if (n.includes('aria') || n.includes('jenny') || n.includes('sonia') || n.includes('guy') || n.includes('zofia')) s += 4;
        return s;
      };
      return score(b) - score(a);
    });
    return ranked[0];
  },

  _playNeural(text, lang, voiceName, rate) {
    return new Promise((resolve, reject) => {
      if (!this.activeAudio) this.activeAudio = new Audio();
      const audio = this.activeAudio;
      this._audioResolve = resolve;

      const qs = new URLSearchParams({
        text: text,
        lang: lang,
        voice: voiceName,
        rate: String(rate || 0.95)
      });
      const url = `/api/tts?${qs.toString()}`;
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        audio.onended = null;
        audio.onerror = null;
        if (this._audioResolve === resolve) this._audioResolve = null;
        if (ok) resolve();
        else reject(new Error('neural_tts_failed'));
      };

      const timeoutMs = Math.max(10000, Math.min(35000, text.length * 90));
      const tid = setTimeout(() => finish(false), timeoutMs);

      audio.onended = () => { clearTimeout(tid); finish(true); };
      audio.onerror = () => { clearTimeout(tid); finish(false); };
      audio.src = url;
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => { clearTimeout(tid); finish(false); });
      }
    });
  },

  _speakBrowser(text, langCode, customRate) {
    return new Promise((resolve) => {
      if (!window.speechSynthesis) { resolve(); return; }
      try {
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      } catch(e) {}

      const u = new SpeechSynthesisUtterance(text);
      u.lang = langCode;
      u.rate = customRate || 0.92;

      const voice = this.getVoice(langCode);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      }

      this.activeUtterance = u;
      let resolved = false;
      const finish = () => {
        if (!resolved) {
          resolved = true;
          this.activeUtterance = null;
          resolve();
        }
      };

      u.onend = finish;
      u.onerror = () => finish();

      setTimeout(() => {
        try { window.speechSynthesis.speak(u); } catch(e) { finish(); }
      }, 25);

      setTimeout(finish, Math.max(8000, text.length * 85));
    });
  },

  async speak(word, cancelExisting = true, customRate = 0.95) {
    const clean = String(word || '').replace(/\*\*/g, '').trim();
    if (!clean) return;
    if (cancelExisting) this.stop();

    const pref = this.getEnVoicePref();
    if (pref !== 'system') {
      try {
        await this._playNeural(clean, 'en', pref, customRate || 0.95);
        return;
      } catch (e) {
        // Fallback do przeglądarki przy braku sieci
      }
    }
    await this._speakBrowser(clean, 'en-US', customRate || 0.9);
  },

  async speakPl(text, cancelExisting = true) {
    const clean = String(text || '').replace(/<[^>]+>/g, ' ').replace(/\*\*/g, '').trim();
    if (!clean) return;
    if (cancelExisting) this.stop();

    const pref = this.getEnVoicePref();
    if (pref !== 'system') {
      try {
        await this._playNeural(clean, 'pl', 'pl-PL-ZofiaNeural', 1.0);
        return;
      } catch (e) {}
    }
    await this._speakBrowser(clean, 'pl-PL', 0.95);
  }
};

if (typeof window !== 'undefined') {
  Speech.init();
  const unlockAudio = () => {
    if (window.speechSynthesis) {
      try {
        window.speechSynthesis.resume();
        Speech.loadVoices();
      } catch(e) {}
    }
    document.removeEventListener('touchstart', unlockAudio);
    document.removeEventListener('click', unlockAudio);
  };
  document.addEventListener('touchstart', unlockAudio, { once: true });
  document.addEventListener('click', unlockAudio, { once: true });
}

/* ── XP popup ── */
const XP = {
  show(amount) {
    if (!amount) return;
    const el = document.getElementById('xpPopup');
    el.textContent = `+${amount} XP`;
    el.classList.remove('hidden');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    setTimeout(() => el.classList.add('hidden'), 1600);
    Session.xp += amount;
    localStorage.setItem('uxp', Session.xp);
    document.getElementById('xpDisplay').textContent = Session.xp + ' XP';
  }
};

/* ── Account Picker ── */
const Auth = {
  async showPicker() {
    const screen = document.getElementById('accountPickerScreen');
    screen.classList.remove('hidden');
    const grid = document.getElementById('accountGrid');
    grid.innerHTML = '<div class="spinner" style="margin:40px auto"></div>';
    const users = await API.get('/api/auth/users');
    const avatars = ['👤','🧑','👩','🧒','👦','🧑‍💻','👩‍💻','🧑‍🎓'];
    const lastUname = localStorage.getItem('last_uname') || '';
    const isAdmin = lastUname.toLowerCase() === 'adrian';

    grid.innerHTML = users.map((u, i) => {
      const isAdrianCard = u.id === 1 || u.username.toLowerCase() === 'adrian';
      const isOwnCard = lastUname.toLowerCase() === u.username.toLowerCase();
      const showDelete = !isAdrianCard && (isAdmin || isOwnCard);
      
      const deleteBtn = showDelete ? `
        <span class="account-delete" title="Usuń konto" onclick="Auth.deleteAccount(event, ${u.id}, '${u.username.replace(/'/g,"\\'")}')">🗑️</span>
      ` : '';

      return `
        <button class="account-card" onclick="Auth.selectUser(${u.id},'${u.username.replace(/'/g,"\\'")}',${u.xp})">
          ${deleteBtn}
          <div class="account-avatar">${avatars[i % avatars.length]}</div>
          <div class="account-name">${u.username}</div>
          <div class="account-xp">${u.xp} XP</div>
          <div class="account-level">${u.level}</div>
        </button>
      `;
    }).join('') +
      `<button class="account-card account-new" onclick="Auth.showNew()">
        <div class="account-avatar">➕</div>
        <div class="account-name">Nowe konto</div>
        <div class="account-xp" style="color:var(--text3)">Zacznij od zera</div>
      </button>`;
  },

  async deleteAccount(event, uid, username) {
    if (event) event.stopPropagation();
    
    const lastUname = localStorage.getItem('last_uname') || '';
    const isAdmin = lastUname.toLowerCase() === 'adrian';
    
    let confirmed = false;
    if (isAdmin) {
      confirmed = confirm(`Czy na pewno chcesz bezpowrotnie usunąć konto "${username}" oraz wszystkie jego postępy?`);
    } else {
      const input = prompt(`Czy na pewno chcesz usunąć swoje konto? Wpisz nazwę konta ("${username}"), aby potwierdzić:`);
      confirmed = input && input.trim().toLowerCase() === username.toLowerCase();
    }
    
    if (!confirmed) return;
    
    const res = await API.post('/api/auth/delete', { user_id: uid, username: username });
    if (res && res.error) {
      alert(res.error);
    } else {
      if (lastUname.toLowerCase() === username.toLowerCase()) {
        Session.clear();
        localStorage.removeItem('last_uname');
      }
      Auth.showPicker();
    }
  },

  async selectUser(uid, name, xp) {
    const res = await API.post('/api/auth/select', { user_id: uid });
    if (!res.ok) { alert(res.error); return; }
    Session.save(res.user_id, res.username, res.xp);
    document.getElementById('accountPickerScreen').classList.add('hidden');
    startApp();
  },

  showNew() {
    document.getElementById('newAccountForm').classList.remove('hidden');
    document.getElementById('newAccountName').focus();
  },

  async createAccount() {
    const name = document.getElementById('newAccountName').value.trim();
    const err = document.getElementById('newAccountError');
    err.classList.add('hidden');
    if (!name) { err.textContent = 'Podaj imię'; err.classList.remove('hidden'); return; }
    const res = await API.post('/api/auth/create', { username: name });
    if (res.error) { err.textContent = res.error; err.classList.remove('hidden'); return; }
    Session.save(res.user_id, res.username, res.xp);
    document.getElementById('accountPickerScreen').classList.add('hidden');
    startApp();
  },

  logout() {
    Session.clear();
    document.getElementById('app').classList.add('hidden');
    document.getElementById('newAccountForm').classList.add('hidden');
    document.getElementById('newAccountName').value = '';
    Auth.showPicker();
  }
};
