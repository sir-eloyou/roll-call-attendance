  /* ---------- Bulk add students ---------- */

  const BULK_MAX_STUDENTS = 200;

  function clearBulkError() {
    els.bulkError.hidden = true;
    els.bulkError.textContent = '';
    els.bulkField.classList.remove('has-error');
    els.bulkInput.removeAttribute('aria-invalid');
    els.bulkInput.removeAttribute('aria-describedby');
  }

  function showBulkError(message) {
    clearBulkError();
    els.bulkError.textContent = message;
    els.bulkError.hidden = false;
    els.bulkField.classList.add('has-error');
    els.bulkInput.setAttribute('aria-invalid', 'true');
    els.bulkInput.setAttribute('aria-describedby', 'bulkError');
    els.bulkInput.focus();
  }

  function savedMembersForClass() {
    const inClass = new Set(classStudents().map((student) => student.member_id).filter(Boolean));
    const namesInClass = new Set(classStudents().map((student) => student.name.toLocaleLowerCase()));
    const list = (Array.isArray(state.members) ? state.members : []).filter((member) => {
      if (!member || !member.id) return false;
      if (inClass.has(member.id)) return false;
      const name = String(member.name || '').trim();
      if (!name) return false;
      return !namesInClass.has(name.toLocaleLowerCase());
    });
    return list.slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }

  function renderBulkSavedList() {
    if (!els.bulkSavedList) return;
    const members = savedMembersForClass();
    if (!members.length) {
      els.bulkSavedList.innerHTML = '<p class="copy-empty">Every saved member is already in this class or quorum.</p>';
      updateBulkSavedHint();
      return;
    }
    els.bulkSavedList.innerHTML = members.map((member) => `
      <label class="copy-member-row">
        <input type="checkbox" data-member-id="${escapeHtml(member.id)}" checked>
        <span class="copy-member-name">${escapeHtml(member.name)}</span>
      </label>
    `).join('');
    updateBulkSavedHint();
  }

  function updateBulkSavedHint() {
    if (!els.bulkSavedList) return;
    const total = els.bulkSavedList.querySelectorAll('input[type="checkbox"]').length;
    const selected = els.bulkSavedList.querySelectorAll('input[type="checkbox"]:checked').length;
    if (els.bulkSavedCount) els.bulkSavedCount.textContent = `${selected} selected`;
    if (els.bulkSavedHint) {
      els.bulkSavedHint.textContent = !total
        ? 'No saved members can be copied into this class or quorum.'
        : `${selected} ${selected === 1 ? 'member' : 'members'} selected. Members keep their pass code and QR card.`;
    }
  }

  function setBulkMode(mode) {
    bulkMode = mode === 'saved' ? 'saved' : 'new';
    const saved = bulkMode === 'saved';
    if (els.bulkModeNew) els.bulkModeNew.checked = !saved;
    if (els.bulkModeSaved) els.bulkModeSaved.checked = saved;
    if (els.bulkField) els.bulkField.hidden = saved;
    if (els.bulkSavedFields) els.bulkSavedFields.hidden = !saved;
    if (els.bulkNewHint) els.bulkNewHint.hidden = saved;
    if (saved) renderBulkSavedList();
    clearBulkError();
  }

  function openBulkDialog() {
    if (isBusy() || addInFlight || bulkInFlight) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    if (!state.activeClassId) {
      showToast('Create a class or quorum first, then add members to it.');
      return;
    }
    clearBulkError();
    els.bulkInput.value = '';
    els.bulkSubmit.disabled = false;
    els.bulkSubmit.textContent = 'Add members';
    setBulkMode('new');
    if (typeof els.bulkDialog.showModal === 'function') {
      els.bulkDialog.showModal();
      document.body.classList.add('modal-open');
      setTimeout(() => els.bulkInput.focus(), 40);
    } else if (typeof window.prompt === 'function') {
      const text = window.prompt('One member per line.');
      if (text !== null) {
        els.bulkInput.value = text;
        submitBulk(new Event('submit'));
      }
    }
  }

  function parseBulkStudents(raw) {
    const lines = String(raw || '').split(/\r?\n/);
    const seen = new Set(classStudents().map((student) => student.name.toLocaleLowerCase()));
    const students = [];
    let skipped = 0;

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index].trim();
      if (!line) continue;

      const name = line.replace(/\s+/g, ' ');

      if (!name) {
        return { error: `Line ${index + 1}: add a member name.` };
      }
      if (name.length > 60) {
        return { error: `Line ${index + 1}: the name has more than 60 characters.` };
      }

      const key = name.toLocaleLowerCase();
      if (seen.has(key)) {
        skipped += 1;
        continue;
      }
      seen.add(key);
      students.push({ name });
      if (students.length > BULK_MAX_STUDENTS) {
        return { error: `Add ${BULK_MAX_STUDENTS} members or fewer at one time.` };
      }
    }

    if (!students.length && !skipped) {
      return { error: 'Type at least one member, one on each line.' };
    }
    return { students, skipped };
  }

  async function submitBulk(event) {
    event.preventDefault();
    if (bulkInFlight) return;
    clearBulkError();

    const savedMode = bulkMode === 'saved';
    let parsed = { students: [], skipped: 0 };
    let newStudents = [];

    if (!state.activeClassId) {
      showBulkError('Create a class or quorum first, then add members to it.');
      return;
    }

    if (savedMode) {
      const selected = Array.from(
        els.bulkSavedList ? els.bulkSavedList.querySelectorAll('input[type="checkbox"]:checked') : []
      );
      const byId = new Map(savedMembersForClass().map((member) => [member.id, member]));
      newStudents = selected
        .map((input) => byId.get(input.dataset.memberId))
        .filter(Boolean)
        .map((member) => ({
          id: makeId(),
          name: String(member.name || '').trim(),
          class_id: state.activeClassId,
          member_id: member.id
        }));
      if (!newStudents.length) {
        showBulkError('Select at least one saved member, or choose New members.');
        return;
      }
    } else {
      parsed = parseBulkStudents(els.bulkInput.value);
      if (parsed.error) {
        showBulkError(parsed.error);
        return;
      }

      if (!parsed.students.length) {
        const count = parsed.skipped;
        if (els.bulkDialog.open) els.bulkDialog.close();
        showToast(count === 1
          ? 'That member is already in this class or quorum.'
          : `All ${count} members are already in this class or quorum.`);
        return;
      }

      newStudents = parsed.students.map((student) => ({
        id: makeId(),
        name: student.name,
        class_id: state.activeClassId,
        member_id: ''
      }));
    }

    if (!canWrite()) return;

    bulkInFlight = true;
    els.bulkSubmit.disabled = true;
    els.bulkSubmit.textContent = 'Adding…';

    try {
      if (isRemote) {
        const savedRows = await apiRequest('students', {
          method: 'POST',
          headers: REP_HEADERS,
          body: JSON.stringify(newStudents.map((student) => ({
            id: student.id,
            name: student.name,
            class_id: student.class_id,
            ...(student.member_id ? { member_id: student.member_id } : {})
          })))
        });
        if (Array.isArray(savedRows)) {
          const byId = new Map(savedRows.map((row) => [row.id, row.member_id]));
          newStudents.forEach((student) => {
            if (typeof byId.get(student.id) === 'string') student.member_id = byId.get(student.id);
          });
        }
      }

      state.students.push(...newStudents);
      hideToast();
      els.bulkInput.value = '';
      if (els.bulkDialog.open) els.bulkDialog.close();

      if (isRemote) {
        markRemoteOnline();
        cacheState();
        renderAll();
      } else {
        const saved = persist();
        renderAll();
        if (!saved) {
          notifyStorageBlocked();
          return;
        }
      }

      const added = newStudents.length;
      const skipped = parsed.skipped;
      if (savedMode) {
        showToast(`${added} ${added === 1 ? 'member' : 'members'} copied to the class or quorum.`);
        return;
      }
      const addedText = `${added} ${added === 1 ? 'member' : 'members'} added`;
      if (!skipped) {
        showToast(`${addedText} to the class or quorum.`);
      } else {
        showToast(`${addedText}. ${skipped} ${skipped === 1 ? 'duplicate was' : 'duplicates were'} skipped.`);
      }
    } catch (error) {
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      markRemoteOffline();
      showBulkError('Could not add the members. Check your connection and try again.');
    } finally {
      bulkInFlight = false;
      els.bulkSubmit.disabled = false;
      els.bulkSubmit.textContent = 'Add members';
    }
  }

