  /* ---------- Attendance report (PDF) ---------- */

  // Helvetica character widths for codes 32-126, used to align PDF text.
  const PDF_WIDTHS = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584
  ];

  const PDF_COLORS = {
    forest: [0.106, 0.302, 0.243],
    ink: [0.114, 0.176, 0.161],
    muted: [0.412, 0.455, 0.435],
    light: [0.541, 0.576, 0.557],
    line: [0.894, 0.863, 0.804],
    zebra: [0.988, 0.976, 0.953],
    head: [0.949, 0.929, 0.898],
    soft: [0.98, 0.965, 0.933],
    green: [0.09, 0.384, 0.31],
    greenSoft: [0.886, 0.949, 0.922],
    amber: [0.659, 0.384, 0.039],
    amberSoft: [0.984, 0.937, 0.851],
    red: [0.722, 0.275, 0.2],
    redSoft: [0.984, 0.91, 0.886]
  };

  // Map common Unicode punctuation to Windows-1252 codes for the PDF fonts.
  const PDF_CP1252 = {
    0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
    0x2013: 0x96, 0x2014: 0x97, 0x2026: 0x85, 0x20ac: 0x80, 0x2122: 0x99
  };

  function pdfNormalize(value) {
    let out = '';
    for (const ch of String(value ?? '')) {
      const code = ch.codePointAt(0);
      if ((code >= 32 && code <= 126) || (code >= 128 && code <= 255)) {
        out += ch;
      } else if (PDF_CP1252[code]) {
        out += String.fromCharCode(PDF_CP1252[code]);
      } else if (code === 9 || code === 10 || code === 13) {
        out += ' ';
      } else {
        const plain = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        out += plain && /^[\x20-\x7e]+$/.test(plain) ? plain : '?';
      }
    }
    return out;
  }

  function pdfMeasure(text, size, bold) {
    let units = 0;
    for (let index = 0; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      units += code >= 32 && code <= 126 ? PDF_WIDTHS[code - 32] : 556;
    }
    return (units / 1000) * size * (bold ? 1.06 : 1);
  }

  function pdfFit(value, maxWidth, size, bold) {
    const text = pdfNormalize(value);
    if (pdfMeasure(text, size, bold) <= maxWidth) return text;
    const chars = Array.from(text);
    while (chars.length && pdfMeasure(`${chars.join('')}...`, size, bold) > maxWidth) chars.pop();
    return `${chars.join('').trimEnd()}...`;
  }

  function pdfString(value) {
    const text = pdfNormalize(value);
    let out = '';
    for (let index = 0; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      if (code === 40 || code === 41 || code === 92) {
        out += `\\${text[index]}`;
      } else if (code < 32 || code > 126) {
        out += `\\${code.toString(8).padStart(3, '0')}`;
      } else {
        out += text[index];
      }
    }
    return `(${out})`;
  }

  function pdfBuildReport({ className, students, dates, records }) {
    const W = 595.28;
    const H = 841.89;
    const M = 42;
    const CW = W - M * 2;
    const BOTTOM = 50;
    const C = PDF_COLORS;
    const ROW_H = 19;
    const COL_NAME = M + 10;
    const COL_STATUS = M + 424;
    const pages = [];
    let current = null;

    function statusColor(status) {
      return status === 'present' ? C.green
        : status === 'late' ? C.amber
        : status === 'absent' ? C.red
        : C.muted;
    }

    function stampPages() {
      pages.forEach((page, index) => {
        current = page;
        line(M, 41, W - M, C.line, 0.6);
        text(M, 28, `${className}  ·  Generated ${formatRollDate(getTodayStr())} by Roll Call`, 7.5, 'F1', C.light);
        rightText(W - M, 28, `Page ${index + 1} of ${pages.length}`, 7.5, 'F1', C.light);
      });
    }
    let y = 0;

    const num = (value) => (Math.round(value * 100) / 100).toString();

    function setFill(color) {
      current.ops += `${color.map(num).join(' ')} rg\n`;
    }

    function setStroke(color) {
      current.ops += `${color.map(num).join(' ')} RG\n`;
    }

    function text(x, baseline, value, size, font, color) {
      setFill(color);
      current.ops += `BT /${font} ${size} Tf 1 0 0 1 ${num(x)} ${num(baseline)} Tm ${pdfString(value)} Tj ET\n`;
    }

    function rightText(right, baseline, value, size, font, color) {
      const normalized = pdfNormalize(value);
      text(right - pdfMeasure(normalized, size, font === 'F2'), baseline, normalized, size, font, color);
    }

    function line(x1, yPos, x2, color, width) {
      current.ops += 'q\n';
      setStroke(color);
      current.ops += `${num(width)} w\n${num(x1)} ${num(yPos)} m\n${num(x2)} ${num(yPos)} l\nS\nQ\n`;
    }

    function rect(x, top, width, height, fill) {
      setFill(fill);
      current.ops += `${num(x)} ${num(top - height)} ${num(width)} ${num(height)} re f\n`;
    }

    function roundedRect(x, top, width, height, radius, fill, stroke, strokeWidth) {
      const bottom = top - height;
      const k = 0.5523 * radius;
      current.ops += 'q\n';
      setFill(fill);
      setStroke(stroke);
      current.ops += `${num(strokeWidth)} w\n`;
      current.ops += `${num(x + radius)} ${num(bottom)} m\n`;
      current.ops += `${num(x + width - radius)} ${num(bottom)} l\n`;
      current.ops += `${num(x + width - radius + k)} ${num(bottom)} ${num(x + width)} ${num(bottom + radius - k)} ${num(x + width)} ${num(bottom + radius)} c\n`;
      current.ops += `${num(x + width)} ${num(top - radius)} l\n`;
      current.ops += `${num(x + width)} ${num(top - radius + k)} ${num(x + width - radius + k)} ${num(top)} ${num(x + width - radius)} ${num(top)} c\n`;
      current.ops += `${num(x + radius)} ${num(top)} l\n`;
      current.ops += `${num(x + radius - k)} ${num(top)} ${num(x)} ${num(top - radius + k)} ${num(x)} ${num(top - radius)} c\n`;
      current.ops += `${num(x)} ${num(bottom + radius)} l\n`;
      current.ops += `${num(x)} ${num(bottom + radius - k)} ${num(x + radius - k)} ${num(bottom)} ${num(x + radius)} ${num(bottom)} c\n`;
      current.ops += `h\nB\nQ\n`;
    }

    function dot(cx, cy, radius, color) {
      const k = 0.5523 * radius;
      setFill(color);
      current.ops += `${num(cx + radius)} ${num(cy)} m\n`;
      current.ops += `${num(cx + radius)} ${num(cy + k)} ${num(cx + k)} ${num(cy + radius)} ${num(cx)} ${num(cy + radius)} c\n`;
      current.ops += `${num(cx - k)} ${num(cy + radius)} ${num(cx - radius)} ${num(cy + k)} ${num(cx - radius)} ${num(cy)} c\n`;
      current.ops += `${num(cx - radius)} ${num(cy - k)} ${num(cx - k)} ${num(cy - radius)} ${num(cx)} ${num(cy - radius)} c\n`;
      current.ops += `${num(cx + k)} ${num(cy - radius)} ${num(cx + radius)} ${num(cy - k)} ${num(cx + radius)} ${num(cy)} c\nf\n`;
    }

    function tableHeader() {
      rect(M, y, CW, 18, C.head);
      text(COL_NAME, y - 12, 'STUDENT', 7, 'F2', C.muted);
      text(COL_STATUS, y - 12, 'STATUS', 7, 'F2', C.muted);
      y -= 18;
    }

    function startPage(first) {
      current = { ops: '' };
      pages.push(current);

      if (first) {
        rect(0, H, W, 7, C.forest);
        if (students.length === 1) {
          text(M, H - 58, pdfFit(students[0].name, CW - 120, 24, true), 24, 'F2', C.forest);
          rightText(W - M, H - 58, 'MEMBER ATTENDANCE REPORT', 9, 'F2', C.muted);
        } else {
          text(M, H - 58, 'Roll Call', 24, 'F2', C.forest);
          rightText(W - M, H - 58, 'ATTENDANCE REPORT', 9, 'F2', C.muted);
        }
        text(M, H - 88, className, 17, 'F2', C.ink);
        const period = dates.length === 1
          ? formatLong(dates[0])
          : `${formatLong(dates[0])} to ${formatLong(dates[dates.length - 1])}`;
        const periodText = students.length === 1
          ? `Attendance record for ${students[0].name}: ${period} (${dates.length} ${dates.length === 1 ? 'day' : 'days'} recorded).`
          : `Attendance record for ${className}: ${period} (${dates.length} ${dates.length === 1 ? 'day' : 'days'} recorded).`;
        text(M, H - 105, periodText, 9.5, 'F1', C.muted);

        let present = 0;
        let late = 0;
        let absent = 0;
        for (const date of dates) {
          const record = records[date] || {};
          for (const student of students) {
            if (record[student.id] === 'present') present += 1;
            else if (record[student.id] === 'late') late += 1;
            else if (record[student.id] === 'absent') absent += 1;
          }
        }

        const cards = [
          [students.length === 1 ? 'MEMBER' : 'STUDENTS', students.length, C.forest, C.soft],
          ['DAYS', dates.length, C.forest, C.soft],
          ['PRESENT', present, C.green, C.greenSoft],
          ['LATE', late, C.amber, C.amberSoft],
          ['ABSENT', absent, C.red, C.redSoft]
        ];
        const gap = 8;
        const cardW = (CW - gap * (cards.length - 1)) / cards.length;
        const cardH = 46;
        const top = H - 128;
        cards.forEach((card, index) => {
          const x = M + index * (cardW + gap);
          roundedRect(x, top, cardW, cardH, 8, card[3], C.line, 0.6);
          text(x + 10, top - 16, card[0], 6.8, 'F2', C.muted);
          text(x + 10, top - 36, String(card[1]), 17, 'F2', card[2]);
        });
        y = top - cardH - 24;
      } else {
        text(M, H - 34, students.length === 1 ? pdfFit(students[0].name, 180, 9.5, true) : 'Roll Call', 9.5, 'F2', C.forest);
        rightText(W - M, H - 34, `${className}  ·  Attendance report`, 8, 'F1', C.muted);
        line(M, H - 44, W - M, C.line, 0.7);
        y = H - 64;
      }
    }

    startPage(true);

    if (students.length === 1) {
      const student = students[0];
      const COL_DATE = M + 10;
      const COL_STATUS = M + 260;

      function tableHeaderSingle() {
        rect(M, y, CW, 18, C.head);
        text(COL_DATE, y - 12, 'DATE', 7, 'F2', C.muted);
        text(COL_STATUS, y - 12, 'STATUS', 7, 'F2', C.muted);
        y -= 18;
      }

      tableHeaderSingle();
      let rowIndex = 0;
      for (const date of dates) {
        if (y - ROW_H < BOTTOM) {
          startPage(false);
          text(M, y - 9, `${student.name} (continued)`, 9, 'F2', C.muted);
          y -= 18;
          tableHeaderSingle();
        }

        const record = records[date] || {};
        const rawStatus = record[student.id];
        const status = STATUSES.includes(rawStatus) ? rawStatus : 'unmarked';
        const color = statusColor(status);
        if (rowIndex % 2 === 1) rect(M, y, CW, ROW_H, C.zebra);
        text(COL_DATE, y - 13, pdfFit(formatLong(date), 230, 9, false), 9, 'F1', C.ink);
        dot(COL_STATUS + 3.5, y - 10, 2.3, color);
        text(COL_STATUS + 12, y - 13, STATUS_LABELS[status], 9, 'F2', color);
        line(M, y - ROW_H, W - M, [0.937, 0.914, 0.863], 0.5);
        y -= ROW_H;
        rowIndex += 1;
      }
      y -= 18;
    } else {
      for (const date of dates) {
        if (y - (20 + 18 + ROW_H) < BOTTOM) startPage(false);
        const record = records[date] || {};
        let marked = 0;
        let present = 0;
        let late = 0;
        let absent = 0;
        for (const student of students) {
          const status = record[student.id];

          if (status === 'present') { marked += 1; present += 1; }
          else if (status === 'late') { marked += 1; late += 1; }
          else if (status === 'absent') { marked += 1; absent += 1; }
        }

        text(M, y - 9, formatLong(date), 11, 'F2', C.ink);
        const summary = `${present} present · ${late} late · ${absent} absent · ${students.length - marked} not marked`;
        rightText(W - M, y - 9, pdfFit(summary, 250, 8, false), 8, 'F1', C.muted);
        y -= 20;
        tableHeader();

        for (let index = 0; index < students.length; index += 1) {
          if (y - ROW_H < BOTTOM) {
            startPage(false);
            text(M, y - 9, `${formatLong(date)} (continued)`, 9, 'F2', C.muted);
            y -= 18;
            tableHeader();
          }

          const student = students[index];
          const rawStatus = record[student.id];
          const status = STATUSES.includes(rawStatus) ? rawStatus : 'unmarked';
          const color = statusColor(status);

          if (index % 2 === 1) rect(M, y, CW, ROW_H, C.zebra);
          text(COL_NAME, y - 13, pdfFit(student.name, 404, 9.5, false), 9.5, 'F1', C.ink);
          dot(COL_STATUS + 3.5, y - 10, 2.3, color);
          text(COL_STATUS + 12, y - 13, STATUS_LABELS[status], 9, 'F2', color);
          line(M, y - ROW_H, W - M, [0.937, 0.914, 0.863], 0.5);
          y -= ROW_H;
        }
        y -= 18;
      }
    }

    stampPages();

    const bodies = [];
    bodies[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    bodies[2] = `<< /Type /Pages /Kids [${pages.map((_, index) => `${5 + index * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`;
    bodies[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    bodies[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    pages.forEach((page, index) => {
      const pageId = 5 + index * 2;
      const contentId = pageId + 1;
      bodies[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
      bodies[contentId] = `<< /Length ${page.ops.length} >>\nstream\n${page.ops}endstream`;
    });

    let file = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const offsets = [0];
    for (let id = 1; id < bodies.length; id += 1) {
      offsets[id] = file.length;
      file += `${id} 0 obj\n${bodies[id]}\nendobj\n`;
    }
    const xrefStart = file.length;
    file += `xref\n0 ${bodies.length}\n0000000000 65535 f \n`;
    for (let id = 1; id < bodies.length; id += 1) {
      file += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
    }
    file += `trailer\n<< /Size ${bodies.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

    const bytes = new Uint8Array(file.length);
    for (let index = 0; index < file.length; index += 1) bytes[index] = file.charCodeAt(index) & 0xff;
    return bytes;
  }

  function csvCell(value) {
    let text = String(value ?? '');
    // Stop a spreadsheet from reading a name as a formula.
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }

  function currentExportScope() {
    const checked = exportScopeInputs.find((input) => input.checked);
    return checked ? checked.value : 'all';
  }

  function clearExportError() {
    els.exportError.hidden = true;
    els.exportError.textContent = '';
    els.exportDialog.querySelectorAll('.field.has-error').forEach((field) => field.classList.remove('has-error'));
  }

  function setExportError(message, field) {
    els.exportError.textContent = message;
    els.exportError.hidden = false;
    els.exportDialog.querySelectorAll('.field.has-error').forEach((item) => item.classList.remove('has-error'));
    if (field) field.closest('.field').classList.add('has-error');
  }

  function memberExportDates(studentId) {
    return getRecordDates().filter((date) => state.records[date] && STATUSES.includes(state.records[date][studentId]));
  }

  function fillMemberExportDates() {
    if (!els.exportMember) return;
    const dates = memberExportDates(els.exportMember.value);
    if (dates.length) {
      els.exportFrom.value = dates[0];
      els.exportTo.value = dates[dates.length - 1];
    } else {
      els.exportFrom.value = '';
      els.exportTo.value = '';
    }
  }

  function resetOverallExportDates() {
    const marked = getRecordDates();
    if (marked.length) {
      els.exportFrom.value = marked[0];
      els.exportTo.value = marked[marked.length - 1];
    }
  }

  function syncExportScopeUI() {
    const scope = currentExportScope();
    if (els.exportCondition) els.exportCondition.hidden = scope === 'all';
    els.exportOneFields.hidden = scope !== 'one';
    els.exportMemberFields.hidden = scope !== 'member';
    els.exportRangeFields.hidden = scope !== 'range' && scope !== 'member';
    if (els.exportRangeTitle) {
      els.exportRangeTitle.textContent = scope === 'member' ? 'Attendance dates' : 'Dates to include';
    }
    const count = getRecordDates().length;
    els.exportAllHint.textContent = count === 1 ? '1 day with attendance' : `${count} days with attendance`;
    if (scope === 'member') {
      const student = classStudents().find((item) => item.id === (els.exportMember ? els.exportMember.value : ''));
      els.exportHint.textContent = student
        ? `The report shows ${student.name} for the marked days in this date range.`
        : 'The report shows one member for the marked days in this date range.';
    } else {
      els.exportHint.textContent = scope === 'all'
        ? 'The report shows every member for each marked day.'
        : scope === 'one'
          ? 'The report shows every member for the chosen day.'
          : 'The report shows every member for each marked day in this range.';
    }
    clearExportError();
  }

  function openExportDialog() {
    const students = classStudents();
    const marked = getRecordDates();
    if (!students.length || !marked.length) {
      showToast('No attendance to download yet.');
      return;
    }

    const first = marked[0];
    const last = marked[marked.length - 1];
    const today = getTodayStr();
    [els.exportDay, els.exportFrom, els.exportTo].forEach((input) => {
      input.min = first;
      input.max = today;
    });
    els.exportDay.value = marked.includes(selectedDate) ? selectedDate : last;
    els.exportFrom.value = first;
    els.exportTo.value = last;
    const all = exportScopeInputs.find((input) => input.value === 'all');
    if (all) all.checked = true;
    if (els.exportMember) {
      const students = classStudents();
      els.exportMember.innerHTML = students.map((student) =>
        `<option value="${escapeHtml(student.id)}">${escapeHtml(student.name)}</option>`
      ).join('');
    }
    syncExportScopeUI();
    els.exportDialog.showModal();
    document.body.classList.add('modal-open');
  }

  function submitExport(event) {
    event.preventDefault();
    const students = classStudents();
    const marked = getRecordDates();
    if (!students.length || !marked.length) {
      els.exportDialog.close();
      showToast('No attendance to download yet.');
      return;
    }

    const scope = currentExportScope();
    const today = getTodayStr();
    let dates;
    let stamp = today;

    if (scope === 'one') {
      const day = els.exportDay.value;
      if (!isDateStr(day)) {
        setExportError('Choose a day for the report.', els.exportDay);
        return;
      }
      if (day > today) {
        setExportError('You cannot pick a future day.', els.exportDay);
        return;
      }
      dates = marked.filter((date) => date === day);
      if (!dates.length) {
        setExportError(`There is no attendance on ${formatLong(day)}.`, els.exportDay);
        return;
      }
      stamp = day;
    } else if (scope === 'range') {
      const from = els.exportFrom.value;
      const to = els.exportTo.value;
      if (!isDateStr(from) || !isDateStr(to)) {
        setExportError('Choose a From date and a To date.', !isDateStr(from) ? els.exportFrom : els.exportTo);
        return;
      }
      if (from > to) {
        setExportError('The From date must be on or before the To date.', els.exportFrom);
        return;
      }
      if (to > today) {
        setExportError('You cannot pick a future day.', els.exportTo);
        return;
      }
      dates = marked.filter((date) => date >= from && date <= to);
      if (!dates.length) {
        setExportError('There is no attendance in this date range.', els.exportFrom);
        return;
      }
      stamp = dates.length === 1 ? dates[0] : `${dates[0]}-to-${dates[dates.length - 1]}`;
    } else if (scope === 'all') {
      dates = marked;
      stamp = today;
    } else if (scope === 'member') {
      const studentId = els.exportMember ? els.exportMember.value : '';
      const student = classStudents().find((item) => item.id === studentId);
      if (!student) {
        setExportError('Choose a member for the report.', els.exportMember);
        return;
      }
      const memberDates = memberExportDates(studentId);
      if (!memberDates.length) {
        setExportError(`There is no attendance for ${student.name} yet.`, els.exportMember);
        return;
      }
      const from = els.exportFrom.value;
      const to = els.exportTo.value;
      if (!isDateStr(from) || !isDateStr(to)) {
        setExportError('Choose a From date and a To date.', !isDateStr(from) ? els.exportFrom : els.exportTo);
        return;
      }
      if (from > to) {
        setExportError('The From date must be on or before the To date.', els.exportFrom);
        return;
      }
      if (to > today) {
        setExportError('You cannot pick a future day.', els.exportTo);
        return;
      }
      dates = memberDates.filter((date) => date >= from && date <= to);
      if (!dates.length) {
        setExportError(`There is no attendance for ${student.name} in this date range.`, els.exportFrom);
        return;
      }
      stamp = dates.length === 1 ? dates[0] : `${dates[0]}-to-${dates[dates.length - 1]}`;
    }

    const exportStudentIds = scope === 'member' ? [els.exportMember.value] : null;
    els.exportDialog.close();
    exportAttendance(dates, stamp, exportStudentIds);
  }

  function exportAttendance(dates, stamp, studentIds) {
    const allStudents = classStudents();
    const students = studentIds && studentIds.length
      ? allStudents.filter((student) => studentIds.includes(student.id))
      : allStudents;
    if (!dates || !dates.length || !students.length) {
      showToast('No attendance to download yet.');
      return;
    }

    const cls = activeClass();
    const className = cls ? cls.name : 'Class';
    const classSlug = className.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'class';
    const memberSlug = students.length === 1
      ? (students[0].name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24)
      : '';
    const slug = memberSlug ? `${classSlug}-${memberSlug}` : classSlug;

    // Native Android builds still save CSV until the app has its own PDF saver.
    if (window.AndroidApp && typeof window.AndroidApp.saveCsv === 'function') {
      const rows = [['Date', 'Class or Quorum', 'Member', 'Status']];
      for (const date of dates) {
        const record = state.records[date] || {};
        for (const student of students) {
          const status = record[student.id];
          if (!STATUSES.includes(status)) continue;
          rows.push([date, className, student.name, STATUS_LABELS[status]]);
        }
      }
      if (rows.length === 1) {
        showToast('No attendance to download yet.');
        return;
      }
      const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
      window.AndroidApp.saveCsv(`attendance-${slug}-${stamp}.csv`, csv);
      return;
    }

    let bytes;
    try {
      bytes = pdfBuildReport({ className, students, dates, records: state.records });
    } catch (error) {
      showToast('Could not make the PDF. Try again.');
      return;
    }

    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance-${slug}-${stamp}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    showToast(`Downloaded ${className} attendance PDF for ${dates.length} ${dates.length === 1 ? 'day' : 'days'}.`);
  }

  // Called by the Android app after it saves the CSV file.
  window.onNativeCsvSaved = function (ok, message) {
    showToast(message || (ok ? 'CSV saved to your Downloads folder.' : 'Could not save the CSV file.'));
  };

