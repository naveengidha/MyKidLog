// daily.js — daily view

import { getDay, saveDailyNote, deleteActivity, getIncidents, deleteIncident,
         getGoals, addGoal, updateGoal, deleteGoal, getRecentGoalTexts } from '../store.js';
import { CATEGORY_LABELS } from '../data.js';
import { openLogSheet } from './log.js';
import { openIncidentSheet } from './incident.js';
import { toDateStr, getActiveProfile } from '../store.js';
import { getWeekCoverage, getMissingCategories, getSuggestionsForCategory } from '../utils/coverage.js';
import { buildSessionPDF, shareOrDownload } from '../lib/pdf.js';

// Category colours for nudge chips (matches CSS tokens)
const CAT_COLORS = {
  gross:   '#10b981', fine:    '#f59e0b', cog:     '#3b82f6',
  exec:    '#8b5cf6', comm:    '#ec4899', social:  '#06b6d4',
  emo:     '#f97316', sensory: '#84cc16', acad:    '#6366f1',
  create:  '#d946ef', life:    '#14b8a6',
};

const PROMPT_LABEL = {
  independent: 'Independent',
  verbal:      'Verbal prompt',
  gestural:    'Gestural prompt',
  physical:    'Physical prompt',
};

const ENERGY_LABEL = ['', 'Calm', 'Low', 'Moderate', 'High', 'Very energetic'];

let currentDate = new Date();
currentDate.setHours(0, 0, 0, 0);

export function renderDaily(container) {
  container.innerHTML = buildDaily();
  attachDailyEvents(container);
}

function getWeekDaysForDate(date) {
  // Get Mon–Sun containing the given date
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const dow = d.getDay();
  const diff = (dow === 0) ? -6 : 1 - dow;
  const mon = new Date(d);
  mon.setDate(d.getDate() + diff);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const day = new Date(mon);
    day.setDate(mon.getDate() + i);
    days.push(getDay(toDateStr(day)));
  }
  return days;
}

const OUTCOME_LABELS = {
  achieved:     'Achieved',
  partial:      'Partial',
  not_attempted:'Not attempted',
};

const OUTCOME_COLORS = {
  achieved:      '#10b981',
  partial:       '#f59e0b',
  not_attempted: '#9ca3af',
};

function buildGoalsSection(dateStr) {
  const goals = getGoals(dateStr);
  const goalsHtml = goals.map(g => goalRow(g)).join('');
  return `
    <div class="goals-section" id="goals-section">
      <div class="goals-heading">Session goals</div>
      <div id="goals-list">${goalsHtml}</div>
      <div class="goals-add-row">
        <div class="goals-input-wrap">
          <input type="text" class="text-input goals-input" id="goals-input"
            placeholder="Add a goal for this session…" autocomplete="off" />
          <div class="goals-suggestions hidden" id="goals-suggestions"></div>
        </div>
        <button class="btn-goals-add" id="btn-add-goal">Add</button>
      </div>
    </div>
  `;
}

function goalRow(g) {
  const chips = Object.entries(OUTCOME_LABELS).map(([key, label]) => {
    const isActive = g.outcome === key;
    const color    = OUTCOME_COLORS[key];
    const style    = isActive
      ? `background:${color};color:#fff;border-color:${color}`
      : `color:${color};border-color:${color}`;
    return `<button class="chip goal-outcome-chip${isActive ? ' active' : ''}"
      data-id="${g.id}" data-outcome="${key}" style="${style}">${label}</button>`;
  }).join('');

  return `
    <div class="goal-row" data-id="${g.id}">
      <div class="goal-text">${escHtml(g.text)}</div>
      <div class="goal-outcomes">${chips}</div>
      <button class="icon-btn danger del-goal-btn" data-id="${g.id}" title="Remove goal">🗑</button>
    </div>
  `;
}

function buildNudgeBanner(isToday) {
  if (!isToday) return '';

  const weekDays = getWeekDaysForDate(currentDate);
  const covered  = getWeekCoverage(weekDays);
  const missing  = getMissingCategories(covered);

  if (missing.length === 0) {
    return `<div class="nudge-banner all-covered">
      <div class="nudge-banner-title">Great variety this week — all 11 categories covered!</div>
    </div>`;
  }

  // Only nudge when there are gaps; show up to 5 missing chips to avoid overwhelming
  const shown = missing.slice(0, 5);
  const chips = shown.map(({ key, label }) => {
    const color = CAT_COLORS[key] || '#6b7280';
    const suggestions = getSuggestionsForCategory(key).join(', ');
    return `<button class="nudge-chip" data-cat="${key}" data-label="${escHtml(label)}"
      style="color:${color};border-color:${color}"
      title="Try: ${escHtml(suggestions)}"
    >${escHtml(label)}</button>`;
  }).join('');

  const remaining = missing.length - shown.length;
  const tail = remaining > 0
    ? `<span style="font-size:12px;color:var(--text-muted);align-self:center">+${remaining} more</span>`
    : '';

  return `<div class="nudge-banner">
    <div class="nudge-banner-title">Not tried yet this week — tap a category to log one</div>
    <div class="nudge-chips">${chips}${tail}</div>
  </div>`;
}

function buildDaily() {
  const dateStr = toDateStr(currentDate);
  const day = getDay(dateStr);
  const isToday = dateStr === toDateStr(new Date());
  const incidents = getIncidents(dateStr);

  const dateLabel = currentDate.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });

  const activitiesHtml = day.activities.length
    ? day.activities.map(a => activityCard(a, dateStr)).join('')
    : `<div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        <p>No activities logged yet.<br>Tap <strong>+</strong> to add one.</p>
      </div>`;

  const incidentsHtml = incidents.length
    ? incidents.map(i => incidentCard(i, dateStr)).join('')
    : '';

  return `
    <div class="view-header">
      <div class="date-nav">
        <button class="date-nav-btn" id="prev-day">&#8249;</button>
        <span class="date-label">${dateLabel}</span>
        <button class="date-nav-btn" id="next-day">&#8250;</button>
      </div>
      ${!isToday ? `<button class="today-btn" id="go-today">Today</button>` : ''}
    </div>

    ${buildGoalsSection(dateStr)}

    ${buildNudgeBanner(isToday)}

    <div id="activity-list" style="padding-top:4px">
      ${activitiesHtml}
    </div>

    ${incidentsHtml
      ? `<div id="incident-list" style="padding-top:4px">${incidentsHtml}</div>`
      : ''}

    <div class="daily-note-section">
      <div class="divider"></div>
      <div class="daily-note-label">Session notes</div>
      <textarea
        class="daily-note-textarea session-notes"
        id="daily-note"
        placeholder="Overall session summary — regulation, engagement, highlights, next steps…"
      >${escHtml(day.dailyNote)}</textarea>
      <div class="saved-hint" id="note-saved"></div>
    </div>

    <div class="session-actions">
      <button class="btn-session-export" id="btn-export-pdf">Export PDF</button>
      <button class="btn-session-export btn-session-share" id="btn-share">Share</button>
    </div>

    <button class="fab" id="fab-add" aria-label="Log activity">+</button>
    <button class="btn-log-incident" id="btn-incident">Log incident</button>
  `;
}

function incidentCard(inc, dateStr) {
  const durText = inc.duration ? `${inc.duration}m` : '';
  return `
    <div class="card card-incident" data-id="${inc.id}">
      <div class="card-row">
        <span class="card-title incident-type-label">⚠ ${escHtml(inc.behaviourType)}</span>
        <div style="display:flex;gap:4px">
          <button class="icon-btn edit-incident-btn" data-id="${inc.id}" data-date="${dateStr}" title="Edit">✏️</button>
          <button class="icon-btn danger del-incident-btn" data-id="${inc.id}" data-date="${dateStr}" title="Delete">🗑</button>
        </div>
      </div>
      <div class="card-meta">
        ${durText ? `<span class="chip chip-duration">${durText}</span>` : ''}
        ${inc.antecedent ? `<span class="chip chip-meta">Before: ${escHtml(inc.antecedent)}</span>` : ''}
      </div>
      ${inc.consequence ? `<div class="card-note">Managed: ${escHtml(inc.consequence)}</div>` : ''}
      ${inc.note ? `<div class="card-note">${escHtml(inc.note)}</div>` : ''}
    </div>
  `;
}

function activityCard(a, dateStr) {
  const catChips = (a.categories || [])
    .map(c => `<span class="chip chip-${c}">${CATEGORY_LABELS[c] || c}</span>`)
    .join('');
  const energyHtml = a.energy
    ? `<span class="chip chip-meta">Energy: ${ENERGY_LABEL[a.energy] || a.energy}</span>`
    : '';
  const promptHtml = a.promptLevel
    ? `<span class="chip chip-meta chip-prompt">Prompt: ${PROMPT_LABEL[a.promptLevel] || a.promptLevel}</span>`
    : '';
  return `
    <div class="card" data-id="${a.id}">
      <div class="card-row">
        <span class="card-title">${escHtml(a.name)}</span>
        <div style="display:flex;gap:4px">
          <button class="icon-btn edit-btn" data-id="${a.id}" data-date="${dateStr}" title="Edit">✏️</button>
          <button class="icon-btn danger del-btn" data-id="${a.id}" data-date="${dateStr}" title="Delete">🗑</button>
        </div>
      </div>
      <div class="card-meta">
        <span class="chip chip-duration">${fmtDur(a.duration)}</span>
        ${catChips}
        ${energyHtml}
        ${promptHtml}
      </div>
      ${a.note ? `<div class="card-note">${escHtml(a.note)}</div>` : ''}
    </div>
  `;
}

function attachDailyEvents(container) {
  const dateStr = toDateStr(currentDate);

  // ── Session goals ──────────────────────────────────────────
  const goalsInput = container.querySelector('#goals-input');
  const goalsSugg  = container.querySelector('#goals-suggestions');

  function refreshGoalsList() {
    const list = container.querySelector('#goals-list');
    if (list) list.innerHTML = getGoals(dateStr).map(g => goalRow(g)).join('');
    attachGoalRowEvents();
  }

  function attachGoalRowEvents() {
    container.querySelectorAll('.goal-outcome-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const goals    = getGoals(dateStr);
        const goal     = goals.find(g => g.id === btn.dataset.id);
        const newOutcome = goal?.outcome === btn.dataset.outcome ? null : btn.dataset.outcome;
        updateGoal(dateStr, btn.dataset.id, { outcome: newOutcome });
        refreshGoalsList();
      });
    });

    container.querySelectorAll('.del-goal-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        deleteGoal(dateStr, btn.dataset.id);
        refreshGoalsList();
      });
    });
  }

  attachGoalRowEvents();

  // Add goal button
  container.querySelector('#btn-add-goal')?.addEventListener('click', () => {
    const text = goalsInput?.value.trim();
    if (!text) { goalsInput?.focus(); return; }
    addGoal(dateStr, text);
    goalsInput.value = '';
    goalsSugg?.classList.add('hidden');
    refreshGoalsList();
  });

  // Enter key in goals input
  goalsInput?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      const text = goalsInput.value.trim();
      if (!text) return;
      addGoal(dateStr, text);
      goalsInput.value = '';
      goalsSugg?.classList.add('hidden');
      refreshGoalsList();
    }
  });

  // Recent goal suggestions
  goalsInput?.addEventListener('focus', () => {
    const recent = getRecentGoalTexts();
    if (!recent.length || !goalsSugg) return;
    goalsSugg.innerHTML = recent.slice(0, 5).map(t =>
      `<div class="goals-suggestion-item" data-text="${escHtml(t)}">${escHtml(t)}</div>`
    ).join('');
    goalsSugg.classList.remove('hidden');
  });

  goalsInput?.addEventListener('blur', () => {
    setTimeout(() => goalsSugg?.classList.add('hidden'), 150);
  });

  goalsSugg?.addEventListener('click', e => {
    const item = e.target.closest('.goals-suggestion-item');
    if (!item) return;
    goalsInput.value = item.dataset.text;
    goalsSugg.classList.add('hidden');
    goalsInput.focus();
  });

  // Filter suggestions as user types
  goalsInput?.addEventListener('input', () => {
    const q = goalsInput.value.toLowerCase();
    if (!q) { goalsSugg?.classList.add('hidden'); return; }
    const recent = getRecentGoalTexts().filter(t => t.toLowerCase().includes(q));
    if (!recent.length || !goalsSugg) { goalsSugg?.classList.add('hidden'); return; }
    goalsSugg.innerHTML = recent.slice(0, 5).map(t =>
      `<div class="goals-suggestion-item" data-text="${escHtml(t)}">${escHtml(t)}</div>`
    ).join('');
    goalsSugg.classList.remove('hidden');
  });

  // ── Date navigation ────────────────────────────────────────
  container.querySelector('#prev-day')?.addEventListener('click', () => {
    currentDate.setDate(currentDate.getDate() - 1);
    renderDaily(container);
  });
  container.querySelector('#next-day')?.addEventListener('click', () => {
    currentDate.setDate(currentDate.getDate() + 1);
    renderDaily(container);
  });
  container.querySelector('#go-today')?.addEventListener('click', () => {
    currentDate = new Date(); currentDate.setHours(0,0,0,0);
    renderDaily(container);
  });

  container.querySelector('#fab-add')?.addEventListener('click', () => {
    openLogSheet(dateStr, null, () => renderDaily(container));
  });

  container.querySelector('#btn-incident')?.addEventListener('click', () => {
    openIncidentSheet(dateStr, null, () => renderDaily(container));
  });

  function buildAndExport(share) {
    const day      = getDay(dateStr);
    const incidents = getIncidents(dateStr);
    const goals    = getGoals(dateStr);
    const profile  = getActiveProfile();
    const doc      = buildSessionPDF(dateStr, day, incidents, profile, goals);
    const name     = (profile.name || 'Client').replace(/\s+/g, '-');
    const filename = `SessionNotes-${name}-${dateStr}.pdf`;
    if (share) shareOrDownload(doc, filename);
    else doc.save(filename);
  }

  container.querySelector('#btn-export-pdf')?.addEventListener('click', () => buildAndExport(false));
  container.querySelector('#btn-share')?.addEventListener('click',      () => buildAndExport(true));

  // Nudge chip → open log sheet pre-filtered to that category
  container.querySelectorAll('.nudge-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      openLogSheet(dateStr, { _prefillCategory: btn.dataset.cat, _prefillLabel: btn.dataset.label }, () => renderDaily(container));
    });
  });

  // Delete
  container.querySelectorAll('.del-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (confirm('Delete this activity?')) {
        deleteActivity(btn.dataset.date, btn.dataset.id);
        renderDaily(container);
      }
    });
  });

  // Edit activity
  container.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const day = getDay(btn.dataset.date);
      const act = day.activities.find(a => a.id === btn.dataset.id);
      if (act) openLogSheet(btn.dataset.date, act, () => renderDaily(container));
    });
  });

  // Edit incident
  container.querySelectorAll('.edit-incident-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const incidents = getIncidents(btn.dataset.date);
      const inc = incidents.find(i => i.id === btn.dataset.id);
      if (inc) openIncidentSheet(btn.dataset.date, inc, () => renderDaily(container));
    });
  });

  // Delete incident
  container.querySelectorAll('.del-incident-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (confirm('Delete this incident record?')) {
        deleteIncident(btn.dataset.date, btn.dataset.id);
        renderDaily(container);
      }
    });
  });

  // Daily note auto-save
  let noteTimer;
  const noteEl = container.querySelector('#daily-note');
  const hintEl = container.querySelector('#note-saved');
  noteEl?.addEventListener('input', () => {
    clearTimeout(noteTimer);
    hintEl.textContent = '';
    noteTimer = setTimeout(() => {
      saveDailyNote(toDateStr(currentDate), noteEl.value);
      hintEl.textContent = 'Saved';
      setTimeout(() => { hintEl.textContent = ''; }, 1500);
    }, 600);
  });
}

export function jumpToDate(dateStr) {
  currentDate = new Date(dateStr + 'T00:00:00');
}

function fmtDur(m) {
  if (!m) return '0m';
  const h = Math.floor(m / 60), rem = m % 60;
  return h > 0 ? (rem > 0 ? `${h}h ${rem}m` : `${h}h`) : `${rem}m`;
}

function escHtml(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
