  /* ---------- Member access, member portal, and QR ID card ---------- */

  function readStoredMemberSession() {
    try {
      const raw = localStorage.getItem(MEMBER_SESSION_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data.token !== 'string' || !data.token) return null;
      return { token: data.token, expiresAt: data.expiresAt || '' };
    } catch (error) {
      return null;
    }
  }

  function stopMemberPortalTimers() {
    if (memberPollTimer) {
      clearInterval(memberPollTimer);
      memberPollTimer = null;
    }
  }

  function memberSignOut(message) {
    stopMemberPortalTimers();
    try {
      localStorage.removeItem(MEMBER_SESSION_KEY);
    } catch (error) {
      // Nothing else to clear.
    }
    memberSession = null;
    memberProfileData = null;
    memberQrRenderedId = '';
    memberScanSeeded = false;
    memberScanPollBusy = false;
    memberScanSeen.clear();
    memberSelectedClassId = '';
    memberEditPhotoData = '';
    memberEditPhotoTouched = false;
    memberProfileBusy = false;
    memberPasswordBusy = false;
    closeDialogIfOpen(els.memberEditDialog);
    closeDialogIfOpen(els.memberPasswordDialog);
    if (els.memberMenu) els.memberMenu.hidden = true;
    if (els.memberMenuBtn) els.memberMenuBtn.setAttribute('aria-expanded', 'false');
    if (els.memberEditMenu) els.memberEditMenu.hidden = true;
    if (els.memberEditMenuBtn) els.memberEditMenuBtn.setAttribute('aria-expanded', 'false');
    closeDialogIfOpen(els.memberScanDialog);
    closeDialogIfOpen(els.photoDialog);
    closeDialogIfOpen(els.cardZoomDialog);
    if (els.cardZoomStage) els.cardZoomStage.innerHTML = '';
    if (els.memberQrCanvas) {
      const ctx = els.memberQrCanvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, els.memberQrCanvas.width, els.memberQrCanvas.height);
    }
    if (els.memberQrError) {
      els.memberQrError.hidden = true;
      els.memberQrError.textContent = '';
    }
    if (els.memberPortal) els.memberPortal.hidden = true;
    showAuth('signin', message || 'You signed out.');
  }

  async function loginMember(rawCode, password) {
    const code = String(rawCode || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (code.length !== 8) throw new Error('Enter your 8-character member access code.');
    const data = await rpcRequest('member_login', { p_code: code, p_password: password || '' });
    if (data && !data.session_token && data.code === 'password_required') return 'password_required';
    if (data && !data.session_token && data.needs_password) {
      if (data.error) throw new Error(data.error);
      return 'needs_password';
    }
    if (!data || data.error || !data.session_token) {
      throw new Error((data && data.error) || 'Could not open your member record. Try again.');
    }
    memberSession = { token: data.session_token, expiresAt: data.expires_at || '' };
    try {
      localStorage.setItem(MEMBER_SESSION_KEY, JSON.stringify(memberSession));
    } catch (error) {
      // The session stays in memory.
    }
    await enterMemberPortal();
    return 'ok';
  }

  async function loadMemberProfile(silent = false) {
    if (!memberSession) return false;
    try {
      const data = await rpcRequest('member_profile', { p_token: memberSession.token });
      if (!data || data.error) {
        const message = (data && data.error) || 'Could not open your member record.';
        if (!silent || /expired|missing|sign in|not found/i.test(message)) memberSignOut(message);
        return false;
      }
      memberProfileData = data;
      renderMemberPortal();
      return true;
    } catch (error) {
      if (!silent) showToast((error && error.message) || 'Could not load your record. Check your connection.');
      return false;
    }
  }

  function memberScanKey(item) {
    return `${String(item.date || '').slice(0, 10)}|${item.class_id || ''}|${item.status}`;
  }

  function scanItems(list) {
    return (Array.isArray(list) ? list : []).filter(
      (item) => item && item.date && (item.status === 'present' || item.status === 'late' || item.status === 'absent')
    );
  }

  function scanStamp(item) {
    return item && item.scanned_at ? String(item.scanned_at) : '';
  }

  function seedMemberScanSeen() {
    const items = scanItems(memberProfileData && memberProfileData.attendance);
    items.forEach((item) => memberScanSeen.set(memberScanKey(item), scanStamp(item)));
    memberScanSeeded = true;
  }

  async function pollMemberScan() {
    if (memberScanPollBusy || !memberSession) return;
    if (!els.memberPortal || els.memberPortal.hidden) return;
    memberScanPollBusy = true;
    try {
      const data = await rpcRequest('member_today_attendance', {
        p_token: memberSession.token,
        p_date: getTodayStr()
      });
      if (!data || data.error) {
        if (data && data.error && /expired|missing|sign in|not found/i.test(data.error)) memberSignOut(data.error);
        return;
      }
      const items = scanItems(data.items);
      if (!items.length) return;
      let fresh = null;
      let rescan = null;
      items.forEach((item) => {
        const key = memberScanKey(item);
        const stamp = scanStamp(item);
        if (!memberScanSeen.has(key)) {
          if (!fresh) fresh = item;
        } else {
          const previous = memberScanSeen.get(key);
          if (previous !== null && stamp && previous !== stamp && !rescan) rescan = item;
        }
        memberScanSeen.set(key, stamp);
      });
      if (!memberScanSeeded) {
        memberScanSeeded = true;
        return;
      }
      if (fresh) {
        showMemberScanConfirmation(fresh);
        loadMemberProfile(true);
      } else if (rescan) {
        showMemberScanConfirmation(rescan, true);
      }
    } catch (error) {
      // Keep polling. The next try may succeed.
    } finally {
      memberScanPollBusy = false;
    }
  }

  function showMemberScanConfirmation(item, already) {
    if (!els.memberScanDialog) return;
    const status = (item.status === 'late' || item.status === 'absent') ? item.status : 'present';
    const itemDate = String(item.date || '').slice(0, 10);
    const isToday = !itemDate || itemDate === getTodayStr();
    const when = isToday ? 'today' : `on ${memberDateFmt.format(parseDateStr(itemDate))}`;
    const className = item.class_name
      ? ` for ${item.class_name} ${when}`
      : (isToday ? " for today's meeting" : ` for the meeting ${when}`);
    if (already) {
      if (els.memberScanTitle) els.memberScanTitle.textContent = `Already marked ${status}`;
      if (els.memberScanText) {
        els.memberScanText.textContent = `Your teacher scanned your QR code again. You were already marked ${status}${className}.`;
      }
      els.memberScanDialog.dataset.state = 'already';
    } else {
      if (els.memberScanTitle) els.memberScanTitle.textContent = `You are marked ${status}`;
      if (els.memberScanText) {
        els.memberScanText.textContent = `Your teacher scanned your QR code. You are now marked ${status}${className}.`;
      }
      els.memberScanDialog.dataset.state = status;
    }
    if (typeof els.memberScanDialog.showModal === 'function' && !els.memberScanDialog.open) {
      els.memberScanDialog.showModal();
      document.body.classList.add('modal-open');
    }
  }

  function renderMemberPortal() {
    if (!els.memberPortal || !memberProfileData) return;
    const member = memberProfileData.member || {};
    const name = member.name || 'Member';
    const username = member.username || '';
    const address = member.address || '';
    const photo = isSafePhoto(member.photo) ? member.photo : '';
    if (els.memberPortalName) els.memberPortalName.textContent = name;
    if (els.memberGreeting) els.memberGreeting.textContent = `Welcome, ${name}`;

    if (els.memberProfileName) els.memberProfileName.textContent = name;
    if (els.memberProfileUsername) {
      if (username) {
        els.memberProfileUsername.textContent = `@${username}`;
        els.memberProfileUsername.hidden = false;
      } else {
        els.memberProfileUsername.textContent = '';
        els.memberProfileUsername.hidden = true;
      }
    }
    if (els.memberProfileAddress) {
      if (address) {
        els.memberProfileAddress.textContent = address;
        els.memberProfileAddress.hidden = false;
      } else {
        els.memberProfileAddress.textContent = '';
        els.memberProfileAddress.hidden = true;
      }
    }
    if (els.memberProfilePhoto && els.memberProfileInitials) {
      if (photo) {
        els.memberProfilePhoto.src = photo;
        els.memberProfilePhoto.hidden = false;
        els.memberProfileInitials.hidden = true;
      } else {
        els.memberProfilePhoto.removeAttribute('src');
        els.memberProfilePhoto.hidden = true;
        els.memberProfileInitials.hidden = false;
        els.memberProfileInitials.textContent = getInitials(name);
      }
    }
    if (els.memberProfilePhotoBtn) {
      els.memberProfilePhotoBtn.disabled = !photo;
      els.memberProfilePhotoBtn.title = photo ? 'View my photo larger' : 'No photo yet. Use Edit profile to add one.';
    }

    const summary = memberProfileData.summary || {};
    if (els.memberStatPresent) els.memberStatPresent.textContent = String(Number(summary.present) || 0);
    if (els.memberStatLate) els.memberStatLate.textContent = String(Number(summary.late) || 0);
    if (els.memberStatAbsent) els.memberStatAbsent.textContent = String(Number(summary.absent) || 0);
    if (els.memberStatTotal) els.memberStatTotal.textContent = String(Number(summary.total) || 0);

    const memberId = member.id || '';
    if (els.memberIdCode) {
      const shortId = memberId ? memberId.replace(/-/g, '').slice(-10).toUpperCase() : '—';
      els.memberIdCode.textContent = `ID: ${shortId}`;
    }
    renderStaticMemberQr(memberId);

    const classes = Array.isArray(memberProfileData.classes) ? memberProfileData.classes : [];
    if (els.memberClassSelect) {
      if (!classes.length) {
        memberSelectedClassId = '';
        els.memberClassSelect.innerHTML = '<option value="">No class or quorum yet</option>';
        els.memberClassSelect.disabled = true;
      } else {
        if (!classes.some((item) => item.id === memberSelectedClassId)) {
          memberSelectedClassId = classes[0].id;
        }
        els.memberClassSelect.disabled = false;
        els.memberClassSelect.innerHTML = classes.map((item) =>
          `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name || 'Class or quorum')}</option>`
        ).join('');
        els.memberClassSelect.value = memberSelectedClassId;
      }
    }
    renderMemberAttendance(classes);
  }

  let memberAttendanceLastClass = '';

  function shiftMemberCalendar(delta) {
    if (!memberCalendarMonth) return;
    const [y, m] = memberCalendarMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    memberCalendarMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    renderMemberAttendance();
  }

  function renderMemberAttendance(classesArg) {
    if (!els.memberAttendanceList || !memberProfileData) return;
    const classes = Array.isArray(classesArg)
      ? classesArg
      : (Array.isArray(memberProfileData.classes) ? memberProfileData.classes : []);
    const attendance = Array.isArray(memberProfileData.attendance) ? memberProfileData.attendance : [];
    if (!classes.length) {
      els.memberAttendanceList.innerHTML = '<p class="member-empty">You are not in a class or quorum yet. Ask your teacher or leader for help.</p>';
      return;
    }
    const selected = memberSelectedClassId || (classes[0] && classes[0].id) || '';
    if (selected !== memberAttendanceLastClass) {
      memberAttendanceLastClass = selected;
      memberCalendarMonth = '';
    }
    const visible = selected ? attendance.filter((item) => item.class_id === selected) : [];
    const statusByDate = new Map();
    visible.forEach((item) => {
      const status = STATUSES.includes(item.status) ? item.status : 'unmarked';
      if (isDateStr(item.date)) statusByDate.set(item.date, status);
    });

    const monthKeys = Array.from(new Set(Array.from(statusByDate.keys()).map((d) => d.slice(0, 7)))).sort();
    if (!memberCalendarMonth) {
      memberCalendarMonth = monthKeys.length ? monthKeys[monthKeys.length - 1] : getTodayStr().slice(0, 7);
    }
    const [year, month] = memberCalendarMonth.split('-').map(Number);
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const weekdayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const weeks = calendarize(new Date(year, month - 1, 1));
    const todayStr = getTodayStr();
    const counts = { present: 0, late: 0, absent: 0 };
    statusByDate.forEach((status, date) => {
      if (date.startsWith(memberCalendarMonth) && counts[status] !== undefined) counts[status] += 1;
    });
    const summaryParts = [];
    if (counts.present) summaryParts.push(`${counts.present} present`);
    if (counts.late) summaryParts.push(`${counts.late} late`);
    if (counts.absent) summaryParts.push(`${counts.absent} absent`);
    const summary = summaryParts.length ? summaryParts.join(' · ') : 'No records this month';

    let cells = '';
    weeks.forEach((week) => {
      week.forEach((day) => {
        if (!day) {
          cells += '<div class="mc-day mc-out" aria-hidden="true"></div>';
          return;
        }
        const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const status = statusByDate.get(dateStr);
        const label = `${monthNames[month - 1]} ${day}${status ? `, ${STATUS_LABELS[status] || status}` : ''}${dateStr === todayStr ? ', today' : ''}`;
        const classes = ['mc-day'];
        if (status) classes.push(`is-${status}`);
        if (dateStr === todayStr) classes.push('is-today');
        if (!status && dateStr > todayStr) classes.push('is-future');
        cells += `<div class="${classes.join(' ')}" role="img" aria-label="${escapeHtml(label)}"><span class="mc-num">${day}</span>${status ? '<span class="mc-dot"></span>' : ''}</div>`;
      });
    });

    const jumpMonths = Array.from(new Set(monthKeys.concat(todayStr.slice(0, 7)))).sort().reverse();
    const jumpOptions = jumpMonths.map((key) => {
      const [y, m] = key.split('-').map(Number);
      const label = `${monthNames[m - 1]} ${y}`;
      const sel = key === memberCalendarMonth ? ' selected' : '';
      return `<option value="${key}"${sel}>${escapeHtml(label)}</option>`;
    }).join('');

    els.memberAttendanceList.innerHTML = `<div class="member-calendar">
      <div class="mc-header">
        <button type="button" class="mc-nav" id="memberCalPrev" aria-label="Previous month">&#8249;</button>
        <div class="mc-heading">
          <div class="mc-title">${escapeHtml(monthNames[month - 1])} ${year}</div>
          <div class="mc-summary">${escapeHtml(summary)}</div>
        </div>
        <button type="button" class="mc-nav" id="memberCalNext" aria-label="Next month">&#8250;</button>
      </div>
      <div class="mc-grid">
        ${weekdayLabels.map((w) => `<div class="mc-weekday">${w}</div>`).join('')}
        ${cells}
      </div>
      ${statusByDate.size ? '' : '<p class="mc-note">No attendance recorded yet. It will show here after your teacher or leader records your pass.</p>'}
      <div class="mc-footer">
        <div class="mc-legend">
          <span class="mc-legend-item"><span class="mc-swatch is-present"></span>Present</span>
          <span class="mc-legend-item"><span class="mc-swatch is-late"></span>Late</span>
          <span class="mc-legend-item"><span class="mc-swatch is-absent"></span>Absent</span>
        </div>
        <div class="mc-actions">
          <select class="mc-jump" id="memberCalJump" aria-label="Jump to month">${jumpOptions}</select>
          <button type="button" class="mc-today" id="memberCalToday">Today</button>
        </div>
      </div>
    </div>`;

    const prevBtn = document.getElementById('memberCalPrev');
    const nextBtn = document.getElementById('memberCalNext');
    if (prevBtn) prevBtn.addEventListener('click', () => shiftMemberCalendar(-1));
    if (nextBtn) nextBtn.addEventListener('click', () => shiftMemberCalendar(1));
    const jumpSelect = document.getElementById('memberCalJump');
    if (jumpSelect) jumpSelect.addEventListener('change', (event) => {
      if (event.target && event.target.value) {
        memberCalendarMonth = event.target.value;
        renderMemberAttendance();
      }
    });
    const todayBtn = document.getElementById('memberCalToday');
    if (todayBtn) todayBtn.addEventListener('click', () => {
      memberCalendarMonth = getTodayStr().slice(0, 7);
      renderMemberAttendance();
    });
  }

