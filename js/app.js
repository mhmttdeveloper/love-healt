import {
  generateId,
  getNowTimeHM,
  getTodayISO,
  loadData,
  loadFirebaseConfig,
  resetAllData,
  saveData,
  saveFirebaseConfig
} from './store.js';
import {
  computeBMI,
  computeChallengeTimeline,
  computeStreak,
  computeUserStats,
  formatDateTR,
  getLatestMeasurement,
  getMetricBadge,
  sortMeasurementsAsc
} from './metrics.js';
import {
  HEALTH_CHART_META,
  renderCompetitionChart,
  renderUserHealthChart,
  renderUserWeightChart
} from './charts.js';
import {
  DEFAULT_FIREBASE_DB_URL,
  DEFAULT_PIN_CHECK_HASH,
  derivePinCheckHash,
  deriveVaultKey,
  isFirebaseEnabled,
  pullFromFirebase,
  pushToFirebase,
  startFirebaseLiveStream,
  stopFirebaseLiveStream
} from './firebase-sync.js';

let appData = loadData();
let fbConfig = loadFirebaseConfig();
let currentTab = 'home';
let compChartMode = 'progress';
let activeHealthMetric = { mehmet: 'bodyScore', yaren: 'bodyScore' };
let historyFilterUser = 'all';
let historyFilterMode = 'all';
let pinBuffer = '';
let sessionVaultKey = sessionStorage.getItem('lovehealth_vk') || '';
let unlocked = sessionStorage.getItem('lovehealth_unlocked') === '1' && Boolean(sessionVaultKey);

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
}

function launchConfetti(accent = '#1B8053') {
  const canvas = document.getElementById('confettiCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const colors = [accent, '#FF822E', '#FFD23F', '#D63E44'];
  const pieces = Array.from({ length: 36 }, () => ({
    x: canvas.width / 2 + (Math.random() - 0.5) * 140,
    y: canvas.height * 0.55,
    vx: (Math.random() - 0.5) * 10,
    vy: -Math.random() * 11 - 4,
    size: Math.random() * 6 + 4,
    color: colors[Math.floor(Math.random() * colors.length)],
    life: 60 + Math.random() * 20
  }));

  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    pieces.forEach((p) => {
      if (p.life <= 0) return;
      alive = true;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.36;
      p.life -= 1;
      ctx.globalAlpha = Math.max(0, p.life / 75);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    });
    if (alive) {
      requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
  requestAnimationFrame(tick);
}

function updateSyncBadge(state, label) {
  const pill = document.getElementById('syncStatusPill');
  const txt = document.getElementById('syncStatusText');
  if (!pill || !txt) return;
  pill.classList.remove('synced', 'syncing', 'error');
  if (state) pill.classList.add(state);
  txt.textContent = label;
}

function setFbHint(msg) {
  const el = document.getElementById('fbStatusHint');
  if (el) el.textContent = msg;
}

async function commitData(nextData, { sync = true } = {}) {
  appData = saveData(nextData, { touchTimestamp: true, markEdited: true });
  renderAll();

  if (sync && isFirebaseEnabled(fbConfig, sessionVaultKey)) {
    updateSyncBadge('syncing', 'Senkron...');
    try {
      await pushToFirebase(fbConfig, sessionVaultKey, appData);
      fbConfig.lastSyncedAt = new Date().toISOString();
      saveFirebaseConfig(fbConfig);
      updateSyncBadge('synced', 'Canlı');
      setFbHint('Firebase ile senkronize edildi.');
    } catch (err) {
      console.error(err);
      const label = err.code === 'PERMISSION_DENIED' ? 'Kural?' : 'Offline';
      updateSyncBadge('error', label);
      setFbHint(err.message);
      showToast(err.message);
    }
  }
}

function handleIncomingRemoteData(remoteData) {
  if (!remoteData || !remoteData.users) return;
  if (remoteData.updatedAt && remoteData.updatedAt === appData.updatedAt && !appData.isSeed) {
    return;
  }
  const remoteTs = new Date(remoteData.updatedAt || 0).getTime();
  const localTs = new Date(appData.updatedAt || 0).getTime();
  if (appData.isSeed || remoteTs >= localTs) {
    appData = saveData(remoteData, { touchTimestamp: false, markEdited: false });
    renderAll();
    updateSyncBadge('synced', 'Canlı');
  }
}

async function connectFirebaseSync({ quiet = false } = {}) {
  if (!isFirebaseEnabled(fbConfig, sessionVaultKey)) {
    stopFirebaseLiveStream();
    updateSyncBadge('', 'Local');
    return;
  }
  updateSyncBadge('syncing', 'Bağlanıyor');
  try {
    const res = await pullFromFirebase(fbConfig, sessionVaultKey);
    if (res.exists && res.data) {
      const remoteTs = new Date(res.data.updatedAt || 0).getTime();
      const localTs = new Date(appData.updatedAt || 0).getTime();
      if (appData.isSeed || remoteTs >= localTs) {
        appData = saveData(res.data, { touchTimestamp: false, markEdited: false });
        renderAll();
      } else {
        await pushToFirebase(fbConfig, sessionVaultKey, appData);
      }
    } else {
      // Seed empty Firebase database on very first connection
      await pushToFirebase(fbConfig, sessionVaultKey, appData);
    }

    fbConfig.lastSyncedAt = new Date().toISOString();
    saveFirebaseConfig(fbConfig);
    updateSyncBadge('synced', 'Canlı');
    setFbHint('Firebase Canlı Senkron aktif — iki telefon anlık eşitlenir.');

    startFirebaseLiveStream(fbConfig, sessionVaultKey, {
      onRemoteData: handleIncomingRemoteData,
      onStatusChange: updateSyncBadge
    });
  } catch (err) {
    console.error(err);
    if (err.code === 'PERMISSION_DENIED') {
      updateSyncBadge('error', 'Kural?');
      setFbHint('Firebase Console → Rules sekmesine güvenlik kuralı yapıştırılmalı.');
      if (!quiet) showToast('Firebase Rules kuralı bekleniyor (şu an Local çalışıyor)');
    } else {
      updateSyncBadge('error', 'Offline');
      setFbHint(`Bağlantı durumu: ${err.message}`);
    }
  }
}

// PIN Logic
function updatePinDots() {
  const dots = document.querySelectorAll('#pinDots .pin-dot');
  dots.forEach((dot, idx) => dot.classList.toggle('filled', idx < pinBuffer.length));
}

function submitPinIfComplete() {
  if (pinBuffer.length < 6) return;
  const enteredHash = derivePinCheckHash(pinBuffer);
  const expectedHash = appData.pinHash || DEFAULT_PIN_CHECK_HASH;

  if (enteredHash === expectedHash) {
    sessionVaultKey = deriveVaultKey(pinBuffer);
    unlocked = true;
    sessionStorage.setItem('lovehealth_unlocked', '1');
    sessionStorage.setItem('lovehealth_vk', sessionVaultKey);
    document.getElementById('pinOverlay').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    document.getElementById('pinError').textContent = '';
    pinBuffer = '';
    updatePinDots();
    renderAll();
    connectFirebaseSync();
  } else {
    const dotsWrap = document.getElementById('pinDots');
    dotsWrap.classList.remove('shake');
    void dotsWrap.offsetWidth;
    dotsWrap.classList.add('shake');
    document.getElementById('pinError').textContent = 'Hatalı PIN';
    pinBuffer = '';
    setTimeout(updatePinDots, 250);
  }
}

function setupPinHandlers() {
  document.querySelectorAll('.keypad .key-btn[data-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (pinBuffer.length >= 6) return;
      pinBuffer += btn.dataset.key;
      document.getElementById('pinError').textContent = '';
      updatePinDots();
      submitPinIfComplete();
    });
  });

  document.getElementById('pinBackBtn').addEventListener('click', () => {
    pinBuffer = pinBuffer.slice(0, -1);
    updatePinDots();
  });

  document.getElementById('pinClearBtn').addEventListener('click', () => {
    pinBuffer = '';
    document.getElementById('pinError').textContent = '';
    updatePinDots();
  });

  document.addEventListener('keydown', (e) => {
    if (unlocked) return;
    if (/^[0-9]$/.test(e.key) && pinBuffer.length < 6) {
      pinBuffer += e.key;
      document.getElementById('pinError').textContent = '';
      updatePinDots();
      submitPinIfComplete();
    } else if (e.key === 'Backspace') {
      pinBuffer = pinBuffer.slice(0, -1);
      updatePinDots();
    }
  });

  document.getElementById('lockBtn').addEventListener('click', () => {
    stopFirebaseLiveStream();
    unlocked = false;
    sessionVaultKey = '';
    sessionStorage.removeItem('lovehealth_unlocked');
    sessionStorage.removeItem('lovehealth_vk');
    pinBuffer = '';
    updatePinDots();
    document.getElementById('appShell').classList.add('hidden');
    document.getElementById('pinOverlay').classList.remove('hidden');
  });
}

function getLeaderId(mStats, yStats) {
  const mHas = mStats.currentWeight !== null;
  const yHas = yStats.currentWeight !== null;
  if (mHas && yHas) {
    if (mStats.progressPct > yStats.progressPct) return 'mehmet';
    if (yStats.progressPct > mStats.progressPct) return 'yaren';
    return null;
  }
  if (mHas && mStats.progressPct > 0) return 'mehmet';
  if (yHas && yStats.progressPct > 0) return 'yaren';
  return null;
}

// CLEAN & BOLD HOME VIEW
function renderHomeView() {
  const tl = computeChallengeTimeline(appData.challenge);
  const mStats = computeUserStats(appData, 'mehmet');
  const yStats = computeUserStats(appData, 'yaren');
  const leaderId = getLeaderId(mStats, yStats);

  document.getElementById('challengeTitleBadge').textContent = appData.challenge.title;
  document.getElementById('challengeDatesText').textContent = `${formatDateTR(appData.challenge.startDate)} → ${formatDateTR(appData.challenge.endDate)}`;
  document.getElementById('daysRemainingPill').textContent = `${tl.remainingDays} gün kaldı`;
  document.getElementById('timelineElapsedText').textContent = `${tl.elapsedDays} / ${tl.totalDays}. gün`;

  const latestNote = appData.notes[appData.notes.length - 1];
  document.getElementById('latestQuoteInline').textContent = latestNote
    ? `“${latestNote.text.slice(0, 38)}${latestNote.text.length > 38 ? '…' : ''}”`
    : 'Hedefe birlikte!';

  // Dual Race Progress Bars inside the Challenge Hero Card with Star on Leader
  const renderRaceBar = (stats) => {
    const id = stats.user.id;
    const isLeader = leaderId === id;
    return `
      <div class="race-row">
        <div class="race-row-head">
          <span class="race-name">
            <span>${stats.user.name}</span>
            ${isLeader ? '<span class="leader-star">⭐ Önde</span>' : ''}
          </span>
          <span class="mono">%${stats.progressPct}</span>
        </div>
        <div class="race-track">
          <div class="race-fill ${id}" style="width: ${Math.max(3, stats.progressPct)}%;"></div>
        </div>
      </div>
    `;
  };
  document.getElementById('challengeRaceBars').innerHTML = renderRaceBar(mStats) + renderRaceBar(yStats);

  // Minimal Solid Versus Cards (Low text, high punch)
  const buildRacerCard = (stats) => {
    const id = stats.user.id;
    const isLeader = leaderId === id;
    return `
      <div class="racer-card ${id}" data-open-user="${id}">
        <div class="racer-top">
          <span class="racer-name">${stats.user.name}</span>
          ${isLeader ? '<span class="racer-star" title="Önde">⭐</span>' : ''}
        </div>
        <div class="racer-weight mono">${stats.currentWeight !== null ? stats.currentWeight + ' kg' : 'Veri Yok'}</div>
        <div class="racer-goal-pill">
          <span>Hedef ${stats.targetWeight} kg</span>
          <span class="mono">%${stats.progressPct}</span>
        </div>
      </div>
    `;
  };

  const versusGrid = document.getElementById('versusGrid');
  versusGrid.innerHTML = buildRacerCard(mStats) + buildRacerCard(yStats);
  versusGrid.querySelectorAll('[data-open-user]').forEach((card) => {
    card.addEventListener('click', () => switchTab(card.dataset.openUser));
  });

  renderCompetitionChart('competitionChart', appData, compChartMode);

  // Simple Home Compliance Summary (Tapping goes to their page to check in)
  const today = getTodayISO();
  const buildComplianceRow = (userId) => {
    const user = appData.users[userId];
    const checkins = appData.checkins[userId] || {};
    const day = checkins[today] || { diet: false, sport: false };
    const streak = Math.max(computeStreak(checkins, 'diet'), computeStreak(checkins, 'sport'));
    return `
      <div class="compliance-row ${userId}" data-open-user="${userId}">
        <div class="compliance-user">
          <span class="dot-badge ${userId}"></span>
          <span>${user.name}</span>
        </div>
        <div class="compliance-pills">
          <span class="c-pill ${day.diet ? 'ok' : ''}">Diyet ${day.diet ? '✓' : '—'}</span>
          <span class="c-pill ${day.sport ? 'ok' : ''}">Spor ${day.sport ? '✓' : '—'}</span>
          <span class="c-pill mono">🔥 ${streak}</span>
        </div>
      </div>
    `;
  };
  const compList = document.getElementById('homeComplianceList');
  compList.innerHTML = buildComplianceRow('mehmet') + buildComplianceRow('yaren');
  compList.querySelectorAll('[data-open-user]').forEach((row) => {
    row.addEventListener('click', () => switchTab(row.dataset.openUser));
  });
}

// INDIVIDUAL USER VIEW (Vibrant Solid Color + Own Check-in + Own Tasks + Health Analytics)
function renderUserView(userId) {
  const panel = document.getElementById('view-user');
  const stats = computeUserStats(appData, userId);
  const u = stats.user;
  const lm = stats.latestMetrics;
  const hasEntries = stats.entries.length > 0;
  const today = getTodayISO();
  const userCheckins = appData.checkins[userId] || {};
  const todayState = userCheckins[today] || { diet: false, sport: false };
  const dietStreak = computeStreak(userCheckins, 'diet');
  const sportStreak = computeStreak(userCheckins, 'sport');

  const userTodos = appData.todos.filter((t) => t.owner === userId || t.owner === 'shared');

  const zeppItems = [
    { key: 'bmi', icon: '📐', label: 'VKE (BMI)', val: lm.bmi ?? '—', unit: '' },
    { key: 'bodyFat', icon: '🔥', label: 'Vücut Yağı', val: lm.bodyFat ?? '—', unit: '%' },
    { key: 'water', icon: '💧', label: 'Su Oranı', val: lm.water ?? '—', unit: '%' },
    { key: 'bmr', icon: '⚡', label: 'Bazal Metabolizma', val: lm.bmr ?? '—', unit: ' kcal' },
    { key: 'visceralFat', icon: '🫀', label: 'Viseral Yağ', val: lm.visceralFat ?? '—', unit: '' },
    { key: 'protein', icon: '🥚', label: 'Protein', val: lm.protein ?? '—', unit: '%' },
    { key: 'muscleMass', icon: '💪', label: 'Kas Kütlesi', val: lm.muscleMass ?? '—', unit: ' kg' },
    { key: 'boneMass', icon: '🦴', label: 'Kemik Kütlesi', val: lm.boneMass ?? '—', unit: ' kg' }
  ];

  const chipsHtml = Object.entries(HEALTH_CHART_META)
    .map(
      ([k, meta]) => `
      <button class="metric-chip ${activeHealthMetric[userId] === k ? 'active' : ''}" data-health-chip="${k}">
        ${meta.label}
      </button>
    `
    )
    .join('');

  panel.innerHTML = `
    <!-- Solid Flat Profile Banner -->
    <div class="profile-banner ${userId}">
      <div>
        <div style="font-size:1.28rem; font-weight:800;">${u.name}</div>
        <div style="font-size:0.78rem; opacity:0.92; font-weight:700;">
          ${u.heightCm} cm • Hedef ${u.targetWeight} kg
        </div>
        <div style="margin-top:10px; display:flex; align-items:center; gap:8px;">
          <span class="mono" style="font-size:1.95rem; font-weight:800;">
            ${stats.currentWeight !== null ? stats.currentWeight + ' kg' : 'Veri Yok'}
          </span>
          ${
            lm.bodyType
              ? `<span style="padding:3px 9px; border-radius:999px; background:rgba(22,25,44,0.24); font-size:0.72rem; font-weight:700;">${escapeHtml(lm.bodyType)}</span>`
              : ''
          }
        </div>
      </div>
      <div class="body-score-box">
        <div class="body-score-val mono">${lm.bodyScore ?? '—'}</div>
        <div class="body-score-lbl">Vücut Puanı</div>
      </div>
    </div>

    ${
      !hasEntries
        ? `<div class="padded-section"><div class="surface-box empty-state">
             <div><strong>${u.name}</strong> için henüz tartım yok.</div>
             <button class="btn-primary ${userId === 'yaren' ? 'yaren-theme' : 'mehmet-theme'}" id="emptyAddUserBtn" style="margin-top:10px;">
               + İlk Ölçümü Ekle
             </button>
           </div></div>`
        : ''
    }

    <!-- Daily Goals Check-in -->
    <div class="padded-section">
      <div class="section-head">
        <div>
          <div class="section-title">Bugünkü Hedeflerim</div>
          <div class="section-sub">${formatDateTR(today)}</div>
        </div>
        <button class="btn-chip" id="userQuickAddBtn">+ Tartım Ekle</button>
      </div>
      <div class="checkin-buttons">
        <button class="checkin-btn ${userId} ${todayState.diet ? 'done' : ''}" data-user-checkin="diet">
          <div class="checkin-btn-top">
            <span>🥗</span>
            <span class="check-indicator">${todayState.diet ? '✓' : ''}</span>
          </div>
          <div class="checkin-btn-label">Diyete Uyuldu</div>
          <div class="checkin-btn-streak mono">🔥 ${dietStreak} gün seri</div>
        </button>
        <button class="checkin-btn ${userId} ${todayState.sport ? 'done' : ''}" data-user-checkin="sport">
          <div class="checkin-btn-top">
            <span>🏋️</span>
            <span class="check-indicator">${todayState.sport ? '✓' : ''}</span>
          </div>
          <div class="checkin-btn-label">Spor Yapıldı</div>
          <div class="checkin-btn-streak mono">🔥 ${sportStreak} gün seri</div>
        </button>
      </div>
    </div>

    <!-- Derived Health KPIs -->
    <div class="padded-section">
      <div class="section-head">
        <div class="section-title">Özet Analiz</div>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card tint-blue">
          <div class="kpi-label">Yağ Kütlesi</div>
          <div class="kpi-value mono">${stats.fatMassKg !== null ? stats.fatMassKg + ' kg' : '—'}</div>
          <div class="kpi-sub">Yağsız: ${stats.leanMassKg !== null ? stats.leanMassKg + ' kg' : '—'}</div>
        </div>
        <div class="kpi-card tint-berry">
          <div class="kpi-label">Kas / Yağ Oranı</div>
          <div class="kpi-value mono">${stats.muscleToFatRatio !== null ? stats.muscleToFatRatio + 'x' : '—'}</div>
          <div class="kpi-sub">Form dengesi</div>
        </div>
        <div class="kpi-card tint-mango">
          <div class="kpi-label">Gerekli Tempo</div>
          <div class="kpi-value mono">${stats.requiredWeeklyPace !== null ? '-' + stats.requiredWeeklyPace + ' kg/hf' : '—'}</div>
          <div class="kpi-sub">Mevcut: ${stats.currentWeeklyPace !== null ? (stats.currentWeeklyPace >= 0 ? '-' + stats.currentWeeklyPace : '+' + Math.abs(stats.currentWeeklyPace)) + ' kg/hf' : '2+ gün veri'}</div>
        </div>
        <div class="kpi-card tint-leaf">
          <div class="kpi-label">Tahmini Bitiş</div>
          <div class="kpi-value mono" style="font-size:1rem;">${stats.estimatedGoalDate ? formatDateTR(stats.estimatedGoalDate) : 'Takip ediliyor'}</div>
          <div class="kpi-sub">İdeal ref: ~${stats.idealWeightMid ?? '—'} kg</div>
        </div>
      </div>
    </div>

    <!-- Weight & 7-Day Trend -->
    <div class="padded-section">
      <div class="section-head">
        <div class="section-title">Kilo &amp; 7 Günlük Trend</div>
      </div>
      <div class="surface-box">
        <div class="chart-box">
          <canvas id="userWeightChart"></canvas>
        </div>
        <div class="chart-legend-custom">
          <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-line);"></span> Kilo</span>
          <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-trend);"></span> 7 Günlük Trend</span>
          <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-target);"></span> Hedef (${u.targetWeight} kg)</span>
        </div>
      </div>
    </div>

    <!-- Body Health Metrics Chart -->
    <div class="padded-section">
      <div class="section-head">
        <div class="section-title">Vücut Sağlığı Grafikleri</div>
      </div>
      <div class="metric-chips">${chipsHtml}</div>
      <div class="surface-box">
        <div class="chart-box">
          <canvas id="userHealthChart"></canvas>
        </div>
      </div>
    </div>

    <!-- Zepp Life Breakdown -->
    <div class="padded-section">
      <div class="section-head">
        <div>
          <div class="section-title">Zepp Life Detayları</div>
          <div class="section-sub">${stats.latest ? `${formatDateTR(stats.latest.date)} ${stats.latest.time || ''}` : 'Ölçüm yok'}</div>
        </div>
      </div>
      <div class="zepp-list">
        ${zeppItems
          .map((item) => {
            const numVal = typeof item.val === 'number' ? item.val : null;
            const badge = getMetricBadge(item.key, numVal, u.gender);
            return `
              <div class="zepp-row">
                <div class="zepp-left">
                  <div class="zepp-icon">${item.icon}</div>
                  <div class="zepp-name">${item.label}</div>
                </div>
                <div class="zepp-val mono">
                  ${item.val !== '—' ? `${item.val}${item.unit}` : '—'}
                  <span class="status-badge ${badge.cls}">${badge.label}</span>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    </div>

    <!-- Personal Mini To-Do & Motivation Note -->
    <div class="padded-section">
      <div class="section-head">
        <div class="section-title">Yapılacaklar &amp; Not</div>
      </div>
      <div class="todo-input-row">
        <input id="userTodoInput" class="input-field" type="text" maxlength="100" placeholder="Kısa hedef veya yapılacak ekle..." />
        <button id="userAddTodoBtn" class="btn-primary ${userId === 'yaren' ? 'yaren-theme' : 'mehmet-theme'}">Ekle</button>
      </div>
      <div class="todo-list" id="userTodoList">
        ${
          userTodos.length
            ? userTodos
                .map(
                  (t) => `
                  <div class="todo-item ${t.done ? 'done' : ''}" data-todo-id="${t.id}">
                    <div class="todo-left">
                      <span class="todo-check">${t.done ? '✓' : ''}</span>
                      <span class="todo-text">${escapeHtml(t.text)}</span>
                    </div>
                    <button class="todo-del" data-todo-del="${t.id}">✕</button>
                  </div>`
                )
                .join('')
            : '<div class="empty-state" style="padding:10px;">Henüz yapılacak eklenmedi.</div>'
        }
      </div>
      <div class="todo-input-row">
        <input id="userNoteInput" class="input-field" type="text" maxlength="120" placeholder="Anasayfaya motivasyon notu yaz..." />
        <button id="userSaveNoteBtn" class="btn-secondary">Gönder</button>
      </div>
    </div>
  `;

  panel.querySelector('#emptyAddUserBtn')?.addEventListener('click', () => openEntryModal({ userId }));
  panel.querySelector('#userQuickAddBtn')?.addEventListener('click', () => openEntryModal({ userId }));

  // Check-in toggles
  panel.querySelectorAll('[data-user-checkin]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const field = btn.dataset.userCheckin;
      const next = structuredClone(appData);
      if (!next.checkins[userId][today]) {
        next.checkins[userId][today] = { diet: false, sport: false };
      }
      const nextVal = !next.checkins[userId][today][field];
      next.checkins[userId][today][field] = nextVal;
      commitData(next);
      if (nextVal) {
        launchConfetti(userId === 'mehmet' ? '#1B8053' : '#D63E44');
        showToast(`${u.name}: ${field === 'diet' ? 'Diyet' : 'Spor'} tamamlandı!`);
      }
    });
  });

  // Health Metric Chips
  panel.querySelectorAll('[data-health-chip]').forEach((chip) => {
    chip.addEventListener('click', () => {
      activeHealthMetric[userId] = chip.dataset.healthChip;
      panel.querySelectorAll('[data-health-chip]').forEach((c) => c.classList.toggle('active', c === chip));
      renderUserHealthChart('userHealthChart', appData, userId, activeHealthMetric[userId]);
    });
  });

  // User To-Dos
  const addUserTodo = () => {
    const input = panel.querySelector('#userTodoInput');
    const text = input.value.trim();
    if (!text) return;
    const next = structuredClone(appData);
    next.todos.unshift({
      id: generateId('todo'),
      text,
      owner: userId,
      done: false,
      createdAt: new Date().toISOString()
    });
    commitData(next);
  };
  panel.querySelector('#userAddTodoBtn')?.addEventListener('click', addUserTodo);
  panel.querySelector('#userTodoInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addUserTodo();
    }
  });
  panel.querySelectorAll('.todo-left').forEach((row) => {
    row.addEventListener('click', () => {
      const id = row.parentElement.dataset.todoId;
      const next = structuredClone(appData);
      const item = next.todos.find((x) => x.id === id);
      if (item) item.done = !item.done;
      commitData(next);
    });
  });
  panel.querySelectorAll('[data-todo-del]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.todoDel;
      const next = structuredClone(appData);
      next.todos = next.todos.filter((x) => x.id !== id);
      commitData(next);
    });
  });

  // Motivation Note
  panel.querySelector('#userSaveNoteBtn')?.addEventListener('click', () => {
    const input = panel.querySelector('#userNoteInput');
    const text = input.value.trim();
    if (!text) return;
    const next = structuredClone(appData);
    next.notes.push({ id: generateId('note'), author: userId, text, date: today });
    commitData(next);
    showToast('Motivasyon notu anasayfada güncellendi!');
  });

  renderUserWeightChart('userWeightChart', appData, userId);
  renderUserHealthChart('userHealthChart', appData, userId, activeHealthMetric[userId]);
}

function renderHistoryView() {
  const panel = document.getElementById('view-history');
  const filtered = sortMeasurementsAsc(appData.measurements)
    .reverse()
    .filter((m) => (historyFilterUser === 'all' ? true : m.userId === historyFilterUser))
    .filter((m) => (historyFilterMode === 'all' ? true : m.mode === historyFilterMode));

  panel.innerHTML = `
    <div class="history-banner">
      <div>
        <div style="font-size:1.18rem; font-weight:800;">Tartım Kayıt Tablosu</div>
        <div style="font-size:0.78rem; opacity:0.9; font-weight:700;">${filtered.length} kayıt listeleniyor</div>
      </div>
      <button class="btn-primary ink" id="historyAddBtn">+ Ekle</button>
    </div>

    <div class="padded-section">
      <div style="display:flex; flex-wrap:wrap; gap:8px;">
        <div class="segmented">
          <button class="seg-btn ${historyFilterUser === 'all' ? 'active' : ''}" data-hf-user="all">Tümü</button>
          <button class="seg-btn ${historyFilterUser === 'mehmet' ? 'active mehmet' : ''}" data-hf-user="mehmet">Mehmet</button>
          <button class="seg-btn ${historyFilterUser === 'yaren' ? 'active yaren' : ''}" data-hf-user="yaren">Yaren</button>
        </div>
        <div class="segmented">
          <button class="seg-btn ${historyFilterMode === 'all' ? 'active' : ''}" data-hf-mode="all">Hepsi</button>
          <button class="seg-btn ${historyFilterMode === 'full' ? 'active' : ''}" data-hf-mode="full">Detaylı</button>
          <button class="seg-btn ${historyFilterMode === 'quick' ? 'active' : ''}" data-hf-mode="quick">Hızlı</button>
        </div>
      </div>

      ${
        filtered.length === 0
          ? `<div class="surface-box empty-state">Kayıt bulunamadı.</div>`
          : `<div class="table-wrap">
               <table class="data-table">
                 <thead>
                   <tr>
                     <th>Tarih</th>
                     <th>Kişi</th>
                     <th>Kilo</th>
                     <th>Puan</th>
                     <th>Yağ %</th>
                     <th>Kas</th>
                     <th>Su %</th>
                     <th>İşlem</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${filtered
                     .map((m) => {
                       const u = appData.users[m.userId];
                       return `
                         <tr>
                           <td class="mono">${formatDateTR(m.date)}<br><span style="color:var(--fg-soft); font-size:0.68rem;">${m.time || ''}</span></td>
                           <td><span class="table-user-pill ${m.userId}">${u?.name || m.userId}</span></td>
                           <td class="mono"><strong>${m.weight} kg</strong></td>
                           <td class="mono">${m.bodyScore ?? '—'}</td>
                           <td class="mono">${m.bodyFat !== null && m.bodyFat !== undefined ? m.bodyFat + '%' : '—'}</td>
                           <td class="mono">${m.muscleMass !== null && m.muscleMass !== undefined ? m.muscleMass + ' kg' : '—'}</td>
                           <td class="mono">${m.water !== null && m.water !== undefined ? m.water + '%' : '—'}</td>
                           <td>
                             <div class="row-actions">
                               <button class="mini-btn" data-edit-id="${m.id}">✏️</button>
                               <button class="mini-btn del" data-del-id="${m.id}">🗑️</button>
                             </div>
                           </td>
                         </tr>
                       `;
                     })
                     .join('')}
                 </tbody>
               </table>
             </div>`
      }
    </div>
  `;

  panel.querySelector('#historyAddBtn').addEventListener('click', () => openEntryModal({}));
  panel.querySelectorAll('[data-hf-user]').forEach((b) =>
    b.addEventListener('click', () => {
      historyFilterUser = b.dataset.hfUser;
      renderHistoryView();
    })
  );
  panel.querySelectorAll('[data-hf-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      historyFilterMode = b.dataset.hfMode;
      renderHistoryView();
    })
  );
  panel.querySelectorAll('[data-edit-id]').forEach((b) =>
    b.addEventListener('click', () => {
      const entry = appData.measurements.find((x) => x.id === b.dataset.editId);
      if (entry) openEntryModal({ editEntry: entry });
    })
  );
  panel.querySelectorAll('[data-del-id]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!confirm('Bu tartım kaydını silmek istediğine emin misin?')) return;
      const next = structuredClone(appData);
      next.measurements = next.measurements.filter((x) => x.id !== b.dataset.delId);
      commitData(next);
      showToast('Kayıt silindi');
    })
  );
}

function renderAll() {
  if (!unlocked) return;
  document.body.dataset.theme = currentTab;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    const themeHex = { home: '#B3E5FC', mehmet: '#CBEBD9', yaren: '#FFCCBC', history: '#FFE0B2' };
    metaTheme.setAttribute('content', themeHex[currentTab] || '#B3E5FC');
  }
  document.querySelectorAll('.view-panel').forEach((p) => p.classList.remove('active'));
  if (currentTab === 'home') {
    document.getElementById('view-home').classList.add('active');
    renderHomeView();
  } else if (currentTab === 'mehmet' || currentTab === 'yaren') {
    document.getElementById('view-user').classList.add('active');
    renderUserView(currentTab);
  } else if (currentTab === 'history') {
    document.getElementById('view-history').classList.add('active');
    renderHistoryView();
  }
}

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.bottom-nav .nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Entry Modal
let entryUser = 'mehmet';
let entryMode = 'quick';

function setEntryUser(uid) {
  entryUser = uid;
  document.querySelectorAll('#entryUserTabs [data-entry-user]').forEach((b) => {
    b.classList.toggle('active', b.dataset.entryUser === uid);
  });
  document.getElementById('saveEntryBtn').classList.toggle('yaren-theme', uid === 'yaren');
  document.getElementById('saveEntryBtn').classList.toggle('mehmet-theme', uid === 'mehmet');
}

function setEntryMode(mode) {
  entryMode = mode;
  document.querySelectorAll('#entryModeToggle [data-entry-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.entryMode === mode);
  });
  document.getElementById('fullMetricsFields').classList.toggle('hidden', mode !== 'full');
}

function openEntryModal({ userId = null, editEntry = null } = {}) {
  const modal = document.getElementById('entryModal');
  document.getElementById('entryForm').reset();

  if (editEntry) {
    document.getElementById('entryModalTitle').textContent = 'Ölçümü Düzenle';
    document.getElementById('entryEditId').value = editEntry.id;
    setEntryUser(editEntry.userId);
    setEntryMode(editEntry.mode || 'quick');
    document.getElementById('entryDate').value = editEntry.date;
    document.getElementById('entryTime').value = editEntry.time || '08:00';
    document.getElementById('entryWeight').value = editEntry.weight ?? '';
    document.getElementById('entryScore').value = editEntry.bodyScore ?? '';
    document.getElementById('entryBodyType').value = editEntry.bodyType ?? '';
    document.getElementById('entryBmi').value = editEntry.bmi ?? '';
    document.getElementById('entryFat').value = editEntry.bodyFat ?? '';
    document.getElementById('entryWater').value = editEntry.water ?? '';
    document.getElementById('entryBmr').value = editEntry.bmr ?? '';
    document.getElementById('entryVisceral').value = editEntry.visceralFat ?? '';
    document.getElementById('entryProtein').value = editEntry.protein ?? '';
    document.getElementById('entryMuscle').value = editEntry.muscleMass ?? '';
    document.getElementById('entryBone').value = editEntry.boneMass ?? '';
    document.getElementById('entryNote').value = editEntry.note ?? '';
  } else {
    document.getElementById('entryModalTitle').textContent = 'Yeni Tartım Ekle';
    document.getElementById('entryEditId').value = '';
    const defaultUser = userId || (currentTab === 'yaren' ? 'yaren' : 'mehmet');
    setEntryUser(defaultUser);
    setEntryMode('quick');
    document.getElementById('entryDate').value = getTodayISO();
    document.getElementById('entryTime').value = getNowTimeHM();
  }

  modal.classList.remove('hidden');
}

function numOrNull(id) {
  const raw = document.getElementById(id).value.trim();
  if (raw === '') return null;
  const n = Number(raw);
  return Number.isNaN(n) ? null : n;
}

function setupModalsAndForms() {
  document.querySelectorAll('.bottom-nav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.getElementById('fabAddBtn').addEventListener('click', () => openEntryModal());

  document.querySelectorAll('#compModeToggle [data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      compChartMode = btn.dataset.mode;
      document.querySelectorAll('#compModeToggle [data-mode]').forEach((b) => b.classList.toggle('active', b === btn));
      renderCompetitionChart('competitionChart', appData, compChartMode);
    });
  });

  document.querySelectorAll('#entryUserTabs [data-entry-user]').forEach((b) =>
    b.addEventListener('click', () => setEntryUser(b.dataset.entryUser))
  );
  document.querySelectorAll('#entryModeToggle [data-entry-mode]').forEach((b) =>
    b.addEventListener('click', () => setEntryMode(b.dataset.entryMode))
  );
  document.getElementById('closeEntryModal').addEventListener('click', () =>
    document.getElementById('entryModal').classList.add('hidden')
  );
  document.getElementById('cancelEntryBtn').addEventListener('click', () =>
    document.getElementById('entryModal').classList.add('hidden')
  );

  document.getElementById('copyLastEntryBtn').addEventListener('click', () => {
    const last = getLatestMeasurement(appData, entryUser, false);
    if (!last) {
      showToast('Bu kişi için önceki ölçüm yok');
      return;
    }
    setEntryMode('full');
    document.getElementById('entryWeight').value = last.weight ?? '';
    document.getElementById('entryScore').value = last.bodyScore ?? '';
    document.getElementById('entryBodyType').value = last.bodyType ?? '';
    document.getElementById('entryBmi').value = last.bmi ?? '';
    document.getElementById('entryFat').value = last.bodyFat ?? '';
    document.getElementById('entryWater').value = last.water ?? '';
    document.getElementById('entryBmr').value = last.bmr ?? '';
    document.getElementById('entryVisceral').value = last.visceralFat ?? '';
    document.getElementById('entryProtein').value = last.protein ?? '';
    document.getElementById('entryMuscle').value = last.muscleMass ?? '';
    document.getElementById('entryBone').value = last.boneMass ?? '';
    showToast('Son ölçüm değerleri dolduruldu');
  });

  document.getElementById('entryForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const weight = numOrNull('entryWeight');
    if (!weight) return;

    const editId = document.getElementById('entryEditId').value;
    const heightCm = appData.users[entryUser]?.heightCm;
    const manualBmi = numOrNull('entryBmi');

    const record = {
      id: editId || generateId('m'),
      userId: entryUser,
      date: document.getElementById('entryDate').value,
      time: document.getElementById('entryTime').value || '08:00',
      mode: entryMode,
      weight,
      bodyScore: entryMode === 'full' ? numOrNull('entryScore') : null,
      bodyType: entryMode === 'full' ? document.getElementById('entryBodyType').value.trim() || null : null,
      bmi: entryMode === 'full' ? (manualBmi ?? computeBMI(weight, heightCm)) : computeBMI(weight, heightCm),
      bodyFat: entryMode === 'full' ? numOrNull('entryFat') : null,
      water: entryMode === 'full' ? numOrNull('entryWater') : null,
      bmr: entryMode === 'full' ? numOrNull('entryBmr') : null,
      visceralFat: entryMode === 'full' ? numOrNull('entryVisceral') : null,
      protein: entryMode === 'full' ? numOrNull('entryProtein') : null,
      muscleMass: entryMode === 'full' ? numOrNull('entryMuscle') : null,
      boneMass: entryMode === 'full' ? numOrNull('entryBone') : null,
      note: document.getElementById('entryNote').value.trim() || ''
    };

    const next = structuredClone(appData);
    if (editId) {
      const idx = next.measurements.findIndex((x) => x.id === editId);
      if (idx !== -1) next.measurements[idx] = record;
    } else {
      next.measurements.push(record);
      if (next.users[entryUser].startWeight === null) {
        next.users[entryUser].startWeight = weight;
      }
    }

    document.getElementById('entryModal').classList.add('hidden');
    commitData(next);
    launchConfetti(entryUser === 'mehmet' ? '#1B8053' : '#D63E44');
    showToast(editId ? 'Ölçüm güncellendi' : 'Ölçüm kaydedildi');
  });

  // Goals Modal
  const openGoalsModal = () => {
    document.getElementById('goalTitle').value = appData.challenge.title;
    document.getElementById('goalStartDate').value = appData.challenge.startDate;
    document.getElementById('goalEndDate').value = appData.challenge.endDate;
    document.getElementById('mStartWeight').value = appData.users.mehmet.startWeight ?? '';
    document.getElementById('mTargetWeight').value = appData.users.mehmet.targetWeight ?? '';
    document.getElementById('mHeight').value = appData.users.mehmet.heightCm ?? 173;
    document.getElementById('yStartWeight').value = appData.users.yaren.startWeight ?? '';
    document.getElementById('yTargetWeight').value = appData.users.yaren.targetWeight ?? '';
    document.getElementById('yHeight').value = appData.users.yaren.heightCm ?? 170;
    document.getElementById('goalsModal').classList.remove('hidden');
  };
  document.getElementById('editGoalsBtn').addEventListener('click', openGoalsModal);
  document.getElementById('closeGoalsModal').addEventListener('click', () =>
    document.getElementById('goalsModal').classList.add('hidden')
  );
  document.getElementById('cancelGoalsBtn').addEventListener('click', () =>
    document.getElementById('goalsModal').classList.add('hidden')
  );

  document.getElementById('goalsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const next = structuredClone(appData);
    next.challenge.title = document.getElementById('goalTitle').value.trim() || '3 Aylık Büyük Söz';
    next.challenge.startDate = document.getElementById('goalStartDate').value;
    next.challenge.endDate = document.getElementById('goalEndDate').value;

    next.users.mehmet.startWeight = numOrNull('mStartWeight');
    next.users.mehmet.targetWeight = numOrNull('mTargetWeight');
    next.users.mehmet.heightCm = numOrNull('mHeight') || 173;

    next.users.yaren.startWeight = numOrNull('yStartWeight');
    next.users.yaren.targetWeight = numOrNull('yTargetWeight');
    next.users.yaren.heightCm = numOrNull('yHeight') || 170;

    document.getElementById('goalsModal').classList.add('hidden');
    commitData(next);
    showToast('Hedefler güncellendi');
  });

  // Settings Modal (Firebase Realtime Database)
  const openSettings = () => {
    fbConfig = loadFirebaseConfig();
    document.getElementById('fbEnabled').checked = fbConfig.enabled !== false;
    document.getElementById('fbDbUrl').value = fbConfig.dbUrl || DEFAULT_FIREBASE_DB_URL;
    document.getElementById('settingsModal').classList.remove('hidden');
  };

  document.getElementById('settingsBtn').addEventListener('click', openSettings);
  document.getElementById('syncStatusPill').addEventListener('click', openSettings);
  document.getElementById('closeSettingsModal').addEventListener('click', () =>
    document.getElementById('settingsModal').classList.add('hidden')
  );

  const readFbForm = () => ({
    ...fbConfig,
    enabled: document.getElementById('fbEnabled').checked,
    dbUrl: document.getElementById('fbDbUrl').value.trim() || DEFAULT_FIREBASE_DB_URL
  });

  document.getElementById('firebaseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    fbConfig = readFbForm();
    saveFirebaseConfig(fbConfig);
    showToast('Firebase ayarları kaydedildi');
    await connectFirebaseSync();
  });

  document.getElementById('fbTestBtn').addEventListener('click', async () => {
    fbConfig = readFbForm();
    saveFirebaseConfig(fbConfig);
    try {
      const res = await pullFromFirebase(fbConfig, sessionVaultKey);
      updateSyncBadge('synced', 'Canlı');
      setFbHint(res.exists ? 'Bağlantı başarılı! Bulutta ortak veri mevcut.' : 'Bağlantı başarılı! Bulut hazır (boş).');
      showToast('Firebase bağlantısı başarılı! 🔥');
    } catch (err) {
      updateSyncBadge('error', err.code === 'PERMISSION_DENIED' ? 'Kural?' : 'Hata');
      setFbHint(err.message);
      showToast(err.message);
    }
  });

  document.getElementById('fbPullBtn').addEventListener('click', async () => {
    fbConfig = readFbForm();
    saveFirebaseConfig(fbConfig);
    try {
      updateSyncBadge('syncing', 'Çekiliyor...');
      const res = await pullFromFirebase(fbConfig, sessionVaultKey);
      if (!res.exists || !res.data) {
        updateSyncBadge('synced', 'Canlı');
        showToast('Bulutta henüz kayıt yok; Gönder yapabilirsin');
        return;
      }
      appData = saveData(res.data, { touchTimestamp: false, markEdited: false });
      renderAll();
      updateSyncBadge('synced', 'Canlı');
      showToast('Firebase verileri indirildi ↓');
    } catch (err) {
      updateSyncBadge('error', err.code === 'PERMISSION_DENIED' ? 'Kural?' : 'Hata');
      showToast(err.message);
    }
  });

  document.getElementById('fbPushBtn').addEventListener('click', async () => {
    fbConfig = readFbForm();
    saveFirebaseConfig(fbConfig);
    try {
      updateSyncBadge('syncing', 'Gönderiliyor...');
      await pushToFirebase(fbConfig, sessionVaultKey, appData);
      updateSyncBadge('synced', 'Canlı');
      showToast('Veriler Firebase’e gönderildi ↑');
    } catch (err) {
      updateSyncBadge('error', err.code === 'PERMISSION_DENIED' ? 'Kural?' : 'Hata');
      showToast(err.message);
    }
  });

  document.getElementById('exportJsonBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lovehealth-yedek-${getTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('importJsonInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt);
      if (!parsed.users || !Array.isArray(parsed.measurements)) {
        throw new Error('Geçersiz yedek dosyası');
      }
      commitData(parsed);
      showToast('Yedek yüklendi');
    } catch (err) {
      showToast(err.message);
    }
    e.target.value = '';
  });

  document.getElementById('resetDataBtn').addEventListener('click', async () => {
    if (!confirm('Tüm verileri başlangıç haline sıfırlamak istediğine emin misin?')) return;
    const def = resetAllData();
    await commitData(def);
    showToast('Veriler sıfırlandı');
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW register skipped:', err));
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && unlocked && isFirebaseEnabled(fbConfig, sessionVaultKey)) {
    pullFromFirebase(fbConfig, sessionVaultKey)
      .then((res) => {
        if (res.exists && res.data) handleIncomingRemoteData(res.data);
      })
      .catch(() => {});
  }
});

document.addEventListener('DOMContentLoaded', () => {
  setupPinHandlers();
  setupModalsAndForms();

  if (unlocked) {
    document.getElementById('pinOverlay').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    renderAll();
    connectFirebaseSync();
  } else {
    updateSyncBadge('', fbConfig.enabled !== false ? 'Firebase' : 'Local');
  }
});
