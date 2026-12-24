// Firebase Realtime Database live sync for LoveHealth (lovehealt-96d11)
// Uses PIN-derived SHA-256 vault path so neither the PIN nor the vault key is ever stored in public GitHub source code.

export const DEFAULT_FIREBASE_DB_URL =
  'https://lovehealt-96d11-default-rtdb.europe-west1.firebasedatabase.app';

export const DEFAULT_PIN_CHECK_HASH =
  '6af8fe68af3a4d2331979c757d4332d79236ad6a0d099d78eb70ba95ce6c506e';

// Pure-JS SHA-256 (works everywhere including HTTP LAN testing where crypto.subtle is unavailable)
export function sha256Hex(ascii) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  const rotr = (n, x) => (x >>> n) | (x << (32 - n));
  const bytes = Array.from(new TextEncoder().encode(ascii));
  const bitLen = bytes.length * 8;

  bytes.push(0x80);
  while ((bytes.length % 64) !== 56) bytes.push(0);

  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  bytes.push(
    (hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff,
    (lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff
  );

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Array(64);
  for (let i = 0; i < bytes.length; i += 64) {
    for (let t = 0; t < 16; t++) {
      const j = i + t * 4;
      w[t] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0;
    }
    for (let t = 16; t < 64; t++) {
      const s0 = (rotr(7, w[t - 15]) ^ rotr(18, w[t - 15]) ^ (w[t - 15] >>> 3)) >>> 0;
      const s1 = (rotr(17, w[t - 2]) ^ rotr(19, w[t - 2]) ^ (w[t - 2] >>> 10)) >>> 0;
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let t = 0; t < 64; t++) {
      const S1 = (rotr(6, e) ^ rotr(11, e) ^ rotr(25, e)) >>> 0;
      const ch = ((e & f) ^ ((~e) & g)) >>> 0;
      const temp1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
      const S0 = (rotr(2, a) ^ rotr(13, a) ^ rotr(22, a)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => x.toString(16).padStart(8, '0'))
    .join('');
}

export function derivePinCheckHash(pin) {
  return sha256Hex(`lovehealth-pin-check:${String(pin).trim()}`);
}

export function deriveVaultKey(pin) {
  return sha256Hex(`lovehealth-v1:${String(pin).trim()}`);
}

function cleanDbUrl(dbUrl) {
  return (dbUrl || DEFAULT_FIREBASE_DB_URL).trim().replace(/\/+$/, '');
}

function buildVaultUrl(cfg, vaultKey) {
  const base = cleanDbUrl(cfg?.dbUrl);
  return `${base}/vaults/${encodeURIComponent(vaultKey)}.json`;
}

export function isFirebaseEnabled(cfg, vaultKey) {
  return Boolean(cfg && cfg.enabled !== false && cleanDbUrl(cfg.dbUrl) && vaultKey);
}

function sanitizeForRemote(data) {
  const clone = structuredClone(data);
  delete clone.pin;
  delete clone.isSeed;
  return clone;
}

export async function pullFromFirebase(cfg, vaultKey) {
  if (!isFirebaseEnabled(cfg, vaultKey)) {
    throw new Error('Firebase bağlantısı veya PIN anahtarı hazır değil.');
  }
  const url = `${buildVaultUrl(cfg, vaultKey)}?_ts=${Date.now()}`;
  const res = await fetch(url, { cache: 'no-store' });

  if (res.status === 401 || res.status === 403) {
    const errBody = await res.json().catch(() => ({}));
    const err = new Error(errBody.error || 'Firebase erişim izni bekleniyor (Rules).');
    err.code = 'PERMISSION_DENIED';
    throw err;
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Firebase okuma hatası (${res.status})`);
  }

  const json = await res.json();
  if (!json) {
    return { exists: false, data: null };
  }
  return { exists: true, data: json };
}

export async function pushToFirebase(cfg, vaultKey, data) {
  if (!isFirebaseEnabled(cfg, vaultKey)) {
    throw new Error('Firebase bağlantısı veya PIN anahtarı hazır değil.');
  }
  const payload = sanitizeForRemote(data);
  const res = await fetch(buildVaultUrl(cfg, vaultKey), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (res.status === 401 || res.status === 403) {
    const errBody = await res.json().catch(() => ({}));
    const err = new Error(errBody.error || 'Firebase yazma izni bekleniyor (Rules).');
    err.code = 'PERMISSION_DENIED';
    throw err;
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Firebase yazma hatası (${res.status})`);
  }
  return res.json();
}

let activeEventSource = null;

export function stopFirebaseLiveStream() {
  if (activeEventSource) {
    activeEventSource.close();
    activeEventSource = null;
  }
}

export function startFirebaseLiveStream(cfg, vaultKey, { onRemoteData, onStatusChange } = {}) {
  stopFirebaseLiveStream();
  if (!isFirebaseEnabled(cfg, vaultKey) || typeof EventSource === 'undefined') return null;

  try {
    const es = new EventSource(buildVaultUrl(cfg, vaultKey));
    activeEventSource = es;

    es.addEventListener('open', () => {
      onStatusChange?.('synced', 'Canlı');
    });

    es.addEventListener('put', (evt) => {
      try {
        const packet = JSON.parse(evt.data);
        if (packet && packet.path === '/' && packet.data && packet.data.users) {
          onRemoteData?.(packet.data);
        } else if (packet && packet.path && packet.path !== '/') {
          // Sub-path update: trigger a clean full pull
          pullFromFirebase(cfg, vaultKey)
            .then((r) => {
              if (r.exists && r.data) onRemoteData?.(r.data);
            })
            .catch(() => {});
        }
      } catch (e) {
        console.warn('SSE parse warning:', e);
      }
    });

    es.addEventListener('patch', () => {
      pullFromFirebase(cfg, vaultKey)
        .then((r) => {
          if (r.exists && r.data) onRemoteData?.(r.data);
        })
        .catch(() => {});
    });

    es.addEventListener('cancel', () => {
      onStatusChange?.('error', 'Kural?');
      stopFirebaseLiveStream();
    });

    es.addEventListener('error', () => {
      // Browser auto-reconnects EventSource on transient network drops
    });

    return es;
  } catch (err) {
    console.warn('EventSource unavailable:', err);
    return null;
  }
}
