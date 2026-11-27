/* ── AdiShop: Sklepik XP, Zamrożenie Serii, Tarcza Combo, Pakiet Pro & Skrzynka Dnia ── */
const AdiShop = {
  state: { xp: 0, streak_freezes: 0, combo_shields: 0, pro_unlocked: false, chest_claimed_today: false },

  getDailyGoal() {
    const g = parseInt(localStorage.getItem('daily_xp_goal') || '100', 10);
    return [50, 100, 200].includes(g) ? g : 100;
  },

  setDailyGoal(goal) {
    const val = [50, 100, 200].includes(parseInt(goal, 10)) ? parseInt(goal, 10) : 100;
    localStorage.setItem('daily_xp_goal', String(val));
    return val;
  },

  async refreshState() {
    try {
      const s = await API.get('/api/shop/state');
      if (s && typeof s.xp === 'number') {
        this.state = s;
      }
    } catch (_) {}
    return this.state;
  },

  async open() {
    await this.refreshState();
    this.render();
    document.getElementById('adiShopModal').classList.remove('hidden');
  },

  close() {
    document.getElementById('adiShopModal').classList.add('hidden');
  },

  render() {
    const s = this.state;
    const body = document.getElementById('adiShopBody');
    if (!body) return;
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;background:rgba(99,102,241,0.12);border:1px solid rgba(129,140,248,0.35);border-radius:12px;padding:12px 14px;margin-bottom:14px">
        <div>
          <div style="font-size:11px;color:var(--text3);text-transform:uppercase;font-weight:700">Twoje saldo XP</div>
          <div style="font-size:22px;font-weight:900;color:#a5b4fc" id="shopXpBalance">${s.xp} XP</div>
        </div>
        <div style="text-align:right;font-size:12px;color:var(--text2)">
          <div>🧊 Zamrożenia: <strong>${s.streak_freezes}/3</strong></div>
          <div>🛡️ Tarcze Combo: <strong>${s.combo_shields}/3</strong></div>
        </div>
      </div>

      <div id="shopMsg" style="min-height:20px;font-size:13px;font-weight:600;text-align:center;margin-bottom:8px"></div>

      <div class="shop-items-list">
        <div class="shop-item-card">
          <div class="shop-item-icon">🧊</div>
          <div class="shop-item-info">
            <div class="shop-item-name">Zamrożenie Serii <small>(${s.streak_freezes}/3)</small></div>
            <div class="shop-item-desc">Automatycznie chroni Twój streak dni, jeśli opuścisz 1 dzień nauki.</div>
          </div>
          <button class="btn btn-primary shop-buy-btn" ${(s.xp < 500 || s.streak_freezes >= 3) ? 'disabled' : ''} onclick="AdiShop.buy('streak_freeze')">
            ${s.streak_freezes >= 3 ? 'MAX' : '500 XP'}
          </button>
        </div>

        <div class="shop-item-card">
          <div class="shop-item-icon">🛡️</div>
          <div class="shop-item-info">
            <div class="shop-item-name">Tarcza Combo <small>(${s.combo_shields}/3)</small></div>
            <div class="shop-item-desc">Chroni Twoje Combo przed 1 błędną odpowiedzią w quizie!</div>
          </div>
          <button class="btn btn-primary shop-buy-btn" ${(s.xp < 200 || s.combo_shields >= 3) ? 'disabled' : ''} onclick="AdiShop.buy('combo_shield')">
            ${s.combo_shields >= 3 ? 'MAX' : '200 XP'}
          </button>
        </div>

        <div class="shop-item-card">
          <div class="shop-item-icon">🎭</div>
          <div class="shop-item-info">
            <div class="shop-item-name">Pakiet Pro: Debaty &amp; RPG</div>
            <div class="shop-item-desc">Odblokowuje 3 elitarne scenariusze Debat i 2 tajne motywy RPG (Detektyw, Cyberpunk).</div>
          </div>
          <button class="btn btn-primary shop-buy-btn" ${(s.pro_unlocked || s.xp < 400) ? 'disabled' : ''} onclick="AdiShop.buy('pro_pack')">
            ${s.pro_unlocked ? '✅ Masz' : '400 XP'}
          </button>
        </div>
      </div>`;
  },

  async buy(item) {
    const msgEl = document.getElementById('shopMsg');
    try {
      const res = await API.post('/api/shop/buy', { item });
      if (res && res.ok) {
        this.state = res;
        Session.xp = res.xp;
        localStorage.setItem('uxp', res.xp);
        const xpDisp = document.getElementById('xpDisplay');
        if (xpDisp) xpDisp.textContent = res.xp + ' XP';
        if (typeof GameFX !== 'undefined') GameFX.playPin();
        this.render();
        const m = document.getElementById('shopMsg');
        if (m) { m.style.color = 'var(--green)'; m.textContent = '✅ Zakup udany!'; }
        if (typeof Home !== 'undefined') Home.load();
      } else if (msgEl) {
        msgEl.style.color = 'var(--red)';
        msgEl.textContent = res?.error || 'Nie udało się kupić.';
      }
    } catch (_) {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'Błąd zakupu.'; }
    }
  },

  async tryUseShield() {
    if ((this.state.combo_shields || 0) <= 0) return false;
    this.state.combo_shields = Math.max(0, (this.state.combo_shields || 1) - 1);
    try {
      const res = await API.post('/api/shop/use-shield', {});
      if (res && res.ok) {
        this.state.combo_shields = res.combo_shields;
        return true;
      }
    } catch (_) {}
    return false;
  },

  async claimDailyChest() {
    try {
      const res = await API.post('/api/shop/claim-chest', {});
      if (res && res.ok) {
        this.state = res;
        Session.xp = res.xp;
        localStorage.setItem('uxp', res.xp);
        const xpDisp = document.getElementById('xpDisplay');
        if (xpDisp) xpDisp.textContent = res.xp + ' XP';
        if (typeof GameFX !== 'undefined') { GameFX.playFanfare(); GameFX.confetti(45); }
        alert(res.reward?.label || '🎁 Odebrano nagrodę ze Skrzynki Dnia!');
        if (typeof Home !== 'undefined') Home.load();
      } else if (res?.error) {
        alert(res.error);
      }
    } catch (_) {}
  }
};

window.AdiShop = AdiShop;
