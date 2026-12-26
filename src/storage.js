(function (global) {
  'use strict';


  const STORAGE_KEY = 'huy_2027_oneplace_planner_v2';
  const SNAPSHOT_KEY = 'huy_2027_oneplace_planner_v2_prev';

  const AREAS = [
    { id: 'career', label: 'Career & Focus', tag: 'WORK', color: '#7EB6FF' },
    { id: 'health', label: 'Health & Mind', tag: 'HEALTH', color: '#6EE7B7' },
    { id: 'learning', label: 'Learning', tag: 'LEARN', color: '#67D4DF' },
    { id: 'finance', label: 'Finance', tag: 'FINANCE', color: '#E6C892' },
    { id: 'relationships', label: 'Relationships', tag: 'LIFE', color: '#F29B82' },
    { id: 'creative', label: 'Creative & Joy', tag: 'JOY', color: '#D894B8' },
  ];

  const getArea = (id) => AREAS.find((a) => a.id === id) || AREAS[0];
  const uid = (p) => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const esc = (s) =>
    String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const checkSvg = `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5L6.5 12L13 4.5"/></svg>`;

  const AUD_FMT = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtAUD = (n) => AUD_FMT.format(Number(n) || 0);

  /* ---- Safe Local AU Date Helpers (DD/MM/YYYY & en-AU) ---- */
  const D = {
    pad: (n) => String(n).padStart(2, '0'),
    toISO(dt) { return `${dt.getFullYear()}-${this.pad(dt.getMonth() + 1)}-${this.pad(dt.getDate())}`; },
    parse(iso) { const [y, m, d] = (iso || '2026-12-26').split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); },
    add(iso, delta) { const dt = this.parse(iso); dt.setDate(dt.getDate() + delta); return this.toISO(dt); },
    diffDays(aIso, bIso) {
      const a = this.parse(aIso); const b = this.parse(bIso);
      return Math.round((b - a) / 86400000);
    },
    today() { return this.toISO(new Date()); },
    auDate(iso) {
      const [y, m, d] = (iso || this.today()).split('-');
      return `${d}/${m}/${y}`;
    },
    heroDate(iso) {
      const dt = this.parse(iso);
      return dt.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }).toUpperCase();
    },
    monthYear(iso) {
      return this.parse(iso).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
    },
    shortDay(iso) {
      const dt = this.parse(iso);
      const wd = dt.toLocaleDateString('en-AU', { weekday: 'short' });
      const dm = dt.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
      return `${wd} ${dm}`;
    },
    shortDateNum(iso) {
      const dt = this.parse(iso);
      return `${dt.toLocaleDateString('en-AU', { weekday: 'short' })} ${dt.getDate()}`;
    },
    weekDates(iso) {
      const dt = this.parse(iso);
      const dow = dt.getDay();
      const offset = dow === 0 ? -6 : 1 - dow; // Monday start (AU standard)
      const mon = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + offset);
      return Array.from({ length: 7 }, (_, i) => this.toISO(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)));
    },
    dayOfWeekIdx(iso) {
      const dow = this.parse(iso).getDay();
      return dow === 0 ? 6 : dow - 1; // 0=Mon .. 6=Sun
    },
    formatHour(h) {
      const hr = Math.floor(h);
      const min = Math.round((h - hr) * 60);
      const ampm = hr >= 12 ? 'pm' : 'am';
      const disp = hr % 12 === 0 ? 12 : hr % 12;
      return min ? `${disp}:${this.pad(min)}${ampm}` : `${disp}${ampm}`;
    },
    formatHourFull(h) {
      const hr = Math.floor(h);
      const min = Math.round((h - hr) * 60);
      const ampm = hr >= 12 ? 'pm' : 'am';
      const disp = hr % 12 === 0 ? 12 : hr % 12;
      return `${disp}:${this.pad(min)}${ampm}`;
    },
  };

  function defaultMealPrep() {
    return {
      slots: {
        mon: { breakfast: 'Golden pikelets + Greek yogurt & berries', lunch: 'Teriyaki chicken & rice bowl', dinner: 'Garlic beef & broccolini stir-fry' },
        tue: { breakfast: 'Toasted crumpets + Greek yogurt', lunch: 'Teriyaki chicken & rice bowl', dinner: 'Soy-ginger salmon, rice & edamame' },
        wed: { breakfast: 'Golden pikelets + Greek yogurt', lunch: 'Garlic beef & broccolini stir-fry', dinner: 'Quick miso noodles + Wed 45m prep' },
        thu: { breakfast: 'Crumpets + Greek yogurt & honey', lunch: 'Thai basil chicken mince (pad kra pao) + rice', dinner: 'Crispy tofu/chicken soba bowl' },
        fri: { breakfast: 'Golden pikelets + Greek yogurt', lunch: 'Thai basil chicken mince + rice', dinner: 'Flexible / social dinner out' },
      },
      sunTasks: [
        { id: 'sp1', text: 'Cook jasmine rice batch (Mon–Wed)', done: false },
        { id: 'sp2', text: 'Marinate & sear teriyaki chicken + garlic beef', done: false },
        { id: 'sp3', text: 'Steam broccolini & portion 6 containers (~90 min)', done: false },
      ],
      wedTasks: [
        { id: 'wp1', text: 'Cook Thai basil chicken mince (Thu–Fri)', done: false },
        { id: 'wp2', text: 'Prep soba sauce & greens (~45 min)', done: false },
      ],
      groceries: [
        { id: 'gr1', text: 'Chicken thigh / mince (1.2 kg)', done: false },
        { id: 'gr2', text: 'Golden pikelets or crumpets + Greek yogurt', done: false },
        { id: 'gr3', text: 'Broccolini, Asian greens, Thai basil, jasmine rice', done: false },
      ],
    };
  }

  function defaultFinance() {
    // Strictly zero personal pay/rent figures hardcoded in tracked source; user configures locally into localStorage.
    return {
      currency: 'AUD',
      netPayMonthly: 0,
      rentMonthly: 0,
      savingsPct: 20,
      paydayStart: 13,
      paydayEnd: 15,
      ytdBaseSaved: 0,
      goalLabel: '2027 Savings & ETF Cushion',
      monthlyChecks: {}, // { '2027-01': { rent: false, savings: false, bills: false } }
    };
  }

  /* ---- Starter Personalized Data (AU 9-to-5 Hybrid Ready, Zero Personal Finance Numbers) ---- */
  function createStarterState() {
    const today = D.today();
    const week = D.weekDates(today);
    const prev1 = D.add(today, -1);
    const prev2 = D.add(today, -2);
    const prev3 = D.add(today, -3);
    const prev4 = D.add(today, -4);
    const prev5 = D.add(today, -5);

    const pixels = {};
    for (let i = 1; i <= 35; i++) {
      const d = D.add(today, -i);
      const pattern = (i * 7 + 3) % 5;
      if (pattern > 0) pixels[d] = pattern;
    }

    return {
      version: 3,
      profile: {
        name: 'Huy',
        motto: 'One clear space. Steady momentum. A radiant 2027.',
        theme: 'obsidian',
        locale: 'en-AU',
        waterGoal: 8,
        moveGoal: 45,
        readingGoal: 20,
        currentBook: 'Atomic Habits',
        wakeTime: '05:30',
        idealLightsOut: '22:00',
        idealInBed: '21:45',
        minLightsOut: '23:30',
        minInBed: '23:15',
        defaultWeekModes: ['office', 'wfh', 'office', 'wfh', 'office', 'weekend', 'weekend'],
      },
      days: {
        [today]: {
          top3: [
            { id: 'p1', text: 'Map out Q1 focus roadmap', done: true },
            { id: 'p2', text: '1 hr deep self-study session', done: false },
            { id: 'p3', text: 'Set up local AUD Finance Pulse & meal prep list', done: false },
          ],
          water: 3,
          sleep: 7.5,
          move: 30,
          readingPages: 5,
          mood: 4,
          energy: 3,
          oneLine: '',
        },
        [prev1]: { sleep: 7.5, water: 7, move: 45, readingPages: 18, mood: 4, energy: 4, oneLine: 'Finished morning gym before office and got 1 hr study done.' },
        [prev2]: { sleep: 6.0, water: 6, move: 30, readingPages: 12, mood: 3, energy: 3, oneLine: '4-cycle night (6.0h), still stayed consistent with WFH study.' },
        [prev3]: { sleep: 7.5, water: 8, move: 50, readingPages: 20, mood: 5, energy: 5, oneLine: '5 full sleep cycles, solid gym session and catch-up dinner.' },
        [prev4]: { sleep: 7.5, water: 6, move: 35, readingPages: 15, mood: 4, energy: 4, oneLine: 'Wednesday 45 min meal prep saved Thursday & Friday.' },
      },
      events: [
        { id: 'e1', date: week[0], startHour: 6.0, duration: 1.5, title: 'Gym → Straight to Office', area: 'health', done: true, templateKey: 'office_gym' },
        { id: 'e2', date: week[0], startHour: 8.5, duration: 8.5, title: 'Work — Office (8:30–5:00)', area: 'career', done: true, templateKey: 'office_work' },
        { id: 'e3', date: week[0], startHour: 19.5, duration: 1.0, title: 'Evening self-study (1h)', area: 'learning', done: true, templateKey: 'office_study' },
        { id: 'e4', date: week[1], startHour: 6.5, duration: 1.5, title: 'Morning deep study (1.5h)', area: 'learning', done: true, templateKey: 'wfh_study' },
        { id: 'e5', date: week[1], startHour: 8.5, duration: 8.5, title: 'Work — WFH (8:30–5:00)', area: 'career', done: true, templateKey: 'wfh_work' },
        { id: 'e6', date: week[2], startHour: 6.0, duration: 1.5, title: 'Gym → Straight to Office', area: 'health', done: false, templateKey: 'office_gym' },
        { id: 'e7', date: week[2], startHour: 8.5, duration: 8.5, title: 'Work — Office (8:30–5:00)', area: 'career', done: false, templateKey: 'office_work' },
        { id: 'e8', date: week[2], startHour: 18.0, duration: 0.75, title: 'Wed Meal Prep — Thu–Fri (45m)', area: 'health', done: false, templateKey: 'wed_prep' },
        { id: 'e9', date: week[2], startHour: 19.5, duration: 1.0, title: 'Evening self-study (1h)', area: 'learning', done: false, templateKey: 'office_study' },
        { id: 'e10', date: week[3], startHour: 6.5, duration: 1.5, title: 'Morning deep study (1.5h)', area: 'learning', done: false, templateKey: 'wfh_study' },
        { id: 'e11', date: week[3], startHour: 8.5, duration: 8.5, title: 'Work — WFH (8:30–5:00)', area: 'career', done: false, templateKey: 'wfh_work' },
        { id: 'e12', date: week[4], startHour: 6.0, duration: 1.5, title: 'Gym → Straight to Office', area: 'health', done: false, templateKey: 'office_gym' },
        { id: 'e13', date: week[4], startHour: 8.5, duration: 8.5, title: 'Work — Office (8:30–5:00)', area: 'career', done: false, templateKey: 'office_work' },
        { id: 'e14', date: week[5], startHour: 9.0, duration: 2.0, title: 'Weekend sport & coffee', area: 'relationships', done: false, templateKey: 'sat_sport' },
        { id: 'e15', date: week[5], startHour: 14.0, duration: 1.5, title: 'Side project build block', area: 'creative', done: false },
        { id: 'e16', date: week[6], startHour: 16.0, duration: 1.5, title: 'Sunday Meal Prep — Mon–Wed (90m)', area: 'health', done: false, templateKey: 'sun_prep' },
      ],
      weekModes: {
        [week[0]]: ['office', 'wfh', 'office', 'wfh', 'office', 'weekend', 'weekend'],
      },
      recurringRules: [],
      todos: [
        { id: 'td1', title: 'Book autumn coastal weekend trip', area: 'creative', done: false },
        { id: 'td2', title: 'Check superannuation & ETF auto-invest', area: 'finance', done: false },
        { id: 'td3', title: 'Restock electrolytes & Greek yogurt', area: 'health', done: true },
        { id: 'td4', title: 'Outline Q1 side-project MVP', area: 'career', done: false },
      ],
      habits: [
        { id: 'h1', name: '5:30 AM wake-up', area: 'health', completions: { [prev4]: true, [prev3]: true, [prev1]: true, [today]: true } },
        { id: 'h2', name: '1 hr daily self-study', area: 'learning', completions: { [prev4]: true, [prev2]: true, [prev1]: true } },
        { id: 'h3', name: 'In bed by 9:45 PM', area: 'health', completions: { [prev4]: true, [prev3]: true, [prev1]: true } },
        { id: 'h4', name: 'Meal prep / high-protein lunch', area: 'health', completions: { [prev4]: true, [prev3]: true, [prev2]: true, [prev1]: true } },
      ],
      streaks: [
        { id: 's1', name: 'No scrolling in bed after 9:45pm', startDate: D.add(today, -6), nextGoal: 7, best: 9 },
        { id: 's2', name: 'Packed work lunch (no takeaway)', startDate: D.add(today, -11), nextGoal: 14, best: 14 },
      ],
      goals: [
        {
          id: 'g1', title: 'Run a half marathon (21.1 km) & hit 150 active days', area: 'health', quarter: 'Q2', featured: true,
          why: 'Steady energy lifts work, study, and mood.',
          milestones: [
            { id: 'm1', text: 'Hold 3x office-morning gym + weekend run base', quarter: 'Q1', done: true },
            { id: 'm2', text: 'Long run past 16 km', quarter: 'Q2', done: false },
            { id: 'm3', text: 'Finish 21.1 km half marathon strong', quarter: 'Q2', done: false },
          ],
        },
        {
          id: 'g2', title: 'Ship flagship work project & side-project v1', area: 'career', quarter: 'Q1', featured: false,
          why: 'Build leverage from focused 9-to-5 craft + weekend builds.',
          milestones: [
            { id: 'm4', text: 'Protect 1–1.5h WFH morning deep-study blocks', quarter: 'Q1', done: true },
            { id: 'm5', text: 'Ship v1 deliverable ahead of schedule', quarter: 'Q1', done: false },
            { id: 'm6', text: 'Launch personal side project publicly', quarter: 'Q2', done: false },
          ],
        },
        {
          id: 'g3', title: 'Hit 20% monthly savings rate all 12 paydays', area: 'finance', quarter: 'Full Year', featured: false,
          why: 'Calm peace of mind and long-term freedom in AUD.',
          milestones: [
            { id: 'm7', text: 'Automate payday (13th–15th) savings transfer', quarter: 'Q1', done: true },
            { id: 'm8', text: 'Audit recurring subscriptions & bills', quarter: 'Q1', done: false },
            { id: 'm9', text: 'Hit 50% mid-year savings milestone (30/06/2027)', quarter: 'Q2', done: false },
            { id: 'm10', text: 'Complete 12/12 payday transfers by Dec', quarter: 'Q4', done: false },
          ],
        },
        {
          id: 'g4', title: 'Complete 2 hands-on courses & read 12 books', area: 'learning', quarter: 'Q3', featured: false,
          why: '1–1.5 hrs daily compounds massively over 365 days.',
          milestones: [
            { id: 'm11', text: 'Pick Q1–Q2 study syllabus & reading list', quarter: 'Q1', done: true },
            { id: 'm12', text: 'Finish course #1 + capstone build', quarter: 'Q2', done: false },
            { id: 'm13', text: 'Finish 12th book by December', quarter: 'Q4', done: false },
          ],
        },
        {
          id: 'g5', title: 'Show up for family, friends & weekend sport', area: 'relationships', quarter: 'Full Year', featured: false,
          why: 'Shared memories and community keep the year grounded.',
          milestones: [
            { id: 'm14', text: 'Keep WFH evenings & weekends open for sport/friends', quarter: 'Q1', done: false },
            { id: 'm15', text: 'Plan a memorable family trip', quarter: 'Q2', done: false },
          ],
        },
        {
          id: 'g6', title: 'Build a creative side project & take 2 trips', area: 'creative', quarter: 'Q4', featured: false,
          why: 'Playfulness and adventure keep life vibrant.',
          milestones: [
            { id: 'm16', text: 'Pick side-project theme for 2027', quarter: 'Q1', done: true },
            { id: 'm17', text: 'Book autumn/winter getaway', quarter: 'Q2', done: false },
          ],
        },
      ],
      focusMap: {
        centerTitle: "HUY'S 2027 FOCUS",
        nodes: [
          { id: 'career', title: 'Career & Focus', color: '#7EB6FF', children: ['8:30–5:00 Focus', 'Flagship Launch', 'Side Project', 'Leadership', 'Portfolio'] },
          { id: 'health', title: 'Health & Mind', color: '#6EE7B7', children: ['5:30 AM Wake', '5 Sleep Cycles', 'Office-Day Gym', 'Sun/Wed Meal Prep', '21.1 km Run'] },
          { id: 'learning', title: 'Learning', color: '#67D4DF', children: ['1–1.5h Study', '12 Books', '2 Courses', 'AI Fluency', 'Public Notes'] },
          { id: 'finance', title: 'Finance', color: '#E6C892', children: ['20% Payday Save', 'ETF Investing', 'Rent & Bills', 'Zero Waste', 'EOFY Review'] },
          { id: 'relationships', title: 'Relationships', color: '#F29B82', children: ['Weekend Sport', 'Friends Dinner', 'Family Calls', 'Presence', 'Gratitude'] },
          { id: 'creative', title: 'Creative & Joy', color: '#D894B8', children: ['Side Build', '2 Trips', 'Cooking', 'Photography', 'Play Days'] },
        ],
      },
      notes: [
        {
          id: 'n1',
          title: '2027 Hybrid Rhythm & Sleep Rules',
          area: 'health',
          updatedAt: today,
          body: '- Wake anchor: 5:30 AM\n- Ideal 5 cycles (7.5h): In bed 9:45 PM, lights out 10:00 PM\n- Min 4 cycles (6.0h): In bed 11:15 PM, lights out 11:30 PM\n- Office days (3x): Gym before 8:30 AM + 1h evening study\n- WFH days (2x): 1–1.5h deep study before 8:30 AM + lighter evenings',
        },
        {
          id: 'n2',
          title: 'High-Protein Asian Meal Prep Playbook',
          area: 'health',
          updatedAt: prev2,
          body: 'Sunday (~90 min for Mon–Wed):\n- Jasmine rice batch, teriyaki chicken, garlic beef & broccolini\nWednesday (~45 min for Thu–Fri):\n- Thai basil chicken mince (pad kra pao) or soba bowls\nBreakfast go-to:\n- Golden pikelets / crumpets + Greek yogurt',
        },
        {
          id: 'n3',
          title: 'Books & Self-Study Queue',
          area: 'learning',
          updatedAt: prev4,
          body: '- Atomic Habits (currently reading)\n- Designing Data-Intensive Applications\n- The Psychology of Money\n- Ship 1 small side-project build per quarter',
        },
      ],
      lifeBalance: {
        career: { score: 7, target: 8 },
        health: { score: 6, target: 8 },
        learning: { score: 7, target: 8 },
        finance: { score: 6, target: 8 },
        relationships: { score: 7, target: 8 },
        creative: { score: 6, target: 7 },
      },
      mealPrep: defaultMealPrep(),
      finance: defaultFinance(),
      weeklyReviews: {},
      pixels,
      meta: {
        lastBackupAt: null,
        dismissedRollovers: {},
      },
    };
  }

  /* ---- Safe State Migration / Hydration ---- */
  function hydrateState(raw) {
    const base = createStarterState();
    if (!raw || typeof raw !== 'object' || !raw.profile) return base;
    const s = Object.assign({}, base, raw);
    s.profile = Object.assign({}, base.profile, raw.profile || {});
    s.days = raw.days && typeof raw.days === 'object' ? raw.days : {};
    s.events = Array.isArray(raw.events) ? raw.events : [];
    s.todos = Array.isArray(raw.todos) ? raw.todos : [];
    s.habits = Array.isArray(raw.habits) ? raw.habits : [];
    s.streaks = Array.isArray(raw.streaks) ? raw.streaks.map((st) => {
      if (!st.startDate) {
        const d = typeof st.days === 'number' ? st.days : 0;
        return Object.assign({}, st, { startDate: D.add(D.today(), -d) });
      }
      return st;
    }) : [];
    s.goals = Array.isArray(raw.goals) ? raw.goals : [];
    s.notes = Array.isArray(raw.notes) ? raw.notes : [];
    s.focusMap = raw.focusMap && Array.isArray(raw.focusMap.nodes) ? raw.focusMap : base.focusMap;
    s.lifeBalance = Object.assign({}, base.lifeBalance, raw.lifeBalance || {});
    s.weekModes = raw.weekModes && typeof raw.weekModes === 'object' ? raw.weekModes : {};
    s.recurringRules = Array.isArray(raw.recurringRules) ? raw.recurringRules : [];
    s.mealPrep = Object.assign({}, defaultMealPrep(), raw.mealPrep || {});
    s.mealPrep.slots = Object.assign({}, defaultMealPrep().slots, (raw.mealPrep && raw.mealPrep.slots) || {});
    s.finance = Object.assign({}, defaultFinance(), raw.finance || {});
    s.finance.monthlyChecks = (raw.finance && raw.finance.monthlyChecks) || {};
    s.weeklyReviews = raw.weeklyReviews && typeof raw.weeklyReviews === 'object' ? raw.weeklyReviews : {};
    s.pixels = raw.pixels && typeof raw.pixels === 'object' ? raw.pixels : {};
    s.meta = Object.assign({ lastBackupAt: null, updatedAt: null, dismissedRollovers: {} }, raw.meta || {});
    s.version = 3;
    return s;
  }

  let backupFileHandle = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return hydrateState(JSON.parse(raw));
    } catch (_) {}
    return createStarterState();
  }

  function saveState(state, onError, opts) {
    try {
      if (!state.meta) state.meta = { lastBackupAt: null, updatedAt: null, dismissedRollovers: {} };
      if (!opts || !opts.preserveUpdatedAt) {
        state.meta.updatedAt = new Date().toISOString();
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      if (typeof onError === 'function') onError(err);
      return false;
    }
  }

  function snapshotForUndo(state) {
    try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(state)); } catch (_) {}
  }

  function hasUndoSnapshot() {
    try { return !!localStorage.getItem(SNAPSHOT_KEY); } catch (_) { return false; }
  }

  function restoreUndoSnapshot() {
    try {
      const prev = localStorage.getItem(SNAPSHOT_KEY);
      if (!prev) return null;
      const hydrated = hydrateState(JSON.parse(prev));
      localStorage.removeItem(SNAPSHOT_KEY);
      return hydrated;
    } catch (_) {
      return null;
    }
  }

  function parseImportedBackup(jsonText) {
    const parsed = JSON.parse(String(jsonText));
    if (!parsed || !parsed.profile) throw new Error('Invalid backup file');
    return hydrateState(parsed);
  }

  async function exportBackupFile(state) {
    const payload = JSON.stringify(state, null, 2);
    const filename = `personal-planner-2027-${D.today()}.json`;

    if (global.showSaveFilePicker) {
      try {
        if (!backupFileHandle) {
          backupFileHandle = await global.showSaveFilePicker({
            suggestedName: filename,
            types: [{ description: 'JSON Backup', accept: { 'application/json': ['.json'] } }],
          });
        }
        const writable = await backupFileHandle.createWritable();
        await writable.write(payload);
        await writable.close();
        return { saved: true, method: 'file', cancelled: false };
      } catch (err) {
        if (err && err.name === 'AbortError') return { saved: false, method: 'file', cancelled: true };
        backupFileHandle = null;
      }
    }

    const blob = new Blob([payload], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    return { saved: true, method: 'download', cancelled: false };
  }

  global.PlannerStorage = {
    STORAGE_KEY,
    SNAPSHOT_KEY,
    AREAS,
    getArea,
    uid,
    esc,
    checkSvg,
    fmtAUD,
    D,
    defaultMealPrep,
    defaultFinance,
    createStarterState,
    hydrateState,
    loadState,
    saveState,
    snapshotForUndo,
    hasUndoSnapshot,
    restoreUndoSnapshot,
    parseImportedBackup,
    exportBackupFile,
  };
})(window);
