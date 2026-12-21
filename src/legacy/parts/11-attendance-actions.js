  /* ---------- Attendance actions ---------- */

  function markStudent(studentId, status, row) {
    if (!STATUSES.includes(status) || row.classList.contains('is-pending')) return;

    const record = state.records[selectedDate] || (state.records[selectedDate] = {});
    const previous = STATUSES.includes(record[studentId]) ? record[studentId] : null;
    if (previous === status) return;

    const date = selectedDate;
    hideToast();
    record[studentId] = status;
    updateRow(row, studentId);

    if (!isRemote) {
      const saved = persist();
      renderSummary();
      if (!saved) notifyStorageBlocked();
      return;
    }

    if (!remoteOnline || !navigator.onLine) {
      enqueueAttendance({ type: 'upsert', rows: [attendanceRow(date, studentId, status)] });
      cacheState();
      markRemoteOffline();
      renderSummary();
      showToast('Saved offline. Will sync when online.');
      return;
    }

    writeAttendanceMark(date, studentId, status, previous, row);
  }

  async function writeAttendanceMark(date, studentId, status, previous, row) {
    pendingMarks += 1;
    row.classList.add('is-pending');
    row.setAttribute('aria-busy', 'true');
    renderSummary();

    try {
      await apiRequest('attendance?on_conflict=attendance_date,student_id', {
        method: 'POST',
        headers: UPSERT_HEADERS,
        body: JSON.stringify(attendanceRow(date, studentId, status))
      });
      markRemoteOnline();
      cacheState();
      syncPendingQueue();

      const freshRow = findStudentRow(studentId);
      if (freshRow) {
        freshRow.classList.remove('is-pending');
        freshRow.removeAttribute('aria-busy');
        if (selectedDate === date) updateRow(freshRow, studentId);
      }
    } catch (error) {
      if (error && error.isAuth) {
        pendingMarks -= 1;
        renderSummary();
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      const record = state.records[date];
      if (record) {
        if (previous) {
          record[studentId] = previous;
        } else {
          delete record[studentId];
          if (Object.keys(record).length === 0) delete state.records[date];
        }
      }
      cacheState();

      if (selectedDate === date) {
        const freshRow = findStudentRow(studentId) || row;
        freshRow.classList.remove('is-pending');
        freshRow.removeAttribute('aria-busy');
        updateRow(freshRow, studentId);
      }
      showToast('Could not save that mark. Check your connection and try again.');
    } finally {
      pendingMarks -= 1;
      renderSummary();
    }
  }

  async function markAllPresent() {
    if (isBusy()) return;

    const students = classStudents();
    const total = students.length;
    if (!total) return;

    const record = state.records[selectedDate] || {};
    if (students.every((student) => record[student.id] === 'present')) return;

    const date = selectedDate;
    const snapshot = {};
    for (const student of students) {
      if (STATUSES.includes(record[student.id])) snapshot[student.id] = record[student.id];
    }
    const nextRecord = { ...record };
    for (const student of students) nextRecord[student.id] = 'present';
    state.records[date] = nextRecord;
    hideToast();

    if (!isRemote) {
      const saved = persist();
      renderAll();
      if (saved) {
        showToast(`All ${total} ${total === 1 ? 'member' : 'members'} marked present.`, 'Undo', () => {
          restoreRecord(date, snapshot, 'Previous marks restored.');
        });
      } else {
        notifyStorageBlocked();
      }
      return;
    }

    if (!remoteOnline || !navigator.onLine) {
      const rows = students.map((student) => attendanceRow(date, student.id, 'present'));
      enqueueAttendance({ type: 'upsert', rows });
      cacheState();
      markRemoteOffline();
      pendingBulk = false;
      renderAll();
      renderSummary();
      showToast(`All ${total} ${total === 1 ? 'member' : 'members'} marked present. Saved offline.`, 'Undo', () => {
        restoreRecord(date, snapshot, 'Previous marks restored.');
      });
      return;
    }

    pendingBulk = true;
    renderAll();

    try {
      const rows = students.map((student) => attendanceRow(date, student.id, 'present'));
      await apiRequest('attendance?on_conflict=attendance_date,student_id', {
        method: 'POST',
        headers: UPSERT_HEADERS,
        body: JSON.stringify(rows)
      });
      markRemoteOnline();
      cacheState();
      pendingBulk = false;
      renderSummary();
      showToast(`All ${total} ${total === 1 ? 'member' : 'members'} marked present.`, 'Undo', () => {
        restoreRecord(date, snapshot, 'Previous marks restored.');
      });
    } catch (error) {
      pendingBulk = false;
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      setRecordLocal(date, snapshot);
      cacheState();
      renderAll();
      showToast('Could not mark everyone present. Check your connection and try again.');
    }
  }

  async function restoreRecord(date, snapshot, message) {
    if (isBusy()) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    const students = classStudents();
    const target = cleanRecord(snapshot);
    const before = cleanRecord(state.records[date] || {});

    hideToast();
    setRecordLocal(date, target);

    if (!isRemote) {
      const saved = persist();
      renderAll();
      if (saved) showToast(message);
      else notifyStorageBlocked();
      return;
    }

    if (!remoteOnline || !navigator.onLine) {
      const upsertRows = [];
      const deleteIds = [];
      for (const student of students) {
        if (target[student.id]) upsertRows.push(attendanceRow(date, student.id, target[student.id]));
        else if (before[student.id]) deleteIds.push(student.id);
      }
      if (upsertRows.length) enqueueAttendance({ type: 'upsert', rows: upsertRows });
      if (deleteIds.length) enqueueAttendance({ type: 'delete', date, ids: deleteIds });
      cacheState();
      markRemoteOffline();
      pendingBulk = false;
      renderAll();
      renderSummary();
      showToast(message);
      return;
    }

    pendingBulk = true;
    renderAll();

    const upsertRows = [];
    const deleteIds = [];
    for (const student of students) {
      if (target[student.id]) upsertRows.push(attendanceRow(date, student.id, target[student.id]));
      else if (before[student.id]) deleteIds.push(student.id);
    }

    try {
      const requests = [];
      if (upsertRows.length) {
        requests.push(apiRequest('attendance?on_conflict=attendance_date,student_id', {
          method: 'POST',
          headers: UPSERT_HEADERS,
          body: JSON.stringify(upsertRows)
        }));
      }
      if (deleteIds.length) {
        requests.push(apiRequest(`attendance?attendance_date=eq.${date}&student_id=in.(${deleteIds.map(encodeURIComponent).join(',')})`, {
          method: 'DELETE',
          headers: DELETE_HEADERS
        }));
      }
      await Promise.all(requests);
      markRemoteOnline();
      cacheState();
      pendingBulk = false;
      renderSummary();
      showToast(message);
    } catch (error) {
      pendingBulk = false;
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      try {
        state = await fetchRemoteState();
        markRemoteOnline();
        cacheState();
      } catch (refreshError) {
        setRecordLocal(date, before);
        cacheState();
      }
      renderClassBar();
      renderAll();
      showToast('Could not restore the previous marks. Showing the latest saved records.');
    }
  }

  function requestClearDay() {
    if (isBusy()) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    if (countForDate(selectedDate).marked === 0) return;

    const isToday = selectedDate === getTodayStr();
    const label = isToday ? 'today' : formatRollDate(selectedDate);

    openConfirm({
      title: `Clear all marks for ${label}?`,
      message: 'Every member in this class will go back to “Not marked” for this day.',
      confirmLabel: 'Clear marks',
      onConfirm: clearDay
    });
  }

  async function clearDay() {
    if (isBusy()) return;
    if (!canWrite()) return;

    const date = selectedDate;
    const isToday = date === getTodayStr();
    const label = isToday ? 'today' : formatRollDate(date);
    const students = classStudents();
    const snapshot = {};
    const existing = state.records[date] || {};
    for (const student of students) {
      if (STATUSES.includes(existing[student.id])) snapshot[student.id] = existing[student.id];
    }

    const nextRecords = { ...(state.records[date] || {}) };
    for (const student of students) delete nextRecords[student.id];
    if (Object.keys(nextRecords).length) state.records[date] = nextRecords;
    else delete state.records[date];
    hideToast();

    if (!isRemote) {
      const saved = persist();
      renderAll();
      if (saved) showToast(`All marks cleared for ${label}.`);
      else notifyStorageBlocked();
      return;
    }

    pendingBulk = true;
    renderAll();

    try {
      const ids = students.map((student) => student.id);
      if (ids.length) {
        await apiRequest(`attendance?attendance_date=eq.${date}&student_id=in.(${ids.map(encodeURIComponent).join(',')})`, {
          method: 'DELETE',
          headers: DELETE_HEADERS
        });
      }
      markRemoteOnline();
      cacheState();
      pendingBulk = false;
      renderSummary();
      showToast(`All marks cleared for ${label}.`);
    } catch (error) {
      pendingBulk = false;
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      if (Object.keys(snapshot).length) {
        state.records[date] = { ...(state.records[date] || {}), ...snapshot };
      }
      cacheState();
      renderAll();
      showToast('Could not clear the marks. Check your connection and try again.');
    }
  }

