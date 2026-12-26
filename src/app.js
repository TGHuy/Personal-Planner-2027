(function (global) {
  'use strict';

  const S = global.PlannerStorage;
  const {
    AREAS,
    getArea,
    uid,
    esc,
    checkSvg,
    fmtAUD,
    D,
    defaultFinance,
    createStarterState,
  } = S;

  let state = S.loadState();

    const ui = {
    tab: 'today',
    selectedDate: D.today(),
    todayMode: 'full', // 'morning' | 'full' | 'evening'
    weekSubView: 'schedule', // 'schedule' | 'meals'
    weekSpan: window.innerWidth < 700 ? 1 : 7, // 1 | 3 | 7
    weekNumbersOpen: false,
    goalAreaFilter: 'all',
    goalQuarterFilter: 'all',
    mapActiveNodeId: null,
    mapPanX: 0,
    mapPanY: 0,
    mapZoom: window.innerWidth < 640 ? 0.62 : 1,
    activeNoteId: (state.notes && state.notes[0] && state.notes[0].id) || null,
    noteSearch: '',
    draggingEventId: null,
    showSyncConfig: false,
    moreTodayOpen: false,
  };

  function save(opts) {
    S.saveState(state, () => {
      toast('Warning: Browser storage is full or blocked — please export a JSON backup!');
    }, opts);
    if ((!opts || !opts.skipSync) && global.PlannerSync) {
      global.PlannerSync.schedulePush();
    }
  }

  function updateSyncBadge() {
    const btn = document.getElementById('sync-status-btn');
    const lbl = document.getElementById('sync-status-label');
    if (!btn || !lbl || !global.PlannerSync) return;
    const snap = global.PlannerSync.getSnapshot();
    const info = snap.badge;
    lbl.textContent = info.label;
    btn.classList.remove('is-muted', 'is-blue', 'is-green', 'is-coral');
    btn.classList.add(`is-${info.tone}`);
    btn.title = snap.lastError ? `Sync error: ${snap.lastError}` : `${info.label} — click to manage Cloud Sync`;
  }

  function openSyncConflictModal(conflict) {
    const remoteDt = conflict.remoteUpdatedAt ? new Date(conflict.remoteUpdatedAt).toLocaleString('en-AU') : 'newer';
    const localDt = conflict.localUpdatedAt ? new Date(conflict.localUpdatedAt).toLocaleString('en-AU') : 'this device';
    openModal(`
      <div class="card-head" style="margin-bottom:0;">
        <span class="micro-label">Cloud Sync Conflict</span>
        <button class="mini-icon-btn" data-action="close-modal">×</button>
      </div>
      <div style="font-size:0.84rem;color:var(--text-dim);line-height:1.5;">
        A newer cloud backup (${esc(remoteDt)}) was found while this device also has unsynced local edits (${esc(localDt)}).
      </div>
      <div style="font-size:0.74rem;color:var(--text-muted);">
        Choosing <strong>Use Cloud</strong> automatically saves a 1-click local backup in Me so nothing is lost.
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;padding-top:4px;">
        <button type="button" class="pill-btn" data-action="sync-resolve-local">Keep This Device &amp; Push</button>
        <button type="button" class="pill-btn pill-btn-blue" data-action="sync-resolve-cloud">Use Cloud (Save Local Backup)</button>
      </div>
    `);
  }

  function renderSyncCard() {
    const snap = global.PlannerSync ? global.PlannerSync.getSnapshot() : {
      configured: false, configSource: 'none', configUrl: '', status: 'unconfigured',
      user: null, lastError: '', badge: { label: 'Offline (Local only)', tone: 'muted' },
    };
    const showCfgForm = !snap.configured || ui.showSyncConfig;

    return `
      <section class="bento-card" id="cloud-sync-card" style="gap:12px;margin-bottom:14px;">
        <div class="card-head" style="margin-bottom:0;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="micro-label">Cloud Sync · PC ↔ Phone (Supabase)</span>
            <span class="sync-badge is-${snap.badge.tone}" style="pointer-events:none;">
              <span class="sync-dot"></span>
              <span>${esc(snap.badge.label)}</span>
            </span>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            ${snap.configured ? `<button type="button" class="pill-btn" data-action="toggle-sync-config">${showCfgForm ? 'Hide Config' : 'Config'}</button>` : ''}
          </div>
        </div>

        ${snap.lastError ? `<div style="font-size:0.78rem;color:var(--coral);">Error: ${esc(snap.lastError)}</div>` : ''}

        ${
          snap.user
            ? `
              <div class="sync-auth-row">
                <span style="font-size:0.82rem;color:var(--text-dim);">Signed in as <strong style="color:var(--text);">${esc(snap.user.email || 'Account')}</strong></span>
                <button type="button" class="pill-btn pill-btn-blue" data-action="sync-now">Sync Now</button>
                <button type="button" class="pill-btn" data-action="sync-sign-out">Sign Out</button>
                ${hasUndoSnapshot() ? `<button type="button" class="pill-btn" style="color:var(--green);" data-action="undo-snapshot">Restore previous local backup</button>` : ''}
              </div>
            `
            : snap.configured
            ? `
              <div style="font-size:0.8rem;color:var(--text-dim);">Sign in on PC and phone with the same account to sync automatically (localStorage always stays instant &amp; offline-first).</div>
              <div class="sync-auth-row">
                <button type="button" class="pill-btn pill-btn-gold" id="sync-google-btn" data-action="sync-google">Sign in with Google</button>
                <form id="sync-magic-form" class="sync-magic-form">
                  <input type="email" name="email" class="ghost-input" placeholder="Or email for Magic Link..." required />
                  <button type="submit" class="pill-btn pill-btn-blue">Send Link</button>
                </form>
              </div>
            `
            : `
              <div style="font-size:0.8rem;color:var(--text-dim);line-height:1.5;">
                Running in <strong>Offline (Local only)</strong> mode. Paste your Supabase Project URL and <code>anon</code> public key below (or into gitignored <code>src/config.js</code>) to enable secure single-user RLS sync. See <code>SETUP_SYNC.md</code>.
              </div>
            `
        }

        ${
          showCfgForm
            ? `
              <form id="sync-config-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;padding-top:4px;border-top:1px solid var(--border);">
                <div>
                  <div class="micro-label" style="margin-bottom:4px;">Supabase Project URL</div>
                  <input type="url" name="url" class="ghost-input" value="${esc(snap.configUrl)}" placeholder="https://your-project.supabase.co" required />
                </div>
                <div>
                  <div class="micro-label" style="margin-bottom:4px;">Supabase Anon Public Key (RLS Protected)</div>
                  <input type="password" name="anonKey" class="ghost-input" placeholder="eyJ..." required />
                </div>
                <div style="grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                  <button type="submit" class="pill-btn pill-btn-blue">Save Connection Locally</button>
                  ${snap.configSource === 'local' ? `<button type="button" class="pill-btn" style="color:var(--coral);" data-action="sync-clear-config">Disconnect</button>` : ''}
                  <span style="font-size:0.72rem;color:var(--text-muted);">Never use service_role keys. Stored in this browser's localStorage only.</span>
                </div>
              </form>
            `
            : ''
        }
      </section>
    `;
  }

  function snapshotForUndo() { S.snapshotForUndo(state); }

  function hasUndoSnapshot() { return S.hasUndoSnapshot(); }

  function ensureDay(iso) {
    if (!state.days[iso]) {
      state.days[iso] = {
        top3: [
          { id: uid('p'), text: '', done: false },
          { id: uid('p'), text: '', done: false },
          { id: uid('p'), text: '', done: false },
        ],
        water: 0,
        sleep: null, // null = not logged yet (no fake defaults!)
        move: 0,
        readingPages: 0,
        mood: 0,
        energy: 0,
        oneLine: '',
      };
    }
    const d = state.days[iso];
    if (!Array.isArray(d.top3) || d.top3.length < 3) {
      d.top3 = Array.isArray(d.top3) ? d.top3 : [];
      while (d.top3.length < 3) d.top3.push({ id: uid('p'), text: '', done: false });
    }
    return d;
  }

  function getWeekModes(iso) {
    const mon = D.weekDates(iso)[0];
    if (!state.weekModes[mon]) {
      const def = Array.isArray(state.profile.defaultWeekModes) && state.profile.defaultWeekModes.length === 7
        ? state.profile.defaultWeekModes
        : ['office', 'wfh', 'office', 'wfh', 'office', 'weekend', 'weekend'];
      return def.slice();
    }
    return state.weekModes[mon];
  }

  function getDayMode(iso) {
    return getWeekModes(iso)[D.dayOfWeekIdx(iso)] || 'office';
  }

  function cycleDayMode(iso) {
    const mon = D.weekDates(iso)[0];
    const idx = D.dayOfWeekIdx(iso);
    const modes = getWeekModes(iso).slice();
    const cur = modes[idx];
    const order = idx >= 5 ? ['weekend', 'wfh', 'office'] : ['office', 'wfh', 'weekend'];
    modes[idx] = order[(order.indexOf(cur) + 1) % order.length];
    state.weekModes[mon] = modes;
    save();
    return modes[idx];
  }

  function streakDays(st) {
    if (st.startDate) return Math.max(0, D.diffDays(st.startDate, D.today()));
    return st.days || 0;
  }

  function computeFinance() {
    const f = state.finance || defaultFinance();
    const net = Number(f.netPayMonthly) || 0;
    const rent = Number(f.rentMonthly) || 0;
    const pct = Math.max(0, Math.min(90, Number(f.savingsPct) || 0));
    const savingsMonthly = net * (pct / 100);
    const savingsAnnual = savingsMonthly * 12;
    const livingMonthly = Math.max(0, net - rent - savingsMonthly);
    const livingWeekly = (livingMonthly * 12) / 52;
    const checkedMonths = Object.values(f.monthlyChecks || {}).filter((m) => m && m.savings).length;
    const ytdSaved = (Number(f.ytdBaseSaved) || 0) + checkedMonths * savingsMonthly;
    const dayNum = new Date().getDate();
    const inPayday = dayNum >= (f.paydayStart || 13) && dayNum <= (f.paydayEnd || 15);
    const monthKey = D.today().slice(0, 7);
    const curMonthChecks = (f.monthlyChecks && f.monthlyChecks[monthKey]) || { rent: false, savings: false, bills: false };
    return {
      configured: net > 0,
      net, rent, pct, savingsMonthly, savingsAnnual, livingMonthly, livingWeekly,
      checkedMonths, ytdSaved, inPayday, monthKey, curMonthChecks,
      paydayStart: f.paydayStart || 13, paydayEnd: f.paydayEnd || 15,
      goalLabel: f.goalLabel || '2027 Savings & ETF Cushion',
    };
  }

  function syncRecurringForWeek(iso) {
    if (!state.recurringRules || !state.recurringRules.length) return;
    const week = D.weekDates(iso);
    let added = false;
    state.recurringRules.forEach((rule) => {
      (rule.days || []).forEach((dowIdx) => {
        const date = week[dowIdx];
        if (!date) return;
        const exists = state.events.some((e) => e.date === date && e.recurringRuleId === rule.id);
        if (!exists) {
          state.events.push({
            id: uid('e'),
            date,
            startHour: rule.startHour,
            duration: rule.duration,
            title: rule.title,
            area: rule.area,
            done: false,
            recurringRuleId: rule.id,
          });
          added = true;
        }
      });
    });
    if (added) save();
  }

  function applyHybridTemplateToWeek(iso) {
    const week = D.weekDates(iso);
    const modes = getWeekModes(iso);
    let added = 0;

    function addIfMissing(date, templateKey, ev) {
      if (!state.events.some((e) => e.date === date && e.templateKey === templateKey)) {
        state.events.push(Object.assign({ id: uid('e'), date, templateKey, done: false }, ev));
        added++;
      }
    }

    week.forEach((date, idx) => {
      const m = modes[idx];
      if (m === 'office') {
        addIfMissing(date, 'office_gym', { startHour: 6.0, duration: 1.5, title: 'Gym → Straight to Office', area: 'health' });
        addIfMissing(date, 'office_work', { startHour: 8.5, duration: 8.5, title: 'Work — Office (8:30–5:00)', area: 'career' });
        addIfMissing(date, 'office_study', { startHour: 19.5, duration: 1.0, title: 'Evening self-study (1h)', area: 'learning' });
      } else if (m === 'wfh') {
        addIfMissing(date, 'wfh_study', { startHour: 6.5, duration: 1.5, title: 'Morning deep study (1.5h)', area: 'learning' });
        addIfMissing(date, 'wfh_work', { startHour: 8.5, duration: 8.5, title: 'Work — WFH (8:30–5:00)', area: 'career' });
      }
      if (idx === 2) {
        addIfMissing(date, 'wed_prep', { startHour: 18.0, duration: 0.75, title: 'Wed Meal Prep — Thu–Fri (45m)', area: 'health' });
      }
      if (idx === 5) {
        addIfMissing(date, 'sat_sport', { startHour: 9.0, duration: 2.0, title: 'Weekend sport & social', area: 'relationships' });
      }
      if (idx === 6) {
        addIfMissing(date, 'sun_prep', { startHour: 16.0, duration: 1.5, title: 'Sunday Meal Prep — Mon–Wed (90m)', area: 'health' });
      }
    });

    syncRecurringForWeek(iso);
    save();
    return added;
  }

  function computeDailyScore(iso) {
    const day = ensureDay(iso);
    const evs = state.events.filter((e) => e.date === iso);
    let earned = 0;
    let max = 0;

    const filledTop = day.top3.filter((p) => p.text.trim());
    max += 30;
    earned += filledTop.length ? (filledTop.filter((p) => p.done).length / Math.max(filledTop.length, 1)) * 30 : 0;

    max += 20;
    if (evs.length) earned += (evs.filter((e) => e.done).length / evs.length) * 20;

    max += 20;
    if (state.habits.length) {
      const doneH = state.habits.filter((h) => h.completions[iso]).length;
      earned += (doneH / state.habits.length) * 20;
    }

    max += 10;
    earned += Math.min(1, (day.water || 0) / (state.profile.waterGoal || 8)) * 10;

    max += 10;
    earned += Math.min(1, (day.move || 0) / (state.profile.moveGoal || 45)) * 10;

    max += 10;
    earned += Math.min(1, (day.readingPages || 0) / (state.profile.readingGoal || 20)) * 6;
    if (day.mood > 0) earned += 2;
    if (day.energy > 0) earned += 2;

    const pct = max ? Math.round((earned / max) * 100) : 0;
    state.pixels = state.pixels || {};
    state.pixels[iso] = pct >= 80 ? 4 : pct >= 55 ? 3 : pct >= 30 ? 2 : pct > 0 ? 1 : 0;
    return pct;
  }

  function toast(msg) {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    while (stack.children.length >= 3) stack.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = 'toast-item';
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 200ms ease';
      setTimeout(() => el.remove(), 220);
    }, 3000);
  }

  function updateBackupBadge() {
    const btn = document.getElementById('backup-nudge-btn');
    if (!btn) return;
    const last = state.meta && state.meta.lastBackupAt;
    if (!last) {
      btn.textContent = 'Backup needed';
      btn.classList.add('is-stale');
      return;
    }
    const daysAgo = Math.floor((Date.now() - new Date(last).getTime()) / 86400000);
    if (daysAgo >= 7) {
      btn.textContent = `Backup (${daysAgo}d ago)`;
      btn.classList.add('is-stale');
    } else {
      btn.textContent = daysAgo === 0 ? 'Backed up today' : `Backed up ${daysAgo}d ago`;
      btn.classList.remove('is-stale');
    }
  }

  async function runSmartBackup() {
    const res = await S.exportBackupFile(state);
    if (res.cancelled) return;
    state.meta.lastBackupAt = new Date().toISOString();
    save();
    updateBackupBadge();
    toast(res.method === 'file' ? 'Saved directly to local backup file!' : 'JSON backup downloaded!');
  }

  /* ---- Upgraded AU Natural-Language Brain Dump Parser ---- */
  function inferArea(text) {
    const t = text.toLowerCase();
    if (/pay|rent|etf|vanguard|super|hecs|budget|save|savings|invest|bank|tax|bill|electricity|transfer|aud|\$/.test(t)) return 'finance';
    if (/gym|run|walk|stretch|dentist|doctor|physio|vitamin|sleep|yoga|swim|workout|meal|prep|cook|grocer|chicken|salmon|rice|pikelet|crumpet|yogurt|protein/.test(t)) return 'health';
    if (/study|read|course|book|podcast|learn|class|system design|revision|algo|notes/.test(t)) return 'learning';
    if (/wfh|office|standup|commute|train|bus|deep work|invoice|client|meeting|roadmap|report|email|pitch|project|work|sprint/.test(t)) return 'career';
    if (/mom|mum|dad|family|friend|dinner|lunch|coffee|call|date|sport|soccer|tennis|run club/.test(t)) return 'relationships';
    if (/flight|trip|travel|flower|photo|music|paint|sketch|art|movie|side project/.test(t)) return 'creative';
    return 'relationships';
  }

  function parseNaturalLine(raw, defaultDate) {
    let text = raw.trim();
    if (!text) return null;

    // 1. Parse time: am/pm OR 24-hour (e.g. 5:30am, 4pm, 14:30, 07:00)
    let startHour = null;
    const ampmMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
    if (ampmMatch) {
      let hr = Number(ampmMatch[1]);
      const min = Number(ampmMatch[2] || 0);
      const ap = ampmMatch[3].toLowerCase();
      if (ap === 'pm' && hr < 12) hr += 12;
      if (ap === 'am' && hr === 12) hr = 0;
      startHour = hr + min / 60;
      text = text.replace(ampmMatch[0], '').trim();
    } else {
      const h24Match = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
      if (h24Match) {
        startHour = Number(h24Match[1]) + Number(h24Match[2]) / 60;
        text = text.replace(h24Match[0], '').trim();
      }
    }

    // 2. Parse duration: hours (1.5h, 2 hrs) OR minutes (30m, 45min, 90 mins)
    let duration = 1;
    const hrMatch = text.match(/\b(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)\b/i);
    const minMatch = text.match(/\b(\d+)\s*(m|min|mins|minute|minutes)\b/i);
    if (hrMatch) {
      duration = Math.max(0.5, Math.min(10, Number(hrMatch[1])));
      text = text.replace(hrMatch[0], '').trim();
    } else if (minMatch) {
      duration = Math.max(0.25, Math.min(6, Number(minMatch[1]) / 60));
      text = text.replace(minMatch[0], '').trim();
    }

    // 3. Parse weekdays or recurring ("every ...")
    const week = D.weekDates(defaultDate);
    const dayMap = { mon: 0, monday: 0, tue: 1, tues: 1, tuesday: 1, wed: 2, wednesday: 2, thu: 3, thur: 3, thurs: 3, thursday: 3, fri: 4, friday: 4, sat: 5, saturday: 5, sun: 6, sunday: 6 };
    const dates = [];
    const isRecurring = /\bevery\b/i.test(text);
    let recurringDays = [];

    if (/\bevery\s+day\b/i.test(text)) {
      text = text.replace(/\bevery\s+day\b/i, '').trim();
      dates.push(...week);
      recurringDays = [0, 1, 2, 3, 4, 5, 6];
    } else {
      let stripped = text.replace(/\bevery\b/gi, '');
      const foundDays = [];
      Object.keys(dayMap).forEach((k) => {
        const re = new RegExp(`\\b${k}\\b`, 'i');
        if (re.test(stripped)) {
          foundDays.push(dayMap[k]);
          stripped = stripped.replace(re, '').trim();
        }
      });
      if (/\btomorrow\b/i.test(stripped)) {
        dates.push(D.add(defaultDate, 1));
        stripped = stripped.replace(/\btomorrow\b/i, '').trim();
      } else if (/\btoday\b/i.test(stripped)) {
        dates.push(defaultDate);
        stripped = stripped.replace(/\btoday\b/i, '').trim();
      } else if (foundDays.length) {
        recurringDays = [...new Set(foundDays)];
        recurringDays.forEach((idx) => dates.push(week[idx]));
      }
      text = stripped;
    }

    const cleanTitle = text.replace(/\s+/g, ' ').replace(/^[-•,:\s]+|[-•,:\s]+$/g, '');
    const title = cleanTitle ? cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1) : raw.trim();
    const area = inferArea(raw);

    if (startHour !== null || dates.length > 0) {
      const targetDates = dates.length ? dates : [defaultDate];
      const ruleId = isRecurring && recurringDays.length ? uid('rec') : null;
      return {
        kind: 'events',
        recurringRule: ruleId ? { id: ruleId, title, area, startHour: startHour ?? 10, duration, days: recurringDays } : null,
        items: targetDates.map((date) => ({
          id: uid('e'),
          date,
          startHour: startHour ?? 10,
          duration,
          title,
          area,
          done: false,
          ...(ruleId ? { recurringRuleId: ruleId } : {}),
        })),
      };
    }
    return { kind: 'todo', item: { id: uid('td'), title, area, done: false } };
  }

  function findNextFreeSlot(iso) {
    const used = state.events.filter((e) => e.date === iso);
    const nowHr = iso === D.today() ? Math.max(6, Math.ceil(new Date().getHours() * 2) / 2) : 9;
    for (let h = nowHr; h <= 21; h += 0.5) {
      const clash = used.some((e) => e.startHour < h + 1 && e.startHour + (e.duration || 1) > h);
      if (!clash) return h;
    }
    return 18;
  }

  /* ---- Rollover Detection ---- */
  function getYesterdayUnfinished() {
    const today = D.today();
    if (ui.selectedDate !== today) return null;
    if (state.meta.dismissedRollovers && state.meta.dismissedRollovers[today]) return null;
    const yest = D.add(today, -1);
    const yDay = state.days[yest];
    const openTop3 = yDay && Array.isArray(yDay.top3) ? yDay.top3.filter((p) => p.text && p.text.trim() && !p.done) : [];
    const openEvents = state.events.filter((e) => e.date === yest && !e.done && !e.templateKey);
    const total = openTop3.length + openEvents.length;
    if (!total) return null;
    return { yest, openTop3, openEvents, total };
  }

  /* ---- Theme & Clock (en-AU) ---- */
  function applyTheme(theme) {
    const t = theme || 'obsidian';
    document.documentElement.setAttribute('data-theme', t);
    document.querySelectorAll('[data-set-theme]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-set-theme') === t);
    });
  }

  function updateClock() {
    const now = new Date();
    const tEl = document.getElementById('clock-time');
    const dEl = document.getElementById('clock-date');
    if (tEl) tEl.textContent = now.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();
    if (dEl) dEl.textContent = `${D.shortDay(D.today())} · ${D.auDate(D.today())}`;
  }

  /* ==========================================================================
     RENDERERS FOR ALL 6 TABS
     ========================================================================== */

  function renderMealPrepCardToday(iso) {
    const dowKeys = ['mon', 'tue', 'wed', 'thu', 'fri'];
    const idx = D.dayOfWeekIdx(iso);
    const slotKey = dowKeys[idx];
    const slot = slotKey ? state.mealPrep.slots[slotKey] : null;
    const nextPrep = idx <= 2
      ? 'Wed ~45m prep (Thu–Fri)'
      : 'Sun ~90m prep (Mon–Wed)';
    const openGroc = (state.mealPrep.groceries || []).filter((g) => !g.done).length;

    return `
      <div class="bento-card">
        <div class="card-head">
          <span class="micro-label">Meal Prep · AU Kitchen</span>
          <button class="pill-btn" data-action="open-meals-tab">Plan &amp; Groceries (${openGroc}) →</button>
        </div>
        ${
          slot
            ? `
              <div style="display:flex;flex-direction:column;gap:6px;font-size:0.82rem;">
                <div style="display:flex;gap:8px;"><span class="tag-pill" style="color:var(--gold);min-width:62px;text-align:center;">BREAKY</span><span>${esc(slot.breakfast)}</span></div>
                <div style="display:flex;gap:8px;"><span class="tag-pill" style="color:var(--green);min-width:62px;text-align:center;">LUNCH</span><span>${esc(slot.lunch)}</span></div>
                <div style="display:flex;gap:8px;"><span class="tag-pill" style="color:var(--blue);min-width:62px;text-align:center;">DINNER</span><span>${esc(slot.dinner)}</span></div>
              </div>
            `
            : `<div style="font-size:0.82rem;color:var(--text-dim);">Weekend flex meals · Prep batch for the week ahead.</div>`
        }
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto;padding-top:10px;font-size:0.74rem;color:var(--text-muted);">
          <span>Next batch: <strong style="color:var(--text-dim);">${nextPrep}</strong></span>
          <span>Sun 90m · Wed 45m</span>
        </div>
      </div>
    `;
  }

  function renderFinancePulseCard() {
    const fin = computeFinance();
    if (!fin.configured) {
      return `
        <div class="bento-card">
          <div class="card-head">
            <span class="micro-label">Finance Pulse · AUD</span>
            <span class="tag-pill" style="color:var(--gold);">Local Only</span>
          </div>
          <div style="font-size:0.84rem;color:var(--text-dim);line-height:1.5;margin-bottom:12px;">
            Enter your monthly net pay, rent, and savings % once—stored strictly on this device (never in git) to track payday transfers (${fin.paydayStart}th–${fin.paydayEnd}th) and weekly spending allowance.
          </div>
          <div style="margin-top:auto;">
            <button class="pill-btn pill-btn-gold" id="setup-finance-btn" data-action="open-finance-modal">Set Up Local AUD Budget</button>
          </div>
        </div>
      `;
    }

    const ytdPct = fin.savingsAnnual > 0 ? Math.min(100, Math.round((fin.ytdSaved / fin.savingsAnnual) * 100)) : 0;
    return `
      <div class="bento-card">
        <div class="card-head">
          <span class="micro-label">Finance Pulse · AUD</span>
          <div style="display:flex;gap:6px;align-items:center;">
            <span class="tag-pill" style="${fin.inPayday ? 'color:var(--green);border-color:var(--green);' : 'color:var(--gold);'}">${fin.inPayday ? 'PAYDAY WINDOW' : `Payday ${fin.paydayStart}th–${fin.paydayEnd}th`}</span>
            <button class="pill-btn" data-action="open-finance-modal">Edit</button>
          </div>
        </div>
        <div class="finance-kpi-grid" style="margin-bottom:10px;">
          <div class="finance-kpi">
            <div class="micro-label">Save (${fin.pct}%)</div>
            <div class="finance-kpi-val display-num" style="color:var(--green);">${fmtAUD(fin.savingsMonthly)}</div>
            <div style="font-size:0.68rem;color:var(--text-muted);">${fmtAUD(fin.savingsAnnual)}/yr</div>
          </div>
          <div class="finance-kpi">
            <div class="micro-label">Weekly Budget</div>
            <div class="finance-kpi-val display-num" style="color:var(--gold);">${fmtAUD(fin.livingWeekly)}</div>
            <div style="font-size:0.68rem;color:var(--text-muted);">${fmtAUD(fin.livingMonthly)}/mo</div>
          </div>
          <div class="finance-kpi">
            <div class="micro-label">Rent</div>
            <div class="finance-kpi-val display-num">${fmtAUD(fin.rent)}</div>
            <div style="font-size:0.68rem;color:var(--text-muted);">per month</div>
          </div>
          <div class="finance-kpi">
            <div class="micro-label">YTD Saved</div>
            <div class="finance-kpi-val display-num" style="color:var(--blue-bright);">${fmtAUD(fin.ytdSaved)}</div>
            <div style="font-size:0.68rem;color:var(--text-muted);">${ytdPct}% of yr</div>
          </div>
        </div>
        <div class="thin-track" style="margin-bottom:9px;"><div class="thin-fill" style="width:${ytdPct}%;"></div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:0.74rem;">
          <span style="color:var(--text-muted);">${esc(fin.monthKey)} payday:</span>
          ${[
            ['rent', 'Rent'],
            ['savings', `${fin.pct}% Saved`],
            ['bills', 'Bills'],
          ].map(([k, lbl]) => `
            <button class="pill-btn ${fin.curMonthChecks[k] ? 'pill-btn-gold' : ''}" data-action="toggle-payday-check" data-key="${k}">
              ${fin.curMonthChecks[k] ? '✓ ' : ''}${lbl}
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderToday() {
    const iso = ui.selectedDate;
    syncRecurringForWeek(iso);
    const day = ensureDay(iso);
    const score = computeDailyScore(iso);
    const dayMode = getDayMode(iso);
    const dayModeLabel = dayMode === 'wfh' ? 'WFH · Study AM' : dayMode === 'office' ? 'Office · Gym AM' : 'Weekend';

    const todayEvents = state.events
      .filter((e) => e.date === iso)
      .sort((a, b) => a.startHour - b.startHour);
    const doneEvents = todayEvents.filter((e) => e.done).length;

    // Auto time-of-day awareness (Morning < 11am, Evening >= 8pm)
    const now = new Date();
    const hrNow = now.getHours();
    const nowDec = hrNow + now.getMinutes() / 60;
    const isActualToday = iso === D.today();
    const isEvening = isActualToday && hrNow >= 20;
    const isSunday = D.dayOfWeekIdx(iso) === 6;
    const greetWord = hrNow < 12 ? 'Good morning' : hrNow < 18 ? 'Good afternoon' : 'Good evening';

    let nextUpHtml = '';
    if (isActualToday) {
      const currentEv = todayEvents.find((e) => !e.done && nowDec >= e.startHour && nowDec < e.startHour + (e.duration || 1));
      const upcomingEv = todayEvents.find((e) => !e.done && e.startHour >= nowDec);
      const pastOpenEv = todayEvents.find((e) => !e.done && e.startHour + (e.duration || 1) <= nowDec);
      if (currentEv) {
        nextUpHtml = `Now: <strong>${esc(currentEv.title)}</strong> (until ${D.formatHourFull(currentEv.startHour + (currentEv.duration || 1))}).`;
      } else if (upcomingEv) {
        nextUpHtml = `Next up: <strong>${esc(upcomingEv.title)}</strong> at ${D.formatHourFull(upcomingEv.startHour)}.`;
      } else if (isEvening) {
        nextUpHtml = `Evening wrap-up · In bed <strong>9:45 pm</strong> · Lights out <strong>10:00 pm</strong> (5 cycles → 5:30 am).`;
      } else if (pastOpenEv) {
        nextUpHtml = `Earlier open: <strong>${esc(pastOpenEv.title)}</strong> (${D.formatHourFull(pastOpenEv.startHour)}).`;
      } else {
        nextUpHtml = 'Schedule clear — enjoy your space.';
      }
    } else {
      const firstOpen = todayEvents.find((e) => !e.done);
      nextUpHtml = firstOpen
        ? `First up: <strong>${esc(firstOpen.title)}</strong> at ${D.formatHourFull(firstOpen.startHour)}.`
        : 'Open day — switch to Week to apply your Hybrid Template.';
    }

    // Score mini ring SVG math
    const r = 32;
    const circ = 2 * Math.PI * r;
    const dashOffset = circ * (1 - score / 100);

    // Quick Log real metrics (no fake defaults)
    const weekDates = D.weekDates(iso);
    const wGoal = state.profile.waterGoal || 8;
    const sleepEntries = weekDates.map((d) => (state.days[d] && typeof state.days[d].sleep === 'number' ? state.days[d].sleep : null));
    const loggedSleeps = sleepEntries.filter((v) => v !== null);
    const sleepAvg = loggedSleeps.length ? (loggedSleeps.reduce((s, v) => s + v, 0) / loggedSleeps.length).toFixed(1) : null;
    const sleepCycleBadge = day.sleep == null
      ? 'Not logged'
      : day.sleep >= 7.5
      ? '5 cycles ✓'
      : day.sleep >= 6.0
      ? '4 cycles (min)'
      : 'Short night';

    const moveGoal = state.profile.moveGoal || 45;
    const rGoal = state.profile.readingGoal || 20;
    const rPages = day.readingPages || 0;
    const weeklyReadingTotal = weekDates.reduce((sum, d) => sum + ((state.days[d] && state.days[d].readingPages) || 0), 0);
    const doneHabits = state.habits.filter((h) => h.completions[iso]).length;
    const openTodos = state.todos.filter((t) => !t.done).length;
    const doneTodos = state.todos.filter((t) => t.done).length;

    // 1-line Meal Prep lunch pill
    const dowKeys = ['mon', 'tue', 'wed', 'thu', 'fri'];
    const mealSlot = state.mealPrep.slots[dowKeys[D.dayOfWeekIdx(iso)]];
    const mealPillText = mealSlot && mealSlot.lunch
      ? `Lunch: ${mealSlot.lunch}`
      : 'Meal Prep: Sun 90m · Wed 45m';

    // Conditional Payday Reminder (ONLY during 13th–15th if configured & unchecked)
    const fin = computeFinance();
    const showPaydayStrip = fin.configured && fin.inPayday && (!fin.curMonthChecks.rent || !fin.curMonthChecks.savings || !fin.curMonthChecks.bills);

    // Rollover banner (only when yesterday has unfinished items)
    const rollover = getYesterdayUnfinished();

    const archiveEntries = Object.keys(state.days)
      .filter((k) => state.days[k] && state.days[k].oneLine && state.days[k].oneLine.trim())
      .sort()
      .reverse()
      .slice(0, 5);

    const featuredGoal = state.goals.find((g) => g.featured) || state.goals[0];
    const top3Placeholders = ['The one thing', 'Then this', 'And this'];
    const moodLabels = ['1', '2', '3', '4', '5'];

    const oneLineInline = `
      <div class="calm-divider"></div>
      <div class="calm-card-section">
        <div class="card-head" style="margin-bottom:0;">
          <span class="micro-label">Evening Line · ${esc(D.shortDay(iso))}</span>
          <span class="micro-meta">Press Enter to save</span>
        </div>
        <form id="oneline-form">
          <input type="text" id="oneline-input" class="ghost-input" value="${esc(day.oneLine || '')}" placeholder="One line worth remembering about today..." />
        </form>
      </div>
    `;

    return `
      <div class="calm-today-wrap">
        ${
          rollover
            ? `
              <div class="rollover-banner" id="rollover-banner" style="margin-bottom:0;">
                <div style="font-size:0.84rem;">
                  <strong>${rollover.total} unfinished item${rollover.total > 1 ? 's' : ''}</strong> from ${esc(D.shortDay(rollover.yest))} (${D.auDate(rollover.yest)}) — carry forward?
                </div>
                <div style="display:flex;gap:8px;">
                  <button class="pill-btn pill-btn-gold" id="rollover-accept-btn" data-action="accept-rollover">Roll Over</button>
                  <button class="pill-btn" data-action="dismiss-rollover">Dismiss</button>
                </div>
              </div>
            `
            : ''
        }

        ${
          showPaydayStrip
            ? `
              <div class="payday-strip">
                <div style="font-size:0.82rem;">
                  <strong style="color:var(--green);">Payday Window (${fin.paydayStart}th–${fin.paydayEnd}th)</strong> · Save ${fmtAUD(fin.savingsMonthly)} (${fin.pct}%) · Weekly budget ${fmtAUD(fin.livingWeekly)}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${[['rent', 'Rent'], ['savings', `${fin.pct}% Saved`], ['bills', 'Bills']].map(([k, lbl]) => `
                    <button class="pill-btn ${fin.curMonthChecks[k] ? 'pill-btn-gold' : ''}" data-action="toggle-payday-check" data-key="${k}">
                      ${fin.curMonthChecks[k] ? '✓ ' : ''}${lbl}
                    </button>
                  `).join('')}
                </div>
              </div>
            `
            : ''
        }

        <!-- ZONE 1: Calm Hero + Universal Quick Capture -->
        <section class="bento-card calm-hero-card">
          <div class="calm-hero-top">
            <div class="calm-hero-left">
              <div class="calm-hero-date-row">
                <div class="hero-date-big display-num" style="font-size:2.55rem;">${esc(D.heroDate(iso))}</div>
                <div class="hero-day-nav">
                  <button class="mini-icon-btn" data-action="shift-day" data-delta="-1" title="Previous day" aria-label="Previous day">‹</button>
                  <button class="mini-icon-btn" data-action="jump-today" title="Jump to today" aria-label="Today">•</button>
                  <button class="mini-icon-btn" data-action="shift-day" data-delta="1" title="Next day" aria-label="Next day">›</button>
                </div>
                <span style="font-size:0.75rem;color:var(--text-muted);" class="tabular">${D.auDate(iso)}</span>
              </div>
              <div class="hero-greeting" style="margin-top:2px;">${greetWord}, ${esc(state.profile.name)}.</div>
              <div class="hero-next-up" style="margin-top:0;">${nextUpHtml}</div>
              <div class="calm-hero-pills">
                <button class="day-mode-badge is-${dayMode}" data-action="cycle-today-mode" title="Click to toggle Office / WFH / Weekend">${dayModeLabel}</button>
                <button class="calm-lunch-pill" data-action="open-meals-tab" title="Open Weekly Meal Prep & Groceries">${esc(mealPillText)} →</button>
                <button class="calm-lunch-pill" id="open-sunday-reset-btn" data-action="open-sunday-reset" style="${isSunday ? 'border-color:var(--gold);color:var(--gold);' : ''}">${isSunday ? '★ Sunday Reset (2m)' : 'Sunday Reset'}</button>
              </div>
            </div>

            <div class="calm-score-mini" title="Today's completion score">
              <svg viewBox="0 0 78 78">
                <circle class="score-ring-bg" cx="39" cy="39" r="${r}" />
                <circle class="score-ring-val" cx="39" cy="39" r="${r}" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}" />
              </svg>
              <div class="score-ring-text">
                <span class="score-pct display-num" id="daily-score-pct">${score}%</span>
              </div>
            </div>
          </div>

          <!-- 1 Universal Quick Capture Bar -->
          <form id="universal-capture-form" class="universal-capture-form">
            <input
              type="text"
              id="universal-capture-input"
              class="universal-capture-input"
              placeholder="Capture anything — 'dentist 14:30 45m', '! Finish PR' (Top 3), or 'buy Greek yogurt'..."
              autocomplete="off"
            />
            <button type="submit" class="pill-btn pill-btn-blue" id="universal-capture-btn" style="padding:10px 18px;">Add</button>
          </form>
        </section>

        <!-- ZONE 2: Clean 2-Column Focus & Daily Rhythm -->
        <section class="calm-main-grid">
          <!-- Left: Top 3 + Today's Schedule -->
          <div class="bento-card" style="padding:18px 20px;">
            <div class="calm-card-section">
              <div class="card-head" style="margin-bottom:2px;">
                <span class="micro-label">Top 3 Priorities</span>
                <span class="micro-meta tabular">${day.top3.filter((p) => p.done).length}/3</span>
              </div>
              <div class="top3-list">
                ${day.top3
                  .map(
                    (p, i) => `
                      <div class="top3-row ${p.done ? 'is-done' : ''}">
                        <button class="circle-check ${p.done ? 'is-done' : ''}" data-action="toggle-top3" data-idx="${i}" aria-label="Toggle priority ${i + 1}">${checkSvg}</button>
                        <input type="text" class="top3-input" data-top3-idx="${i}" value="${esc(p.text)}" placeholder="${top3Placeholders[i]}" />
                      </div>
                    `
                  )
                  .join('')}
              </div>
            </div>

            <div class="calm-divider"></div>

            <div class="calm-card-section">
              <div class="card-head" style="margin-bottom:2px;">
                <span class="micro-label">Today's Schedule</span>
                <span class="micro-meta tabular">${doneEvents} of ${todayEvents.length} · click to edit</span>
              </div>
              <div class="plan-list">
                ${
                  todayEvents.length
                    ? todayEvents
                        .map((ev) => {
                          const a = getArea(ev.area);
                          return `
                            <div class="plan-row ${ev.done ? 'is-done' : ''}">
                              <button class="circle-check ${ev.done ? 'is-done' : ''}" data-action="toggle-event" data-id="${esc(ev.id)}" aria-label="Toggle ${esc(ev.title)}">${checkSvg}</button>
                              <button class="plan-row-main" data-action="edit-event" data-id="${esc(ev.id)}" title="Click to edit time or details">
                                <span class="plan-time">${D.formatHourFull(ev.startHour)}</span>
                                <span class="row-title">${esc(ev.title)}</span>
                              </button>
                              <span class="tag-pill" style="color:${a.color};border-color:${a.color}33;">${a.tag}</span>
                              <button class="row-action-btn" data-action="delete-event" data-id="${esc(ev.id)}" title="Remove">×</button>
                            </div>
                          `;
                        })
                        .join('')
                    : `<div class="empty-hint">Open schedule. Type a time in the bar above or apply your Hybrid Template in Week.</div>`
                }
              </div>
            </div>
          </div>

          <!-- Right: Unified Habits + Compact Quick Log -->
          <div class="bento-card" style="padding:18px 20px;">
            <div class="calm-card-section">
              <div class="card-head" style="margin-bottom:2px;">
                <span class="micro-label">Daily Habits</span>
                <span class="micro-meta tabular">${doneHabits}/${state.habits.length} today</span>
              </div>
              <div class="habit-mini-list">
                ${
                  state.habits.length
                    ? state.habits
                        .map((h) => {
                          const done = !!h.completions[iso];
                          return `
                            <div class="habit-mini-row ${done ? 'is-done' : ''}">
                              <button class="circle-check blue-check ${done ? 'is-done' : ''}" data-action="toggle-habit" data-id="${esc(h.id)}" aria-label="Toggle ${esc(h.name)}">${checkSvg}</button>
                              <button class="habit-mini-name" style="text-align:left;" data-action="edit-habit" data-id="${esc(h.id)}" title="Click to rename">${esc(h.name)}</button>
                              <div class="habit-dots">
                                ${weekDates.map((d) => `<span class="habit-dot ${h.completions[d] ? 'is-on' : ''}"></span>`).join('')}
                              </div>
                              <button class="row-action-btn" data-action="delete-habit" data-id="${esc(h.id)}" title="Delete habit">×</button>
                            </div>
                          `;
                        })
                        .join('')
                    : `<div class="empty-hint">Add 3–4 daily anchors below.</div>`
                }
              </div>
              <form id="quick-habit-form" style="margin-top:4px;">
                <input type="text" id="quick-habit-input" class="ghost-input" style="padding:7px 10px;font-size:0.78rem;" placeholder="+ Add daily habit..." />
              </form>
            </div>

            <div class="calm-divider"></div>

            <div class="calm-card-section">
              <div class="card-head" style="margin-bottom:2px;">
                <span class="micro-label">Quick Log</span>
                <span class="micro-meta">5:30am wake · 9:45pm bed</span>
              </div>
              <div class="quick-log-list">
                <div class="quick-log-row">
                  <div class="quick-log-info">
                    <div class="quick-log-title"><span>Water</span><span class="quick-log-val display-num">${day.water || 0}/${wGoal}</span></div>
                    <div class="thin-track" style="height:4px;margin-top:2px;"><div class="thin-fill" style="width:${Math.min(100, Math.round(((day.water || 0) / wGoal) * 100))}%;"></div></div>
                  </div>
                  <div class="quick-log-actions">
                    <button class="pill-btn" data-action="step-water" data-delta="-1" aria-label="Decrease water">−</button>
                    <button class="pill-btn" id="water-plus-btn" data-action="step-water" data-delta="1" aria-label="Add cup of water">+1</button>
                  </div>
                </div>

                <div class="quick-log-row">
                  <div class="quick-log-info">
                    <div class="quick-log-title">
                      <span>Sleep</span>
                      <span class="quick-log-val display-num">${day.sleep != null ? `${day.sleep.toFixed(1)}h` : '—'}</span>
                      <span style="font-size:0.7rem;color:${day.sleep >= 7.5 ? 'var(--green)' : day.sleep >= 6 ? 'var(--gold)' : 'var(--text-muted)'};">${sleepCycleBadge}</span>
                    </div>
                    <div class="quick-log-sub tabular">${sleepAvg ? `Avg ${sleepAvg}h (${loggedSleeps.length}d) · ` : ''}5 cyc 10:00pm · 4 cyc 11:30pm</div>
                  </div>
                  <div class="quick-log-actions">
                    <button class="pill-btn" data-action="step-sleep" data-delta="-0.5">−0.5</button>
                    <button class="pill-btn" data-action="step-sleep" data-delta="0.5">+0.5</button>
                  </div>
                </div>

                <div class="quick-log-row">
                  <div class="quick-log-info">
                    <div class="quick-log-title"><span>Move</span><span class="quick-log-val display-num">${day.move || 0}/${moveGoal}m</span></div>
                    <div class="thin-track" style="height:4px;margin-top:2px;"><div class="thin-fill" style="width:${Math.min(100, Math.round(((day.move || 0) / moveGoal) * 100))}%;"></div></div>
                  </div>
                  <div class="quick-log-actions">
                    <button class="pill-btn" data-action="step-move" data-delta="-10">−10</button>
                    <button class="pill-btn" id="move-plus10-btn" data-action="step-move" data-delta="15">+15</button>
                  </div>
                </div>

                <div class="quick-log-row">
                  <div class="quick-log-info">
                    <div class="quick-log-title">
                      <span>Read</span>
                      <span class="quick-log-val display-num">${rPages}/${rGoal}p</span>
                    </div>
                    <div class="quick-log-sub tabular">
                      <button style="color:var(--gold);padding:0;font-size:0.7rem;font-weight:600;" data-action="edit-book-title" title="Click to change book">${esc(state.profile.currentBook || 'Atomic Habits')}</button>
                      · ${weeklyReadingTotal}p this wk
                    </div>
                  </div>
                  <div class="quick-log-actions">
                    <button class="pill-btn" data-action="step-reading" data-delta="-5">−5</button>
                    <button class="pill-btn" id="read-plus5-btn" data-action="step-reading" data-delta="5">+5</button>
                  </div>
                </div>

                <div class="compact-checkin-row">
                  <div>
                    <div class="micro-label" style="font-size:0.64rem;">Mood</div>
                    <div class="compact-dots">
                      ${moodLabels.map((lbl, i) => `<button class="compact-dot-btn ${day.mood === i + 1 ? 'is-active' : ''}" data-action="set-checkin" data-field="mood" data-val="${i + 1}">${lbl}</button>`).join('')}
                    </div>
                  </div>
                  <div>
                    <div class="micro-label" style="font-size:0.64rem;">Energy</div>
                    <div class="compact-dots">
                      ${moodLabels.map((lbl, i) => `<button class="compact-dot-btn ${day.energy === i + 1 ? 'is-active' : ''}" data-action="set-checkin" data-field="energy" data-val="${i + 1}">${lbl}</button>`).join('')}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            ${isEvening && !ui.moreTodayOpen ? oneLineInline : ''}
          </div>
        </section>

        <!-- ZONE 3: Collapsible "More Today" Drawer (The List, Streaks, Journal & Goal) -->
        <section>
          <button class="more-today-toggle" id="toggle-more-today-btn" data-action="toggle-more-today" aria-expanded="${ui.moreTodayOpen ? 'true' : 'false'}">
            <span>More Today · ${openTodos} on The List · ${state.streaks.length} Streaks · Journal${featuredGoal ? ` · ${esc(featuredGoal.title.slice(0, 28))}${featuredGoal.title.length > 28 ? '…' : ''}` : ''}</span>
            <span>${ui.moreTodayOpen ? 'Hide ▴' : 'Open ▾'}</span>
          </button>

          ${
            ui.moreTodayOpen
              ? `
                <div class="today-bottom-grid" style="margin-top:12px;">
                  <!-- THE LIST -->
                  <div class="bento-card">
                    <div class="card-head">
                      <span class="micro-label">The List</span>
                      <span class="micro-meta tabular">${openTodos} open · ${doneTodos} done</span>
                    </div>
                    <div class="todo-list">
                      ${
                        state.todos.length
                          ? state.todos
                              .map((td) => {
                                const a = getArea(td.area);
                                return `
                                  <div class="todo-row ${td.done ? 'is-done' : ''}">
                                    <button class="circle-check ${td.done ? 'is-done' : ''}" data-action="toggle-todo" data-id="${esc(td.id)}" aria-label="Toggle ${esc(td.title)}">${checkSvg}</button>
                                    <span class="row-title">${esc(td.title)}</span>
                                    <button class="tag-pill" data-action="cycle-todo-area" data-id="${esc(td.id)}" title="Click to change category" style="color:${a.color};border-color:${a.color}40;">${a.tag}</button>
                                    <button class="row-action-btn" data-action="todo-to-today" data-id="${esc(td.id)}" title="Schedule into next free slot today">+</button>
                                    <button class="row-action-btn" data-action="delete-todo" data-id="${esc(td.id)}" title="Remove">×</button>
                                  </div>
                                `;
                              })
                              .join('')
                          : `<div class="empty-hint">Clear inbox. Type untimed tasks into the capture bar above.</div>`
                      }
                    </div>
                  </div>

                  <!-- STREAKS -->
                  <div class="bento-card">
                    <div class="card-head">
                      <span class="micro-label">Streaks</span>
                      <span class="micro-meta">auto-counted</span>
                    </div>
                    <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px;">
                      ${
                        state.streaks.length
                          ? state.streaks
                              .map((st) => {
                                const days = streakDays(st);
                                const best = Math.max(st.best || 0, days);
                                const ladder = [7, 14, 30, 60, 100, 365];
                                const nextG = ladder.find((n) => n > days) || days + 30;
                                const toGo = Math.max(0, nextG - days);
                                return `
                                  <div class="streak-item">
                                    <div class="streak-days-num display-num">${days}</div>
                                    <div class="streak-info">
                                      <button class="streak-title" style="text-align:left;" data-action="edit-streak" data-id="${esc(st.id)}" title="Click to edit">${esc(st.name)}</button>
                                      <div class="streak-sub tabular">${toGo}d to ${nextG} · best ${best}</div>
                                    </div>
                                    <button class="pill-btn" data-action="reset-streak" data-id="${esc(st.id)}">Slipped</button>
                                    <button class="row-action-btn" data-action="delete-streak" data-id="${esc(st.id)}" title="Delete streak">×</button>
                                  </div>
                                `;
                              })
                              .join('')
                          : `<div class="empty-hint">Track a clean streak below.</div>`
                      }
                    </div>
                    <form id="streak-add-form" style="margin-top:auto;">
                      <input type="text" id="streak-add-input" class="ghost-input" placeholder="Start one: no takeaway lunch" />
                    </form>
                  </div>

                  <!-- ONE LINE A DAY + 2027 GOAL LINK -->
                  <div class="bento-card">
                    <div class="card-head">
                      <span class="micro-label">One Line A Day</span>
                      <button class="pill-btn" data-tab="goals">2027 Goals →</button>
                    </div>
                    <form id="oneline-form">
                      <input type="text" id="oneline-input" class="ghost-input" value="${esc(day.oneLine || '')}" placeholder="What is worth remembering about today?" />
                    </form>
                    <div class="oneline-archive">
                      ${archiveEntries
                        .map(
                          (k) => `
                            <div class="oneline-entry">
                              <span class="oneline-date">${esc(D.shortDateNum(k))}</span>
                              <span>${esc(state.days[k].oneLine)}</span>
                            </div>
                          `
                        )
                        .join('')}
                    </div>
                  </div>
                </div>
              `
              : ''
          }
        </section>
      </div>
    `;
  }

  function renderMealPrepPanel() {
    const days = [
      ['mon', 'Mon · Batch 1'],
      ['tue', 'Tue · Batch 1'],
      ['wed', 'Wed · Batch 1 + Prep'],
      ['thu', 'Thu · Batch 2'],
      ['fri', 'Fri · Batch 2'],
    ];
    return `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="bento-card">
          <div class="card-head">
            <span class="micro-label">Mon–Fri High-Protein Meal Rotation</span>
            <span class="micro-meta">Sun ~90m (Mon–Wed) · Wed ~45m (Thu–Fri)</span>
          </div>
          <div class="meal-slots-grid">
            ${days.map(([key, label]) => {
              const s = state.mealPrep.slots[key] || { breakfast: '', lunch: '', dinner: '' };
              return `
                <div class="meal-day-col">
                  <div class="micro-label" style="color:var(--gold);">${label}</div>
                  <div>
                    <div style="font-size:0.66rem;color:var(--text-muted);margin-bottom:2px;">Breakfast</div>
                    <input type="text" class="ghost-input" style="padding:6px 8px;font-size:0.76rem;" data-meal-day="${key}" data-meal-field="breakfast" value="${esc(s.breakfast)}" />
                  </div>
                  <div>
                    <div style="font-size:0.66rem;color:var(--text-muted);margin-bottom:2px;">Lunch</div>
                    <input type="text" class="ghost-input" style="padding:6px 8px;font-size:0.76rem;" data-meal-day="${key}" data-meal-field="lunch" value="${esc(s.lunch)}" />
                  </div>
                  <div>
                    <div style="font-size:0.66rem;color:var(--text-muted);margin-bottom:2px;">Dinner</div>
                    <input type="text" class="ghost-input" style="padding:6px 8px;font-size:0.76rem;" data-meal-day="${key}" data-meal-field="dinner" value="${esc(s.dinner)}" />
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="today-bottom-grid" style="margin-top:0;">
          <div class="bento-card">
            <div class="card-head">
              <span class="micro-label">Sunday Batch (~90 min)</span>
              <span class="micro-meta">Covers Mon–Wed</span>
            </div>
            <div class="todo-list" style="margin-bottom:10px;">
              ${(state.mealPrep.sunTasks || []).map((t) => `
                <div class="todo-row ${t.done ? 'is-done' : ''}">
                  <button class="circle-check ${t.done ? 'is-done' : ''}" data-action="toggle-prep-item" data-list="sunTasks" data-id="${esc(t.id)}">${checkSvg}</button>
                  <span class="row-title">${esc(t.text)}</span>
                  <button class="row-action-btn" data-action="delete-prep-item" data-list="sunTasks" data-id="${esc(t.id)}">×</button>
                </div>
              `).join('')}
            </div>
            <form data-prep-add="sunTasks" style="margin-top:auto;">
              <input type="text" name="text" class="ghost-input" placeholder="+ Add Sunday prep step..." />
            </form>
          </div>

          <div class="bento-card">
            <div class="card-head">
              <span class="micro-label">Wednesday Batch (~45 min)</span>
              <span class="micro-meta">Covers Thu–Fri</span>
            </div>
            <div class="todo-list" style="margin-bottom:10px;">
              ${(state.mealPrep.wedTasks || []).map((t) => `
                <div class="todo-row ${t.done ? 'is-done' : ''}">
                  <button class="circle-check ${t.done ? 'is-done' : ''}" data-action="toggle-prep-item" data-list="wedTasks" data-id="${esc(t.id)}">${checkSvg}</button>
                  <span class="row-title">${esc(t.text)}</span>
                  <button class="row-action-btn" data-action="delete-prep-item" data-list="wedTasks" data-id="${esc(t.id)}">×</button>
                </div>
              `).join('')}
            </div>
            <form data-prep-add="wedTasks" style="margin-top:auto;">
              <input type="text" name="text" class="ghost-input" placeholder="+ Add Wednesday prep step..." />
            </form>
          </div>

          <div class="bento-card">
            <div class="card-head">
              <span class="micro-label">Grocery Run</span>
              <button class="pill-btn" data-action="clear-done-groceries">Clear done</button>
            </div>
            <div class="todo-list" style="margin-bottom:10px;">
              ${(state.mealPrep.groceries || []).map((t) => `
                <div class="todo-row ${t.done ? 'is-done' : ''}">
                  <button class="circle-check ${t.done ? 'is-done' : ''}" data-action="toggle-prep-item" data-list="groceries" data-id="${esc(t.id)}">${checkSvg}</button>
                  <span class="row-title">${esc(t.text)}</span>
                  <button class="row-action-btn" data-action="delete-prep-item" data-list="groceries" data-id="${esc(t.id)}">×</button>
                </div>
              `).join('')}
            </div>
            <form data-prep-add="groceries" style="margin-top:auto;">
              <input type="text" name="text" class="ghost-input" placeholder="+ Add grocery item..." />
            </form>
          </div>
        </div>
      </div>
    `;
  }

  function renderWeek() {
    syncRecurringForWeek(ui.selectedDate);
    const fullWeek = D.weekDates(ui.selectedDate);
    const modes = getWeekModes(ui.selectedDate);
    const todayIso = D.today();
    const startH = 5; // 5:00 AM
    const endH = 23;  // 11:00 PM
    const hours = Array.from({ length: endH - startH }, (_, i) => i + startH); // 5..22 (slots up to 11pm)
    const rowH = 54;

    // Visible days according to 1 Day / 3 Days / 7 Days selector
    let visibleDays = fullWeek;
    if (ui.weekSpan === 1) {
      visibleDays = [ui.selectedDate];
    } else if (ui.weekSpan === 3) {
      const idx = fullWeek.indexOf(ui.selectedDate);
      const startIdx = Math.max(0, Math.min(4, idx >= 0 ? idx : 0));
      visibleDays = fullWeek.slice(startIdx, startIdx + 3);
    }

    const weekEvents = state.events.filter((e) => fullWeek.includes(e.date));
    const totalHours = weekEvents.reduce((s, e) => s + (e.duration || 1), 0);
    const doneBlocks = weekEvents.filter((e) => e.done).length;
    const weekHabitChecks = fullWeek.reduce((s, d) => s + state.habits.filter((h) => h.completions[d]).length, 0);
    const wfhCount = modes.slice(0, 5).filter((m) => m === 'wfh').length;
    const officeCount = modes.slice(0, 5).filter((m) => m === 'office').length;

    const now = new Date();
    const nowDec = now.getHours() + now.getMinutes() / 60;
    const nowTop = nowDec >= startH && nowDec <= endH ? Math.round((nowDec - startH) * rowH) : null;
    const colMin = visibleDays.length === 1 ? '240px' : visibleDays.length === 3 ? '105px' : '132px';
    const gridCols = `62px repeat(${visibleDays.length}, minmax(${colMin}, 1fr))`;

    return `
      <div class="week-toolbar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <button class="mini-icon-btn" data-action="shift-day" data-delta="${ui.weekSpan === 1 ? -1 : -7}" aria-label="Previous">‹</button>
          <span style="font-weight:700;font-size:0.92rem;">${esc(D.shortDay(fullWeek[0]))} – ${esc(D.shortDay(fullWeek[6]))}</span>
          <button class="mini-icon-btn" data-action="shift-day" data-delta="${ui.weekSpan === 1 ? 1 : 7}" aria-label="Next">›</button>
          <button class="pill-btn" data-action="jump-today">Today</button>
          <div class="seg-tabs">
            <button class="seg-tab ${ui.weekSubView === 'schedule' ? 'is-active' : ''}" data-action="set-week-subview" data-view="schedule">Schedule</button>
            <button class="seg-tab ${ui.weekSubView === 'meals' ? 'is-active' : ''}" data-action="set-week-subview" data-view="meals">Meal Prep</button>
          </div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          ${ui.weekSubView === 'schedule' ? `
            <div class="seg-tabs" aria-label="Week span">
              <button class="seg-tab ${ui.weekSpan === 1 ? 'is-active' : ''}" data-action="set-week-span" data-span="1">1D</button>
              <button class="seg-tab ${ui.weekSpan === 3 ? 'is-active' : ''}" data-action="set-week-span" data-span="3">3D</button>
              <button class="seg-tab ${ui.weekSpan === 7 ? 'is-active' : ''}" data-action="set-week-span" data-span="7">7D</button>
            </div>
            <button class="pill-btn pill-btn-gold" id="apply-hybrid-btn" data-action="apply-hybrid-template" title="Populate Office/WFH blocks for this week">Apply Hybrid (${officeCount} Off · ${wfhCount} WFH)</button>
            <button class="pill-btn" data-action="open-sunday-reset">Sunday Reset</button>
          ` : ''}
        </div>
      </div>

      ${
        ui.weekSubView === 'meals'
          ? renderMealPrepPanel()
          : `
            <form id="week-nl-form" class="week-nl-form" style="max-width:none;margin-bottom:12px;">
              <input type="text" id="week-nl-input" class="ghost-input" placeholder="Quick add: e.g. Gym every mon wed fri 6am 1.5h · Dentist Thu 14:30 45m" />
              <button type="submit" class="pill-btn pill-btn-blue">+ Schedule</button>
            </form>

            <div class="week-grid-wrap">
              <div class="week-header-row" style="grid-template-columns:${gridCols};">
                <div style="padding:10px 8px;font-size:0.68rem;color:var(--text-muted);text-align:right;text-transform:uppercase;">5am–11pm</div>
                ${visibleDays
                  .map((iso) => {
                    const dt = D.parse(iso);
                    const m = getDayMode(iso);
                    const mTxt = m === 'wfh' ? 'WFH' : m === 'office' ? 'OFFICE' : 'WKND';
                    return `
                      <div class="week-day-head ${iso === todayIso ? 'is-today' : ''}" style="flex-direction:column;gap:5px;">
                        <div style="display:flex;justify-content:space-between;width:100%;align-items:baseline;">
                          <span class="dow">${dt.toLocaleDateString('en-AU', { weekday: 'short' })}</span>
                          <span class="dnum display-num">${dt.getDate()}</span>
                        </div>
                        <button class="day-mode-badge is-${m}" style="width:100%;justify-content:center;padding:2px 6px;" data-action="cycle-week-day-mode" data-date="${iso}" title="Click to switch Office / WFH / Weekend">${mTxt}</button>
                      </div>
                    `;
                  })
                  .join('')}
              </div>

              <div class="week-body-grid" style="grid-template-columns:${gridCols};">
                <div class="week-time-col">
                  ${hours.map((h) => `<div class="week-time-cell">${D.formatHour(h)}</div>`).join('')}
                </div>

                ${visibleDays
                  .map((iso) => {
                    const dayEvents = state.events
                      .filter((e) => e.date === iso)
                      .sort((a, b) => a.startHour - b.startHour);
                    const positioned = dayEvents.map((ev) => {
                      const start = ev.startHour;
                      const end = ev.startHour + (ev.duration || 1);
                      const overlaps = dayEvents.filter(
                        (o) => o.startHour < end && o.startHour + (o.duration || 1) > start
                      );
                      const colIdx = overlaps.findIndex((o) => o.id === ev.id);
                      const colCount = Math.max(1, overlaps.length);
                      return { ev, colIdx, colCount };
                    });
                    return `
                      <div class="week-day-col" data-week-day="${iso}">
                        ${hours
                          .map(
                            (h) => `
                              <div class="week-slot-half" data-slot-date="${iso}" data-slot-hour="${h}" title="Add at ${D.formatHourFull(h)}"></div>
                              <div class="week-slot-half is-half" data-slot-date="${iso}" data-slot-hour="${h + 0.5}" title="Add at ${D.formatHourFull(h + 0.5)}"></div>
                            `
                          )
                          .join('')}
                        ${iso === todayIso && nowTop !== null ? `<div class="week-now-line" style="top:${nowTop}px;"></div>` : ''}
                        ${positioned
                          .map(({ ev, colIdx, colCount }) => {
                            const a = getArea(ev.area);
                            const clampedStart = Math.max(startH, Math.min(endH - 0.5, ev.startHour));
                            const top = (clampedStart - startH) * rowH + 2;
                            const height = Math.max(26, (ev.duration || 1) * rowH - 5);
                            const widthPct = 100 / colCount;
                            const leftStyle = `calc(${(colIdx * widthPct).toFixed(2)}% + 3px)`;
                            const widthStyle = `calc(${widthPct.toFixed(2)}% - 6px)`;
                            return `
                              <div
                                class="week-event-block ${ev.done ? 'is-done' : ''}"
                                draggable="true"
                                data-event-id="${esc(ev.id)}"
                                style="top:${top}px;height:${height}px;left:${leftStyle};width:${widthStyle};right:auto;border-left-color:${a.color};background:color-mix(in srgb, ${a.color} 15%, var(--surface-solid));"
                              >
                                <div class="week-event-title">${esc(ev.title)}</div>
                                <div class="week-event-time">${D.formatHourFull(ev.startHour)} · ${ev.duration}h</div>
                              </div>
                            `;
                          })
                          .join('')}
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </div>

            <div class="week-footer-bar">
              <span style="font-size:0.78rem;color:var(--text-muted);">Tap a day badge to toggle Office/WFH · Drag blocks in 30-min snaps · Click any block to edit.</span>
              <button class="pill-btn" id="toggle-week-numbers" data-action="toggle-week-numbers">
                THE WEEK IN NUMBERS ${ui.weekNumbersOpen ? '▴' : '▾'}
              </button>
            </div>

            ${
              ui.weekNumbersOpen
                ? `
                  <div class="week-numbers-drawer">
                    <div class="bento-card"><span class="micro-label">Scheduled Time</span><div class="display-num" style="font-size:2rem;margin-top:6px;color:var(--gold);">${totalHours.toFixed(1)}h</div></div>
                    <div class="bento-card"><span class="micro-label">Blocks Done</span><div class="display-num" style="font-size:2rem;margin-top:6px;color:var(--blue);">${doneBlocks}/${weekEvents.length}</div></div>
                    <div class="bento-card"><span class="micro-label">Habit Check-ins</span><div class="display-num" style="font-size:2rem;margin-top:6px;color:var(--green);">${weekHabitChecks}</div></div>
                    <div class="bento-card"><span class="micro-label">Hybrid Split</span><div class="display-num" style="font-size:2rem;margin-top:6px;">${officeCount} Off · ${wfhCount} WFH</div></div>
                  </div>
                `
                : ''
            }
          `
      }
    `;
  }

  function renderGoals() {
    const goalProgress = (g) => (g.milestones && g.milestones.length ? Math.round((g.milestones.filter((m) => m.done).length / g.milestones.length) * 100) : 0);

    const filtered = state.goals.filter((g) => {
      if (ui.goalAreaFilter !== 'all' && g.area !== ui.goalAreaFilter) return false;
      if (ui.goalQuarterFilter !== 'all') {
        const matchQ = g.quarter === ui.goalQuarterFilter || g.quarter === 'Full Year' || (g.milestones || []).some((m) => m.quarter === ui.goalQuarterFilter);
        if (!matchQ) return false;
      }
      return true;
    });

    return `
      <div class="week-toolbar">
        <div>
          <div class="micro-label">2027 Vision &amp; Milestones</div>
          <div style="font-size:1.35rem;font-weight:700;margin-top:2px;">${esc(state.profile.motto)}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${['all', 'Q1', 'Q2', 'Q3', 'Q4']
            .map((q) => `<button class="pill-btn ${ui.goalQuarterFilter === q ? 'pill-btn-gold' : ''}" data-action="filter-goal-q" data-q="${q}">${q === 'all' ? 'All 2027' : q}</button>`)
            .join('')}
          <button class="pill-btn pill-btn-blue" id="new-goal-btn" data-action="open-new-goal">+ New Goal</button>
        </div>
      </div>

      <div class="goals-areas-strip">
        ${AREAS.map((a) => {
          const ag = state.goals.filter((g) => g.area === a.id);
          const avg = ag.length ? Math.round(ag.reduce((s, g) => s + goalProgress(g), 0) / ag.length) : 0;
          return `
            <button class="area-stat-card ${ui.goalAreaFilter === a.id ? 'is-active' : ''}" data-action="filter-goal-area" data-area="${ui.goalAreaFilter === a.id ? 'all' : a.id}">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span style="width:9px;height:9px;border-radius:50%;background:${a.color};"></span>
                <span class="tabular" style="font-size:0.78rem;font-weight:700;color:${a.color};">${avg}%</span>
              </div>
              <div style="font-size:0.8rem;font-weight:600;min-height:2.4em;display:flex;align-items:center;">${esc(a.label)}</div>
              <div class="thin-track"><div class="thin-fill" style="width:${avg}%;background:${a.color};"></div></div>
            </button>
          `;
        }).join('')}
      </div>

      ${
        filtered.length
          ? `
            <div class="goals-cards-grid">
              ${filtered
                .map((g) => {
                  const a = getArea(g.area);
                  const pct = goalProgress(g);
                  return `
                    <article class="bento-card" style="gap:11px;">
                      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
                        <div>
                          <div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;">
                            <span class="tag-pill" style="color:${a.color};border-color:${a.color}44;">${esc(a.label)}</span>
                            <span class="tag-pill">${esc(g.quarter)}</span>
                          </div>
                          <div style="font-size:1.05rem;font-weight:700;">${esc(g.title)}</div>
                          ${g.why ? `<div style="font-size:0.78rem;color:var(--text-dim);font-style:italic;margin-top:3px;">“${esc(g.why)}”</div>` : ''}
                        </div>
                        <div style="display:flex;gap:4px;">
                          <button class="mini-icon-btn" data-action="edit-goal" data-id="${esc(g.id)}" title="Edit goal">✎</button>
                          <button class="mini-icon-btn" data-action="feature-goal" data-id="${esc(g.id)}" title="${g.featured ? 'Featured on Today' : 'Feature on Today'}" style="${g.featured ? 'color:var(--gold);border-color:var(--gold);' : ''}">★</button>
                          <button class="mini-icon-btn" data-action="delete-goal" data-id="${esc(g.id)}" title="Remove goal">×</button>
                        </div>
                      </div>
                      <div>
                        <div style="display:flex;justify-content:space-between;font-size:0.74rem;color:var(--text-dim);margin-bottom:5px;">
                          <span>Progress</span><strong class="tabular" style="color:${a.color};">${pct}%</strong>
                        </div>
                        <div class="thin-track"><div class="thin-fill" style="width:${pct}%;background:${a.color};"></div></div>
                      </div>
                      <div style="display:flex;flex-direction:column;gap:6px;">
                        ${(g.milestones || [])
                          .map(
                            (m) => `
                              <div class="milestone-row ${m.done ? 'is-done' : ''}">
                                <button class="circle-check ${m.done ? 'is-done' : ''}" data-action="toggle-milestone" data-gid="${esc(g.id)}" data-mid="${esc(m.id)}">${checkSvg}</button>
                                <span style="flex:1;">${esc(m.text)}</span>
                                <span class="tag-pill">${esc(m.quarter)}</span>
                                <button class="row-action-btn" data-action="delete-milestone" data-gid="${esc(g.id)}" data-mid="${esc(m.id)}">×</button>
                              </div>
                            `
                          )
                          .join('')}
                      </div>
                      <form data-add-ms-form="${esc(g.id)}" style="display:flex;gap:6px;margin-top:auto;">
                        <input type="text" name="text" class="ghost-input" placeholder="+ Add milestone..." required />
                        <select name="quarter" class="ghost-input" style="width:74px;"><option>Q1</option><option>Q2</option><option>Q3</option><option>Q4</option></select>
                        <button type="submit" class="pill-btn">Add</button>
                      </form>
                    </article>
                  `;
                })
                .join('')}
            </div>
          `
          : `<div class="bento-card"><div class="empty-hint">No 2027 goals match this filter yet. Click <strong>+ New Goal</strong> to add one.</div></div>`
      }
    `;
  }

  function renderMaps() {
    const activeNode = ui.mapActiveNodeId ? state.focusMap.nodes.find((n) => n.id === ui.mapActiveNodeId) : null;
    const centerTitle = activeNode ? activeNode.title : state.focusMap.centerTitle;
    const centerSub = activeNode ? `${activeNode.children.length} sub-focuses` : `${state.focusMap.nodes.length} areas`;

    const satellites = activeNode
      ? activeNode.children.map((label, idx) => ({
          kind: 'leaf',
          key: String(idx),
          title: label,
          sub: 'Click to rename',
          color: activeNode.color,
        }))
      : state.focusMap.nodes.map((n) => ({
          kind: 'branch',
          key: n.id,
          title: n.title,
          sub: `${n.children.length} branches`,
          color: n.color,
        }));

    const radius = activeNode ? 210 : 220;
    const positioned = satellites.map((s, i) => {
      const angle = (Math.PI * 2 * i) / Math.max(satellites.length, 1) - Math.PI / 2;
      return Object.assign({}, s, {
        x: Math.round(Math.cos(angle) * radius),
        y: Math.round(Math.sin(angle) * radius),
      });
    });

    return `
      <section class="bento-card map-stage-card">
        <div class="map-overlay-top">
          <div style="display:flex;gap:8px;align-items:center;">
            ${
              activeNode
                ? `<button class="pill-btn pill-btn-gold" id="map-back-btn" data-action="map-zoom-root">← Back to 2027 Focus</button>`
                : `<span class="tag-pill" style="padding:6px 12px;font-size:0.74rem;color:var(--gold);">Interactive 2027 Focus Mind-Map</span>`
            }
            ${
              activeNode
                ? `<button class="pill-btn pill-btn-blue" id="map-add-child-btn" data-action="map-add-child">+ Add Bubble</button>`
                : ''
            }
          </div>
          <button class="pill-btn" data-action="map-rename-center">Rename Center</button>
        </div>

        <div class="map-viewport" id="map-viewport">
          <div class="map-world" id="map-world" style="transform:translate(${ui.mapPanX}px, ${ui.mapPanY}px) scale(${ui.mapZoom});">
            <svg class="map-lines-svg" viewBox="-450 -350 900 700">
              ${positioned
                .map(
                  (p) => `<line x1="0" y1="0" x2="${p.x}" y2="${p.y}" stroke="${p.color}" stroke-opacity="0.45" stroke-width="1.6" stroke-dasharray="5 5" />`
                )
                .join('')}
            </svg>

            <button
              class="map-orb is-center"
              style="${activeNode ? `border-color:${activeNode.color};box-shadow:0 0 42px ${activeNode.color}55;` : ''}"
              data-action="${activeNode ? 'map-zoom-root' : 'map-rename-center'}"
            >
              <span class="map-orb-title">${esc(centerTitle)}</span>
              <span class="map-orb-sub">${esc(centerSub)}</span>
            </button>

            ${positioned
              .map(
                (p) => `
                  <button
                    class="map-orb ${p.kind === 'branch' ? 'is-branch' : 'is-leaf'}"
                    style="left:${p.x}px;top:${p.y}px;border-color:${p.color}88;box-shadow:0 0 24px ${p.color}22;"
                    data-action="${p.kind === 'branch' ? 'map-expand-node' : 'map-edit-leaf'}"
                    data-key="${esc(p.key)}"
                  >
                    <span class="map-orb-title" style="color:${p.color};">${esc(p.title)}</span>
                    <span class="map-orb-sub">${esc(p.sub)}</span>
                  </button>
                `
              )
              .join('')}
          </div>
        </div>

        <div class="map-overlay-bottom">
          <span class="map-hint">Click a bubble to zoom or rename it. Drag to move around. Scroll to zoom.</span>
          <div style="display:flex;gap:6px;">
            <button class="pill-btn" data-action="map-zoom" data-delta="-0.15">−</button>
            <button class="pill-btn" data-action="map-zoom-reset">Fit</button>
            <button class="pill-btn" data-action="map-zoom" data-delta="0.15">+</button>
          </div>
        </div>
      </section>
    `;
  }

  function renderNotes() {
    const q = ui.noteSearch.toLowerCase().trim();
    const list = state.notes.filter((n) => !q || n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q));
    let active = state.notes.find((n) => n.id === ui.activeNoteId) || list[0] || null;
    if (active) ui.activeNoteId = active.id;

    return `
      <section class="notes-layout">
        <div class="bento-card" style="gap:10px;">
          <div class="card-head" style="margin-bottom:4px;">
            <span class="micro-label">Notes</span>
            <button class="pill-btn pill-btn-blue" id="new-note-btn" data-action="add-note">+ New</button>
          </div>
          <input type="text" id="note-search-input" class="ghost-input" value="${esc(ui.noteSearch)}" placeholder="Search notes..." />
          <div style="display:flex;flex-direction:column;gap:7px;overflow-y:auto;">
            ${list
              .map((n) => {
                const a = getArea(n.area);
                return `
                  <button class="note-list-item ${active && n.id === active.id ? 'is-active' : ''}" data-action="select-note" data-id="${esc(n.id)}" data-note-item="${esc(n.id)}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                      <strong style="font-size:0.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(n.title || 'Untitled Note')}</strong>
                      <span style="width:7px;height:7px;border-radius:50%;background:${a.color};flex-shrink:0;"></span>
                    </div>
                    <span class="note-preview" style="font-size:0.74rem;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(n.body.split('\n')[0] || 'Empty note')}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="bento-card">
          ${
            active
              ? `
                <div class="card-head">
                  <div style="display:flex;gap:8px;align-items:center;">
                    <select id="note-area-select" class="ghost-input" style="width:auto;padding:5px 10px;font-size:0.76rem;">
                      ${AREAS.map((a) => `<option value="${a.id}" ${a.id === active.area ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}
                    </select>
                    <span class="micro-meta">Updated ${esc(D.auDate(active.updatedAt || D.today()))}</span>
                  </div>
                  <button class="pill-btn" data-action="delete-note" data-id="${esc(active.id)}">Delete</button>
                </div>
                <input type="text" id="note-title-editor" class="note-editor-title" value="${esc(active.title)}" placeholder="Note title..." />
                <textarea id="note-body-editor" class="note-editor-body" placeholder="Write freely...">${esc(active.body)}</textarea>
              `
              : `<div style="margin:auto;text-align:center;color:var(--text-muted);">Create a note to capture ideas, reflections, or lists.</div>`
          }
        </div>
      </section>
    `;
  }

  function renderRadarSvg() {
    const cx = 165, cy = 152, maxR = 104;
    const n = AREAS.length;
    const pt = (idx, ratio) => {
      const ang = (Math.PI * 2 * idx) / n - Math.PI / 2;
      return [cx + Math.cos(ang) * maxR * ratio, cy + Math.sin(ang) * maxR * ratio];
    };

    const rings = [0.25, 0.5, 0.75, 1.0].map((r) => {
      const pts = AREAS.map((_, i) => pt(i, r).map((v) => v.toFixed(1)).join(',')).join(' ');
      return `<polygon points="${pts}" fill="none" stroke="var(--border-strong)" stroke-opacity="0.45" stroke-width="1" />`;
    });

    const axes = AREAS.map((a, i) => {
      const [x, y] = pt(i, 1);
      const [lx, ly] = pt(i, 1.22);
      return `
        <line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-width="1" />
        <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="var(--text-dim)" font-size="11" font-weight="600">${esc(a.label.split(' ')[0])}</text>
      `;
    });

    const targetPts = AREAS.map((a, i) => pt(i, (state.lifeBalance[a.id]?.target || 8) / 10).map((v) => v.toFixed(1)).join(',')).join(' ');
    const scorePts = AREAS.map((a, i) => pt(i, (state.lifeBalance[a.id]?.score || 5) / 10).map((v) => v.toFixed(1)).join(',')).join(' ');
    const dots = AREAS.map((a, i) => {
      const [x, y] = pt(i, (state.lifeBalance[a.id]?.score || 5) / 10);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="var(--blue-bright)" stroke="var(--surface-solid)" stroke-width="1.5" />`;
    });

    return `
      <svg viewBox="0 0 330 304" style="width:100%;max-width:340px;height:auto;">
        ${rings.join('')}
        ${axes.join('')}
        <polygon points="${targetPts}" fill="none" stroke="var(--gold)" stroke-opacity="0.55" stroke-dasharray="4 4" stroke-width="1.4" />
        <polygon points="${scorePts}" fill="var(--blue)" fill-opacity="0.26" stroke="var(--blue-bright)" stroke-width="2.2" style="filter:drop-shadow(0 0 10px color-mix(in srgb, var(--blue) 45%, transparent));" />
        ${dots.join('')}
      </svg>
    `;
  }

  function renderMe() {
    // Full 2027 coverage: Mon 21/12/2026 through Fri 31/12/2027 (376 days, includes Dec 31, 2027!)
    const pixelDays = [];
    const startDt = new Date(2026, 11, 21);
    const endDt = new Date(2027, 11, 31);
    for (let dt = new Date(startDt); dt <= endDt; dt.setDate(dt.getDate() + 1)) {
      const iso = D.toISO(dt);
      const lvl = (state.pixels && state.pixels[iso]) || 0;
      pixelDays.push({ iso, lvl });
    }

    const avgBalance = (
      AREAS.reduce((s, a) => s + (state.lifeBalance[a.id]?.score || 5), 0) / AREAS.length
    ).toFixed(1);

    const lastBackupLabel = state.meta && state.meta.lastBackupAt
      ? `Last backup: ${D.auDate(state.meta.lastBackupAt.slice(0, 10))}`
      : 'Not backed up yet';

    return `
      <section class="me-top-grid">
        <div class="bento-card">
          <div class="card-head">
            <span class="micro-label">Life Balance Sliders</span>
            <span class="micro-meta tabular">Click target to edit · Avg ${avgBalance}/10</span>
          </div>
          <div>
            ${AREAS.map((a) => {
              const entry = state.lifeBalance[a.id] || { score: 6, target: 8 };
              return `
                <div class="pillar-row">
                  <span class="pillar-name" style="color:${a.color};">${esc(a.label)}</span>
                  <button class="pillar-base" style="border:1px solid var(--border);border-radius:6px;padding:2px 4px;color:var(--gold);" data-action="cycle-pillar-target" data-area="${a.id}" title="Click to adjust target (1–10)">${entry.target}</button>
                  <div class="seg-slider" role="group" aria-label="${esc(a.label)} score">
                    ${Array.from({ length: 10 }, (_, idx) => {
                      const val = idx + 1;
                      return `<button class="seg-pill ${val <= entry.score ? 'is-filled' : ''}" data-action="set-pillar" data-area="${a.id}" data-val="${val}" title="${a.label}: ${val}/10" aria-label="Set ${a.label} to ${val}"></button>`;
                    }).join('')}
                  </div>
                  <span class="pillar-score">${entry.score}</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="bento-card">
          <div class="card-head">
            <span class="micro-label">Live Balance Radar</span>
            <span class="micro-meta"><span style="color:var(--blue-bright);">● Current</span> · <span style="color:var(--gold);">--- Target</span></span>
          </div>
          <div class="radar-wrap">${renderRadarSvg()}</div>
        </div>
      </section>

      <section class="bento-card" style="margin-bottom:14px;">
        <div class="card-head">
          <span class="micro-label">Year in Pixels · Full 2027 (01/01/2027 – 31/12/2027)</span>
          <span class="micro-meta">Click any day to open it in Today</span>
        </div>
        <div class="pixels-scroll">
          <div class="pixels-grid">
            ${pixelDays
              .map(
                (p) => `<button class="pixel-sq ${p.lvl ? `lvl-${p.lvl}` : ''}" data-action="jump-date" data-date="${p.iso}" title="${D.shortDay(p.iso)} (${D.auDate(p.iso)}) · Level ${p.lvl}/4"></button>`
              )
              .join('')}
          </div>
        </div>
      </section>

      <section style="margin-bottom:14px;">
        ${renderFinancePulseCard()}
      </section>

      ${renderSyncCard()}

      <section class="bento-card" style="gap:14px;">
        <div class="card-head" style="margin-bottom:0;">
          <span class="micro-label">Personalize, Theme &amp; Smart Backups</span>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <div class="theme-dots" title="Quick palette switch">
              <button class="theme-dot ${state.profile.theme === 'obsidian' ? 'is-active' : ''}" data-set-theme="obsidian" style="background:#0D121B;" title="Obsidian Midnight" aria-label="Obsidian Midnight theme"></button>
              <button class="theme-dot ${state.profile.theme === 'botanical-dark' ? 'is-active' : ''}" data-set-theme="botanical-dark" style="background:#1E4A39;" title="Fresh Botanical Night" aria-label="Fresh Botanical Night theme"></button>
              <button class="theme-dot ${state.profile.theme === 'botanical-linen' ? 'is-active' : ''}" data-set-theme="botanical-linen" style="background:#EAE2D1;" title="Fresh Botanical Linen" aria-label="Fresh Botanical Linen theme"></button>
            </div>
            <span class="micro-meta">${lastBackupLabel} · 100% local</span>
          </div>
        </div>
        <form id="me-prefs-form" class="me-settings-grid">
          <div>
            <div class="micro-label" style="margin-bottom:5px;">Your Name</div>
            <input type="text" id="pref-name" class="ghost-input" value="${esc(state.profile.name)}" />
          </div>
          <div>
            <div class="micro-label" style="margin-bottom:5px;">2027 Motto</div>
            <input type="text" id="pref-motto" class="ghost-input" value="${esc(state.profile.motto)}" />
          </div>
          <div>
            <div class="micro-label" style="margin-bottom:5px;">Visual Palette</div>
            <select id="pref-theme" class="ghost-input">
              <option value="obsidian" ${state.profile.theme === 'obsidian' ? 'selected' : ''}>Obsidian Midnight (Reel Style)</option>
              <option value="botanical-dark" ${state.profile.theme === 'botanical-dark' ? 'selected' : ''}>Fresh Botanical Night</option>
              <option value="botanical-linen" ${state.profile.theme === 'botanical-linen' ? 'selected' : ''}>Fresh Botanical Linen</option>
            </select>
          </div>
          <div>
            <div class="micro-label" style="margin-bottom:5px;">Daily Water Goal (cups)</div>
            <input type="number" id="pref-water" class="ghost-input" min="4" max="16" value="${state.profile.waterGoal || 8}" />
          </div>
          <div>
            <div class="micro-label" style="margin-bottom:5px;">Daily Move Goal (mins)</div>
            <input type="number" id="pref-move" class="ghost-input" min="10" max="180" value="${state.profile.moveGoal || 45}" />
          </div>
          <div>
            <div class="micro-label" style="margin-bottom:5px;">Daily Reading Goal (pages)</div>
            <input type="number" id="pref-reading" class="ghost-input" min="5" max="150" value="${state.profile.readingGoal || 20}" />
          </div>
          <div style="grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding-top:4px;">
            <button type="submit" class="pill-btn pill-btn-gold">Save Preferences</button>
            <button type="button" class="pill-btn pill-btn-blue" data-action="quick-backup">Save Backup File (JSON)</button>
            <button type="button" class="pill-btn" data-action="import-json">Import JSON</button>
            <button type="button" class="pill-btn" data-action="open-finance-modal">Configure AUD Budget</button>
            ${hasUndoSnapshot() ? `<button type="button" class="pill-btn" style="color:var(--green);" data-action="undo-snapshot">Undo Last Reset/Import</button>` : ''}
            <button type="button" class="pill-btn" data-action="reset-starter">Restore Sample</button>
            <button type="button" class="pill-btn" style="color:var(--coral);" data-action="clear-all">Start Blank</button>
          </div>
        </form>
      </section>
    `;
  }

  /* ---- Master Render ---- */
  function render() {
    applyTheme(state.profile.theme);
    updateBackupBadge();
    updateSyncBadge();
    const brand = document.getElementById('brand-title');
    if (brand) brand.textContent = `${(state.profile.name || 'MY').toUpperCase()}'S 2027 PLANNER`;

    document.querySelectorAll('[data-tab]').forEach((el) => {
      if (el.classList.contains('nav-pill') || el.classList.contains('mobile-nav-btn')) {
        el.classList.toggle('is-active', el.getAttribute('data-tab') === ui.tab);
      }
    });

    const root = document.getElementById('view-root');
    if (ui.tab === 'today') root.innerHTML = renderToday();
    else if (ui.tab === 'week') root.innerHTML = renderWeek();
    else if (ui.tab === 'goals') root.innerHTML = renderGoals();
    else if (ui.tab === 'maps') root.innerHTML = renderMaps();
    else if (ui.tab === 'notes') root.innerHTML = renderNotes();
    else if (ui.tab === 'me') root.innerHTML = renderMe();

    if (ui.tab === 'week' && ui.weekSubView === 'schedule') attachWeekDragHandlers();
    if (ui.tab === 'maps') attachMapPanZoom();
  }

  /* ---- Modals ---- */
  function openModal(html) {
    const bd = document.getElementById('modal-backdrop');
    document.getElementById('modal-box').innerHTML = html;
    bd.hidden = false;
    const inp = bd.querySelector('input:not([type="hidden"]), select, textarea');
    if (inp) setTimeout(() => inp.focus(), 30);
  }
  function closeModal() { document.getElementById('modal-backdrop').hidden = true; }

  function openConfirmModal({ title, message, confirmLabel, danger, onConfirmAction }) {
    openModal(`
      <div class="card-head" style="margin-bottom:0;">
        <span class="micro-label">${esc(title)}</span>
        <button class="mini-icon-btn" data-action="close-modal">×</button>
      </div>
      <div style="font-size:0.86rem;color:var(--text-dim);line-height:1.5;">${esc(message)}</div>
      <div style="font-size:0.74rem;color:var(--text-muted);">A safety snapshot is saved automatically before proceeding so you can undo in Me.</div>
      <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:4px;">
        <button type="button" class="pill-btn" data-action="close-modal">Cancel</button>
        <button type="button" class="pill-btn ${danger ? '' : 'pill-btn-blue'}" style="${danger ? 'color:var(--coral);border-color:var(--coral);' : ''}" data-action="${esc(onConfirmAction)}">${esc(confirmLabel)}</button>
      </div>
    `);
  }

  function openEventModal(ev) {
    const isEdit = !!(ev && ev.id);
    const cur = Object.assign({ date: ui.selectedDate, startHour: 9, duration: 1, title: '', area: 'career', done: false }, ev || {});
    const startOpts = [];
    for (let h = 5; h <= 22.5; h += 0.5) {
      const selected = Math.abs(cur.startHour - h) < 0.05 ? 'selected' : '';
      startOpts.push(`<option value="${h}" ${selected}>${D.formatHourFull(h)}</option>`);
    }
    const durValues = [0.5, 0.75, 1, 1.5, 2, 3, 4, 8.5];
    const durLabels = { 0.5: '30 mins', 0.75: '45 mins', 1: '1 hour', 1.5: '1.5 hours', 2: '2 hours', 3: '3 hours', 4: '4 hours', 8.5: '8.5 hours (workday)' };
    openModal(`
      <div class="card-head" style="margin-bottom:0;">
        <span class="micro-label">${isEdit ? 'Edit Plan Block' : 'Schedule Plan Block'}</span>
        <button class="mini-icon-btn" data-action="close-modal">×</button>
      </div>
      <form id="modal-event-form" style="display:flex;flex-direction:column;gap:11px;">
        <input type="hidden" name="id" value="${esc(cur.id || '')}" />
        <input type="text" name="title" class="ghost-input" value="${esc(cur.title)}" placeholder="What are you planning?" required />
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <input type="date" name="date" class="ghost-input" value="${esc(cur.date)}" />
          <select name="area" class="ghost-input">${AREAS.map((a) => `<option value="${a.id}" ${a.id === cur.area ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}</select>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <select name="startHour" class="ghost-input">${startOpts.join('')}</select>
          <select name="duration" class="ghost-input">
            ${durValues.map((v) => `<option value="${v}" ${Math.abs((cur.duration || 1) - v) < 0.05 ? 'selected' : ''}>${durLabels[v]}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:0.8rem;color:var(--text-dim);">
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" name="done" ${cur.done ? 'checked' : ''} /> Completed
          </label>
          ${!isEdit ? `<label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" name="repeatWeekly" /> Repeat weekly on this day</label>` : ''}
        </div>
        <div style="display:flex;justify-content:space-between;gap:8px;padding-top:6px;">
          ${isEdit ? `<button type="button" class="pill-btn" style="color:var(--coral);" data-action="delete-event-modal" data-id="${esc(cur.id)}">Delete</button>` : '<span></span>'}
          <div style="display:flex;gap:8px;">
            <button type="button" class="pill-btn" data-action="close-modal">Cancel</button>
            <button type="submit" class="pill-btn pill-btn-blue">Save</button>
          </div>
        </div>
      </form>
    `);
  }

  function openGoalModal(existing) {
    const isEdit = !!(existing && existing.id);
    const cur = Object.assign({ title: '', area: 'career', quarter: 'Full Year', why: '' }, existing || {});
    openModal(`
      <div class="card-head" style="margin-bottom:0;">
        <span class="micro-label">${isEdit ? 'Edit 2027 Goal' : 'Add 2027 Goal'}</span>
        <button class="mini-icon-btn" data-action="close-modal">×</button>
      </div>
      <form id="modal-goal-form" style="display:flex;flex-direction:column;gap:11px;">
        <input type="hidden" name="id" value="${esc(cur.id || '')}" />
        <input type="text" name="title" class="ghost-input" value="${esc(cur.title)}" placeholder="e.g., Run a half marathon (21.1 km)" required />
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <select name="area" class="ghost-input">${AREAS.map((a) => `<option value="${a.id}" ${a.id === cur.area ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}</select>
          <select name="quarter" class="ghost-input">
            ${['Full Year', 'Q1', 'Q2', 'Q3', 'Q4'].map((q) => `<option value="${q}" ${q === cur.quarter ? 'selected' : ''}>${q === 'Full Year' ? 'Full Year 2027' : q}</option>`).join('')}
          </select>
        </div>
        <input type="text" name="why" class="ghost-input" value="${esc(cur.why || '')}" placeholder="Why this matters to you..." />
        ${!isEdit ? `<textarea name="milestones" class="brain-textarea" placeholder="Milestones (one per line)"></textarea>` : ''}
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="pill-btn" data-action="close-modal">Cancel</button>
          <button type="submit" class="pill-btn pill-btn-blue">${isEdit ? 'Update Goal' : 'Save Goal'}</button>
        </div>
      </form>
    `);
  }

  function openFinanceModal() {
    const f = state.finance || defaultFinance();
    openModal(`
      <div class="card-head" style="margin-bottom:0;">
        <span class="micro-label">Finance Pulse · Local AUD Setup</span>
        <button class="mini-icon-btn" data-action="close-modal">×</button>
      </div>
      <div style="font-size:0.76rem;color:var(--text-muted);">Stored strictly in your browser's localStorage (never in git).</div>
      <form id="modal-finance-form" style="display:flex;flex-direction:column;gap:10px;">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div>
            <div class="micro-label" style="margin-bottom:4px;">Net Pay / Month (AUD)</div>
            <input type="number" step="0.01" min="0" name="netPayMonthly" class="ghost-input" value="${f.netPayMonthly || ''}" placeholder="e.g. 4500" required />
          </div>
          <div>
            <div class="micro-label" style="margin-bottom:4px;">Rent / Month (AUD)</div>
            <input type="number" step="0.01" min="0" name="rentMonthly" class="ghost-input" value="${f.rentMonthly || ''}" placeholder="e.g. 1200" />
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
          <div>
            <div class="micro-label" style="margin-bottom:4px;">Savings Goal (%)</div>
            <input type="number" step="1" min="0" max="80" name="savingsPct" class="ghost-input" value="${f.savingsPct ?? 20}" />
          </div>
          <div>
            <div class="micro-label" style="margin-bottom:4px;">Payday Start</div>
            <input type="number" min="1" max="31" name="paydayStart" class="ghost-input" value="${f.paydayStart ?? 13}" />
          </div>
          <div>
            <div class="micro-label" style="margin-bottom:4px;">Payday End</div>
            <input type="number" min="1" max="31" name="paydayEnd" class="ghost-input" value="${f.paydayEnd ?? 15}" />
          </div>
        </div>
        <div>
          <div class="micro-label" style="margin-bottom:4px;">YTD Starting Saved (AUD, optional)</div>
          <input type="number" step="0.01" min="0" name="ytdBaseSaved" class="ghost-input" value="${f.ytdBaseSaved || ''}" placeholder="0" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:4px;">
          <button type="button" class="pill-btn" data-action="close-modal">Cancel</button>
          <button type="submit" class="pill-btn pill-btn-gold">Save Locally</button>
        </div>
      </form>
    `);
  }

  function openSundayResetModal() {
    const curWeek = D.weekDates(ui.selectedDate);
    const nextWeekMon = D.add(curWeek[0], 7);
    const nextModes = getWeekModes(nextWeekMon);
    const rev = state.weeklyReviews[curWeek[0]] || { win: '', adjust: '' };

    const weekEvs = state.events.filter((e) => curWeek.includes(e.date));
    const doneEvs = weekEvs.filter((e) => e.done).length;
    const habitMax = state.habits.length * 7;
    const habitDone = curWeek.reduce((s, d) => s + state.habits.filter((h) => h.completions[d]).length, 0);
    const habitPct = habitMax ? Math.round((habitDone / habitMax) * 100) : 0;
    const sleepLogged = curWeek.map((d) => state.days[d] && state.days[d].sleep).filter((v) => typeof v === 'number');
    const nights5Cyc = sleepLogged.filter((v) => v >= 7.5).length;
    const dLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

    openModal(`
      <div class="card-head" style="margin-bottom:0;">
        <span class="micro-label">2-Minute Sunday Reset · ${D.auDate(curWeek[0])}</span>
        <button class="mini-icon-btn" data-action="close-modal">×</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center;">
        <div class="finance-kpi"><div class="micro-label">Blocks</div><div class="finance-kpi-val display-num" style="color:var(--blue);">${doneEvs}/${weekEvs.length}</div></div>
        <div class="finance-kpi"><div class="micro-label">Habits</div><div class="finance-kpi-val display-num" style="color:var(--green);">${habitPct}%</div></div>
        <div class="finance-kpi"><div class="micro-label">5-Cyc Sleep</div><div class="finance-kpi-val display-num" style="color:var(--gold);">${nights5Cyc}/${sleepLogged.length || 0}</div></div>
      </div>
      <form id="modal-sunday-reset-form" style="display:flex;flex-direction:column;gap:10px;">
        <input type="hidden" name="weekMon" value="${esc(curWeek[0])}" />
        <input type="hidden" name="nextWeekMon" value="${esc(nextWeekMon)}" />
        <div>
          <div class="micro-label" style="margin-bottom:4px;">1. Biggest Win This Week</div>
          <input type="text" name="win" class="ghost-input" value="${esc(rev.win)}" placeholder="e.g., Hit all 3 office-morning gym sessions" />
        </div>
        <div>
          <div class="micro-label" style="margin-bottom:4px;">2. One Tweak for Next Week</div>
          <input type="text" name="adjust" class="ghost-input" value="${esc(rev.adjust)}" placeholder="e.g., Phone off by 9:45pm on Wed" />
        </div>
        <div>
          <div class="micro-label" style="margin-bottom:6px;">3. Next Week WFH Days (${D.auDate(nextWeekMon)} – ${D.auDate(D.add(nextWeekMon, 4))})</div>
          <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:5px;">
            ${dLabels.map((lbl, idx) => {
              const m = nextModes[idx];
              return `<button type="button" class="day-mode-badge is-${m}" style="justify-content:center;padding:6px 4px;" data-action="toggle-next-week-mode" data-mon="${nextWeekMon}" data-idx="${idx}">${lbl}<br/>${m === 'wfh' ? 'WFH' : 'OFF'}</button>`;
            }).join('')}
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;padding-top:4px;">
          <button type="button" class="pill-btn pill-btn-gold" data-action="apply-next-week-template" data-mon="${nextWeekMon}">Apply Hybrid Template to Next Week</button>
          <button type="button" class="pill-btn" data-action="quick-backup">Save JSON Backup</button>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="pill-btn" data-action="close-modal">Close</button>
          <button type="submit" class="pill-btn pill-btn-blue">Save Reset</button>
        </div>
      </form>
    `);
  }

  /* ---- Week Drag-and-Drop Handlers (30-min snapping) ---- */
  function attachWeekDragHandlers() {
    document.querySelectorAll('.week-event-block').forEach((el) => {
      el.addEventListener('dragstart', (e) => {
        ui.draggingEventId = el.getAttribute('data-event-id');
        el.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', ui.draggingEventId);
        }
      });
      el.addEventListener('dragend', () => {
        el.classList.remove('is-dragging');
        document.querySelectorAll('.is-drop-target').forEach((s) => s.classList.remove('is-drop-target'));
      });
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const ev = state.events.find((x) => x.id === el.getAttribute('data-event-id'));
        if (ev) openEventModal(ev);
      });
    });

    document.querySelectorAll('.week-slot-half').forEach((slot) => {
      slot.addEventListener('dragover', (e) => {
        e.preventDefault();
        slot.classList.add('is-drop-target');
      });
      slot.addEventListener('dragleave', () => slot.classList.remove('is-drop-target'));
      slot.addEventListener('drop', (e) => {
        e.preventDefault();
        slot.classList.remove('is-drop-target');
        const id = (e.dataTransfer && e.dataTransfer.getData('text/plain')) || ui.draggingEventId;
        const ev = state.events.find((x) => x.id === id);
        if (ev) {
          ev.date = slot.getAttribute('data-slot-date');
          ev.startHour = Number(slot.getAttribute('data-slot-hour'));
          save();
          render();
          toast(`Moved "${ev.title}" → ${D.shortDay(ev.date)} ${D.formatHourFull(ev.startHour)}`);
        }
      });
      slot.addEventListener('click', () => {
        openEventModal({
          date: slot.getAttribute('data-slot-date'),
          startHour: Number(slot.getAttribute('data-slot-hour')),
        });
      });
    });
  }

  /* ---- Interactive Radial Map Pan & Zoom ---- */
  function attachMapPanZoom() {
    const vp = document.getElementById('map-viewport');
    const world = document.getElementById('map-world');
    if (!vp || !world) return;
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;

    vp.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      dragging = true;
      sx = e.clientX; sy = e.clientY;
      ox = ui.mapPanX; oy = ui.mapPanY;
      world.classList.add('is-panning');
      vp.setPointerCapture(e.pointerId);
    });
    vp.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      ui.mapPanX = ox + (e.clientX - sx);
      ui.mapPanY = oy + (e.clientY - sy);
      world.style.transform = `translate(${ui.mapPanX}px, ${ui.mapPanY}px) scale(${ui.mapZoom})`;
    });
    vp.addEventListener('pointerup', () => {
      dragging = false;
      world.classList.remove('is-panning');
    });
    vp.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.1 : 0.1;
      ui.mapZoom = Math.max(0.45, Math.min(1.8, Number((ui.mapZoom + delta).toFixed(2))));
      world.style.transform = `translate(${ui.mapPanX}px, ${ui.mapPanY}px) scale(${ui.mapZoom})`;
    }, { passive: false });
  }

  /* ---- Global Event Delegation ---- */
  document.addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') return closeModal();

    const themeBtn = e.target.closest('[data-set-theme]');
    if (themeBtn) {
      state.profile.theme = themeBtn.getAttribute('data-set-theme');
      save();
      applyTheme(state.profile.theme);
      toast(`Switched palette to ${themeBtn.title}`);
      return;
    }

    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) {
      ui.tab = tabBtn.getAttribute('data-tab');
      if (ui.tab === 'maps') {
        ui.mapPanX = 0; ui.mapPanY = 0;
        ui.mapZoom = window.innerWidth < 640 ? 0.62 : 1;
      }
      if (ui.tab === 'week' && window.innerWidth < 700 && ui.weekSpan === 7) {
        ui.weekSpan = 1;
      }
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }

    const el = e.target.closest('[data-action]');
    if (!el) return;
    const act = el.getAttribute('data-action');
    const day = ensureDay(ui.selectedDate);

    switch (act) {
      case 'close-modal':
        closeModal();
        break;
      case 'set-today-mode':
        ui.todayMode = el.getAttribute('data-mode');
        render();
        break;
      case 'toggle-more-today':
        ui.moreTodayOpen = !ui.moreTodayOpen;
        render();
        break;
      case 'edit-book-title':
        openModal(`
          <div class="card-head" style="margin-bottom:0;"><span class="micro-label">Current Book</span><button class="mini-icon-btn" data-action="close-modal">×</button></div>
          <form id="modal-book-form" style="display:flex;flex-direction:column;gap:12px;">
            <input type="text" name="book" class="ghost-input" value="${esc(state.profile.currentBook || 'Atomic Habits')}" placeholder="Book title..." required />
            <div style="display:flex;justify-content:flex-end;gap:8px;"><button type="button" class="pill-btn" data-action="close-modal">Cancel</button><button type="submit" class="pill-btn pill-btn-blue">Save</button></div>
          </form>
        `);
        break;
      case 'cycle-today-mode': {
        const next = cycleDayMode(ui.selectedDate);
        render();
        toast(`${D.shortDay(ui.selectedDate)} set to ${next.toUpperCase()}.`);
        break;
      }
      case 'cycle-week-day-mode': {
        const dIso = el.getAttribute('data-date');
        const next = cycleDayMode(dIso);
        render();
        toast(`${D.shortDay(dIso)} → ${next.toUpperCase()}`);
        break;
      }
      case 'set-week-subview':
        ui.weekSubView = el.getAttribute('data-view');
        render();
        break;
      case 'open-meals-tab':
        ui.tab = 'week';
        ui.weekSubView = 'meals';
        render();
        window.scrollTo({ top: 0, behavior: 'instant' });
        break;
      case 'set-week-span':
        ui.weekSpan = Number(el.getAttribute('data-span'));
        render();
        break;
      case 'apply-hybrid-template': {
        const count = applyHybridTemplateToWeek(ui.selectedDate);
        render();
        toast(count ? `Applied ${count} hybrid blocks to this week!` : 'Hybrid template already applied to this week.');
        break;
      }
      case 'accept-rollover': {
        const ro = getYesterdayUnfinished();
        if (ro) {
          const todayDay = ensureDay(D.today());
          ro.openTop3.forEach((p) => {
            const emptySlot = todayDay.top3.find((x) => !x.text.trim());
            if (emptySlot) { emptySlot.text = p.text; emptySlot.done = false; }
            else state.todos.unshift({ id: uid('td'), title: p.text, area: inferArea(p.text), done: false });
          });
          ro.openEvents.forEach((ev) => {
            state.todos.unshift({ id: uid('td'), title: ev.title, area: ev.area, done: false });
          });
          state.meta.dismissedRollovers[D.today()] = true;
          save(); render();
          toast(`Rolled over ${ro.total} item${ro.total > 1 ? 's' : ''} cleanly.`);
        }
        break;
      }
      case 'dismiss-rollover':
        state.meta.dismissedRollovers[D.today()] = true;
        save(); render();
        break;
      case 'open-sunday-reset':
        openSundayResetModal();
        break;
      case 'toggle-next-week-mode': {
        const mon = el.getAttribute('data-mon');
        const idx = Number(el.getAttribute('data-idx'));
        const cur = getWeekModes(mon).slice();
        cur[idx] = cur[idx] === 'wfh' ? 'office' : 'wfh';
        state.weekModes[mon] = cur;
        save();
        openSundayResetModal();
        break;
      }
      case 'apply-next-week-template': {
        const mon = el.getAttribute('data-mon');
        const count = applyHybridTemplateToWeek(mon);
        toast(count ? `Scheduled ${count} hybrid blocks for next week!` : 'Next week already populated.');
        break;
      }
      case 'open-finance-modal':
        openFinanceModal();
        break;
      case 'toggle-payday-check': {
        const k = el.getAttribute('data-key');
        const mk = D.today().slice(0, 7);
        state.finance.monthlyChecks[mk] = Object.assign({ rent: false, savings: false, bills: false }, state.finance.monthlyChecks[mk] || {});
        state.finance.monthlyChecks[mk][k] = !state.finance.monthlyChecks[mk][k];
        save(); render();
        break;
      }
      case 'toggle-prep-item': {
        const list = state.mealPrep[el.getAttribute('data-list')];
        const item = list && list.find((x) => x.id === el.getAttribute('data-id'));
        if (item) { item.done = !item.done; save(); render(); }
        break;
      }
      case 'delete-prep-item': {
        const key = el.getAttribute('data-list');
        if (state.mealPrep[key]) {
          state.mealPrep[key] = state.mealPrep[key].filter((x) => x.id !== el.getAttribute('data-id'));
          save(); render();
        }
        break;
      }
      case 'clear-done-groceries':
        state.mealPrep.groceries = (state.mealPrep.groceries || []).filter((g) => !g.done);
        save(); render();
        break;
      case 'shift-day':
        ui.selectedDate = D.add(ui.selectedDate, Number(el.getAttribute('data-delta')));
        render();
        break;
      case 'jump-today':
        ui.selectedDate = D.today();
        render();
        break;
      case 'jump-date':
        ui.selectedDate = el.getAttribute('data-date');
        ui.tab = 'today';
        render();
        break;
      case 'insert-chip': {
        const ta = document.getElementById('brain-dump-input');
        if (ta) {
          const t = el.getAttribute('data-text');
          ta.value = ta.value.trim() ? `${ta.value.trim()}\n${t}` : t;
          ta.focus();
        }
        break;
      }
      case 'sort-brain-dump': {
        const ta = document.getElementById('brain-dump-input');
        // Split strictly on newlines so commas inside grocery/meal lists stay intact!
        const lines = (ta ? ta.value : '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        if (!lines.length) {
          toast('Type 1 thought per line first, e.g. "gym every mon wed fri 6am 1.5h"');
          return;
        }
        let evCount = 0, tdCount = 0, recCount = 0;
        lines.forEach((line) => {
          const parsed = parseNaturalLine(line, ui.selectedDate);
          if (!parsed) return;
          if (parsed.kind === 'events') {
            if (parsed.recurringRule) { state.recurringRules.push(parsed.recurringRule); recCount++; }
            state.events.push(...parsed.items);
            evCount += parsed.items.length;
          } else {
            state.todos.unshift(parsed.item);
            tdCount++;
          }
        });
        save();
        render();
        toast(`Sorted! ${evCount} scheduled${recCount ? ` (${recCount} weekly rule)` : ''} · ${tdCount} on The List.`);
        break;
      }
      case 'toggle-top3': {
        const idx = Number(el.getAttribute('data-idx'));
        day.top3[idx].done = !day.top3[idx].done;
        save(); render();
        if (day.top3[idx].done) toast('Priority checked off — score boosted!');
        break;
      }
      case 'toggle-event': {
        const ev = state.events.find((x) => x.id === el.getAttribute('data-id'));
        if (ev) { ev.done = !ev.done; save(); render(); }
        break;
      }
      case 'edit-event': {
        const ev = state.events.find((x) => x.id === el.getAttribute('data-id'));
        if (ev) openEventModal(ev);
        break;
      }
      case 'delete-event':
        state.events = state.events.filter((x) => x.id !== el.getAttribute('data-id'));
        save(); render();
        break;
      case 'delete-event-modal':
        state.events = state.events.filter((x) => x.id !== el.getAttribute('data-id'));
        save(); closeModal(); render();
        break;
      case 'toggle-todo': {
        const td = state.todos.find((x) => x.id === el.getAttribute('data-id'));
        if (td) { td.done = !td.done; save(); render(); }
        break;
      }
      case 'cycle-todo-area': {
        const td = state.todos.find((x) => x.id === el.getAttribute('data-id'));
        if (td) {
          const idx = AREAS.findIndex((a) => a.id === td.area);
          td.area = AREAS[(idx + 1) % AREAS.length].id;
          save(); render();
        }
        break;
      }
      case 'todo-to-today': {
        const td = state.todos.find((x) => x.id === el.getAttribute('data-id'));
        if (td) {
          const freeSlot = findNextFreeSlot(ui.selectedDate);
          state.events.push({ id: uid('e'), date: ui.selectedDate, startHour: freeSlot, duration: 1, title: td.title, area: td.area, done: td.done });
          state.todos = state.todos.filter((x) => x.id !== td.id);
          save(); render();
          toast(`Scheduled "${td.title}" at ${D.formatHourFull(freeSlot)}.`);
        }
        break;
      }
      case 'delete-todo':
        state.todos = state.todos.filter((x) => x.id !== el.getAttribute('data-id'));
        save(); render();
        break;
      case 'step-water': {
        const next = Math.max(0, Math.min((state.profile.waterGoal || 8) + 4, (day.water || 0) + Number(el.getAttribute('data-delta'))));
        day.water = next;
        save(); render();
        break;
      }
      case 'step-sleep': {
        const base = typeof day.sleep === 'number' ? day.sleep : 7.0;
        day.sleep = Math.max(0, Math.min(14, Number((base + Number(el.getAttribute('data-delta'))).toFixed(1))));
        save(); render();
        break;
      }
      case 'step-move':
        day.move = Math.max(0, (day.move || 0) + Number(el.getAttribute('data-delta')));
        save(); render();
        break;
      case 'step-reading':
        day.readingPages = Math.max(0, (day.readingPages || 0) + Number(el.getAttribute('data-delta')));
        save(); render();
        break;
      case 'toggle-habit': {
        const h = state.habits.find((x) => x.id === el.getAttribute('data-id'));
        if (h) {
          if (h.completions[ui.selectedDate]) delete h.completions[ui.selectedDate];
          else h.completions[ui.selectedDate] = true;
          save(); render();
        }
        break;
      }
      case 'edit-habit': {
        const h = state.habits.find((x) => x.id === el.getAttribute('data-id'));
        if (!h) break;
        openModal(`
          <div class="card-head" style="margin-bottom:0;"><span class="micro-label">Edit Habit</span><button class="mini-icon-btn" data-action="close-modal">×</button></div>
          <form id="modal-edit-habit" style="display:flex;flex-direction:column;gap:12px;">
            <input type="hidden" name="id" value="${esc(h.id)}" />
            <input type="text" name="name" class="ghost-input" value="${esc(h.name)}" required />
            <div style="display:flex;justify-content:flex-end;gap:8px;"><button type="button" class="pill-btn" data-action="close-modal">Cancel</button><button type="submit" class="pill-btn pill-btn-blue">Save</button></div>
          </form>
        `);
        break;
      }
      case 'delete-habit':
        state.habits = state.habits.filter((x) => x.id !== el.getAttribute('data-id'));
        save(); render();
        break;
      case 'set-checkin': {
        const field = el.getAttribute('data-field');
        day[field] = Number(el.getAttribute('data-val'));
        save(); render();
        break;
      }
      case 'edit-streak': {
        const st = state.streaks.find((x) => x.id === el.getAttribute('data-id'));
        if (!st) break;
        openModal(`
          <div class="card-head" style="margin-bottom:0;"><span class="micro-label">Edit Streak</span><button class="mini-icon-btn" data-action="close-modal">×</button></div>
          <form id="modal-edit-streak" style="display:flex;flex-direction:column;gap:11px;">
            <input type="hidden" name="id" value="${esc(st.id)}" />
            <input type="text" name="name" class="ghost-input" value="${esc(st.name)}" required />
            <div>
              <div class="micro-label" style="margin-bottom:4px;">Start Date</div>
              <input type="date" name="startDate" class="ghost-input" value="${esc(st.startDate || D.today())}" />
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px;"><button type="button" class="pill-btn" data-action="close-modal">Cancel</button><button type="submit" class="pill-btn pill-btn-blue">Save</button></div>
          </form>
        `);
        break;
      }
      case 'reset-streak': {
        const st = state.streaks.find((x) => x.id === el.getAttribute('data-id'));
        if (st) {
          const cur = streakDays(st);
          if (cur > (st.best || 0)) st.best = cur;
          st.startDate = D.today();
          save(); render(); toast('Fresh start — tomorrow is Day 1.');
        }
        break;
      }
      case 'delete-streak':
        state.streaks = state.streaks.filter((x) => x.id !== el.getAttribute('data-id'));
        save(); render();
        break;
      case 'toggle-week-numbers':
        ui.weekNumbersOpen = !ui.weekNumbersOpen;
        render();
        break;
      case 'filter-goal-q':
        ui.goalQuarterFilter = el.getAttribute('data-q');
        render();
        break;
      case 'filter-goal-area':
        ui.goalAreaFilter = el.getAttribute('data-area');
        render();
        break;
      case 'open-new-goal':
        openGoalModal(null);
        break;
      case 'edit-goal': {
        const g = state.goals.find((x) => x.id === el.getAttribute('data-id'));
        if (g) openGoalModal(g);
        break;
      }
      case 'feature-goal':
        state.goals.forEach((g) => { g.featured = g.id === el.getAttribute('data-id'); });
        save(); render(); toast('Featured on your Today dashboard.');
        break;
      case 'delete-goal':
        state.goals = state.goals.filter((g) => g.id !== el.getAttribute('data-id'));
        save(); render();
        break;
      case 'toggle-milestone': {
        const g = state.goals.find((x) => x.id === el.getAttribute('data-gid'));
        const m = g && g.milestones.find((x) => x.id === el.getAttribute('data-mid'));
        if (m) { m.done = !m.done; save(); render(); if (m.done) toast('2027 milestone achieved!'); }
        break;
      }
      case 'delete-milestone': {
        const g = state.goals.find((x) => x.id === el.getAttribute('data-gid'));
        if (g) { g.milestones = g.milestones.filter((m) => m.id !== el.getAttribute('data-mid')); save(); render(); }
        break;
      }
      case 'map-expand-node':
        ui.mapActiveNodeId = el.getAttribute('data-key');
        ui.mapPanX = 0; ui.mapPanY = 0;
        ui.mapZoom = window.innerWidth < 640 ? 0.65 : 1;
        render();
        break;
      case 'map-zoom-root':
        ui.mapActiveNodeId = null;
        ui.mapPanX = 0; ui.mapPanY = 0;
        ui.mapZoom = window.innerWidth < 640 ? 0.62 : 1;
        render();
        break;
      case 'map-zoom':
        ui.mapZoom = Math.max(0.45, Math.min(1.8, Number((ui.mapZoom + Number(el.getAttribute('data-delta'))).toFixed(2))));
        render();
        break;
      case 'map-zoom-reset':
        ui.mapPanX = 0; ui.mapPanY = 0;
        ui.mapZoom = window.innerWidth < 640 ? 0.62 : 1;
        render();
        break;
      case 'map-rename-center': {
        const active = ui.mapActiveNodeId ? state.focusMap.nodes.find((n) => n.id === ui.mapActiveNodeId) : null;
        openModal(`
          <div class="card-head" style="margin-bottom:0;"><span class="micro-label">Rename Focus Orb</span><button class="mini-icon-btn" data-action="close-modal">×</button></div>
          <form id="modal-rename-orb" style="display:flex;flex-direction:column;gap:12px;">
            <input type="text" name="title" class="ghost-input" value="${esc(active ? active.title : state.focusMap.centerTitle)}" required />
            <div style="display:flex;justify-content:flex-end;gap:8px;"><button type="button" class="pill-btn" data-action="close-modal">Cancel</button><button type="submit" class="pill-btn pill-btn-blue">Save</button></div>
          </form>
        `);
        break;
      }
      case 'map-add-child': {
        openModal(`
          <div class="card-head" style="margin-bottom:0;"><span class="micro-label">Add Sub-Focus Bubble</span><button class="mini-icon-btn" data-action="close-modal">×</button></div>
          <form id="modal-add-leaf" style="display:flex;flex-direction:column;gap:12px;">
            <input type="text" name="title" class="ghost-input" placeholder="e.g., Trail Running or Index ETFs" required />
            <div style="display:flex;justify-content:flex-end;gap:8px;"><button type="button" class="pill-btn" data-action="close-modal">Cancel</button><button type="submit" class="pill-btn pill-btn-blue">Add Bubble</button></div>
          </form>
        `);
        break;
      }
      case 'map-edit-leaf': {
        const active = state.focusMap.nodes.find((n) => n.id === ui.mapActiveNodeId);
        const idx = Number(el.getAttribute('data-key'));
        if (!active) break;
        openModal(`
          <div class="card-head" style="margin-bottom:0;"><span class="micro-label">Edit Bubble</span><button class="mini-icon-btn" data-action="close-modal">×</button></div>
          <form id="modal-edit-leaf" style="display:flex;flex-direction:column;gap:12px;">
            <input type="hidden" name="idx" value="${idx}" />
            <input type="text" name="title" class="ghost-input" value="${esc(active.children[idx])}" required />
            <div style="display:flex;justify-content:space-between;gap:8px;">
              <button type="button" class="pill-btn" style="color:var(--coral);" data-action="map-delete-leaf" data-idx="${idx}">Remove</button>
              <div style="display:flex;gap:8px;"><button type="button" class="pill-btn" data-action="close-modal">Cancel</button><button type="submit" class="pill-btn pill-btn-blue">Save</button></div>
            </div>
          </form>
        `);
        break;
      }
      case 'map-delete-leaf': {
        const active = state.focusMap.nodes.find((n) => n.id === ui.mapActiveNodeId);
        if (active) { active.children.splice(Number(el.getAttribute('data-idx')), 1); save(); closeModal(); render(); }
        break;
      }
      case 'add-note': {
        const n = { id: uid('n'), title: 'New Note', area: 'career', updatedAt: D.today(), body: '' };
        state.notes.unshift(n);
        ui.activeNoteId = n.id;
        save(); render();
        break;
      }
      case 'select-note':
        ui.activeNoteId = el.getAttribute('data-id');
        render();
        break;
      case 'delete-note':
        state.notes = state.notes.filter((n) => n.id !== el.getAttribute('data-id'));
        ui.activeNoteId = state.notes[0] ? state.notes[0].id : null;
        save(); render();
        break;
      case 'set-pillar': {
        const area = el.getAttribute('data-area');
        const val = Number(el.getAttribute('data-val'));
        state.lifeBalance[area] = Object.assign({ target: 8 }, state.lifeBalance[area], { score: val });
        save(); render();
        break;
      }
      case 'cycle-pillar-target': {
        const area = el.getAttribute('data-area');
        const cur = (state.lifeBalance[area] && state.lifeBalance[area].target) || 8;
        const next = cur >= 10 ? 5 : cur + 1;
        state.lifeBalance[area] = Object.assign({ score: 6 }, state.lifeBalance[area], { target: next });
        save(); render();
        break;
      }
      case 'quick-backup':
        runSmartBackup();
        break;
      case 'import-json':
        document.getElementById('json-import-file').click();
        break;
      case 'reset-starter':
        openConfirmModal({
          title: 'Restore Sample Planner?',
          message: 'This replaces your current local data with the AU 9-to-5 starter sample (your Finance Pulse numbers will also reset).',
          confirmLabel: 'Restore Sample',
          danger: true,
          onConfirmAction: 'confirm-reset-starter',
        });
        break;
      case 'confirm-reset-starter':
        snapshotForUndo();
        state = createStarterState();
        save(); closeModal(); render(); toast('Sample 2027 planner restored.');
        break;
      case 'clear-all':
        openConfirmModal({
          title: 'Start Blank?',
          message: 'This clears all days, events, habits, streaks, goals, and notes so you can start completely fresh.',
          confirmLabel: 'Start Blank',
          danger: true,
          onConfirmAction: 'confirm-clear-all',
        });
        break;
      case 'confirm-clear-all': {
        snapshotForUndo();
        const prof = Object.assign({}, state.profile);
        const fin = Object.assign({}, state.finance);
        state = createStarterState();
        state.profile = prof;
        state.finance = fin;
        state.days = {}; state.events = []; state.todos = []; state.habits = []; state.streaks = []; state.goals = []; state.notes = []; state.pixels = {}; state.recurringRules = [];
        save(); closeModal(); render(); toast('Fresh blank planner ready!');
        break;
      }
      case 'undo-snapshot': {
        const restored = S.restoreUndoSnapshot();
        if (restored) {
          state = restored;
          save(); render(); toast('Previous state restored!');
        }
        break;
      }
      case 'open-sync-settings':
        ui.tab = 'me';
        render();
        setTimeout(() => {
          const card = document.getElementById('cloud-sync-card');
          if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 40);
        break;
      case 'toggle-sync-config':
        ui.showSyncConfig = !ui.showSyncConfig;
        render();
        break;
      case 'sync-google':
        if (global.PlannerSync) {
          global.PlannerSync.signInWithGoogle().catch((err) => toast(err.message || 'Google Sign-In failed'));
        }
        break;
      case 'sync-now':
        if (global.PlannerSync) {
          global.PlannerSync.pullNow({ force: true }).then((ok) => {
            if (ok) toast('Sync complete!');
          });
        }
        break;
      case 'sync-sign-out':
        if (global.PlannerSync) {
          global.PlannerSync.signOut().then(() => { render(); toast('Signed out — back to local-only mode.'); });
        }
        break;
      case 'sync-clear-config':
        if (global.PlannerSync) {
          global.PlannerSync.clearLocalConfig();
          ui.showSyncConfig = false;
          render();
          toast('Cloud sync disconnected (local data untouched).');
        }
        break;
      case 'sync-resolve-cloud':
        closeModal();
        if (global.PlannerSync) global.PlannerSync.resolveConflict('cloud');
        break;
      case 'sync-resolve-local':
        closeModal();
        if (global.PlannerSync) global.PlannerSync.resolveConflict('local');
        break;
    }
  });

  /* ---- Input & Change Listeners ---- */
  document.addEventListener('change', (e) => {
    const t = e.target;
    const day = ensureDay(ui.selectedDate);
    if (t.hasAttribute('data-top3-idx')) {
      day.top3[Number(t.getAttribute('data-top3-idx'))].text = t.value;
      save(); render();
    } else if (t.hasAttribute('data-meal-day')) {
      const dk = t.getAttribute('data-meal-day');
      const fl = t.getAttribute('data-meal-field');
      state.mealPrep.slots[dk] = Object.assign({ breakfast: '', lunch: '', dinner: '' }, state.mealPrep.slots[dk] || {});
      state.mealPrep.slots[dk][fl] = t.value;
      save();
    } else if (t.id === 'book-title-input') {
      state.profile.currentBook = t.value.trim() || 'Atomic Habits';
      save();
    } else if (t.id === 'note-area-select') {
      const n = state.notes.find((x) => x.id === ui.activeNoteId);
      if (n) { n.area = t.value; save(); render(); }
    } else if (t.id === 'json-import-file' && t.files[0]) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const nextState = S.parseImportedBackup(String(reader.result));
          snapshotForUndo();
          state = nextState;
          save(); render(); toast('Backup imported! (Undo available in Me)');
        } catch (err) { toast(err.message); }
      };
      reader.readAsText(t.files[0]);
      t.value = '';
    }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'note-search-input') {
      ui.noteSearch = t.value;
      render();
      const inp = document.getElementById('note-search-input');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    } else if (t.id === 'note-title-editor' || t.id === 'note-body-editor') {
      const n = state.notes.find((x) => x.id === ui.activeNoteId);
      if (n) {
        if (t.id === 'note-title-editor') {
          n.title = t.value;
          const side = document.querySelector(`[data-note-item="${n.id}"] strong`);
          if (side) side.textContent = n.title || 'Untitled Note';
        } else {
          n.body = t.value;
          const prev = document.querySelector(`[data-note-item="${n.id}"] .note-preview`);
          if (prev) prev.textContent = n.body.split('\n')[0] || 'Empty note';
        }
        n.updatedAt = D.today();
        save();
      }
    }
  });

  /* ---- Form Submissions ---- */
  document.addEventListener('submit', (e) => {
    const f = e.target;
    e.preventDefault();

    if (f.id === 'universal-capture-form') {
      const inp = document.getElementById('universal-capture-input');
      const rawText = (inp ? inp.value : '').trim();
      if (!rawText) return;
      if (rawText.startsWith('!')) {
        const text = rawText.replace(/^!+\s*/, '').trim();
        if (!text) return;
        const day = ensureDay(ui.selectedDate);
        const emptySlot = day.top3.find((p) => !p.text.trim());
        if (emptySlot) {
          emptySlot.text = text;
          emptySlot.done = false;
          save(); render(); toast('Pinned to Top 3!');
        } else {
          state.todos.unshift({ id: uid('td'), title: text, area: inferArea(text), done: false });
          save(); render(); toast('Top 3 is full — added to The List.');
        }
        return;
      }
      const parsed = parseNaturalLine(rawText, ui.selectedDate);
      if (!parsed) return;
      if (parsed.kind === 'events') {
        if (parsed.recurringRule) state.recurringRules.push(parsed.recurringRule);
        state.events.push(...parsed.items);
        save(); render();
        toast(`Scheduled ${parsed.items.length} block${parsed.items.length > 1 ? 's' : ''}${parsed.recurringRule ? ' (repeats weekly)' : ''}!`);
      } else {
        state.todos.unshift(parsed.item);
        save(); render();
        toast('Added to The List (under More Today).');
      }
    } else if (f.id === 'modal-book-form') {
      const val = f.elements.book.value.trim();
      if (val) { state.profile.currentBook = val; save(); closeModal(); render(); }
    } else if (f.id === 'today-plan-form') {
      const inp = document.getElementById('today-plan-input');
      const parsed = parseNaturalLine(inp.value, ui.selectedDate);
      if (parsed) {
        if (parsed.kind === 'events') {
          if (parsed.recurringRule) state.recurringRules.push(parsed.recurringRule);
          state.events.push(...parsed.items);
        } else {
          state.events.push({ id: uid('e'), date: ui.selectedDate, startHour: findNextFreeSlot(ui.selectedDate), duration: 1, title: parsed.item.title, area: parsed.item.area, done: false });
        }
        save(); render(); toast('Added to Today’s Plan!');
      }
    } else if (f.id === 'todo-add-form') {
      const inp = document.getElementById('todo-add-input');
      if (!inp.value.trim()) return;
      state.todos.unshift({ id: uid('td'), title: inp.value.trim(), area: inferArea(inp.value), done: false });
      save(); render();
    } else if (f.id === 'quick-habit-form') {
      const inp = document.getElementById('quick-habit-input');
      if (!inp.value.trim()) return;
      state.habits.push({ id: uid('h'), name: inp.value.trim(), area: inferArea(inp.value), completions: {} });
      save(); render(); toast('Habit added!');
    } else if (f.id === 'streak-add-form') {
      const inp = document.getElementById('streak-add-input');
      if (!inp.value.trim()) return;
      state.streaks.push({ id: uid('s'), name: inp.value.trim(), startDate: D.today(), nextGoal: 7, best: 0 });
      save(); render(); toast('Streak started — Day 0 (auto-counts daily)!');
    } else if (f.id === 'oneline-form') {
      const day = ensureDay(ui.selectedDate);
      day.oneLine = document.getElementById('oneline-input').value.trim();
      save(); render(); toast('Saved your line for today.');
    } else if (f.hasAttribute('data-prep-add')) {
      const key = f.getAttribute('data-prep-add');
      const val = f.elements.text.value.trim();
      if (val && state.mealPrep[key]) {
        state.mealPrep[key].push({ id: uid('mp'), text: val, done: false });
        save(); render();
      }
    } else if (f.id === 'week-nl-form') {
      const inp = document.getElementById('week-nl-input');
      const parsed = parseNaturalLine(inp.value, ui.selectedDate);
      if (parsed && parsed.kind === 'events') {
        if (parsed.recurringRule) state.recurringRules.push(parsed.recurringRule);
        state.events.push(...parsed.items);
        save(); render(); toast(`Scheduled ${parsed.items.length} block${parsed.items.length > 1 ? 's' : ''}${parsed.recurringRule ? ' (repeats weekly)' : ''}!`);
      } else if (parsed) {
        state.events.push({ id: uid('e'), date: ui.selectedDate, startHour: findNextFreeSlot(ui.selectedDate), duration: 1, title: parsed.item.title, area: parsed.item.area, done: false });
        save(); render(); toast('Added block to this week!');
      }
    } else if (f.id === 'modal-event-form') {
      const fd = new FormData(f);
      const id = String(fd.get('id') || '');
      const dateStr = String(fd.get('date'));
      const repeatWeekly = fd.get('repeatWeekly') === 'on';
      const obj = {
        id: id || uid('e'),
        title: String(fd.get('title')).trim(),
        date: dateStr,
        area: String(fd.get('area')),
        startHour: Number(fd.get('startHour')),
        duration: Number(fd.get('duration')),
        done: fd.get('done') === 'on',
      };
      if (!id && repeatWeekly) {
        const ruleId = uid('rec');
        state.recurringRules.push({
          id: ruleId, title: obj.title, area: obj.area,
          startHour: obj.startHour, duration: obj.duration,
          days: [D.dayOfWeekIdx(dateStr)],
        });
        obj.recurringRuleId = ruleId;
      }
      const idx = state.events.findIndex((x) => x.id === id);
      if (idx !== -1) state.events[idx] = Object.assign({}, state.events[idx], obj);
      else state.events.push(obj);
      save(); closeModal(); render(); toast('Plan block saved.');
    } else if (f.id === 'modal-goal-form') {
      const fd = new FormData(f);
      const id = String(fd.get('id') || '');
      const q = String(fd.get('quarter'));
      if (id) {
        const g = state.goals.find((x) => x.id === id);
        if (g) {
          g.title = String(fd.get('title')).trim();
          g.area = String(fd.get('area'));
          g.quarter = q;
          g.why = String(fd.get('why') || '').trim();
        }
        save(); closeModal(); render(); toast('Goal updated.');
      } else {
        const qs = ['Q1', 'Q2', 'Q3', 'Q4'];
        const ms = String(fd.get('milestones') || '').split('\n').map((l) => l.trim()).filter(Boolean).map((text, i) => ({
          id: uid('m'), text, quarter: q === 'Full Year' ? qs[Math.min(i, 3)] : q, done: false,
        }));
        state.goals.unshift({ id: uid('g'), title: String(fd.get('title')).trim(), area: String(fd.get('area')), quarter: q, why: String(fd.get('why') || '').trim(), featured: false, milestones: ms });
        save(); closeModal(); render(); toast('2027 Goal added!');
      }
    } else if (f.id === 'modal-edit-habit') {
      const h = state.habits.find((x) => x.id === f.elements.id.value);
      if (h && f.elements.name.value.trim()) { h.name = f.elements.name.value.trim(); save(); closeModal(); render(); }
    } else if (f.id === 'modal-edit-streak') {
      const st = state.streaks.find((x) => x.id === f.elements.id.value);
      if (st && f.elements.name.value.trim()) {
        st.name = f.elements.name.value.trim();
        if (f.elements.startDate.value) st.startDate = f.elements.startDate.value;
        save(); closeModal(); render();
      }
    } else if (f.id === 'modal-finance-form') {
      const fd = new FormData(f);
      state.finance.netPayMonthly = Number(fd.get('netPayMonthly')) || 0;
      state.finance.rentMonthly = Number(fd.get('rentMonthly')) || 0;
      state.finance.savingsPct = Number(fd.get('savingsPct')) || 20;
      state.finance.paydayStart = Number(fd.get('paydayStart')) || 13;
      state.finance.paydayEnd = Number(fd.get('paydayEnd')) || 15;
      state.finance.ytdBaseSaved = Number(fd.get('ytdBaseSaved')) || 0;
      save(); closeModal(); render(); toast('AUD Finance Pulse saved locally!');
    } else if (f.id === 'modal-sunday-reset-form') {
      const fd = new FormData(f);
      const mon = String(fd.get('weekMon'));
      state.weeklyReviews[mon] = {
        win: String(fd.get('win') || '').trim(),
        adjust: String(fd.get('adjust') || '').trim(),
        updatedAt: D.today(),
      };
      save(); closeModal(); render(); toast('Sunday Reset saved — ready for next week!');
    } else if (f.hasAttribute('data-add-ms-form')) {
      const g = state.goals.find((x) => x.id === f.getAttribute('data-add-ms-form'));
      if (g && f.elements.text.value.trim()) {
        g.milestones.push({ id: uid('m'), text: f.elements.text.value.trim(), quarter: f.elements.quarter.value, done: false });
        save(); render();
      }
    } else if (f.id === 'modal-rename-orb') {
      const title = f.elements.title.value.trim();
      if (ui.mapActiveNodeId) {
        const n = state.focusMap.nodes.find((x) => x.id === ui.mapActiveNodeId);
        if (n) n.title = title;
      } else {
        state.focusMap.centerTitle = title;
      }
      save(); closeModal(); render();
    } else if (f.id === 'modal-add-leaf') {
      const n = state.focusMap.nodes.find((x) => x.id === ui.mapActiveNodeId);
      if (n && f.elements.title.value.trim()) { n.children.push(f.elements.title.value.trim()); save(); closeModal(); render(); }
    } else if (f.id === 'modal-edit-leaf') {
      const n = state.focusMap.nodes.find((x) => x.id === ui.mapActiveNodeId);
      if (n) { n.children[Number(f.elements.idx.value)] = f.elements.title.value.trim(); save(); closeModal(); render(); }
    } else if (f.id === 'sync-config-form') {
      const fd = new FormData(f);
      if (global.PlannerSync) {
        global.PlannerSync.saveLocalConfig(fd.get('url'), fd.get('anonKey'))
          .then(() => {
            ui.showSyncConfig = false;
            render();
            toast('Supabase connected! Sign in to start syncing.');
          })
          .catch((err) => toast(err.message || 'Could not save config'));
      }
    } else if (f.id === 'sync-magic-form') {
      const email = f.elements.email.value.trim();
      if (global.PlannerSync) {
        global.PlannerSync.signInWithMagicLink(email)
          .then(() => {
            f.reset();
            toast(`Magic link sent to ${email} — check your inbox!`);
          })
          .catch((err) => toast(err.message || 'Magic link failed'));
      }
    } else if (f.id === 'me-prefs-form') {
      state.profile.name = document.getElementById('pref-name').value.trim() || 'Huy';
      state.profile.motto = document.getElementById('pref-motto').value.trim() || state.profile.motto;
      state.profile.theme = document.getElementById('pref-theme').value;
      state.profile.waterGoal = Number(document.getElementById('pref-water').value) || 8;
      state.profile.moveGoal = Number(document.getElementById('pref-move').value) || 45;
      state.profile.readingGoal = Number(document.getElementById('pref-reading').value) || 20;
      state.focusMap.centerTitle = `${state.profile.name.toUpperCase()}'S 2027 FOCUS`;
      save(); render(); toast('Preferences saved!');
    }
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  if (global.PlannerSync) {
    global.PlannerSync.init({
      getState: () => state,
      onApplyRemote: (nextState) => {
        state = nextState;
        save({ preserveUpdatedAt: true, skipSync: true });
        render();
      },
      onConflict: (conflict) => openSyncConflictModal(conflict),
      onStatusChange: () => {
        updateSyncBadge();
        if (ui.tab === 'me' && !document.activeElement?.closest('#cloud-sync-card')) {
          render();
        }
      },
      onToast: (msg) => toast(msg),
    });
  }

  updateClock();
  setInterval(updateClock, 15000);
  render();
})(window);
