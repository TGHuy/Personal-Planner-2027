/**
 * Offline-first PC <-> Phone Cloud Sync (Supabase Auth + Postgres)
 *
 * - Zero build step, GitHub Pages & file:// compatible.
 * - Dynamically loads @supabase/supabase-js from CDN ONLY when configured
 *   (via `window.PLANNER_CONFIG` in src/config.js OR localStorage Sync setup).
 * - Always writes locally to localStorage first; debounces cloud pushes (~2s);
 *   pulls on load & tab refocus; compares `updated_at` timestamps with a 2s
 *   tolerance and auto-saves a local undo backup before applying newer cloud data.
 */
(function (global) {
  'use strict';

  const SYNC_CONFIG_KEY = 'huy_2027_sync_config_v1';
  const SUPABASE_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
  const PUSH_DEBOUNCE_MS = 2000;
  const CONFLICT_TOLERANCE_MS = 2000;
  const PULL_COOLDOWN_MS = 3500;

  let client = null;
  let sdkPromise = null;
  let hooks = null;

  let status = 'unconfigured'; // unconfigured | offline | signed_out | syncing | synced | error
  let user = null;
  let lastSyncedAt = null;
  let lastPullAt = 0;
  let lastError = '';
  let pendingPush = false;
  let pushTimer = null;
  let pendingConflict = null;
  let activeConfigSource = 'none'; // 'file' | 'local' | 'none'

  function readLocalConfig() {
    try {
      const raw = localStorage.getItem(SYNC_CONFIG_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.SUPABASE_URL && parsed.SUPABASE_ANON_KEY) return parsed;
    } catch (_) {}
    return null;
  }

  function getConfig() {
    const fileCfg = global.PLANNER_CONFIG;
    if (fileCfg && fileCfg.SUPABASE_URL && fileCfg.SUPABASE_ANON_KEY) {
      activeConfigSource = 'file';
      return {
        url: String(fileCfg.SUPABASE_URL).trim().replace(/\/+$/, ''),
        anonKey: String(fileCfg.SUPABASE_ANON_KEY).trim(),
      };
    }
    const localCfg = readLocalConfig();
    if (localCfg) {
      activeConfigSource = 'local';
      return {
        url: String(localCfg.SUPABASE_URL).trim().replace(/\/+$/, ''),
        anonKey: String(localCfg.SUPABASE_ANON_KEY).trim(),
      };
    }
    activeConfigSource = 'none';
    return null;
  }

  function saveLocalConfig(url, anonKey) {
    const cleanUrl = String(url || '').trim().replace(/\/+$/, '');
    const cleanKey = String(anonKey || '').trim();
    if (!cleanUrl || !cleanKey) throw new Error('Both Supabase URL and Anon Key are required.');
    if (!/^https:\/\/[a-z0-9.-]+\.supabase\.co$/i.test(cleanUrl) && !/^https?:\/\//i.test(cleanUrl)) {
      throw new Error('Please enter a valid Supabase Project URL (https://...supabase.co).');
    }
    localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify({
      SUPABASE_URL: cleanUrl,
      SUPABASE_ANON_KEY: cleanKey,
    }));
    client = null;
    return connectIfConfigured();
  }

  function clearLocalConfig() {
    localStorage.removeItem(SYNC_CONFIG_KEY);
    client = null;
    user = null;
    lastSyncedAt = null;
    lastError = '';
    setStatus(getConfig() ? 'signed_out' : 'unconfigured');
  }

  function cleanRedirectUrl() {
    if (global.location.protocol === 'file:') return undefined;
    return `${global.location.origin}${global.location.pathname}`;
  }

  function notify() {
    if (hooks && typeof hooks.onStatusChange === 'function') {
      hooks.onStatusChange(getSnapshot());
    }
  }

  function setStatus(next, errMsg) {
    status = next;
    lastError = errMsg ? String(errMsg) : '';
    notify();
  }

  function relativeTime(iso) {
    if (!iso) return 'just now';
    const sec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
    if (sec < 45) return 'just now';
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    return `${Math.floor(hr / 24)}d ago`;
  }

  function getBadgeInfo() {
    if (!navigator.onLine) {
      return { label: 'Offline (Local only)', tone: 'muted' };
    }
    if (status === 'syncing') {
      return { label: 'Syncing...', tone: 'blue' };
    }
    if (status === 'synced') {
      return { label: `Synced · ${relativeTime(lastSyncedAt)}`, tone: 'green' };
    }
    if (status === 'error') {
      return { label: 'Sync error', tone: 'coral' };
    }
    return { label: 'Offline (Local only)', tone: 'muted' };
  }

  function getSnapshot() {
    const cfg = getConfig();
    return {
      configured: !!cfg,
      configSource: activeConfigSource,
      configUrl: cfg ? cfg.url : '',
      online: navigator.onLine !== false,
      status,
      user: user ? { id: user.id, email: user.email || '' } : null,
      lastSyncedAt,
      lastError,
      pendingPush,
      badge: getBadgeInfo(),
    };
  }

  function loadSupabaseSdk() {
    if (global.supabase && typeof global.supabase.createClient === 'function') {
      return Promise.resolve(global.supabase);
    }
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SUPABASE_CDN;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.onload = () => {
        if (global.supabase && typeof global.supabase.createClient === 'function') {
          resolve(global.supabase);
        } else {
          sdkPromise = null;
          reject(new Error('Supabase SDK loaded without createClient'));
        }
      };
      script.onerror = () => {
        sdkPromise = null;
        reject(new Error('Could not reach Supabase CDN (offline?)'));
      };
      document.head.appendChild(script);
    });
    return sdkPromise;
  }

  async function ensureClient() {
    const cfg = getConfig();
    if (!cfg) {
      setStatus('unconfigured');
      return null;
    }
    if (!navigator.onLine) {
      setStatus('offline');
      return null;
    }
    if (client) return client;
    try {
      const sdk = await loadSupabaseSdk();
      client = sdk.createClient(cfg.url, cfg.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
      client.auth.onAuthStateChange((event, session) => {
        const nextUser = session && session.user ? session.user : null;
        const wasSignedOut = !user;
        user = nextUser;
        if (user) {
          if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || wasSignedOut) {
            pullNow({ force: true });
          } else {
            notify();
          }
        } else {
          setStatus(navigator.onLine ? 'signed_out' : 'offline');
        }
      });
      return client;
    } catch (err) {
      setStatus(navigator.onLine ? 'error' : 'offline', err.message);
      return null;
    }
  }

  async function connectIfConfigured() {
    const cfg = getConfig();
    if (!cfg) {
      setStatus('unconfigured');
      return false;
    }
    if (!navigator.onLine) {
      setStatus('offline');
      return false;
    }
    const sb = await ensureClient();
    if (!sb) return false;
    try {
      const { data, error } = await sb.auth.getSession();
      if (error) throw error;
      user = data && data.session ? data.session.user : null;
      if (user) {
        await pullNow({ force: true });
      } else {
        setStatus('signed_out');
      }
      return true;
    } catch (err) {
      setStatus('error', err.message || 'Auth check failed');
      return false;
    }
  }

  async function signInWithGoogle() {
    const sb = await ensureClient();
    if (!sb) throw new Error('Configure Supabase URL & Anon Key first.');
    if (global.location.protocol === 'file:') {
      throw new Error('Google Sign-In requires http://localhost or GitHub Pages (https://).');
    }
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: cleanRedirectUrl() },
    });
    if (error) throw error;
  }

  async function signInWithMagicLink(email) {
    const clean = String(email || '').trim();
    if (!clean || !clean.includes('@')) throw new Error('Enter a valid email address.');
    const sb = await ensureClient();
    if (!sb) throw new Error('Configure Supabase URL & Anon Key first.');
    const opts = cleanRedirectUrl() ? { emailRedirectTo: cleanRedirectUrl() } : {};
    const { error } = await sb.auth.signInWithOtp({ email: clean, options: opts });
    if (error) throw error;
  }

  async function signOut() {
    clearTimeout(pushTimer);
    pendingPush = false;
    if (client) {
      try { await client.auth.signOut(); } catch (_) {}
    }
    user = null;
    lastSyncedAt = null;
    setStatus(getConfig() ? 'signed_out' : 'unconfigured');
  }

  function schedulePush() {
    pendingPush = true;
    if (!user || !navigator.onLine || !getConfig()) {
      if (!navigator.onLine && status !== 'unconfigured') setStatus('offline');
      return;
    }
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushNow();
    }, PUSH_DEBOUNCE_MS);
  }

  async function pushNow() {
    if (!hooks || !user || !navigator.onLine) return false;
    const sb = await ensureClient();
    if (!sb) return false;
    const localState = hooks.getState();
    const updatedAt = (localState.meta && localState.meta.updatedAt) || new Date().toISOString();
    setStatus('syncing');
    try {
      const { error } = await sb
        .from('planner_state')
        .upsert(
          { user_id: user.id, payload: localState, updated_at: updatedAt },
          { onConflict: 'user_id' }
        );
      if (error) throw error;
      pendingPush = false;
      lastSyncedAt = new Date().toISOString();
      setStatus('synced');
      return true;
    } catch (err) {
      setStatus(navigator.onLine ? 'error' : 'offline', err.message || 'Push failed');
      return false;
    }
  }

  function applyRemoteSafely(remotePayload, remoteUpdatedAt) {
    const S = global.PlannerStorage;
    const localState = hooks.getState();
    // Always preserve a 1-click undo backup of previous local state before overwriting
    S.snapshotForUndo(localState);
    const next = S.hydrateState(remotePayload);
    next.meta = Object.assign({}, next.meta, { updatedAt: remoteUpdatedAt || new Date().toISOString() });
    pendingPush = false;
    pendingConflict = null;
    hooks.onApplyRemote(next);
    lastSyncedAt = new Date().toISOString();
    setStatus('synced');
  }

  async function resolveConflict(choice) {
    if (!pendingConflict) return;
    const c = pendingConflict;
    pendingConflict = null;
    if (choice === 'cloud') {
      applyRemoteSafely(c.remotePayload, c.remoteUpdatedAt);
      if (hooks.onToast) hooks.onToast('Updated from cloud! (Previous local backup saved in Me)');
    } else {
      await pushNow();
      if (hooks.onToast) hooks.onToast('Kept this device and pushed to cloud!');
    }
  }

  async function pullNow(opts) {
    const force = !!(opts && opts.force);
    if (!hooks || !user) return false;
    if (!navigator.onLine) {
      setStatus('offline');
      return false;
    }
    const now = Date.now();
    if (!force && now - lastPullAt < PULL_COOLDOWN_MS) return false;
    lastPullAt = now;

    const sb = await ensureClient();
    if (!sb) return false;
    setStatus('syncing');
    try {
      const { data, error } = await sb
        .from('planner_state')
        .select('payload, updated_at')
        .eq('user_id', user.id)
        .maybeSingle();
      if (error) throw error;

      const localState = hooks.getState();
      if (!data || !data.payload) {
        // First time syncing this account: seed cloud with current local state
        return await pushNow();
      }

      const cloudMs = Date.parse(data.updated_at || 0) || 0;
      const localMs = Date.parse((localState.meta && localState.meta.updatedAt) || 0) || 0;

      if (cloudMs - localMs > CONFLICT_TOLERANCE_MS) {
        if (pendingPush && typeof hooks.onConflict === 'function') {
          pendingConflict = {
            remotePayload: data.payload,
            remoteUpdatedAt: data.updated_at,
            localUpdatedAt: localState.meta && localState.meta.updatedAt,
          };
          setStatus('synced');
          hooks.onConflict(pendingConflict);
          return true;
        }
        applyRemoteSafely(data.payload, data.updated_at);
        if (hooks.onToast) hooks.onToast('Synced newer planner from cloud (local backup kept).');
        return true;
      }

      if (localMs - cloudMs > CONFLICT_TOLERANCE_MS || pendingPush) {
        return await pushNow();
      }

      lastSyncedAt = new Date().toISOString();
      setStatus('synced');
      return true;
    } catch (err) {
      setStatus(navigator.onLine ? 'error' : 'offline', err.message || 'Pull failed');
      return false;
    }
  }

  function init(appHooks) {
    hooks = appHooks;
    global.addEventListener('online', () => {
      if (!getConfig()) return;
      if (user) {
        if (pendingPush) pullNow({ force: true });
        else pullNow({ force: true });
      } else {
        connectIfConfigured();
      }
    });
    global.addEventListener('offline', () => {
      if (getConfig()) setStatus('offline');
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && user && navigator.onLine) {
        pullNow({ force: false });
      }
    });
    global.addEventListener('focus', () => {
      if (user && navigator.onLine) pullNow({ force: false });
    });

    // Periodically refresh relative "Synced · Xm ago" badge
    setInterval(() => {
      if (status === 'synced') notify();
    }, 30000);

    connectIfConfigured();
  }

  global.PlannerSync = {
    init,
    getSnapshot,
    getBadgeInfo,
    saveLocalConfig,
    clearLocalConfig,
    signInWithGoogle,
    signInWithMagicLink,
    signOut,
    schedulePush,
    pushNow,
    pullNow,
    resolveConflict,
  };
})(window);
