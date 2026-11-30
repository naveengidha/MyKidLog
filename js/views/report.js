// report.js — report view with date range picker and PDF export

import { getDaysInRange, getProfile, getIncidentsInRange, getGoalsInRange, toDateStr } from '../store.js';
import { exportPDF, buildRangePDF, shareOrDownload } from '../lib/pdf.js';
import { CATEGORY_LABELS } from '../data.js';
import { countForCategory, getTargets } from '../utils/coverage.js';

export function renderReport(container) {
  container.innerHTML = buildReport('week');
  attachReportEvents(container);
}

function getRange(key) {
  const today = new Date(); today.setHours(0,0,0,0);
  const end = toDateStr(today);
  if (key === 'week') {
    const start = new Date(today); start.setDate(today.getDate() - 6);
    return { start: toDateStr(start), end, label: 'Last 7 days' };
  }
  if (key === '2week') {
    const start = new Date(today); start.setDate(today.getDate() - 13);
    return { start: toDateStr(start), end, label: 'Last 14 days' };
  }
  if (key === 'month') {
    const start = new Date(today); start.setDate(today.getDate() - 29);
    return { start: toDateStr(start), end, label: 'Last 30 days' };
  }
  return { start: end, end, label: 'Custom' };
}

function buildReport(rangeKey, customStart, customEnd) {
  const range = rangeKey === 'custom'
    ? { start: customStart, end: customEnd, label: `${customStart} to ${customEnd}` }
    : getRange(rangeKey);

  const days = getDaysInRange(range.start, range.end);
  const totalActivities = days.reduce((s, d) => s + d.activities.length, 0);
  const totalMins = days.reduce((s, d) => s + d.activities.reduce((m, a) => m + (a.duration||0), 0), 0);

  // Category targets summary
  const profile = getProfile();
  const targets = getTargets(profile);
  const numDays = days.length;
  const numWeeks = numDays / 7; // may be fractional for custom ranges

  const targetRows = Object.entries(CATEGORY_LABELS).map(([key, label]) => {
    const actual = countForCategory(days, key);
    const weekTarget = targets[key];
    const periodTarget = Math.round(weekTarget * numWeeks);
    const pct = periodTarget > 0 ? Math.min(actual / periodTarget, 1) : (actual > 0 ? 1 : 0);
    const met = actual >= periodTarget;
    const barColor = met ? 'var(--success, #10b981)' : (actual > 0 ? 'var(--warning, #f59e0b)' : 'var(--border)');
    const statusLabel = met ? '✓' : (actual > 0 ? `${actual}/${periodTarget}` : `0/${periodTarget}`);
    const statusColor = met ? 'var(--success,#10b981)' : (actual > 0 ? 'var(--warning,#f59e0b)' : 'var(--text-muted)');
    return `
      <tr>
        <td style="font-size:13px">${escHtml(label)}</td>
        <td style="text-align:center;font-size:12px;color:var(--text-muted)">${weekTarget}×/wk</td>
        <td style="width:80px">
          <div style="background:var(--border);border-radius:4px;height:6px;overflow:hidden">
            <div style="width:${Math.round(pct*100)}%;background:${barColor};height:100%;border-radius:4px;transition:width .3s"></div>
          </div>
        </td>
        <td style="text-align:right;font-size:13px;font-weight:600;color:${statusColor}">${statusLabel}</td>
      </tr>
    `;
  }).join('');

  const targetsTable = `
    <div class="section-heading" style="margin-bottom:8px">Category targets</div>
    <div style="border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;margin-bottom:16px">
      <table style="width:100%;border-collapse:collapse">
        <thead><tr style="background:var(--surface-alt,#f8f8ff)">
          <th style="text-align:left;padding:8px 10px;font-size:12px;font-weight:600;color:var(--text-muted)">Category</th>
          <th style="text-align:center;padding:8px 10px;font-size:12px;font-weight:600;color:var(--text-muted)">Target</th>
          <th style="padding:8px 10px;font-size:12px;font-weight:600;color:var(--text-muted)">Progress</th>
          <th style="text-align:right;padding:8px 10px;font-size:12px;font-weight:600;color:var(--text-muted)">Actual</th>
        </tr></thead>
        <tbody>${targetRows}</tbody>
      </table>
    </div>
  `;

  const PROMPT_LABEL = { independent: 'Independent', verbal: 'Verbal', gestural: 'Gestural', physical: 'Physical' };

  const incidentDays = getIncidentsInRange(range.start, range.end);
  const totalIncidents = incidentDays.reduce((s, d) => s + d.incidents.length, 0);

  // Build a flat day-by-day index of incidents for quick lookup
  const incidentsByDate = {};
  incidentDays.forEach(d => { incidentsByDate[d.date] = d.incidents; });

  // Build a flat day-by-day index of goals
  const goalDays = getGoalsInRange(range.start, range.end);
  const goalsByDate = {};
  goalDays.forEach(d => { goalsByDate[d.date] = d.goals; });

  const OUTCOME_LABEL = { achieved: 'Achieved', partial: 'Partial', not_attempted: 'Not attempted' };
  const OUTCOME_COLOR = { achieved: '#10b981', partial: '#f59e0b', not_attempted: '#9ca3af' };

  const dayCards = days.flatMap(day => {
    const dayIncidents = incidentsByDate[day.date] || [];
    const dayGoals     = goalsByDate[day.date]     || [];
    if (!day.activities.length && !day.dailyNote && !dayIncidents.length && !dayGoals.length) return [];

    const dateLabel = new Date(day.date + 'T00:00:00').toLocaleDateString('en-AU', {
      weekday: 'short', day: 'numeric', month: 'short'
    });

    const activityItems = day.activities.map(a => {
      const cats   = (a.categories||[]).map(c => CATEGORY_LABELS[c]||c).join(', ');
      const energy = a.energy ? ['','Calm','Low','Moderate','High','Very energetic'][a.energy] : '';
      const prompt = a.promptLevel ? (PROMPT_LABEL[a.promptLevel] || a.promptLevel) : '';
      return `
        <div class="report-activity-item">
          <div class="report-item-name">${escHtml(a.name)}</div>
          <div class="report-item-meta">
            <span class="chip chip-duration">${fmtDur(a.duration)}</span>
            ${cats ? `<span class="chip chip-meta" style="font-size:11px">${escHtml(cats)}</span>` : ''}
            ${energy ? `<span class="chip chip-meta">Energy: ${escHtml(energy)}</span>` : ''}
            ${prompt ? `<span class="chip chip-meta chip-prompt">Prompt: ${escHtml(prompt)}</span>` : ''}
          </div>
          ${a.note ? `<div class="report-item-note">${escHtml(a.note)}</div>` : ''}
        </div>`;
    }).join('');

    const incidentItems = dayIncidents.map(inc => `
      <div class="report-activity-item report-incident-item">
        <div class="report-item-name incident-type-label">⚠ ${escHtml(inc.behaviourType)}${inc.duration ? ` · ${inc.duration}m` : ''}</div>
        ${inc.antecedent  ? `<div class="report-item-note"><strong>Before:</strong> ${escHtml(inc.antecedent)}</div>`  : ''}
        ${inc.consequence ? `<div class="report-item-note"><strong>Managed:</strong> ${escHtml(inc.consequence)}</div>` : ''}
        ${inc.note        ? `<div class="report-item-note">${escHtml(inc.note)}</div>` : ''}
      </div>`).join('');

    const noteHtml = day.dailyNote
      ? `<div class="report-session-note">📝 ${escHtml(day.dailyNote)}</div>`
      : '';

    const goalsHtml = dayGoals.length
      ? dayGoals.map(g => {
          const color = OUTCOME_COLOR[g.outcome] || '#9ca3af';
          const label = OUTCOME_LABEL[g.outcome] || '';
          return `<div class="report-goal-item">
            <span class="report-goal-text">${escHtml(g.text)}</span>
            ${label ? `<span class="report-goal-outcome" style="color:${color};border-color:${color}">${label}</span>` : ''}
          </div>`;
        }).join('')
      : '';

    return [`
      <div class="report-day-card">
        <div class="report-day-heading">${dateLabel}</div>
        ${goalsHtml ? `<div class="report-goals-block">${goalsHtml}</div>` : ''}
        ${activityItems || '<div class="report-item-note" style="color:var(--text-muted);font-style:italic">No activities</div>'}
        ${incidentItems}
        ${noteHtml}
      </div>`];
  });

  const ranges = [
    { key:'week',  label:'Last 7 days' },
    { key:'2week', label:'Last 14 days' },
    { key:'month', label:'Last 30 days' },
    { key:'custom',label:'Custom' },
  ];

  const pills = ranges.map(r =>
    `<button class="range-pill${rangeKey===r.key?' selected':''}" data-range="${r.key}">${r.label}</button>`
  ).join('');

  const today = toDateStr(new Date());
  const twoWeeksAgo = (() => { const d=new Date(); d.setDate(d.getDate()-13); return toDateStr(d); })();

  return `
    <div class="view-header">
      <span class="view-title">Report</span>
    </div>

    <div class="report-section">
      <div class="section-heading">Date range</div>
      <div class="range-pills">${pills}</div>

      <div id="custom-range" style="display:${rangeKey==='custom'?'flex':'none'};gap:10px;flex-wrap:wrap;margin-bottom:14px">
        <label class="field-label" style="flex:1;min-width:130px">From
          <input type="date" class="text-input" id="range-start" value="${customStart||twoWeeksAgo}" />
        </label>
        <label class="field-label" style="flex:1;min-width:130px">To
          <input type="date" class="text-input" id="range-end" value="${customEnd||today}" />
        </label>
        <div style="display:flex;align-items:flex-end;padding-bottom:14px">
          <button class="btn-secondary" id="apply-custom">Apply</button>
        </div>
      </div>

      <div style="display:flex;gap:16px;margin-bottom:16px">
        <div class="card" style="flex:1;margin:0;text-align:center">
          <div style="font-size:24px;font-weight:700;color:var(--primary)">${totalActivities}</div>
          <div style="font-size:12px;color:var(--text-muted)">Activities</div>
        </div>
        <div class="card" style="flex:1;margin:0;text-align:center">
          <div style="font-size:24px;font-weight:700;color:var(--primary)">${fmtDur(totalMins)}</div>
          <div style="font-size:12px;color:var(--text-muted)">Total time</div>
        </div>
        <div class="card" style="flex:1;margin:0;text-align:center">
          <div style="font-size:24px;font-weight:700;color:${totalIncidents > 0 ? 'var(--danger,#ef4444)' : 'var(--text-muted)'}">${totalIncidents}</div>
          <div style="font-size:12px;color:var(--text-muted)">Incidents</div>
        </div>
      </div>

      ${targetsTable}

      ${dayCards.length
        ? dayCards.join('')
        : `<div class="empty-state"><p>No activities logged in this period.</p></div>`
      }
    </div>

    <div class="report-section">
      <button class="btn-primary" id="export-pdf">Export PDF</button>
      <p class="text-muted" style="margin-top:8px;text-align:center;font-size:12px">
        Not a clinical or diagnostic document.
      </p>
    </div>
  `;
}

function attachReportEvents(container) {
  let rangeKey = 'week';
  let customStart = null;
  let customEnd   = null;

  function rerender() {
    const scrollY = container.closest('main')?.scrollTop || 0;
    container.innerHTML = buildReport(rangeKey, customStart, customEnd);
    attachReportEvents(container);
    container.closest('main')?.scrollTo(0, scrollY);
  }

  container.querySelectorAll('.range-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      rangeKey = pill.dataset.range;
      rerender();
    });
  });

  container.querySelector('#apply-custom')?.addEventListener('click', () => {
    customStart = container.querySelector('#range-start').value;
    customEnd   = container.querySelector('#range-end').value;
    if (customStart && customEnd && customStart <= customEnd) rerender();
  });

  container.querySelector('#export-pdf')?.addEventListener('click', () => {
    const range = rangeKey === 'custom'
      ? { start: customStart, end: customEnd, label: `${customStart} to ${customEnd}` }
      : getRange(rangeKey);
    const days      = getDaysInRange(range.start, range.end);
    const profile   = getProfile();
    const incidents = getIncidentsInRange(range.start, range.end);
    const goalDays  = getGoalsInRange(range.start, range.end);
    exportPDF(days, profile, range.label, getTargets(profile), incidents, goalDays);
  });
}

function fmtDur(m) {
  if (!m) return '0m';
  const h = Math.floor(m / 60), rem = m % 60;
  return h > 0 ? (rem > 0 ? `${h}h ${rem}m` : `${h}h`) : `${rem}m`;
}

function escHtml(s) {
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
