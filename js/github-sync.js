// GitHub Repository Contents API synchronization (no PAT ever stored inside synced JSON)

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin);
}

function base64ToUtf8(b64) {
  const clean = b64.replace(/\s/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function buildUrl(cfg) {
  const owner = encodeURIComponent(cfg.owner.trim());
  const repo = encodeURIComponent(cfg.repo.trim());
  const cleanPath = cfg.path.trim().replace(/^\/+/, '');
  const path = cleanPath.split('/').map(encodeURIComponent).join('/');
  return `https://api.github.com/repos/${owner}/${repo}/contents/${path}`;
}

export function isGithubConfigured(cfg) {
  return Boolean(cfg && cfg.enabled && cfg.owner?.trim() && cfg.repo?.trim() && cfg.path?.trim() && cfg.token?.trim());
}

export async function pullFromGithub(cfg) {
  if (!isGithubConfigured(cfg)) {
    throw new Error('GitHub senkronizasyon bilgileri eksik.');
  }
  const branch = (cfg.branch || 'main').trim();
  const url = `${buildUrl(cfg)}?ref=${encodeURIComponent(branch)}&_ts=${Date.now()}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${cfg.token.trim()}`,
      Accept: 'application/vnd.github+json'
    }
  });

  if (res.status === 404) {
    return { exists: false, sha: null, data: null };
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.message || `GitHub okuma hatası (${res.status})`);
  }

  const json = await res.json();
  const decoded = base64ToUtf8(json.content || '');
  const data = JSON.parse(decoded);
  return { exists: true, sha: json.sha, data };
}

export async function pushToGithub(cfg, data) {
  if (!isGithubConfigured(cfg)) {
    throw new Error('GitHub senkronizasyon bilgileri eksik.');
  }

  // First check remote SHA to avoid 409 conflict
  const remote = await pullFromGithub(cfg).catch((err) => {
    if (String(err.message).includes('404')) return { exists: false, sha: null, data: null };
    throw err;
  });

  const payload = {
    message: `LoveHealth sync (${new Date().toLocaleString('tr-TR')})`,
    content: utf8ToBase64(JSON.stringify(data, null, 2)),
    branch: (cfg.branch || 'main').trim()
  };
  if (remote.sha) {
    payload.sha = remote.sha;
  }

  const res = await fetch(buildUrl(cfg), {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${cfg.token.trim()}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.message || `GitHub yazma hatası (${res.status})`);
  }
  return res.json();
}

export async function testGithubConnection(cfg) {
  if (!cfg.owner?.trim() || !cfg.repo?.trim() || !cfg.token?.trim()) {
    throw new Error('Owner, Repo ve Token alanlarını doldurun.');
  }
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner.trim())}/${encodeURIComponent(cfg.repo.trim())}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${cfg.token.trim()}`,
      Accept: 'application/vnd.github+json'
    }
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.message || `Bağlantı hatası (${res.status})`);
  }
  const repoInfo = await res.json();
  return {
    fullName: repoInfo.full_name,
    private: repoInfo.private,
    defaultBranch: repoInfo.default_branch
  };
}
