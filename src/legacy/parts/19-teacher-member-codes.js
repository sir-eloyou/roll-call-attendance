  /* ---------- Teacher member codes ---------- */

  function memberCodeForStudent(student) {
    if (!student || !student.member_id) return '';
    const member = state.members.find((item) => item.id === student.member_id);
    return member ? member.access_code : '';
  }

  function renderCodesList(target) {
    const container = target || els.codesList;
    if (!container) return;
    const cls = activeClass();
    const subText = cls
      ? `Give each member their code for ${cls.name}. They use it to open their attendance record and QR ID card.`
      : 'Give each member their code. They use it to open their attendance record and QR ID card.';
    if (els.codesDialogSub) els.codesDialogSub.textContent = subText;
    if (els.codesPageSub) els.codesPageSub.textContent = subText;
    if (!isRemote) {
      container.innerHTML = '<p class="codes-empty">Member codes need the online database connection.</p>';
      if (els.codesCopyAllBtn) els.codesCopyAllBtn.disabled = true;
      if (els.codesPageCopyAllBtn) els.codesPageCopyAllBtn.disabled = true;
      return;
    }
    const students = classStudents().slice().sort((a, b) => a.name.localeCompare(b.name));
    if (!students.length) {
      container.innerHTML = '<p class="codes-empty">Add members to this class or quorum first. Their codes will show here.</p>';
      if (els.codesCopyAllBtn) els.codesCopyAllBtn.disabled = true;
      if (els.codesPageCopyAllBtn) els.codesPageCopyAllBtn.disabled = true;
      return;
    }
    container.innerHTML = students.map((student) => {
      const code = memberCodeForStudent(student);
      return `<div class="code-row">
        <div class="code-member">
          <strong>${escapeHtml(student.name)}</strong>
        </div>
        <div class="code-value">
          ${code
            ? `<code>${escapeHtml(formatMemberCode(code))}</code><button class="btn btn-soft btn-copy-code" type="button" data-copy-code="${escapeHtml(code)}" data-copy-name="${escapeHtml(student.name)}" aria-label="Copy code for ${escapeHtml(student.name)}" title="Copy code">${ICONS.copy}</button>`
            : '<span class="code-pending">Code not loaded yet. Close and reopen.</span>'}
          ${student.member_id
            ? `<button class="btn btn-ghost btn-reset-password" type="button" data-reset-password="${escapeHtml(student.member_id)}" data-reset-name="${escapeHtml(student.name)}">Reset password</button>`
            : ''}
        </div>
      </div>`;
    }).join('');
    if (els.codesCopyAllBtn) els.codesCopyAllBtn.disabled = !students.some((student) => memberCodeForStudent(student));
    if (els.codesPageCopyAllBtn) els.codesPageCopyAllBtn.disabled = !students.some((student) => memberCodeForStudent(student));
  }

  function requestResetMemberPassword(memberId, memberName) {
    if (!memberId) return;
    if (!isRemote) {
      showToast('Password reset needs the online database connection.');
      return;
    }
    openConfirm({
      title: 'Reset member password?',
      message: `${memberName} will create a new password the next time they sign in with their access code. Their old password will stop working.`,
      confirmLabel: 'Reset password',
      icon: 'key',
      onConfirm: () => resetMemberPassword(memberId, memberName)
    });
  }

  async function resetMemberPassword(memberId, memberName) {
    try {
      const data = await rpcRequest('teacher_reset_member_password', { p_member_id: memberId }, { auth: 'teacher' });
      if (data && data.error) {
        showToast(data.error);
        return;
      }
      showToast(`Password reset for ${memberName}. They will create a new one at sign in.`);
    } catch (error) {
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      showToast('Could not reset the password. Check your connection and try again.');
    }
  }

  async function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return;
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (!ok) throw new Error('copy failed');
  }

  async function openCodesDialog() {
    if (!activeClass()) {
      showToast('Create a class or quorum first.');
      return;
    }
    hideToast();
    renderCodesList();
    if (typeof els.codesDialog.showModal === 'function') {
      els.codesDialog.showModal();
      document.body.classList.add('modal-open');
    }
    if (isRemote) {
      try {
        const rows = await apiRequest('members?select=id,name,access_code&order=created_at.asc');
        if (Array.isArray(rows)) {
          state.members = rows.map((row) => ({
            id: row.id,
            name: row.name || '',
            access_code: row.access_code || ''
          }));
          cacheState();
        }
      } catch (error) {
        if (error && error.isAuth) {
          handleAuthLost();
          return;
        }
      }
      renderCodesList();
    }
  }

  async function copyAllMemberCodes() {
    const students = classStudents().slice().sort((a, b) => a.name.localeCompare(b.name));
    const lines = students
      .map((student) => {
        const code = memberCodeForStudent(student);
        return code ? `${student.name}: ${formatMemberCode(code)}` : '';
      })
      .filter(Boolean);
    if (!lines.length) {
      showToast('No member codes to copy yet.');
      return;
    }
    try {
      await copyText(lines.join('\n'));
      showToast(`${lines.length} ${lines.length === 1 ? 'code' : 'codes'} copied.`);
    } catch (error) {
      showToast('Could not copy the codes. Copy them one by one.');
    }
  }

