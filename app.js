/* ── Reclassify bar helper ── */
function reclassifyBar(wordId, word) {
  return `<div class="reclassify-bar">
    <span>Przenieś:</span>
    <button style="background:var(--green-dim);color:var(--green)" onclick="Exercise.reclassify(${wordId},'ZNAM',this)">✅ Znam</button>
    <button style="background:var(--yellow-dim);color:var(--yellow)" onclick="Exercise.reclassify(${wordId},'TROCHE',this)">⚠️ Trochę</button>
    <button style="background:var(--red-dim);color:var(--red)" onclick="Exercise.reclassify(${wordId},'NIE_ZNAM',this)">❌ Nie znam</button>
  </div>`;
}

/* ── INIT ── */
async function startApp() {
  document.getElementById('accountPickerScreen').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
  document.getElementById('xpDisplay').textContent = (Session.xp || 0) + ' XP';

  // Load stats and classify — independently resilient
  let stats = null;
  try { stats = await API.get('/api/stats'); } catch(e) {}
  try { await Classify.load(); } catch(e) {}

  // Populate header
  if (stats) {
    document.getElementById('xpDisplay').textContent = (stats.xp || 0) + ' XP';
    const streakEl = document.getElementById('streakBadge');
    const streakVal = (stats.streak && typeof stats.streak === 'object') ? (stats.streak.current_streak ?? 0) : (stats.streak ?? 0);
    if (streakEl) streakEl.textContent = '🔥 ' + streakVal;
  }

  // Load non-blocking
  try { if (typeof Stats !== 'undefined' && Stats.load) Stats.load(); } catch(e) {}
  try { if (typeof Home !== 'undefined' && Home.load) Home.load(stats); } catch(e) { console.warn('Home.load error:', e); }

  // Navigate to home
  if (typeof UI !== 'undefined' && UI.applyTheme) UI.applyTheme(UI.getTheme());
  if (typeof UI !== 'undefined' && UI.renderExercisesLayout) UI.renderExercisesLayout();
  UI.goTo('home');
}

window.addEventListener('load', async () => {
  try {
    // Zainicjalizuj lokalną bazę danych IndexedDB (Dexie) przed startem aplikacji
    await DB.init();
  } catch(e) {
    console.error("DB.init failed:", e);
  }
  document.getElementById('splash').style.display = 'none';
  if (Session.load()) {
    try { await startApp(); }
    catch (e) { Session.clear(); Auth.showPicker(); }
  } else {
    Auth.showPicker();
  }
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    window._swRegistration = reg;
  }).catch((err) => {
    window._swRegError = (err && err.message) ? err.message : 'Błąd SW';
  });
}

// Obsługa instalacji PWA (wczesny listener jest w <head>; tu tylko synchronizujemy UI i obsługujemy prompt)
if (window._deferredPwaPrompt) {
  const pickerBtn = document.getElementById('pickerInstallBtn');
  if (pickerBtn) pickerBtn.classList.remove('hidden');
}
window.addEventListener('appinstalled', () => {
  window._deferredPwaPrompt = null;
  const pickerBtn = document.getElementById('pickerInstallBtn');
  if (pickerBtn) pickerBtn.classList.add('hidden');
});
window.installPWA = async function () {
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  if (isStandalone) {
    alert('Aplikacja jest już zainstalowana na tym urządzeniu! 🎉');
    return;
  }
  if (window._deferredPwaPrompt) {
    window._deferredPwaPrompt.prompt();
    try { await window._deferredPwaPrompt.userChoice; } catch (_) {}
    window._deferredPwaPrompt = null;
    const pickerBtn = document.getElementById('pickerInstallBtn');
    if (pickerBtn) pickerBtn.classList.add('hidden');
    return;
  }
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) {
    alert('Aby zainstalować na iPhone/iPad: otwórz w Safari, kliknij przycisk Udostępnij (kwadrat ze strzałką w górę) i wybierz „Do ekranu początkowego”.');
  } else {
    alert('Jeśli systemowe okno się nie pojawiło: otwórz menu przeglądarki (⋮ w prawym górnym rogu Chrome) i wybierz „Zainstaluj aplikację” lub „Dodaj do ekranu głównego”.');
  }
};

// Automatyczne odnawianie Wake Locka po powrocie do widocznej karty
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && Exercise.type === 'hands_free' && Exercise.isPlaying) {
    await Exercise.requestWakeLock();
  }
});
