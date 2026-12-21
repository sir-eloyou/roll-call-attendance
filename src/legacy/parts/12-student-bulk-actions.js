  /* ---------- Student bulk actions ---------- */

  function selectedStudents() {
    return classStudents().filter((student) => selectedStudentIds.has(student.id));
  }

  function clearSelectionState() {
    selectionMode = false;
    selectedStudentIds.clear();
  }

  function setStudentSelected(studentId, on) {
    if (!classStudents().some((student) => student.id === studentId)) return;
    if (on) selectedStudentIds.add(studentId);
    else selectedStudentIds.delete(studentId);

    const row = findStudentRow(studentId);
    if (row) {
      row.classList.toggle('is-selected', on);
      const check = row.querySelector('.row-check');
      if (check) check.checked = on;
    }
    renderBulkBar();
  }

  function renderBulkBar() {
    const students = classStudents();
    const validIds = new Set(students.map((student) => student.id));
    for (const id of Array.from(selectedStudentIds)) {
      if (!validIds.has(id)) selectedStudentIds.delete(id);
    }

    const busy = isBusy() || classInFlight;
    if (!selectionMode || !students.length) {
      els.bulkBar.hidden = true;
      els.studentList.classList.remove('is-selecting');
      els.selectModeBtn.hidden = false;
      els.selectModeBtn.disabled = busy || !students.length;
      return;
    }

    const count = selectedStudentIds.size;
    els.bulkBar.hidden = false;
    els.selectModeBtn.hidden = true;
    els.studentList.classList.add('is-selecting');

    els.bulkCount.textContent = count === 0
      ? 'No members selected'
      : `${count} ${count === 1 ? 'member' : 'members'} selected`;
    els.bulkSelectAllBtn.hidden = count === students.length;
    els.bulkSelectAllBtn.disabled = busy;
    els.bulkClearSelBtn.disabled = busy || count === 0;
    els.bulkDoneBtn.disabled = false;
    els.bulkUnmarkBtn.disabled = busy || count === 0;
    els.bulkRemoveBtn.disabled = busy || count === 0;
    els.bulkBar.querySelectorAll('[data-bulk-status]').forEach((button) => {
      button.disabled = busy || count === 0;
    });
  }

  function enterSelectionMode() {
    if (isBusy() || classInFlight || !classStudents().length) return;
    selectionMode = true;
    selectedStudentIds.clear();
    hideToast();
    renderAll();
    const firstCheck = els.studentList.querySelector('.row-check');
    if (firstCheck) firstCheck.focus({ preventScroll: true });
  }

  function exitSelectionMode() {
    clearSelectionState();
    renderAll();
  }

  function selectAllStudents() {
    if (!selectionMode) return;
    for (const student of classStudents()) selectedStudentIds.add(student.id);
    renderAll();
  }

  function clearSelectedStudents() {
    if (!selectionMode) return;
    selectedStudentIds.clear();
    renderAll();
  }

  async function markSelectedStudents(status) {
    if (isBusy() || classInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }

    const students = selectedStudents();
    if (!students.length) return;

    const targetStatus = STATUSES.includes(status) ? status : null;
    const date = selectedDate;
    const record = state.records[date] || {};
    const changes = students.filter((student) => (record[student.id] || null) !== targetStatus);
    if (!changes.length) {
      showToast(targetStatus
        ? `Selected members are already marked ${STATUS_LABELS[targetStatus].toLowerCase()}.`
        : 'Selected members are already not marked.');
      return;
    }
    if (!canWrite()) return;

    // Keep the full day record so Undo and a failed save restore every student.
    const snapshot = cleanRecord(record);
    const before = { ...record };
    const nextRecord = { ...record };
    for (const student of changes) {
      if (targetStatus) nextRecord[student.id] = targetStatus;
      else delete nextRecord[student.id];
    }
    if (Object.keys(nextRecord).length) state.records[date] = nextRecord;
    else delete state.records[date];
    hideToast();
    clearSelectionState();
    renderAll();

    const count = changes.length;
    const message = targetStatus
      ? `${count} ${count === 1 ? 'member' : 'members'} marked ${STATUS_LABELS[targetStatus].toLowerCase()}.`
      : `Marks cleared for ${count} ${count === 1 ? 'member' : 'members'}.`;

    if (!isRemote) {
      const saved = persist();
      if (saved) {
        showToast(message, 'Undo', () => restoreRecord(date, snapshot, 'Previous marks restored.'));
      } else {
        notifyStorageBlocked();
      }
      return;
    }

    pendingBulk = true;
    renderAll();

    try {
      if (targetStatus) {
        const rows = changes.map((student) => attendanceRow(date, student.id, targetStatus));
        await apiRequest('attendance?on_conflict=attendance_date,student_id', {
          method: 'POST',
          headers: UPSERT_HEADERS,
          body: JSON.stringify(rows)
        });
      } else {
        const ids = changes.map((student) => student.id);
        await apiRequest(`attendance?attendance_date=eq.${date}&student_id=in.(${ids.map(encodeURIComponent).join(',')})`, {
          method: 'DELETE',
          headers: DELETE_HEADERS
        });
      }
      markRemoteOnline();
      cacheState();
      pendingBulk = false;
      renderAll();
      showToast(message, 'Undo', () => restoreRecord(date, snapshot, 'Previous marks restored.'));
    } catch (error) {
      pendingBulk = false;
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      setRecordLocal(date, before);
      cacheState();
      renderAll();
      showToast('Could not update the selected members. Check your connection and try again.');
    }
  }

  // Deletes rows and asks the database to return them, so a refused delete is visible.
  // Returns the deleted rows, or null when the server did not send a body.
  async function deleteRows(path) {
    const rows = await apiRequest(path, { method: 'DELETE', headers: DELETE_REP_HEADERS });
    return Array.isArray(rows) ? rows : null;
  }

  // Removes the member sign-in account when no class still uses it.
  async function deleteMemberAccountIfUnused(memberId) {
    if (!memberId) return true;
    const remaining = await apiRequest(
      `students?select=id&member_id=eq.${encodeURIComponent(memberId)}&limit=1`
    );
    if (Array.isArray(remaining) && remaining.length) return true;
    const rows = await deleteRows(`members?id=eq.${encodeURIComponent(memberId)}`);
    if (rows && !rows.length) return false;
    state.members = state.members.filter((item) => item.id !== memberId);
    return true;
  }

  function requestBulkRemove() {
    if (isBusy() || classInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }

    const students = selectedStudents();
    if (!students.length) return;
    const count = students.length;

    openConfirm({
      title: count === 1 ? `Remove ${students[0].name}?` : `Remove ${count} members?`,
      message: 'Their attendance records will also be removed. This cannot be undone.',
      confirmLabel: count === 1 ? 'Remove member' : `Remove ${count} members`,
      onConfirm: () => removeSelectedStudents(students.map((student) => student.id))
    });
  }

  async function removeSelectedStudents(ids) {
    if (!ids.length) return;
    if (isBusy() || classInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    if (!canWrite()) return;

    const memberIds = state.students
      .filter((student) => ids.indexOf(student.id) !== -1 && student.member_id)
      .map((student) => student.member_id);
    let accountWarning = false;

    if (isRemote) {
      let deleted = null;
      try {
        deleted = await deleteRows(`students?id=in.(${ids.map(encodeURIComponent).join(',')})`);
      } catch (error) {
        if (error && error.isAuth) {
          handleAuthLost();
          return;
        }
        markRemoteOffline();
        showToast('Could not remove the members. Check your connection and try again.');
        return;
      }
      if (deleted && !deleted.length) {
        showToast('The database did not delete the members. Check the delete rule for the students table in Supabase.');
        return;
      }
      for (const memberId of memberIds) {
        try {
          const done = await deleteMemberAccountIfUnused(memberId);
          if (!done) accountWarning = true;
        } catch (error) {
          accountWarning = true;
        }
      }
    }

    const removeIds = new Set(ids);
    state.students = state.students.filter((item) => !removeIds.has(item.id));
    for (const date of Object.keys(state.records)) {
      for (const id of removeIds) delete state.records[date][id];
      if (Object.keys(state.records[date]).length === 0) delete state.records[date];
    }

    hideToast();
    clearSelectionState();
    const message = removeIds.size === 1
      ? '1 member removed from the class or quorum.'
      : `${removeIds.size} members removed from the class or quorum.`;

    if (isRemote) {
      markRemoteOnline();
      cacheState();
      renderAll();
      showToast(accountWarning ? `${message} The member sign-in account could not be deleted.` : message);
      return;
    }

    const saved = persist();
    renderAll();
    if (saved) showToast(message);
    else notifyStorageBlocked();
  }

  function requestRemoveStudent(studentId) {
    if (isBusy()) {
      showToast('Please wait for the current change to finish.');
      return;
    }

    const student = state.students.find((item) => item.id === studentId);
    if (!student) return;

    openConfirm({
      title: `Remove ${student.name}?`,
      message: 'Their attendance records will also be removed. This cannot be undone.',
      confirmLabel: 'Remove member',
      onConfirm: () => removeStudent(studentId)
    });
  }

  async function removeStudent(studentId) {
    if (!canWrite()) return;

    const student = state.students.find((item) => item.id === studentId);
    if (!student) return;

    let accountWarning = false;

    if (isRemote) {
      let deleted = null;
      try {
        deleted = await deleteRows(`students?id=eq.${encodeURIComponent(studentId)}`);
      } catch (error) {
        if (error && error.isAuth) {
          handleAuthLost();
          return;
        }
        markRemoteOffline();
        showToast('Could not remove the member. Check your connection and try again.');
        return;
      }
      if (deleted && !deleted.length) {
        showToast('The database did not delete this member. Check the delete rule for the students table in Supabase.');
        return;
      }
      if (student.member_id) {
        try {
          const done = await deleteMemberAccountIfUnused(student.member_id);
          if (!done) accountWarning = true;
        } catch (error) {
          accountWarning = true;
        }
      }
    }

    state.students = state.students.filter((item) => item.id !== studentId);
    for (const date of Object.keys(state.records)) {
      delete state.records[date][studentId];
      if (Object.keys(state.records[date]).length === 0) delete state.records[date];
    }

    hideToast();

    if (isRemote) {
      markRemoteOnline();
      cacheState();
      renderAll();
      showToast(accountWarning
        ? `${student.name} removed, but their sign-in account could not be deleted.`
        : `${student.name} removed from the class or quorum.`);
      return;
    }

    const saved = persist();
    renderAll();
    if (saved) showToast(`${student.name} removed from the class or quorum.`);
    else notifyStorageBlocked();
  }

