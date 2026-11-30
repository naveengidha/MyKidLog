// pdf.js — jsPDF export helper

import { CATEGORY_LABELS } from '../data.js';

const CAT_COLORS = {
  gross:   [16,  185, 129],
  fine:    [245, 158,  11],
  cog:     [59,  130, 246],
  exec:    [139,  92, 246],
  comm:    [236,  72, 153],
  social:  [6,   182, 212],
  emo:     [249, 115,  22],
  sensory: [132, 204,  22],
  acad:    [99,  102, 241],
  create:  [217,  70, 239],
  life:    [20,  184, 166],
};

const PROMPT_LABEL = {
  independent: 'Independent',
  verbal:      'Verbal',
  gestural:    'Gestural',
  physical:    'Physical',
};

const ENERGY_LABEL = ['', 'Calm', 'Low', 'Moderate', 'High', 'Very energetic'];

function fmtDur(m) {
  if (!m) return '0m';
  const h = Math.floor(m / 60), rem = m % 60;
  return h > 0 ? (rem > 0 ? `${h}h ${rem}m` : `${h}h`) : `${rem}m`;
}

// Try native share sheet; fall back to triggering a download via a blob URL.
export async function shareOrDownload(doc, filename) {
  if (navigator.share && navigator.canShare) {
    try {
      const blob = doc.output('blob');
      const file = new File([blob], filename, { type: 'application/pdf' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return;
      }
    } catch (e) {
      if (e.name !== 'AbortError') console.warn('Share failed, falling back to download', e);
      else return; // user cancelled share sheet — don't also download
    }
  }
  doc.save(filename);
}

const OUTCOME_LABEL = {
  achieved:      'Achieved',
  partial:       'Partial',
  not_attempted: 'Not attempted',
};

// ── Single-session PDF (daily view) ──────────────────────────────────────────
export function buildSessionPDF(dateStr, day, incidents, profile, goals) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  const clientName = profile.name || 'Client';
  const dateLabel  = new Date(dateStr + 'T00:00:00').toLocaleDateString('en-AU', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
  const generated = new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

  // ── Header ──
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text('BI Session Summary', 15, 18);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(60);
  doc.text(`Client: ${clientName}`, 15, 26);
  doc.text(`Session date: ${dateLabel}`, 15, 31);
  doc.text(`Printed: ${generated}`, 15, 36);

  doc.setDrawColor(200);
  doc.line(15, 40, 195, 40);

  let y = 44;

  // ── Session goals table ──
  if (goals?.length) {
    const goalRows = goals.map(g => [
      g.text,
      OUTCOME_LABEL[g.outcome] || '—',
    ]);

    doc.autoTable({
      startY: y,
      head: [['Session Goal', 'Outcome']],
      body: goalRows,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 140 },
        1: { cellWidth: 40, halign: 'center' },
      },
      didParseCell(data) {
        if (data.section === 'body' && data.column.index === 1) {
          if (data.cell.raw === 'Achieved')     { data.cell.styles.textColor = [16, 185, 129]; data.cell.styles.fontStyle = 'bold'; }
          if (data.cell.raw === 'Partial')      { data.cell.styles.textColor = [245, 158, 11]; }
          if (data.cell.raw === 'Not attempted'){ data.cell.styles.textColor = [150, 150, 150]; }
        }
      },
      margin: { left: 15, right: 15 },
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  // ── Activities table ──
  if (day.activities.length) {
    const tableRows = [];
    const rowMeta   = [];

    day.activities.forEach(a => {
      const cats   = (a.categories || []).map(c => CATEGORY_LABELS[c] || c).join(', ');
      const energy = a.energy ? (ENERGY_LABEL[a.energy] || `${a.energy}/5`) : '—';
      const prompt = a.promptLevel ? (PROMPT_LABEL[a.promptLevel] || a.promptLevel) : '—';
      tableRows.push([a.name, cats, fmtDur(a.duration), energy, prompt, a.note || '']);
      rowMeta.push((a.categories || [])[0] || null);
    });

    doc.autoTable({
      startY: y,
      head: [['Activity', 'Categories', 'Dur.', 'Energy', 'Prompt', 'Note']],
      body: tableRows,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 38 },
        1: { cellWidth: 44 },
        2: { cellWidth: 14 },
        3: { cellWidth: 22 },
        4: { cellWidth: 22 },
        5: { cellWidth: 40 },
      },
      didParseCell(data) {
        if (data.section === 'body' && data.column.index === 1) {
          const catKey = rowMeta[data.row.index];
          if (catKey && CAT_COLORS[catKey]) {
            data.cell.styles.textColor = CAT_COLORS[catKey];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      margin: { left: 15, right: 15 },
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  // ── Incidents table ──
  if (incidents?.length) {
    if (y > 240) { doc.addPage(); y = 20; }

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(185, 28, 28);
    doc.text('Behaviour Incidents', 15, y);
    y += 4;

    const incRows = incidents.map(inc => [
      inc.behaviourType,
      inc.duration ? `${inc.duration}m` : '—',
      inc.antecedent  || '—',
      inc.consequence || '—',
      inc.note        || '',
    ]);

    doc.autoTable({
      startY: y,
      head: [['Behaviour', 'Dur.', 'Antecedent', 'Consequence', 'Note']],
      body: incRows,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [185, 28, 28], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 34 },
        1: { cellWidth: 12 },
        2: { cellWidth: 42 },
        3: { cellWidth: 42 },
        4: { cellWidth: 50 },
      },
      margin: { left: 15, right: 15 },
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  // ── Session notes ──
  if (y > 220) { doc.addPage(); y = 20; }

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30);
  doc.text('Session Notes', 15, y);
  y += 5;
  doc.setDrawColor(200);
  doc.line(15, y, 195, y);
  y += 5;

  if (day.dailyNote?.trim()) {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(60);
    const lines = doc.splitTextToSize(day.dailyNote, 175);
    doc.text(lines, 15, y);
    y += lines.length * 5 + 6;
  }

  // Ruled blank space for handwritten notes
  doc.setFontSize(8);
  doc.setTextColor(180);
  doc.text('Additional handwritten notes:', 15, y);
  y += 5;
  doc.setDrawColor(210);
  const lineSpacing = 8;
  const pageBottom  = 278;
  while (y + lineSpacing <= pageBottom) {
    doc.line(15, y, 195, y);
    y += lineSpacing;
  }

  // ── Footer ──
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(160);
    doc.text('Session Notes — BI session record. Not a clinical or diagnostic document.', 15, 290);
    doc.text(`Page ${i} of ${pageCount}`, 185, 290, { align: 'right' });
  }

  return doc;
}

// ── Multi-day / range PDF (weekly view + report tab) ─────────────────────────
export function buildRangePDF(days, profile, rangeLabel, targets, incidentDays, goalDays) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  const clientName = profile.name || 'Client';
  const generated  = new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text('BI Session Summary', 15, 18);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(60);
  doc.text(`Client: ${clientName}`, 15, 26);
  doc.text(`Period: ${rangeLabel}`, 15, 31);
  doc.text(`Printed: ${generated}`, 15, 36);

  doc.setDrawColor(200);
  doc.line(15, 40, 195, 40);

  // ── Category targets summary ──
  if (targets) {
    const numWeeks = days.length / 7;
    const targetTableRows = Object.entries(CATEGORY_LABELS).map(([key, label]) => {
      const actual      = days.reduce((s, day) =>
        s + (day.activities || []).filter(a => (a.categories || []).includes(key)).length, 0);
      const weekTarget  = targets[key];
      const periodTarget = Math.round(weekTarget * numWeeks);
      const met = actual >= periodTarget;
      return [label, `${weekTarget}×/wk`, `${actual} / ${periodTarget}`, met ? 'Met' : (actual > 0 ? 'Partial' : 'Not met')];
    });

    doc.autoTable({
      startY: 44,
      head: [['Category', 'Weekly target', 'Actual / Goal', 'Status']],
      body: targetTableRows,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 65 },
        1: { cellWidth: 35, halign: 'center' },
        2: { cellWidth: 50, halign: 'center' },
        3: { cellWidth: 30, halign: 'center' },
      },
      didParseCell(data) {
        if (data.section === 'body' && data.column.index === 3) {
          if (data.cell.raw === 'Met')     { data.cell.styles.textColor = [16, 185, 129]; data.cell.styles.fontStyle = 'bold'; }
          if (data.cell.raw === 'Partial') { data.cell.styles.textColor = [245, 158, 11]; }
          if (data.cell.raw === 'Not met') { data.cell.styles.textColor = [150, 150, 150]; }
        }
      },
      margin: { left: 15, right: 15 },
    });
  }

  const activityStartY = targets ? (doc.lastAutoTable?.finalY || 44) + 8 : 44;

  // ── Activity table ──
  const tableRows = [];
  const rowMeta   = [];
  const noteRows  = [];

  for (const day of days) {
    if (!day.activities.length && !day.dailyNote) continue;

    const dateLabel = new Date(day.date + 'T00:00:00').toLocaleDateString('en-AU', {
      weekday: 'short', day: 'numeric', month: 'short'
    });

    tableRows.push([{ content: dateLabel, colSpan: 6, styles: { fontStyle: 'bold', fillColor: [237, 233, 254], textColor: [79, 70, 229] } }]);
    rowMeta.push(null);

    if (day.activities.length) {
      day.activities.forEach(a => {
        const cats   = (a.categories || []).map(c => CATEGORY_LABELS[c] || c).join(', ');
        const energy = a.energy ? (ENERGY_LABEL[a.energy] || `${a.energy}/5`) : '—';
        const prompt = a.promptLevel ? (PROMPT_LABEL[a.promptLevel] || a.promptLevel) : '—';
        tableRows.push([a.name, cats, fmtDur(a.duration), energy, prompt, a.note || '']);
        rowMeta.push((a.categories || [])[0] || null);
      });
    } else {
      tableRows.push([{ content: 'No activities logged', colSpan: 6, styles: { textColor: [150, 150, 150], fontStyle: 'italic' } }]);
      rowMeta.push(null);
    }

    if (day.dailyNote) noteRows.push({ date: dateLabel, note: day.dailyNote });
  }

  if (tableRows.length) {
    doc.autoTable({
      startY: activityStartY,
      head: [['Activity', 'Categories', 'Dur.', 'Energy', 'Prompt', 'Note']],
      body: tableRows,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 38 },
        1: { cellWidth: 44 },
        2: { cellWidth: 14 },
        3: { cellWidth: 22 },
        4: { cellWidth: 22 },
        5: { cellWidth: 40 },
      },
      didParseCell(data) {
        if (data.section === 'body' && data.column.index === 1) {
          const catKey = rowMeta[data.row.index];
          if (catKey && CAT_COLORS[catKey]) {
            data.cell.styles.textColor = CAT_COLORS[catKey];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      margin: { left: 15, right: 15 },
    });
  }

  // ── Session notes ──
  if (noteRows.length) {
    let y = (doc.lastAutoTable?.finalY || activityStartY) + 10;
    if (y > 260) { doc.addPage(); y = 20; }

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30);
    doc.text('Session Notes', 15, y);
    y += 4;
    doc.setDrawColor(200);
    doc.line(15, y, 195, y);
    y += 5;

    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');

    for (const row of noteRows) {
      if (y > 275) { doc.addPage(); y = 20; }
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(79, 70, 229);
      doc.text(row.date, 15, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(60);
      const lines = doc.splitTextToSize(row.note, 170);
      y += 5;
      doc.text(lines, 15, y);
      y += lines.length * 5 + 4;
    }
  }

  // ── Session goals (range) ──
  if (goalDays?.length) {
    let y = (doc.lastAutoTable?.finalY || activityStartY) + 10;
    if (y > 260) { doc.addPage(); y = 20; }

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(79, 70, 229);
    doc.text('Session Goals', 15, y);
    y += 4;

    const goalRows = [];
    for (const day of goalDays) {
      const dateLabel = new Date(day.date + 'T00:00:00').toLocaleDateString('en-AU', {
        weekday: 'short', day: 'numeric', month: 'short'
      });
      goalRows.push([{
        content: dateLabel,
        colSpan: 2,
        styles: { fontStyle: 'bold', fillColor: [237, 233, 254], textColor: [79, 70, 229] }
      }]);
      day.goals.forEach(g => {
        goalRows.push([g.text, OUTCOME_LABEL[g.outcome] || '—']);
      });
    }

    doc.autoTable({
      startY: y,
      head: [['Goal', 'Outcome']],
      body: goalRows,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 140 },
        1: { cellWidth: 40, halign: 'center' },
      },
      didParseCell(data) {
        if (data.section === 'body' && data.column.index === 1) {
          if (data.cell.raw === 'Achieved')     { data.cell.styles.textColor = [16, 185, 129]; data.cell.styles.fontStyle = 'bold'; }
          if (data.cell.raw === 'Partial')      { data.cell.styles.textColor = [245, 158, 11]; }
          if (data.cell.raw === 'Not attempted'){ data.cell.styles.textColor = [150, 150, 150]; }
        }
      },
      margin: { left: 15, right: 15 },
    });
  }

  // ── Incidents ──
  if (incidentDays?.length) {
    let y = (doc.lastAutoTable?.finalY || activityStartY) + 10;
    if (y > 260) { doc.addPage(); y = 20; }

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(185, 28, 28);
    doc.text('Behaviour Incidents', 15, y);
    y += 4;

    const incidentRows = [];
    for (const day of incidentDays) {
      const dateLabel = new Date(day.date + 'T00:00:00').toLocaleDateString('en-AU', {
        weekday: 'short', day: 'numeric', month: 'short'
      });
      incidentRows.push([{ content: dateLabel, colSpan: 5, styles: { fontStyle: 'bold', fillColor: [255, 237, 237], textColor: [185, 28, 28] } }]);
      day.incidents.forEach(inc => {
        incidentRows.push([
          inc.behaviourType,
          inc.duration ? `${inc.duration}m` : '—',
          inc.antecedent  || '—',
          inc.consequence || '—',
          inc.note        || '',
        ]);
      });
    }

    doc.autoTable({
      startY: y,
      head: [['Behaviour', 'Dur.', 'Antecedent', 'Consequence', 'Note']],
      body: incidentRows,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [185, 28, 28], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 34 },
        1: { cellWidth: 12 },
        2: { cellWidth: 42 },
        3: { cellWidth: 42 },
        4: { cellWidth: 50 },
      },
      margin: { left: 15, right: 15 },
    });
  }

  // ── Footer ──
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(160);
    doc.text('Session Notes — BI session record. Not a clinical or diagnostic document.', 15, 290);
    doc.text(`Page ${i} of ${pageCount}`, 185, 290, { align: 'right' });
  }

  return doc;
}

// Legacy shim — report.js calls exportPDF directly
export function exportPDF(days, profile, rangeLabel, targets, incidentDays, goalDays) {
  const doc = buildRangePDF(days, profile, rangeLabel, targets, incidentDays, goalDays);
  doc.save(`SessionNotes-${(profile.name||'Client').replace(/\s+/g,'-')}-${rangeLabel.replace(/[^a-zA-Z0-9]/g,'-')}.pdf`);
}
