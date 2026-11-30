// weekly.js — weekly view (mobile-first vertical rows)

import { getDay, getActiveProfile, getIncidentsInRange, getGoalsInRange } from '../store.js';
import { CATEGORY_LABELS } from '../data.js';
import { navigate } from '../app.js';
import { jumpToDate } from './daily.js';
import { toDateStr } from '../store.js';
import { getWeekCoverage, countForCategory, CAT_SHORT, getTargets } from '../utils/coverage.js';
import { buildRangePDF, shareOrDownload } from '../lib/pdf.js';

const DAY_NAMES = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

const CAT_COLORS = {
  gross:   '#10b981', fine:    '#f59e0b', cog:     '#3b82f6',
  exec:    '#8b5cf6', comm:    '#ec4899', social:  '#06b6d4',
  emo:     '#f97316', sensory: '#84cc16', acad:    '#6366f1',
  create:  '#d946ef', life:    '#14b8a6',
};

let weekStart = getMonday(new Date());

export function renderWeekly(container) {
  container.innerHTML = buildWeekly();
  attachWeeklyEvents(container);
}

function getMonday(d) {
  const date = new Date(d);
  date.setHours(0, 0, 0, 0);
  const day = date.getDay();
  const diff = (day === 0) ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  return date;
}

function buildRing(catKey, count, target) {
  const color = CAT_COLORS[catKey] || '#94a3b8';
  const grey  = '#e4e7ec';
  const r = 17, cx = 22, cy = 22;
  const circumference = 2 * Math.PI * r;

  // Progress fraction: 0 → grey, partial → partial arc, >= target → full arc
  const fraction = target > 0 ? Math.min(count / target, 1) : (count > 0 ? 1 : 0);
  const met = count >= target;

  let strokeDash, strokeColor, fillColor;
  if (count === 0) {
    strokeDash  = `0 ${circumference}`;
    strokeColor = grey;
    fillColor   = 'none';
  } else {
    strokeDash  = `${circumference * fraction} ${circumference}`;
    strokeColor = color;
    fillColor   = met ? color + '22' : 'none';
  }

  const coveredClass = count > 0 ? ' covered' : '';
  const metClass     = met ? ' target-met' : (count > 0 ? ' target-partial' : '');
  const title = `${CATEGORY_LABELS[catKey]}: ${count}/${target} this week`;

  return `
    <div class="coverage-ring${coveredClass}${metClass}" title="${title}">
      <svg viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="${cx}" cy="${cy}" r="${r}" stroke="${grey}" stroke-width="4" fill="none"/>
        <circle cx="${cx}" cy="${cy}" r="${r}"
          stroke="${strokeColor}" stroke-width="4"
          fill="${fillColor}"
          stroke-dasharray="${strokeDash}"
          stroke-dashoffset="0"
          stroke-linecap="round"
          transform="rotate(-90 ${cx} ${cy})"
        />
        ${count >= target && target > 0
          ? `<text x="${cx}" y="${cy+1}" text-anchor="middle" dominant-baseline="middle" font-size="10" font-weight="700" fill="${color}">✓</text>`
          : count > 0
          ? `<text x="${cx}" y="${cy+1}" text-anchor="middle" dominant-baseline="middle" font-size="11" font-weight="700" fill="${color}">${count}</text>`
          : ''
        }
      </svg>
      <span class="coverage-ring-label">${CAT_SHORT[catKey] || catKey}</span>
    </div>
  `;
}

function buildWeekly() {
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    days.push(d);
  }

  const todayStr  = toDateStr(new Date());
  const weekLabel = `${days[0].toLocaleDateString('en-AU',{day:'numeric',month:'short'})} – ${days[6].toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric'})}`;

  const weekDayData = days.map(d => getDay(toDateStr(d)));
  const covered     = getWeekCoverage(weekDayData);
  const coveredCount = covered.size;

  const profile = getActiveProfile();
  const targets = getTargets(profile);
  const metCount = Object.keys(targets).filter(k => countForCategory(weekDayData, k) >= targets[k]).length;

  const allRings = Object.keys(CAT_COLORS).map(key =>
    buildRing(key, countForCategory(weekDayData, key), targets[key])
  );
  const rings = `
    <div class="coverage-row-line">${allRings.slice(0, 6).join('')}</div>
    <div class="coverage-row-line">${allRings.slice(6).join('')}</div>
  `;

  // Vertical rows — one per day
  const rows = days.map((d, i) => {
    const dStr    = toDateStr(d);
    const isToday = dStr === todayStr;
    const dayData = getDay(dStr);
    const count   = dayData.activities.length;
    const mins    = dayData.activities.reduce((s, a) => s + (a.duration || 0), 0);

    const chips = dayData.activities.map(a => {
      const cat = a.categories?.[0] || 'cog';
      return `<span class="week-chip chip-${cat}">${escHtml(a.name)}</span>`;
    }).join('');

    const summary = count > 0
      ? `<strong>${count}</strong> act · ${fmtDur(mins)}`
      : `<span style="color:var(--text-muted)">nothing logged</span>`;

    return `
      <div class="week-row${isToday ? ' today' : ''}" data-date="${dStr}">
        <div class="week-row-header">
          <div class="week-row-day">
            <span class="week-day-name">${DAY_NAMES[i]}</span>
            <span class="week-day-num">${d.getDate()}</span>
          </div>
          <div class="week-row-summary">${summary}</div>
        </div>
        ${count > 0
          ? `<div class="week-row-chips">${chips}</div>`
          : `<div class="week-row-empty">Tap to add activities</div>`
        }
      </div>
    `;
  }).join('');

  return `
    <div class="view-header">
      <button class="date-nav-btn" id="prev-week">&#8249;</button>
      <span class="date-label" style="font-size:14px">${weekLabel}</span>
      <button class="date-nav-btn" id="next-week">&#8250;</button>
    </div>

    <div class="coverage-section">
      <div class="coverage-heading">${metCount}/11 targets met this week</div>
      <div class="coverage-row">${rings}</div>
    </div>

    <div class="week-rows">${rows}</div>

    <div class="session-actions">
      <button class="btn-session-export" id="btn-export-pdf">Export PDF</button>
      <button class="btn-session-export btn-session-share" id="btn-share">Share</button>
    </div>
  `;
}

function attachWeeklyEvents(container) {
  container.querySelector('#prev-week')?.addEventListener('click', () => {
    weekStart.setDate(weekStart.getDate() - 7);
    renderWeekly(container);
  });
  container.querySelector('#next-week')?.addEventListener('click', () => {
    weekStart.setDate(weekStart.getDate() + 7);
    renderWeekly(container);
  });

  // Tap a row → jump to that day in daily view
  container.querySelectorAll('.week-row').forEach(row => {
    row.addEventListener('click', () => {
      jumpToDate(row.dataset.date);
      navigate('daily');
    });
  });

  function buildAndExport(share) {
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      days.push({ date: toDateStr(d), ...getDay(toDateStr(d)) });
    }
    const startStr   = toDateStr(weekStart);
    const endDate    = new Date(weekStart); endDate.setDate(endDate.getDate() + 6);
    const endStr     = toDateStr(endDate);
    const rangeLabel = `${days[0].date} to ${days[6].date}`;
    const profile    = getActiveProfile();
    const targets    = getTargets(profile);
    const incidents  = getIncidentsInRange(startStr, endStr);
    const goalDays   = getGoalsInRange(startStr, endStr);
    const doc        = buildRangePDF(days, profile, rangeLabel, targets, incidents, goalDays);
    const name       = (profile.name || 'Client').replace(/\s+/g, '-');
    const filename   = `SessionNotes-${name}-week-${startStr}.pdf`;
    if (share) shareOrDownload(doc, filename);
    else doc.save(filename);
  }

  container.querySelector('#btn-export-pdf')?.addEventListener('click', () => buildAndExport(false));
  container.querySelector('#btn-share')?.addEventListener('click',      () => buildAndExport(true));
}

function fmtDur(m) {
  if (!m) return '0m';
  const h = Math.floor(m / 60), rem = m % 60;
  return h > 0 ? (rem > 0 ? `${h}h ${rem}m` : `${h}h`) : `${rem}m`;
}

function escHtml(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
