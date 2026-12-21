  /* ---------- Admin page ---------- */

  function renderAdminPage() {
    renderAdminClasses();
    renderAdminMembers();
    if (isRemote) refreshMemberAccounts();
  }

  function renderAdminClasses() {
    if (!els.adminClassList) return;
    const classes = state.classes || [];
    if (els.adminClassesSub) {
      els.adminClassesSub.textContent = classes.length + ' class' + (classes.length === 1 ? '' : 'es') + ' or quorum.';
    }
    if (els.adminTakeAttendanceBtn) els.adminTakeAttendanceBtn.hidden = classes.length === 0;
    if (!classes.length) {
      els.adminClassList.innerHTML = '<p class="page-empty">No classes or quorums yet. Create one above.</p>';
      return;
    }
    els.adminClassList.innerHTML = classes.map(function (item) {
      const count = (state.students || []).filter(function (student) { return student.class_id === item.id; }).length;
      const open = item.id === state.activeClassId;
      return '<div class="page-list-row' + (open ? ' is-open' : '') + '">' +
        '<div class="page-list-main"><strong>' + escapeHtml(item.name) + '</strong>' +
        '<span class="page-list-note">' + count + ' member' + (count === 1 ? '' : 's') + (open ? ' · open now' : '') + '</span></div>' +
        '<div class="page-list-actions">' +
        (open ? '' : '<button class="btn btn-soft btn-sm" type="button" data-admin-class-open="' + escapeHtml(item.id) + '">Open</button>') +
        '<button class="btn btn-soft btn-sm" type="button" data-admin-class-rename="' + escapeHtml(item.id) + '">Rename</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-admin-class-delete="' + escapeHtml(item.id) + '">Delete</button>' +
        '</div></div>';
    }).join('');
  }

  function showAdminClassError(message) {
    if (!els.adminClassError) return;
    els.adminClassError.textContent = message;
    els.adminClassError.hidden = false;
  }

  async function createClassFromAdmin(event) {
    if (event) event.preventDefault();
    if (els.adminClassError) {
      els.adminClassError.textContent = '';
      els.adminClassError.hidden = true;
    }
    const name = String(els.adminClassName ? els.adminClassName.value : '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) {
      showAdminClassError('Enter the class or quorum name.');
      return;
    }
    if ((state.classes || []).some(function (item) { return String(item.name).toLowerCase() === name.toLowerCase(); })) {
      showAdminClassError('You already have a class or quorum with this name.');
      return;
    }
    if (classInFlight) return;
    const before = (state.classes || []).length;
    if (els.adminClassBtn) els.adminClassBtn.disabled = true;
    try {
      await createClass(name);
    } finally {
      if (els.adminClassBtn) els.adminClassBtn.disabled = false;
      renderClassBar();
    }
    if ((state.classes || []).length > before) {
      if (els.adminClassName) els.adminClassName.value = '';
      renderAdminClasses();
      renderAdminMembers();
      // Open the new class at once, so the class tabs show.
      router.navigate('/attendance');
    } else {
      showAdminClassError('Could not create the class or quorum. Try again.');
    }
  }

  function renderAdminMembers() {
    renderAccountList(els.adminMemberList, els.adminMembersSub, 'No member accounts yet. Create one below.');
  }

  // Lists the class or quorum names that hold a member account.
  function accountClassNames(memberId) {
    const classIds = new Set((state.students || [])
      .filter(function (student) { return student.member_id === memberId; })
      .map(function (student) { return student.class_id; }));
    return (state.classes || [])
      .filter(function (item) { return classIds.has(item.id); })
      .map(function (item) { return item.name; });
  }

  function renderAccountList(listEl, subEl, emptyText) {
    if (!listEl) return;
    if (!isRemote) {
      listEl.innerHTML = '<p class="page-empty">Member accounts need the online database connection.</p>';
      return;
    }
    const members = (state.members || []).slice().sort(function (a, b) {
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
    if (subEl) {
      subEl.textContent = members.length + ' member account' + (members.length === 1 ? '' : 's') + '.';
    }
    if (!members.length) {
      listEl.innerHTML = '<p class="page-empty">' + emptyText + '</p>';
      return;
    }
    listEl.innerHTML = members.map(function (member) {
      const classes = accountClassNames(member.id);
      const code = formatMemberCode(member.access_code);
      return '<div class="page-list-row">' +
        '<div class="page-list-main"><strong>' + escapeHtml(member.name || 'Member') + '</strong>' +
        '<span class="page-list-note">' + (classes.length
          ? 'In ' + classes.map(escapeHtml).join(', ')
          : 'No class or quorum yet') + '</span>' +
        '<span class="page-list-note">Sign-in code: ' + escapeHtml(code || 'not set') + '</span>' +
        '</div>' +
        '<div class="page-list-actions">' +
        '<button class="btn btn-ghost btn-sm" type="button" data-account-delete="' + escapeHtml(member.id) + '" data-account-name="' + escapeHtml(member.name || 'Member') + '">Delete account</button>' +
        '</div></div>';
    }).join('');
  }

  // Reads the member accounts again, so the admin list is current.
  async function refreshMemberAccounts() {
    if (!isRemote || !els.adminMemberList) return;
    try {
      const rows = await apiRequest('members?select=id,name,access_code,username,address,photo_url&order=created_at.asc');
      if (!Array.isArray(rows)) return;
      state.members = rows.map(function (row) {
        return {
          id: row.id,
          name: row.name || '',
          access_code: row.access_code || '',
          username: row.username || '',
          address: row.address || '',
          photo: row.photo_url || ''
        };
      });
      cacheState();
      renderAdminMembers();
    } catch (error) {
      if (error && error.isAuth) handleAuthLost();
    }
  }

  // Makes an 8-character sign-in code that no other member uses.
  function makeAccessCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const bytes = new Uint8Array(8);
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        window.crypto.getRandomValues(bytes);
      } else {
        for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
      }
      let code = '';
      for (const byte of bytes) code += alphabet[byte % alphabet.length];
      const taken = (state.members || []).some(function (member) {
        return String(member.access_code || '').toUpperCase() === code;
      });
      if (!taken) return code;
    }
    return '';
  }

  function showMemberCreateError(message, errorEl) {
    if (!errorEl) return;
    errorEl.textContent = message;
    errorEl.hidden = false;
  }

  // Creates a member account from the Admin form.
  async function createMemberAccount(event, box) {
    if (event) event.preventDefault();
    const nameInput = box ? box.nameInput : null;
    const button = box ? box.button : null;
    const errorEl = box ? box.error : null;
    if (memberCreateInFlight) return;
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }
    const name = String(nameInput ? nameInput.value : '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) {
      showMemberCreateError('Enter the member name.', errorEl);
      return;
    }
    const duplicate = (state.members || []).some(function (member) {
      return String(member.name || '').trim().toLowerCase() === name.toLowerCase();
    });
    if (duplicate) {
      showMemberCreateError('A member with this name already has an account.', errorEl);
      return;
    }
    if (!canWrite()) return;
    const code = makeAccessCode();
    if (!code) {
      showMemberCreateError('Could not make a sign-in code. Try again.', errorEl);
      return;
    }

    const row = { id: makeId(), name: name, access_code: code };
    memberCreateInFlight = true;
    if (button) {
      button.disabled = true;
      button.textContent = 'Creating…';
    }

    try {
      const saved = await apiRequest('members', {
        method: 'POST',
        headers: REP_HEADERS,
        body: JSON.stringify(row)
      });
      const savedRow = Array.isArray(saved) ? saved[0] : saved;
      if (!savedRow || typeof savedRow.id !== 'string') {
        throw new Error('The database did not return the new member.');
      }
      state.members.push({
        id: savedRow.id,
        name: savedRow.name || name,
        access_code: savedRow.access_code || code,
        username: savedRow.username || '',
        address: savedRow.address || '',
        photo: savedRow.photo_url || ''
      });
      markRemoteOnline();
      cacheState();
      if (nameInput) nameInput.value = '';
      renderAdminMembers();
      renderAdminClasses();
      showToast(name + ' created. Sign-in code: ' + formatMemberCode(code) + '.');
    } catch (error) {
      if (error && error.isAuth) { handleAuthLost(); return; }
      showMemberCreateError('Could not create the member. The database may block new member rows from the app.', errorEl);
    } finally {
      memberCreateInFlight = false;
      if (button) {
        button.disabled = false;
        button.textContent = 'Create member';
      }
    }
  }

  function requestDeleteMemberAccount(memberId) {
    if (isBusy()) {
      showToast('Please wait for the current change to finish.');
      return;
    }
    const member = (state.members || []).find(function (item) { return item.id === memberId; });
    if (!member) return;
    const name = member.name || 'This member';
    const classes = accountClassNames(memberId);
    const message = classes.length
      ? 'This removes ' + name + ' from ' + classes.length + ' class or quorum (' + classes.join(', ') + ') and deletes the attendance marks, the sign-in code, and the photo. This cannot be undone.'
      : 'This deletes the sign-in code and the photo for ' + name + '. This cannot be undone.';
    openConfirm({
      title: 'Delete ' + name + '?',
      message: message,
      confirmLabel: 'Delete account',
      onConfirm: function () { deleteMemberAccount(memberId); }
    });
  }

  async function deleteMemberAccount(memberId) {
    if (!canWrite()) return;
    const member = (state.members || []).find(function (item) { return item.id === memberId; });
    const name = (member && member.name) || 'The member';
    const studentIds = (state.students || [])
      .filter(function (student) { return student.member_id === memberId; })
      .map(function (student) { return student.id; });

    if (isRemote) {
      try {
        if (studentIds.length) {
          const deletedRows = await deleteRows('students?id=in.(' + studentIds.map(encodeURIComponent).join(',') + ')');
          if (deletedRows && !deletedRows.length) {
            showToast('The database did not delete this member. Check the delete rule for the students table in Supabase.');
            return;
          }
        }
        const deletedMember = await deleteRows('members?id=eq.' + encodeURIComponent(memberId));
        if (deletedMember && !deletedMember.length) {
          showToast('The database did not delete this account. Check the delete rule for the members table in Supabase.');
          return;
        }
      } catch (error) {
        if (error && error.isAuth) { handleAuthLost(); return; }
        markRemoteOffline();
        showToast('Could not delete the account. Check your connection and try again.');
        return;
      }
    }

    const removeIds = new Set(studentIds);
    state.members = (state.members || []).filter(function (item) { return item.id !== memberId; });
    state.students = (state.students || []).filter(function (student) { return !removeIds.has(student.id); });
    for (const date of Object.keys(state.records)) {
      for (const id of removeIds) delete state.records[date][id];
      if (Object.keys(state.records[date]).length === 0) delete state.records[date];
    }

    if (isRemote) markRemoteOnline();
    cacheState();
    clearSelectionState();
    renderAll();
    renderAdminMembers();
    renderAdminClasses();
    showToast(name + ' deleted.');
  }

  async function renderCodesPage() {
    if (!els.codesPageList) return;
    if (!activeClass()) {
      els.codesPageList.innerHTML = '<p class="codes-empty">Create a class or quorum first.</p>';
      if (els.codesPageCopyAllBtn) els.codesPageCopyAllBtn.disabled = true;
      return;
    }
    renderCodesList(els.codesPageList);
    if (isRemote) {
      try {
        const rows = await apiRequest('members?select=id,name,access_code&order=created_at.asc');
        if (Array.isArray(rows)) {
          state.members = rows.map(function (row) { return { id: row.id, name: row.name || '', access_code: row.access_code || '' }; });
          cacheState();
        }
      } catch (error) {
        if (error && error.isAuth) { handleAuthLost(); return; }
      }
      renderCodesList(els.codesPageList);
    }
  }

  function renderSettingsPage() {
    if (els.settingsEmail) {
      els.settingsEmail.textContent = (currentUser && currentUser.email) ? currentUser.email : '—';
    }
  }

  function renderMemberProfilePage() {
    if (!els.memberProfileSummaryName || !memberProfileData) return;
    const member = memberProfileData.member || {};
    const name = member.name || 'Member';
    const username = member.username || '';
    const address = member.address || '';
    const photo = isSafePhoto(member.photo) ? member.photo : '';
    els.memberProfileSummaryName.textContent = name;
    if (els.memberProfileSummaryUsername) {
      if (username) { els.memberProfileSummaryUsername.textContent = '@' + username; els.memberProfileSummaryUsername.hidden = false; }
      else { els.memberProfileSummaryUsername.textContent = ''; els.memberProfileSummaryUsername.hidden = true; }
    }
    if (els.memberProfileSummaryAddress) {
      if (address) { els.memberProfileSummaryAddress.textContent = address; els.memberProfileSummaryAddress.hidden = false; }
      else { els.memberProfileSummaryAddress.textContent = ''; els.memberProfileSummaryAddress.hidden = true; }
    }
    if (els.memberProfileSummaryPhoto && els.memberProfileSummaryInitials) {
      if (photo) {
        els.memberProfileSummaryPhoto.src = photo;
        els.memberProfileSummaryPhoto.hidden = false;
        els.memberProfileSummaryInitials.hidden = true;
      } else {
        els.memberProfileSummaryPhoto.removeAttribute('src');
        els.memberProfileSummaryPhoto.hidden = true;
        els.memberProfileSummaryInitials.hidden = false;
        els.memberProfileSummaryInitials.textContent = getInitials(name);
      }
    }
    if (els.memberProfileSummaryCode) {
      const memberId = member.id || '';
      const shortId = memberId ? memberId.replace(/-/g, '').slice(-10).toUpperCase() : '—';
      els.memberProfileSummaryCode.textContent = 'ID: ' + shortId;
    }
  }

  function renderAll() {
    const today = getTodayStr();
    const isToday = selectedDate === today;
    const record = getRecord(selectedDate);

    renderDateUI(isToday);
    renderStudentList(record);
    renderSummary();
    renderBulkBar();

    const cls = activeClass();
    renderFooterClass();
    const dayNote = (state.dayNotes && cls && state.dayNotes[cls.id]) ? (state.dayNotes[cls.id][selectedDate] || '') : '';
    if (els.dayNote && document.activeElement !== els.dayNote) els.dayNote.value = dayNote;
    if (els.dayNoteWrap) els.dayNoteWrap.hidden = !cls;

    const hasStudents = classStudents().length > 0;
    els.studentList.hidden = !hasStudents;
    els.emptyState.hidden = hasStudents;
    els.progressWrap.hidden = !hasStudents;

    if (activeView === 'history') renderHistory();
  }

  function renderHistory() {
    const dates = getRecordDates().reverse();
    const hasHistory = dates.length > 0;
    const today = getTodayStr();

    els.historyList.hidden = !hasHistory;
    els.historyEmpty.hidden = hasHistory;

    if (!hasHistory) {
      els.historyList.innerHTML = '';
      return;
    }

    els.historyList.innerHTML = dates.map((date) => {
      const counts = countForDate(date);
      const dateObj = parseDateStr(date);
      const rate = counts.marked
        ? Math.round(((counts.present + counts.late) / counts.marked) * 100)
        : 0;
      const level = rate >= 90 ? 'high' : rate >= 75 ? 'mid' : 'low';
      const isToday = date === today;

      const parts = [
        `${counts.present} present`,
        `${counts.late} late`,
        `${counts.absent} absent`
      ];
      if (counts.unmarked > 0) parts.push(`${counts.unmarked} not marked`);

      return `<button type="button" class="history-row" data-date="${date}">
        <span class="date-tile" aria-hidden="true">
          <span class="dow">${escapeHtml(weekdayShortFmt.format(dateObj))}</span>
          <span class="day">${dateObj.getDate()}</span>
        </span>
        <span class="history-info">
          <span class="history-title">${escapeHtml(formatLong(date))}${isToday ? '<span class="today-tag">Today</span>' : ''}</span>
          <span class="history-detail">${parts.join(' · ')}</span>
        </span>
        <span class="rate-badge" data-level="${level}">${rate}% in class</span>
        <span class="history-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
      </button>`;
    }).join('');
  }

  function setView(view) {
    activeView = view === 'history' ? 'history' : 'attendance';
    if (activeView === 'history') clearSelectionState();
    const isAttendance = activeView === 'attendance';

    els.tabAttendance.classList.toggle('is-active', isAttendance);
    els.tabAttendance.setAttribute('aria-selected', String(isAttendance));
    els.tabHistory.classList.toggle('is-active', !isAttendance);
    els.tabHistory.setAttribute('aria-selected', String(!isAttendance));

    els.attendanceView.hidden = !isAttendance;
    els.historyView.hidden = isAttendance;
    els.dateNav.hidden = !isAttendance;

    if (isAttendance) renderAll();
    else renderHistory();
  }

