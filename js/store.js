import { DEFAULT_FIREBASE_DB_URL, DEFAULT_PIN_CHECK_HASH } from './firebase-sync.js';

const DATA_KEY = 'lovehealth_data_v1';
const FB_CFG_KEY = 'lovehealth_firebase_cfg_v1';
const GH_CFG_KEY = 'lovehealth_github_cfg_v1';

export function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getNowTimeHM() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function createDefaultData() {
  return {
    version: 1,
    isSeed: true,
    pinHash: DEFAULT_PIN_CHECK_HASH,
    updatedAt: '2026-12-24T01:46:00.000Z',
    challenge: {
      title: '3 Aylık Büyük Söz',
      startDate: '2026-12-23',
      endDate: '2027-03-23'
    },
    users: {
      mehmet: {
        id: 'mehmet',
        name: 'Mehmet',
        gender: 'male',
        heightCm: 173,
        startWeight: 90.0,
        targetWeight: 80.0,
        color: '#1B8053'
      },
      yaren: {
        id: 'yaren',
        name: 'Yaren',
        gender: 'female',
        heightCm: 170,
        startWeight: null,
        targetWeight: 70.0,
        color: '#D63E44'
      }
    },
    measurements: [
      {
        id: 'seed-mehmet-2026-12-24',
        userId: 'mehmet',
        date: '2026-12-24',
        time: '01:46',
        mode: 'full',
        weight: 91.65,
        bodyScore: 48,
        bodyType: 'Tıknaz',
        bmi: 30.6,
        bodyFat: 30.2,
        water: 49.8,
        bmr: 1885,
        visceralFat: 12,
        protein: 16.4,
        muscleMass: 60.69,
        boneMass: 3.26,
        note: 'Zepp Life başlangıç ölçümü'
      }
    ],
    checkins: {
      mehmet: {},
      yaren: {}
    },
    todos: [
      {
        id: 'todo-seed-1',
        text: 'Haftalık tartım ve Zepp Life tam analiz girişi yap',
        owner: 'shared',
        done: false,
        createdAt: '2026-12-24T01:46:00'
      }
    ],
    notes: [
      {
        id: 'note-seed-1',
        author: 'mehmet',
        text: '23 Mart\'ta 80 & 70 kg sözümüzü birlikte tutuyoruz! 💪❤️',
        date: '2026-12-24'
      }
    ]
  };
}

export function normalizeData(parsed) {
  const def = createDefaultData();
  const merged = {
    ...def,
    ...parsed,
    pinHash: parsed?.pinHash || DEFAULT_PIN_CHECK_HASH,
    challenge: { ...def.challenge, ...(parsed?.challenge || {}) },
    users: {
      mehmet: { ...def.users.mehmet, ...(parsed?.users?.mehmet || {}) },
      yaren: { ...def.users.yaren, ...(parsed?.users?.yaren || {}) }
    },
    measurements: Array.isArray(parsed?.measurements) ? parsed.measurements : def.measurements,
    checkins: {
      mehmet: parsed?.checkins?.mehmet || {},
      yaren: parsed?.checkins?.yaren || {}
    },
    todos: Array.isArray(parsed?.todos) ? parsed.todos : [],
    notes: Array.isArray(parsed?.notes) ? parsed.notes : def.notes
  };
  delete merged.pin;
  return merged;
}

export function loadData() {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (!raw) {
      const def = createDefaultData();
      localStorage.setItem(DATA_KEY, JSON.stringify(def));
      return def;
    }
    return normalizeData(JSON.parse(raw));
  } catch (err) {
    console.error('Data load error:', err);
    return createDefaultData();
  }
}

export function saveData(data, { touchTimestamp = true, markEdited = true } = {}) {
  const normalized = normalizeData(data);
  const next = {
    ...normalized,
    isSeed: markEdited ? false : Boolean(data.isSeed),
    updatedAt: touchTimestamp ? new Date().toISOString() : (normalized.updatedAt || new Date().toISOString())
  };
  localStorage.setItem(DATA_KEY, JSON.stringify(next));
  return next;
}

export function resetAllData() {
  const def = createDefaultData();
  localStorage.setItem(DATA_KEY, JSON.stringify(def));
  return def;
}

export function loadFirebaseConfig() {
  try {
    const raw = localStorage.getItem(FB_CFG_KEY);
    if (!raw) {
      return {
        enabled: true,
        dbUrl: DEFAULT_FIREBASE_DB_URL,
        lastSyncedAt: null
      };
    }
    const parsed = JSON.parse(raw);
    return {
      enabled: parsed.enabled !== false,
      dbUrl: parsed.dbUrl || DEFAULT_FIREBASE_DB_URL,
      lastSyncedAt: parsed.lastSyncedAt || null
    };
  } catch {
    return {
      enabled: true,
      dbUrl: DEFAULT_FIREBASE_DB_URL,
      lastSyncedAt: null
    };
  }
}

export function saveFirebaseConfig(cfg) {
  localStorage.setItem(FB_CFG_KEY, JSON.stringify(cfg));
}

export function loadGithubConfig() {
  try {
    const raw = localStorage.getItem(GH_CFG_KEY);
    if (!raw) {
      return {
        enabled: false,
        autoSync: true,
        owner: '',
        repo: '',
        branch: 'main',
        path: 'data/lovehealth-data.json',
        token: '',
        lastSyncedAt: null
      };
    }
    return JSON.parse(raw);
  } catch {
    return {
      enabled: false,
      autoSync: true,
      owner: '',
      repo: '',
      branch: 'main',
      path: 'data/lovehealth-data.json',
      token: '',
      lastSyncedAt: null
    };
  }
}

export function saveGithubConfig(cfg) {
  localStorage.setItem(GH_CFG_KEY, JSON.stringify(cfg));
}

export function generateId(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
