// incident.js — behaviour incident log sheet

import { addIncident, updateIncident } from '../store.js';

const BEHAVIOUR_TYPES = [
  'Aggression',
  'Self-injury',
  'Property destruction',
  'Elopement',
  'Meltdown',
  'Other',
];

let onDone       = null;
let editMode     = false;
let editDateStr  = '';
let editId       = '';

export function openIncidentSheet(dateStr, existing, callback) {
  onDone      = callback;
  editMode    = !!existing;
  editDateStr = dateStr;
  editId      = existing?.id || '';

  const overlay = document.getElementById('log-overlay');
  const sheet   = document.getElementById('log-sheet');
  overlay.classList.remove('hidden');
  sheet.innerHTML = buildSheet(existing);
  attachSheetEvents(sheet, dateStr, existing);
}

function buildSheet(inc) {
  const selectedType = inc?.behaviourType || '';
  const selectedDur  = inc?.duration      || '';
  const antecedent   = inc?.antecedent    || '';
  const consequence  = inc?.consequence   || '';
  const noteVal      = inc?.note          || '';

  const typeChips = BEHAVIOUR_TYPES.map(t =>
    `<button class="chip-pick type-pick${t === selectedType ? ' selected' : ''}" data-type="${t}">${escHtml(t)}</button>`
  ).join('');

  const presetDurations = [5, 10, 15, 20, 30];
  const isPreset = presetDurations.includes(selectedDur);
  const durChips = presetDurations.map(d =>
    `<button class="chip-pick dur-pick${d === selectedDur ? ' selected' : ''}" data-dur="${d}">${d}m</button>`
  ).join('');

  return `
    <div class="sheet-header">
      <span class="sheet-title incident-title">${editMode ? 'Edit Incident' : 'Log Incident'}</span>
      <button class="close-btn" id="sheet-close">✕</button>
    </div>

    <label class="field-label">Behaviour type <span style="color:var(--danger);font-size:12px" id="type-required-hint">${selectedType ? '' : '(required)'}</span>
      <div class="chip-picker" style="margin-top:4px">${typeChips}</div>
    </label>

    <label class="field-label">Duration
      <div class="chip-picker" style="margin-bottom:8px">${durChips}</div>
      <div style="display:flex;align-items:center;gap:8px">
        <input type="number" class="text-input" id="custom-dur"
          placeholder="Other (mins)" min="1" max="180" step="1"
          value="${!isPreset && selectedDur ? selectedDur : ''}"
          style="width:140px" />
        <span style="font-size:13px;color:var(--text-muted)">or enter minutes</span>
      </div>
    </label>

    <label class="field-label">Antecedent (what happened before)
      <input type="text" class="text-input" id="inc-antecedent"
        placeholder="e.g. asked to stop preferred activity"
        value="${escHtml(antecedent)}" />
    </label>

    <label class="field-label">Consequence (how it was managed)
      <input type="text" class="text-input" id="inc-consequence"
        placeholder="e.g. redirected to calm-down corner"
        value="${escHtml(consequence)}" />
    </label>

    <label class="field-label">Note (optional)
      <input type="text" class="text-input" id="inc-note"
        placeholder="e.g. happened after a long car trip"
        value="${escHtml(noteVal)}" />
    </label>

    <button class="btn-primary btn-incident-save" id="sheet-save" ${selectedType ? '' : 'disabled'}>${editMode ? 'Save changes' : 'Log incident'}</button>
  `;
}

function attachSheetEvents(sheet, dateStr) {
  let selectedType = sheet.querySelector('.type-pick.selected')?.dataset.type || '';
  let selectedDur  = parseInt(sheet.querySelector('.dur-pick.selected')?.dataset.dur) || 0;
  const customDurEl = sheet.querySelector('#custom-dur');
  const saveBtn     = sheet.querySelector('#sheet-save');
  const hintEl      = sheet.querySelector('#type-required-hint');

  function updateSave() {
    saveBtn.disabled = !selectedType;
    hintEl.textContent = selectedType ? '' : '(required)';
  }

  // Behaviour type
  sheet.querySelectorAll('.type-pick').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedType = selectedType === btn.dataset.type ? '' : btn.dataset.type;
      sheet.querySelectorAll('.type-pick').forEach(b =>
        b.classList.toggle('selected', b.dataset.type === selectedType)
      );
      updateSave();
    });
  });

  // Duration presets
  sheet.querySelectorAll('.dur-pick').forEach(btn => {
    btn.addEventListener('click', () => {
      sheet.querySelectorAll('.dur-pick').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      selectedDur = parseInt(btn.dataset.dur);
      customDurEl.value = '';
    });
  });

  customDurEl.addEventListener('input', () => {
    const val = parseInt(customDurEl.value);
    if (val > 0) {
      sheet.querySelectorAll('.dur-pick').forEach(b => b.classList.remove('selected'));
      selectedDur = val;
    }
  });

  // Close
  sheet.querySelector('#sheet-close').addEventListener('click', closeSheet);
  document.getElementById('log-overlay').addEventListener('click', e => {
    if (e.target.id === 'log-overlay') closeSheet();
  });

  // Save
  saveBtn.addEventListener('click', () => {
    if (!selectedType) return;
    const customVal = parseInt(customDurEl.value);
    const finalDur  = (customVal > 0) ? customVal : (selectedDur || null);

    const incident = {
      behaviourType: selectedType,
      duration:      finalDur,
      antecedent:    sheet.querySelector('#inc-antecedent').value.trim(),
      consequence:   sheet.querySelector('#inc-consequence').value.trim(),
      note:          sheet.querySelector('#inc-note').value.trim(),
    };

    if (editMode) {
      updateIncident(editDateStr, editId, incident);
    } else {
      addIncident(dateStr, incident);
    }

    closeSheet();
    onDone?.();
  });
}

function closeSheet() {
  document.getElementById('log-overlay').classList.add('hidden');
}

function escHtml(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
