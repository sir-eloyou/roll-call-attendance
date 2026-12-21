  /* ---------- Edit student ---------- */

  function clearEditError() {
    els.editError.hidden = true;
    els.editError.textContent = '';
    els.editNameField.classList.remove('has-error');
    els.editName.removeAttribute('aria-invalid');
  }

  function showEditError(message, fieldName) {
    clearEditError();
    els.editError.textContent = message;
    els.editError.hidden = false;
    const field = els.editName;
    const wrapper = els.editNameField;
    wrapper.classList.add('has-error');
    field.setAttribute('aria-invalid', 'true');
    field.focus();
  }

  function openMemberHistory(studentId) {
    const student = state.students.find((item) => item.id === studentId);
    if (!student) return;
    if (els.historyDialogSub) els.historyDialogSub.textContent = `All recorded days for ${student.name}.`;

    const member = memberRecordForStudent(student);
    const username = member && member.username ? member.username : '';
    const address = member && member.address ? member.address : '';
    const photo = studentPhoto(student);
    if (els.memberInfoView) {
      const infoRows = [
        username ? `<div class="member-info-row"><span>Username</span><strong>@${escapeHtml(username)}</strong></div>` : '',
        address ? `<div class="member-info-row"><span>Address</span><strong>${escapeHtml(address)}</strong></div>` : '',
        student.note ? `<div class="member-info-row"><span>Note</span><strong>${escapeHtml(student.note)}</strong></div>` : ''
      ].join('');
      els.memberInfoView.innerHTML = `
        <div class="member-info-head">
          ${photo
            ? `<button type="button" class="profile-photo-btn member-info-photo" data-action="open-photo" data-photo-name="${escapeHtml(student.name)}" aria-label="View ${escapeHtml(student.name)} photo larger" title="View photo larger"><img class="profile-photo" src="${escapeHtml(photo)}" alt="Photo of ${escapeHtml(student.name)}"></button>`
            : `<span class="avatar avatar-${avatarTone(student.name)} profile-photo-fallback member-info-photo" aria-hidden="true">${escapeHtml(getInitials(student.name))}</span>`}
          <div class="member-info-copy">
            <strong class="member-info-name">${escapeHtml(student.name)}</strong>
            <span class="member-info-username">${username ? `@${escapeHtml(username)}` : 'No username yet'}</span>
            <span class="member-info-hint">${photo ? 'Tap the photo to see it larger.' : 'No photo uploaded yet.'}</span>
          </div>
        </div>
        ${infoRows ? `<div class="member-info-rows">${infoRows}</div>` : ''}
      `;
      els.memberInfoView.hidden = false;
    }
    const dates = Object.keys(state.records || {})
      .filter((date) => state.records[date] && STATUSES.includes(state.records[date][studentId]))
      .sort()
      .reverse();
    if (!dates.length) {
      els.memberHistoryList.innerHTML = '<p class="history-empty-text">No attendance recorded yet.</p>';
    } else {
      const counts = { present: 0, late: 0, absent: 0 };
      const rows = dates.map((date) => {
        const status = state.records[date][studentId];
        if (counts[status] !== undefined) counts[status] += 1;
        const dateObj = parseDateStr(date);
        return `<tr>
          <td>${escapeHtml(memberWeekdayFmt.format(dateObj))}</td>
          <td>${escapeHtml(memberDateFmt.format(dateObj))}</td>
          <td><span class="status-pill ${status}">${escapeHtml(STATUS_LABELS[status])}</span></td>
        </tr>`;
      }).join('');
      els.memberHistoryList.innerHTML = `<table class="history-table">
        <thead><tr><th>Day</th><th>Date</th><th>Status</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
      const summary = `${dates.length} days · ${counts.present} present · ${counts.late} late · ${counts.absent} absent`;
      if (els.historyDialogSub) els.historyDialogSub.textContent = `${student.name} · ${summary}`;
    }
    if (typeof els.historyDialog.showModal === 'function') {
      els.historyDialog.showModal();
      document.body.classList.add('modal-open');
    }
  }

  function openEditDialog(studentId) {
    if (isBusy()) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    const student = state.students.find((item) => item.id === studentId);
    if (!student) return;

    editingStudentId = student.id;
    clearEditError();
    els.editName.value = student.name;
    els.editNote.value = student.note || '';

    if (typeof els.editDialog.showModal === 'function') {
      els.editDialog.showModal();
      document.body.classList.add('modal-open');
      setTimeout(() => els.editName.focus(), 40);
    } else {
      const name = window.prompt('Member name', student.name);
      if (name !== null) {
        els.editName.value = name;
        applyStudentEdit();
      } else {
        editingStudentId = null;
      }
    }
  }

  async function applyStudentEdit() {
    if (editInFlight || !editingStudentId) return;
    const studentId = editingStudentId;
    const student = state.students.find((item) => item.id === studentId);
    if (!student) {
      editingStudentId = null;
      return;
    }

    const name = els.editName.value.trim().replace(/\s+/g, ' ');
    const note = els.editNote.value.trim().slice(0, 500);
    clearEditError();

    if (!name) {
      showEditError('Please enter the member’s name.', 'name');
      return;
    }

    const duplicate = classStudents().some(
      (item) =>
        item.id !== studentId &&
        item.name.toLocaleLowerCase() === name.toLocaleLowerCase()
    );
    if (duplicate) {
      showEditError('Another member in this class or quorum has this name.', 'name');
      return;
    }

    if (name === student.name && note === (student.note || '')) {
      if (typeof els.editDialog.close === 'function') els.editDialog.close();
      return;
    }

    if (!canWrite()) return;

    editInFlight = true;
    els.editSubmit.disabled = true;

    if (isRemote) {
      try {
        await apiRequest(`students?id=eq.${encodeURIComponent(studentId)}`, {
          method: 'PATCH',
          headers: JSON_HEADERS,
          body: JSON.stringify({ name, note })
        });
        if (student.member_id && name !== student.name) {
          await apiRequest(`students?member_id=eq.${encodeURIComponent(student.member_id)}&id=neq.${encodeURIComponent(studentId)}`, {
            method: 'PATCH',
            headers: JSON_HEADERS,
            body: JSON.stringify({ name })
          });
          await apiRequest(`members?id=eq.${encodeURIComponent(student.member_id)}`, {
            method: 'PATCH',
            headers: JSON_HEADERS,
            body: JSON.stringify({ name })
          });
        }
      } catch (error) {
        editInFlight = false;
        els.editSubmit.disabled = false;
        if (error && error.isAuth) {
          handleAuthLost();
          return;
        }
        markRemoteOffline();
        showEditError('Could not save the changes. Check your connection and try again.', 'name');
        return;
      }
    }

    editInFlight = false;
    els.editSubmit.disabled = false;
    const linkedMemberId = student.member_id;
    state.students.forEach((item) => {
      if (item.id === studentId || (linkedMemberId && item.member_id === linkedMemberId)) {
        item.name = name;
      }
    });
    student.name = name;
    student.note = note;
    if (linkedMemberId) {
      const memberRow = state.members.find((item) => item.id === linkedMemberId);
      if (memberRow) memberRow.name = name;
    }
    editingStudentId = null;
    if (typeof els.editDialog.close === 'function') els.editDialog.close();
    hideToast();

    if (isRemote) {
      markRemoteOnline();
      cacheState();
    } else {
      persist();
    }

    renderAll();
    if (activeView === 'history') renderHistory();
    showToast(`${name} updated.`);
  }

  function saveStudentEdit(event) {
    event.preventDefault();
    applyStudentEdit();
  }

