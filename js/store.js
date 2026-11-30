// store.js — all localStorage read/write, multi-profile aware

const BASE_DAYS      = 'kidlog_days';
const BASE_CUSTOM    = 'kidlog_custom';
const BASE_INCIDENTS = 'kidlog_incidents';
const BASE_GOALS     = 'kidlog_goals';
const PROFILES_KEY   = 'kidlog_profiles';
const ACTIVE_KEY     = 'kidlog_active_profile';

// Default weekly session targets per developmental category.
// Stored as null on a profile means "use these defaults".
export const DEFAULT_TARGETS = {
  gross:   3,
  fine:    2,
  cog:     3,
  exec:    2,
  comm:    3,
  social:  3,
  emo:     2,
  sensory: 3,
  acad:    2,
  create:  2,
  life:    2,
};

// ── Profile palette ────────────────────────────────────────
const PROFILE_COLORS = [
  '#4f46e5','#10b981','#f59e0b','#ec4899',
  '#06b6d4','#f97316','#8b5cf6','#14b8a6',
];

// ── Profile CRUD ───────────────────────────────────────────
export function getProfiles() {
  try { return JSON.parse(localStorage.getItem(PROFILES_KEY)) || []; }
  catch { return []; }
}

export function saveProfiles(profiles) {
  localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
}

export function getActiveProfileId() {
  return localStorage.getItem(ACTIVE_KEY) || '';
}

export function setActiveProfileId(id) {
  localStorage.setItem(ACTIVE_KEY, id);
}

export function getActiveProfile() {
  const id = getActiveProfileId();
  return getProfiles().find(p => p.id === id) || {};
}

export function createProfile(name, dob = '') {
  const profiles = getProfiles();
  const id = crypto.randomUUID().slice(0, 8);
  const color = PROFILE_COLORS[profiles.length % PROFILE_COLORS.length];
  const profile = { id, name: name || 'Client', dob, color, targets: null };
  profiles.push(profile);
  saveProfiles(profiles);
  setActiveProfileId(id);
  return profile;
}

export function updateProfile(id, updates) {
  const profiles = getProfiles().map(p => p.id === id ? { ...p, ...updates } : p);
  saveProfiles(profiles);
}

export function deleteProfile(id) {
  // Remove all data keys for this profile
  localStorage.removeItem(`${BASE_DAYS}_${id}`);
  localStorage.removeItem(`${BASE_CUSTOM}_${id}`);
  const remaining = getProfiles().filter(p => p.id !== id);
  saveProfiles(remaining);
  // If deleted active, switch to first remaining
  if (getActiveProfileId() === id) {
    setActiveProfileId(remaining[0]?.id || '');
  }
}

// ── Migration: single-profile → multi-profile ─────────────
export function migrateIfNeeded() {
  if (getProfiles().length > 0) return; // already migrated
  const legacy = (() => {
    try { return JSON.parse(localStorage.getItem('kidlog_profile')) || null; }
    catch { return null; }
  })();

  if (legacy?.name) {
    // Port existing data into a namespaced profile
    const id = crypto.randomUUID().slice(0, 8);
    const profile = { id, name: legacy.name, dob: legacy.dob || '', color: PROFILE_COLORS[0] };
    saveProfiles([profile]);
    setActiveProfileId(id);
    // Move days
    const oldDays = localStorage.getItem('kidlog_days');
    if (oldDays) localStorage.setItem(`${BASE_DAYS}_${id}`, oldDays);
    // Move custom activities
    const oldCustom = localStorage.getItem('kidlog_custom_activities');
    if (oldCustom) localStorage.setItem(`${BASE_CUSTOM}_${id}`, oldCustom);
  } else {
    // Fresh install — no migration needed, app.js will trigger first-launch modal
  }
}

// ── Scoped key helper ──────────────────────────────────────
function _daysKey()      { return `${BASE_DAYS}_${getActiveProfileId()}`; }
function _customKey()    { return `${BASE_CUSTOM}_${getActiveProfileId()}`; }
function _incidentsKey() { return `${BASE_INCIDENTS}_${getActiveProfileId()}`; }
function _goalsKey()     { return `${BASE_GOALS}_${getActiveProfileId()}`; }

// ── Day / activity CRUD (profile-scoped) ──────────────────
export function getDays() {
  try { return JSON.parse(localStorage.getItem(_daysKey())) || {}; }
  catch { return {}; }
}

export function getDay(dateStr) {
  return getDays()[dateStr] || { activities: [], dailyNote: '' };
}

export function saveDay(dateStr, dayData) {
  const days = getDays();
  days[dateStr] = dayData;
  localStorage.setItem(_daysKey(), JSON.stringify(days));
}

export function addActivity(dateStr, activity) {
  const day = getDay(dateStr);
  activity.id = crypto.randomUUID();
  activity.timestamp = Date.now();
  day.activities = [...day.activities, activity];
  saveDay(dateStr, day);
  return activity;
}

export function updateActivity(dateStr, id, updates) {
  const day = getDay(dateStr);
  day.activities = day.activities.map(a => a.id === id ? { ...a, ...updates } : a);
  saveDay(dateStr, day);
}

export function deleteActivity(dateStr, id) {
  const day = getDay(dateStr);
  day.activities = day.activities.filter(a => a.id !== id);
  saveDay(dateStr, day);
}

export function saveDailyNote(dateStr, note) {
  const day = getDay(dateStr);
  day.dailyNote = note;
  saveDay(dateStr, day);
}

export function getDaysInRange(startStr, endStr) {
  const days = getDays();
  const result = [];
  const cur = new Date(startStr + 'T00:00:00');
  const end = new Date(endStr + 'T00:00:00');
  while (cur <= end) {
    const key = toDateStr(cur);
    result.push({ date: key, ...(days[key] || { activities: [], dailyNote: '' }) });
    cur.setDate(cur.getDate() + 1);
  }
  return result;
}

// ── Custom activities (profile-scoped) ────────────────────
export function getCustomActivities() {
  try { return JSON.parse(localStorage.getItem(_customKey())) || []; }
  catch { return []; }
}

export function saveCustomActivity(activity) {
  const existing = getCustomActivities();
  if (existing.some(a => a.name.toLowerCase() === activity.name.toLowerCase())) return;
  existing.push(activity);
  localStorage.setItem(_customKey(), JSON.stringify(existing));
}

export function updateCustomActivity(id, updates) {
  const existing = getCustomActivities().map(a => a.id === id ? { ...a, ...updates } : a);
  localStorage.setItem(_customKey(), JSON.stringify(existing));
}

// ── Incidents (profile-scoped, keyed by date) ─────────────
function _getAllIncidents() {
  try { return JSON.parse(localStorage.getItem(_incidentsKey())) || {}; }
  catch { return {}; }
}

export function getIncidents(dateStr) {
  return _getAllIncidents()[dateStr] || [];
}

export function addIncident(dateStr, incident) {
  const all = _getAllIncidents();
  incident.id = crypto.randomUUID();
  incident.timestamp = Date.now();
  all[dateStr] = [...(all[dateStr] || []), incident];
  localStorage.setItem(_incidentsKey(), JSON.stringify(all));
  return incident;
}

export function updateIncident(dateStr, id, updates) {
  const all = _getAllIncidents();
  all[dateStr] = (all[dateStr] || []).map(i => i.id === id ? { ...i, ...updates } : i);
  localStorage.setItem(_incidentsKey(), JSON.stringify(all));
}

export function deleteIncident(dateStr, id) {
  const all = _getAllIncidents();
  all[dateStr] = (all[dateStr] || []).filter(i => i.id !== id);
  localStorage.setItem(_incidentsKey(), JSON.stringify(all));
}

export function getIncidentsInRange(startStr, endStr) {
  const all = _getAllIncidents();
  const result = [];
  const cur = new Date(startStr + 'T00:00:00');
  const end = new Date(endStr + 'T00:00:00');
  while (cur <= end) {
    const key = toDateStr(cur);
    if (all[key]?.length) result.push({ date: key, incidents: all[key] });
    cur.setDate(cur.getDate() + 1);
  }
  return result;
}

// ── Session goals (profile-scoped, keyed by date) ─────────
function _getAllGoals() {
  try { return JSON.parse(localStorage.getItem(_goalsKey())) || {}; }
  catch { return {}; }
}

export function getGoals(dateStr) {
  return _getAllGoals()[dateStr] || [];
}

export function addGoal(dateStr, text) {
  const all = _getAllGoals();
  const goal = { id: crypto.randomUUID(), text, outcome: null, timestamp: Date.now() };
  all[dateStr] = [...(all[dateStr] || []), goal];
  localStorage.setItem(_goalsKey(), JSON.stringify(all));
  return goal;
}

export function updateGoal(dateStr, id, updates) {
  const all = _getAllGoals();
  all[dateStr] = (all[dateStr] || []).map(g => g.id === id ? { ...g, ...updates } : g);
  localStorage.setItem(_goalsKey(), JSON.stringify(all));
}

export function deleteGoal(dateStr, id) {
  const all = _getAllGoals();
  all[dateStr] = (all[dateStr] || []).filter(g => g.id !== id);
  localStorage.setItem(_goalsKey(), JSON.stringify(all));
}

// Returns unique goal texts from the last 30 days, most recent first
export function getRecentGoalTexts() {
  const all = _getAllGoals();
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 30);
  const seen = new Set();
  const results = [];
  // Sort dates descending so most recent wins dedup
  Object.keys(all).sort().reverse().forEach(dateStr => {
    if (new Date(dateStr + 'T00:00:00') < cutoff) return;
    (all[dateStr] || []).slice().reverse().forEach(g => {
      const t = g.text?.trim();
      if (t && !seen.has(t)) { seen.add(t); results.push(t); }
    });
  });
  return results;
}

export function getGoalsInRange(startStr, endStr) {
  const all = _getAllGoals();
  const result = [];
  const cur = new Date(startStr + 'T00:00:00');
  const end = new Date(endStr + 'T00:00:00');
  while (cur <= end) {
    const key = toDateStr(cur);
    if (all[key]?.length) result.push({ date: key, goals: all[key] });
    cur.setDate(cur.getDate() + 1);
  }
  return result;
}

// ── Legacy getProfile / saveProfile shims ─────────────────
// report.js and pdf.js call these — keep them working
export function getProfile() { return getActiveProfile(); }
export function saveProfile(updates) {
  const id = getActiveProfileId();
  if (id) updateProfile(id, updates);
}

export function toDateStr(date) {
  return date.toISOString().slice(0, 10);
}
