  /* ---------- Classes ---------- */

  function clearClassError() {
    els.classError.hidden = true;
    els.classError.textContent = '';
    els.classNameField.classList.remove('has-error');
    els.classNameInput.removeAttribute('aria-invalid');
  }

  function showClassError(message) {
    els.classError.textContent = message;
    els.classError.hidden = false;
    els.classNameField.classList.add('has-error');
    els.classNameInput.setAttribute('aria-invalid', 'true');
    els.classNameInput.focus();
  }

  function renderClassCopyList() {
    if (!els.classCopyList || !els.classCopySource) return;
    const sourceId = els.classCopySource.value;
    const sourceStudents = state.students
      .filter((student) => student.class_id === sourceId)
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));

    if (!sourceStudents.length) {
      els.classCopyList.innerHTML = '<p class="copy-empty">This class or quorum has no members to copy.</p>';
      updateClassCopyHint();
      return;
    }

    els.classCopyList.innerHTML = sourceStudents.map((student) => `
      <label class="copy-member-row">
        <input type="checkbox" data-student-id="${escapeHtml(student.id)}" checked>
        <span class="copy-member-name">${escapeHtml(student.name)}</span>
      </label>
    `).join('');
    updateClassCopyHint();
  }

  function updateClassCopyHint() {
    if (!els.classCopyList) return;
    const total = els.classCopyList.querySelectorAll('input[type="checkbox"]').length;
    const selected = els.classCopyList.querySelectorAll('input[type="checkbox"]:checked').length;
    if (els.classCopyCount) els.classCopyCount.textContent = `${selected} selected`;
    if (els.classCopyHint) {
      els.classCopyHint.textContent = !total
        ? 'This class or quorum has no members to copy.'
        : `${selected} ${selected === 1 ? 'member' : 'members'} selected. Attendance will start fresh for the new class or quorum.`;
    }
  }

  function collectClassCopyMembers() {
    if (!els.classStartCopy || !els.classStartCopy.checked) return [];
    const sourceId = els.classCopySource ? els.classCopySource.value : '';
    const selected = new Set(
      Array.from(els.classCopyList.querySelectorAll('input[type="checkbox"]:checked')).map((input) => input.dataset.studentId)
    );
    return state.students.filter((student) => student.class_id === sourceId && selected.has(student.id));
  }

  function openClassDialog() {
    if (isBusy() || classInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    classDialogMode = 'create';
    classRenameId = '';
    els.classDialogTitle.textContent = 'New class or quorum';
    els.classDialogLede.textContent = 'Give this class or quorum a name, for example “Sunday School”.';
    els.classSubmit.textContent = 'Create class or quorum';
    clearClassError();
    els.classNameInput.value = '';
    if (els.classCopyBox) {
      els.classCopyBox.hidden = false;
      if (els.classStartEmpty) els.classStartEmpty.checked = true;
      if (els.classStartCopy) els.classStartCopy.disabled = state.classes.length === 0;
      if (els.classCopyFields) els.classCopyFields.hidden = true;
      if (els.classCopySource) {
        els.classCopySource.innerHTML = state.classes.map((item) =>
          `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`
        ).join('');
        const sourceId = state.activeClassId || (state.classes[0] ? state.classes[0].id : '');
        if (sourceId) els.classCopySource.value = sourceId;
      }
      renderClassCopyList();
    }
    if (typeof els.classDialog.showModal === 'function') {
      els.classDialog.showModal();
      document.body.classList.add('modal-open');
      setTimeout(() => els.classNameInput.focus(), 40);
    } else if (typeof window.prompt === 'function') {
      const name = window.prompt('Class or quorum name');
      if (name !== null) createClass(name);
    }
  }

  function openRenameDialog(classId) {
    if (isBusy() || classInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    const current = (classId && state.classes.find(function (item) { return item.id === classId; })) || activeClass();
    if (!current) return;

    classRenameId = current.id;
    classDialogMode = 'rename';
    els.classDialogTitle.textContent = 'Rename class or quorum';
    els.classDialogLede.textContent = 'Choose a new name. Members and attendance records stay the same.';
    els.classSubmit.textContent = 'Save name';
    if (els.classCopyBox) els.classCopyBox.hidden = true;
    clearClassError();
    els.classNameInput.value = current.name;
    if (typeof els.classDialog.showModal === 'function') {
      els.classDialog.showModal();
      document.body.classList.add('modal-open');
      setTimeout(() => {
        els.classNameInput.focus();
        els.classNameInput.select();
      }, 40);
    } else if (typeof window.prompt === 'function') {
      const name = window.prompt('Class name', current.name);
      if (name !== null) submitRenameClass(name);
    }
  }

  async function submitRenameClass(rawName) {
    if (classInFlight) return;
    const current = (classRenameId && state.classes.find(function (item) { return item.id === classRenameId; })) || activeClass();
    if (!current) {
      if (typeof els.classDialog.close === 'function') els.classDialog.close();
      return;
    }

    const name = String(rawName ?? els.classNameInput.value ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    clearClassError();
    if (!name) {
      showClassError('Please enter a class or quorum name.');
      return;
    }
    if (state.classes.some((item) => item.id !== current.id && item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      showClassError('You already have a class or quorum with this name.');
      return;
    }
    if (name === current.name) {
      if (typeof els.classDialog.close === 'function') els.classDialog.close();
      return;
    }
    if (!canWrite()) return;

    if (!isRemote) {
      current.name = name;
      if (typeof els.classDialog.close === 'function') els.classDialog.close();
      persist();
      renderClassBar();
      renderAll();
      showToast(`Class or quorum renamed to “${name}”.`);
      return;
    }

    classInFlight = true;
    els.classSubmit.disabled = true;
    try {
      await apiRequest(`classes?id=eq.${encodeURIComponent(current.id)}`, {
        method: 'PATCH',
        headers: JSON_HEADERS,
        body: JSON.stringify({ name })
      });
    } catch (error) {
      classInFlight = false;
      els.classSubmit.disabled = false;
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      showClassError('Could not rename the class or quorum. Check your connection and try again.');
      return;
    }

    classInFlight = false;
    els.classSubmit.disabled = false;
    const target = state.classes.find((item) => item.id === current.id);
    if (target) target.name = name;
    if (typeof els.classDialog.close === 'function') els.classDialog.close();
    markRemoteOnline();
    cacheState();
    hideToast();
    renderClassBar();
    renderAll();
    showToast(`Class or quorum renamed to “${name}”.`);
  }

  async function createClass(rawName) {
    if (classInFlight) return;

    const name = String(rawName || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    clearClassError();
    if (!name) {
      showClassError('Please enter a class or quorum name.');
      return;
    }
    if (state.classes.some((item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      showClassError('You already have a class or quorum with this name.');
      return;
    }

    const copySource = collectClassCopyMembers();
    const copyMode = Boolean(els.classStartCopy && els.classStartCopy.checked);
    if (copyMode && !copySource.length) {
      showClassError('Select at least one member to copy, or start with an empty class or quorum.');
      if (els.classCopyHint) els.classCopyHint.textContent = 'Select at least one member to copy.';
      return;
    }
    if (!canWrite()) return;

    if (!isRemote) {
      const created = { id: makeId(), name };
      state.classes.push(created);
      state.activeClassId = created.id;
      const copied = copySource.map((student) => ({
        id: makeId(),
        name: student.name,
        note: student.note || '',
        class_id: created.id,
        member_id: student.member_id || makeId()
      }));
      if (copied.length) state.students.push(...copied);
      els.classDialog.close();
      persist();
      renderClassBar();
      renderAll();
      showToast(copied.length
        ? `Class or quorum “${name}” created. ${copied.length} ${copied.length === 1 ? 'member' : 'members'} copied.`
        : `Class or quorum “${name}” created.`);
      return;
    }

    classInFlight = true;
    els.classSubmit.disabled = true;
    const newClass = { id: makeId(), name };
    const copiedRows = copySource.map((student) => ({
      id: makeId(),
      name: student.name,
      note: student.note || '',
      class_id: newClass.id,
      member_id: student.member_id || null
    }));
    let createdInDb = false;
    let copiedCount = 0;

    try {
      await apiRequest('classes', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ id: newClass.id, name: newClass.name })
      });
      createdInDb = true;

      if (copiedRows.length) {
        const savedRows = await apiRequest('students', {
          method: 'POST',
          headers: REP_HEADERS,
          body: JSON.stringify(copiedRows.map((row) => ({
            id: row.id,
            name: row.name,
            note: row.note,
            class_id: row.class_id,
            member_id: row.member_id
          })))
        });
        const byId = new Map((Array.isArray(savedRows) ? savedRows : []).map((row) => [row.id, row.member_id]));
        copiedRows.forEach((row) => {
          if (typeof byId.get(row.id) === 'string') row.member_id = byId.get(row.id);
        });
        copiedCount = copiedRows.length;
      }
    } catch (error) {
      classInFlight = false;
      els.classSubmit.disabled = false;
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      if (createdInDb) {
        try {
          state = await fetchRemoteState();
          state.activeClassId = newClass.id;
          if (isRemote) {
            markRemoteOnline();
            cacheState();
          }
        } catch (refreshError) {
          // The class was created, but the local copy could not refresh.
        }
        if (typeof els.classDialog.close === 'function') els.classDialog.close();
        hideToast();
        renderClassBar();
        renderAll();
        showToast('Class or quorum created, but the members could not be copied. Try adding them again.');
        return;
      }
      showClassError('Could not create the class or quorum. Check your connection and try again.');
      return;
    }

    classInFlight = false;
    els.classSubmit.disabled = false;
    state.classes.push(newClass);
    state.activeClassId = newClass.id;
    if (copiedRows.length) {
      state.students.push(...copiedRows.map((row) => ({ ...row, member_id: row.member_id || '' })));
    }
    if (typeof els.classDialog.close === 'function') els.classDialog.close();
    markRemoteOnline();
    cacheState();
    hideToast();
    renderClassBar();
    renderAll();
    showToast(copiedCount
      ? `Class or quorum “${name}” created. ${copiedCount} ${copiedCount === 1 ? 'member' : 'members'} copied.`
      : `Class or quorum “${name}” created.`);
  }

  function switchClass(classId) {
    if (!classId || classId === state.activeClassId) {
      renderClassBar();
      return;
    }
    if (isBusy() || classInFlight) {
      els.classSelect.value = state.activeClassId || '';
      showToast('Please wait for the current change to finish.');
      return;
    }
    if (!state.classes.some((item) => item.id === classId)) {
      renderClassBar();
      return;
    }

    hideToast();
    clearSelectionState();
    state.activeClassId = classId;
    cacheState();
    renderClassBar();
    renderAll();
    const current = activeClass();
    if (current) showToast(`Showing ${current.name}.`);
  }

  function requestDeleteClass(classId) {
    if (isBusy() || classInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    const target = (classId && state.classes.find(function (item) { return item.id === classId; })) || activeClass();
    if (!target) return;

    const count = (state.students || []).filter(function (student) { return student.class_id === target.id; }).length;
    openConfirm({
      title: `Delete ${target.name}?`,
      message: `This removes the class or quorum, its ${count} ${count === 1 ? 'member' : 'members'}, and all attendance marks for this class or quorum. This cannot be undone.`,
      confirmLabel: 'Delete class or quorum',
      onConfirm: () => deleteClass(target.id)
    });
  }

  async function deleteClass(classId) {
    if (isBusy() || classInFlight) return;
    const target = state.classes.find((item) => item.id === classId);
    if (!target) return;
    if (isRemote && !canWrite()) return;

    switchingClass = true;
    renderClassBar();

    const memberIds = state.students
      .filter((student) => student.class_id === classId && student.member_id)
      .map((student) => student.member_id);

    if (isRemote) {
      try {
        const deleted = await deleteRows(`classes?id=eq.${encodeURIComponent(classId)}`);
        if (deleted && !deleted.length) {
          switchingClass = false;
          renderClassBar();
          showToast('The database did not delete this class or quorum. Check the delete rule for the classes table in Supabase.');
          return;
        }
        for (const memberId of memberIds) {
          try {
            await deleteMemberAccountIfUnused(memberId);
          } catch (error) {
            // The class is already gone. Keep going so the rest of the clean-up runs.
          }
        }
      } catch (error) {
        switchingClass = false;
        if (error && error.isAuth) {
          handleAuthLost();
          return;
        }
        markRemoteOffline();
        renderClassBar();
        showToast('Could not delete the class or quorum. Check your connection and try again.');
        return;
      }
    }

    const removedIds = new Set(
      state.students.filter((student) => student.class_id === classId).map((student) => student.id)
    );
    state.classes = state.classes.filter((item) => item.id !== classId);
    state.students = state.students.filter((student) => student.class_id !== classId);
    for (const date of Object.keys(state.records)) {
      for (const id of removedIds) delete state.records[date][id];
      if (Object.keys(state.records[date]).length === 0) delete state.records[date];
    }
    if (!state.classes.some(function (item) { return item.id === state.activeClassId; })) {
      state.activeClassId = state.classes[0] ? state.classes[0].id : '';
    }
    switchingClass = false;
    hideToast();

    if (isRemote) {
      markRemoteOnline();
      cacheState();
    } else {
      persist();
    }

    renderClassBar();
    renderAll();
    renderAdminClasses();
    renderAdminMembers();
    showToast(`${target.name} deleted.`);
  }

