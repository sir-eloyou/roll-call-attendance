  /* ---------- Rendering ---------- */

  function renderDateUI(isToday) {
    const today = getTodayStr();

    els.datePicker.max = today;
    els.datePicker.value = selectedDate;
    els.nextDate.disabled = selectedDate >= today;
    els.todayBtn.disabled = isToday;

    els.dateEyebrow.textContent = `${formatLong(selectedDate)}${isToday ? ' · Today' : ''}`;
    els.pageTitle.innerHTML = isToday
      ? "Who's in class or quorum <em>today?</em>"
      : 'Attendance for <em>that day</em>';

    const cls = activeClass();
    const prefix = cls ? `${cls.name} · ` : '';
    els.rollTitle.textContent = isToday ? `${prefix}Attendance roll` : `${prefix}Roll for ${formatRollDate(selectedDate)}`;
    els.rollSub.textContent = isToday
      ? 'Tap a status for each member. Changes save automatically.'
      : 'You are viewing a past day. Changes save automatically.';
  }

  function renderFooterClass() {
    if (!els.footerClass) return;
    const cls = activeClass();
    const name = cls && cls.name ? cls.name.trim() : '';
    els.footerClass.textContent = name ? `Class or quorum: ${name}` : '';
    els.footerClass.title = name ? `Selected class or quorum: ${name}` : '';
    els.footerClass.hidden = !name;
  }

  function renderClassBar() {
    renderFooterClass();
    if (!isRemote) return;

    els.classSelect.innerHTML = state.classes.map((item) =>
      `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`
    ).join('');
    if (state.activeClassId) els.classSelect.value = state.activeClassId;

    if (els.classBar) els.classBar.hidden = state.classes.length === 0;
    const busy = isBusy() || classInFlight;
    els.classSelect.disabled = state.classes.length === 0 || busy;
    els.deleteClassBtn.disabled = state.classes.length <= 1 || busy;
    els.renameClassBtn.disabled = state.classes.length === 0 || busy;
    els.newClassBtn.disabled = busy;
    if (els.scanOpenBtn) els.scanOpenBtn.disabled = state.classes.length === 0 || busy;
    if (els.memberCodesBtn) els.memberCodesBtn.disabled = state.classes.length === 0 || busy;
    const email = currentUser ? currentUser.email : '';
    els.accountEmail.textContent = email;
    els.accountEmail.title = email;
    if (els.accountMenuBtn) els.accountMenuBtn.title = email || 'Account';
    if (els.headerMenuEmail) els.headerMenuEmail.textContent = email;
  }

  function filteredStudents(record) {
    const query = (els.studentSearch ? els.studentSearch.value : '').trim().toLowerCase();
    const sort = els.studentSort ? els.studentSort.value : 'name';
    let list = classStudents().filter((student) => {
      if (!query) return true;
      return student.name.toLowerCase().includes(query);
    });

    const statusRank = { present: 0, late: 1, absent: 2, unmarked: 3 };
    list = list.slice().sort((a, b) => {
      if (sort === 'status') {
        const as = STATUSES.includes(record[a.id]) ? record[a.id] : 'unmarked';
        const bs = STATUSES.includes(record[b.id]) ? record[b.id] : 'unmarked';
        const rankDiff = statusRank[as] - statusRank[bs];
        if (rankDiff !== 0) return rankDiff;
        return a.name.localeCompare(b.name);
      }
      return a.name.localeCompare(b.name);
    });

    return list;
  }

  function renderStudentList(record) {
    const list = filteredStudents(record);
    if (!list.length && classStudents().length) {
      els.studentList.innerHTML = '<li class="empty-filter">No members match your search.</li>';
      return;
    }
    els.studentList.innerHTML = list.map((student) => {
      const status = STATUSES.includes(record[student.id]) ? record[student.id] : 'unmarked';
      const buttons = STATUSES.map((value) => {
        const active = status === value;
        return `<button type="button" class="status-btn${active ? ' is-active' : ''}" data-status="${value}" aria-pressed="${active}" title="Mark ${escapeHtml(student.name)} ${STATUS_LABELS[value].toLowerCase()}">${ICONS[value]}<span>${STATUS_LABELS[value]}</span></button>`;
      }).join('');

      const isSelected = selectionMode && selectedStudentIds.has(student.id);
      const photo = studentPhoto(student);
      return `<li class="student-row${isSelected ? ' is-selected' : ''}" data-id="${escapeHtml(student.id)}" data-status="${status}">
        <div class="student-top">
          <input type="checkbox" class="row-check" data-action="select" aria-label="Select ${escapeHtml(student.name)}"${isSelected ? ' checked' : ''}>
          <button type="button" class="avatar avatar-${avatarTone(student.name)}${photo ? ' has-photo' : ''}" data-action="profile" aria-label="View ${escapeHtml(student.name)} photo and info" title="View member photo and info">${avatarInnerHtml(student.name, photo)}</button>
          <div class="student-text">
            <p class="student-name">${escapeHtml(student.name)}</p>
            <p class="student-meta"><span class="meta-status">${STATUS_LABELS[status]}</span></p>
            ${student.note ? `<p class="student-note">${escapeHtml(student.note)}</p>` : ''}
          </div>
          <div class="row-actions">
            <button type="button" class="history-btn" data-action="history" aria-label="Attendance history for ${escapeHtml(student.name)}" title="Attendance history">${ICONS.history}</button>
            <button type="button" class="edit-btn" data-action="edit" aria-label="Edit ${escapeHtml(student.name)}" title="Edit member">${ICONS.edit}</button>
            <button type="button" class="remove-btn" data-action="remove" aria-label="Remove ${escapeHtml(student.name)}" title="Remove member">${ICONS.trash}</button>
          </div>
        </div>
        <div class="status-group" role="group" aria-label="Attendance for ${escapeHtml(student.name)}">${buttons}</div>
      </li>`;
    }).join('');
  }

  function updateRow(row, studentId) {
    const status = getRecord(selectedDate)[studentId] || 'unmarked';
    row.dataset.status = status;

    row.querySelectorAll('.status-btn').forEach((button) => {
      const active = button.dataset.status === status;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    const metaStatus = row.querySelector('.meta-status');
    if (metaStatus) metaStatus.textContent = STATUS_LABELS[status];
  }

  function renderSummary() {
    const counts = countForDate(selectedDate);
    const dates = getRecordDates();
    const busy = isBusy() || classInFlight;

    els.statTotal.textContent = counts.total;
    els.statPresent.textContent = counts.present;
    els.statLate.textContent = counts.late;
    els.statAbsent.textContent = counts.absent;
    els.statUnmarked.textContent = counts.unmarked;

    const percent = counts.total ? Math.round((counts.marked / counts.total) * 100) : 0;
    els.progressFill.style.width = `${percent}%`;
    els.progressLabel.textContent = `${counts.marked} of ${counts.total} marked`;

    els.markAllBtn.disabled = busy || counts.total === 0 || counts.present === counts.total;
    els.clearBtn.disabled = busy || counts.marked === 0;

    els.historyCount.textContent = dates.length;
    const canExport = dates.length > 0;
    els.exportTop.disabled = !canExport;
    els.exportHistory.disabled = !canExport;
    renderBulkBar();
  }

  function handleRouteChange(route) {
    if (!route) return;
    const path = route.path;

    if (path === '/login' || path === '/signup' || path === '/reset') {
      if (authScreen.hidden) {
        showAuth(path === '/signup' ? 'signup' : (path === '/reset' ? 'reset' : 'signin'));
      } else {
        applyAuthMode(path === '/signup' ? 'signup' : (path === '/reset' ? 'reset' : 'signin'));
      }
      return;
    }

    const teacherPaths = ['/attendance', '/history', '/members', '/classes', '/codes', '/admin', '/settings'];
    if (teacherPaths.indexOf(path) !== -1) {
      if (appPage.hidden) {
        if (session) {
          enterApp().then(function () {
            handleRouteChange(route);
          });
        } else {
          router.navigate('/login', { replace: true });
        }
        return;
      }
      showTeacherPage(path, route.query || {});
      return;
    }

    if (path === '/me' || path === '/me/history' || path === '/me/profile') {
      if (els.memberPortal.hidden) {
        if (memberSession) {
          enterMemberPortal().then(function () {
            handleRouteChange(route);
          });
        } else {
          router.navigate('/login', { replace: true });
        }
        return;
      }
      showMemberPage(path);
      return;
    }

    if (session) router.navigate('/admin', { replace: true });
    else if (memberSession) router.navigate('/me', { replace: true });
    else router.navigate('/login', { replace: true });
  }

  function showTeacherPage(path, query) {
    // A class page needs an open class. Send the teacher to Admin to pick one.
    if (['/attendance', '/history', '/members', '/codes'].indexOf(path) !== -1 && !activeClass()) {
      router.navigate('/admin', { replace: true });
      showToast('Pick a class in Admin first.');
      return;
    }
    const pageMap = {
      '/attendance': 'pageAttendance',
      '/history': 'pageHistory',
      '/members': 'pageMembers',
      '/classes': 'pageClasses',
      '/codes': 'pageCodes',
      '/settings': 'pageSettings',
      '/admin': 'pageAdmin'
    };
    ['pageAttendance', 'pageHistory', 'pageMembers', 'pageClasses', 'pageCodes', 'pageSettings', 'pageAdmin'].forEach(function (id) {
      if (els[id]) els[id].hidden = true;
    });
    const targetId = pageMap[path];
    if (targetId && els[targetId]) els[targetId].hidden = false;

    if (els.noClassNotice) {
      els.noClassNotice.hidden = path === '/admin' || (state.classes || []).length > 0;
    }
    if (els.teacherNav) {
      els.teacherNav.hidden = path === '/admin' || !(state.classes || []).length;
      els.teacherNav.querySelectorAll('[data-route]').forEach(function (link) {
        const active = link.getAttribute('href') === path;
        link.classList.toggle('is-active', active);
        link.setAttribute('aria-current', active ? 'page' : 'false');
      });
    }

    if (path === '/attendance') {
      if (query && query.date && isDateStr(query.date)) {
        selectedDate = query.date;
      }
      activeView = 'attendance';
      if (els.tabAttendance) els.tabAttendance.classList.add('is-active');
      if (els.tabHistory) els.tabHistory.classList.remove('is-active');
      if (els.attendanceView) els.attendanceView.hidden = false;
      if (els.historyView) els.historyView.hidden = true;
      if (els.dateNav) els.dateNav.hidden = false;
      renderAll();
    } else if (path === '/history') {
      activeView = 'history';
      if (els.tabAttendance) els.tabAttendance.classList.remove('is-active');
      if (els.tabHistory) els.tabHistory.classList.add('is-active');
      if (els.attendanceView) els.attendanceView.hidden = true;
      if (els.historyView) els.historyView.hidden = false;
      if (els.dateNav) els.dateNav.hidden = true;
      renderHistory();
    } else if (path === '/members') {
      renderMembersPage();
    } else if (path === '/classes') {
      renderClassesPage();
    } else if (path === '/codes') {
      renderCodesPage();
    } else if (path === '/admin') {
      renderAdminPage();
    } else if (path === '/settings') {
      renderSettingsPage();
    }

    try { document.title = 'Roll Call — ' + path.replace('/', '').replace('-', ' '); } catch (error) {}
    window.scrollTo(0, 0);
  }

  function showMemberPage(path) {
    ['pageMemberHome', 'pageMemberHistory', 'pageMemberProfile'].forEach(function (id) {
      if (els[id]) els[id].hidden = true;
    });
    if (path === '/me' && els.pageMemberHome) els.pageMemberHome.hidden = false;
    if (path === '/me/history' && els.pageMemberHistory) els.pageMemberHistory.hidden = false;
    if (path === '/me/profile' && els.pageMemberProfile) els.pageMemberProfile.hidden = false;

    if (els.memberNav) {
      els.memberNav.querySelectorAll('[data-route]').forEach(function (link) {
        const active = link.getAttribute('href') === path;
        link.classList.toggle('is-active', active);
      });
    }

    if (path === '/me/profile') renderMemberProfilePage();
    window.scrollTo(0, 0);
  }

  function renderMembersPage() {
    if (!els.membersPageList) return;
    const students = classStudents().slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (els.membersPageSub) {
      els.membersPageSub.textContent = students.length + ' member' + (students.length === 1 ? '' : 's') + ' in ' + (activeClass() ? activeClass().name : 'this class or quorum') + '.';
    }
    if (!students.length) {
      els.membersPageList.innerHTML = '<p class="page-empty">No members yet. Add them from the attendance page.</p>';
      return;
    }
    els.membersPageList.innerHTML = students.map(function (student) {
      return '<div class="page-list-row">' +
        '<div class="page-list-main"><strong>' + escapeHtml(student.name) + '</strong>' +
        (student.note ? '<span class="page-list-note">' + escapeHtml(student.note) + '</span>' : '') +
        (student.member_id ? '<span class="page-list-badge">Has code</span>' : '') +
        '</div>' +
        '<div class="page-list-actions">' +
        '<button class="btn btn-soft btn-sm" type="button" data-member-edit="' + escapeHtml(student.id) + '">Edit</button>' +
        (student.member_id ? '<button class="btn btn-ghost btn-sm" type="button" data-member-reset="' + escapeHtml(student.member_id) + '" data-member-name="' + escapeHtml(student.name) + '">Reset password</button>' : '') +
        '<button class="btn btn-ghost btn-sm" type="button" data-member-remove="' + escapeHtml(student.id) + '">Remove</button>' +
        '</div></div>';
    }).join('');
  }

  function renderClassesPage() {
    if (!els.classesPageList) return;
    const classes = state.classes || [];
    if (els.classesPageSub) {
      els.classesPageSub.textContent = classes.length + ' class' + (classes.length === 1 ? '' : 'es') + ' or quorum.';
    }
    if (!classes.length) {
      els.classesPageList.innerHTML = '<p class="page-empty">No classes or quorums yet.</p>';
      return;
    }
    els.classesPageList.innerHTML = classes.map(function (item) {
      const count = (state.students || []).filter(function (s) { return s.class_id === item.id; }).length;
      const open = item.id === state.activeClassId;
      return '<div class="page-list-row' + (open ? ' is-open' : '') + '">' +
        '<div class="page-list-main"><strong>' + escapeHtml(item.name) + '</strong>' +
        '<span class="page-list-note">' + count + ' member' + (count === 1 ? '' : 's') + (open ? ' · open now' : '') + '</span></div>' +
        '<div class="page-list-actions">' +
        (open ? '' : '<button class="btn btn-soft btn-sm" type="button" data-class-open="' + escapeHtml(item.id) + '">Open</button>') +
        '</div></div>';
    }).join('');
  }

