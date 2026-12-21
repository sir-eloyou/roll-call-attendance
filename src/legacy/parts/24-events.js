  /* ---------- Events ---------- */

  function bindEvents() {
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.addEventListener('click', toggleTheme);
    });
    applyTheme(currentTheme(), false);

    els.authForm.addEventListener('submit', submitAuth);
    els.authToggle.addEventListener('click', () => {
      setAuthError('');
      setAuthMessage('');
      const nextMode = authMode === 'signin' ? 'signup' : 'signin';
      applyAuthMode(nextMode);
      els.authPassword.value = '';
      if (els.authMemberCode) els.authMemberCode.value = '';
      if (nextMode === 'member' && els.authMemberCode) els.authMemberCode.focus();
      else els.authEmail.focus();
    });
    if (els.authMemberBtn) {
      els.authMemberBtn.addEventListener('click', () => {
        setAuthError('');
        setAuthMessage('');
        memberNeedsPassword = false;
        memberAwaitingPassword = false;
        els.authForm.reset();
        applyAuthMode('member');
        if (els.authMemberCode) els.authMemberCode.focus();
      });
    }
    if (els.authMemberCode) {
      els.authMemberCode.addEventListener('input', () => {
        setAuthError('');
        if (els.authMemberField) els.authMemberField.classList.remove('has-error');
        if (memberNeedsPassword || memberAwaitingPassword) {
          memberNeedsPassword = false;
          memberAwaitingPassword = false;
          els.authPassword.value = '';
          els.authConfirm.value = '';
          applyAuthMode('member');
          if (els.authMemberCode) els.authMemberCode.focus();
        }
      });
    }
    els.authEmail.addEventListener('input', () => setAuthError(''));
    els.authPassword.addEventListener('input', () => setAuthError(''));
    els.authConfirm.addEventListener('input', () => setAuthError(''));
    els.authForgot.addEventListener('click', requestPasswordReset);
    els.authPasswordToggle.addEventListener('click', () => {
      setPasswordVisible(els.authPassword.type === 'password');
      els.authPassword.focus();
    });
    els.oauthGoogle.addEventListener('click', () => startOAuth('google'));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && oauthBusy) resetOAuthBusy();
      if (!document.hidden) refreshMemberPortalIfVisible();
    });
    window.addEventListener('pageshow', () => {
      if (oauthBusy) resetOAuthBusy();
      refreshMemberPortalIfVisible();
    });
    window.addEventListener('focus', () => refreshMemberPortalIfVisible());
    if (els.signOutBtn) els.signOutBtn.addEventListener('click', signOut);
    function toggleHeaderMenu() {
      if (!els.headerMenu) return;
      const willOpen = els.headerMenu.hidden;
      els.headerMenu.hidden = !willOpen;
      // In the phone header menu, Rename and Delete are always shown.
      if (willOpen && mobileClassQuery.matches && els.classMenu) els.classMenu.hidden = false;
      if (els.headerMenuBtn) els.headerMenuBtn.setAttribute('aria-expanded', String(willOpen));
    }
    function closeHeaderMenu() {
      if (els.headerMenu) els.headerMenu.hidden = true;
      if (els.headerMenuBtn) els.headerMenuBtn.setAttribute('aria-expanded', 'false');
    }
    function closeClassMenu() {
      // In the phone header menu, Rename and Delete are always shown.
      if (mobileClassQuery.matches) return;
      if (els.classMenu) els.classMenu.hidden = true;
      if (els.classBarToggle) els.classBarToggle.setAttribute('aria-expanded', 'false');
    }
    function closeMemberEditMenu() {
      if (els.memberEditMenu) els.memberEditMenu.hidden = true;
      if (els.memberEditMenuBtn) els.memberEditMenuBtn.setAttribute('aria-expanded', 'false');
    }
    function closeMemberMenu() {
      if (els.memberMenu) els.memberMenu.hidden = true;
      if (els.memberMenuBtn) els.memberMenuBtn.setAttribute('aria-expanded', 'false');
    }
    if (els.headerMenuBtn) els.headerMenuBtn.addEventListener('click', toggleHeaderMenu);
    if (els.accountMenuBtn) els.accountMenuBtn.addEventListener('click', toggleHeaderMenu);
    if (els.headerMenuSignOut) els.headerMenuSignOut.addEventListener('click', signOut);
    const headerAccountEl = els.accountMenuBtn ? els.accountMenuBtn.closest('.header-account') : null;
    const headerStripEl = headerAccountEl ? headerAccountEl.closest('.top-strip') : null;
    const mobileClassQuery = window.matchMedia('(max-width: 720px)');
    function placeClassBar() {
      if (!els.classBar) return;
      if (mobileClassQuery.matches) {
        if (els.headerMenuClass && els.classBar.parentElement !== els.headerMenuClass) {
          els.headerMenuClass.appendChild(els.classBar);
        }
        // In the teacher menu, Rename and Delete show as normal menu items.
        if (els.classMenu) els.classMenu.hidden = false;
        return;
      }
      if (els.classMenu) els.classMenu.hidden = true;
      if (headerStripEl && headerAccountEl && els.classBar.parentElement !== headerStripEl) {
        headerStripEl.insertBefore(els.classBar, headerAccountEl);
      }
    }
    placeClassBar();
    if (typeof mobileClassQuery.addEventListener === 'function') {
      mobileClassQuery.addEventListener('change', placeClassBar);
    }
    document.addEventListener('click', (event) => {
      if (!els.headerMenu || els.headerMenu.hidden) return;
      const target = event.target;
      if (els.headerMenu.contains(target)) return;
      if (els.headerMenuBtn && els.headerMenuBtn.contains(target)) return;
      if (els.accountMenuBtn && els.accountMenuBtn.contains(target)) return;
      closeHeaderMenu();
    });
    if (els.memberSignOutBtn) els.memberSignOutBtn.addEventListener('click', () => memberSignOut('You signed out.'));
    if (els.memberMenuBtn && els.memberMenu) {
      els.memberMenuBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        const willOpen = els.memberMenu.hidden;
        els.memberMenu.hidden = !willOpen;
        els.memberMenuBtn.setAttribute('aria-expanded', String(willOpen));
      });
      document.addEventListener('click', (event) => {
        if (!els.memberMenu || els.memberMenu.hidden) return;
        const target = event.target;
        if (els.memberMenu.contains(target)) return;
        if (els.memberMenuBtn.contains(target)) return;
        closeMemberMenu();
      });
    }
    if (els.memberClassSelect) {
      els.memberClassSelect.addEventListener('change', () => {
        memberSelectedClassId = els.memberClassSelect.value;
        renderMemberAttendance();
      });
    }
    if (els.memberScanCloseBtn) els.memberScanCloseBtn.addEventListener('click', () => {
      if (els.memberScanDialog) els.memberScanDialog.close();
    });
    if (els.memberScanDialog) els.memberScanDialog.addEventListener('close', syncModalOpenClass);

    if (els.memberEditMenuBtn && els.memberEditMenu) {
      els.memberEditMenuBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        const willOpen = els.memberEditMenu.hidden;
        els.memberEditMenu.hidden = !willOpen;
        els.memberEditMenuBtn.setAttribute('aria-expanded', String(willOpen));
      });
      document.addEventListener('click', (event) => {
        if (!els.memberEditMenu || els.memberEditMenu.hidden) return;
        const target = event.target;
        if (els.memberEditMenu.contains(target)) return;
        if (els.memberEditMenuBtn.contains(target)) return;
        closeMemberEditMenu();
      });
    }
    if (els.memberEditBtn) els.memberEditBtn.addEventListener('click', () => {
      closeMemberEditMenu();
      openMemberEditDialog();
    });
    if (els.memberPasswordBtn) els.memberPasswordBtn.addEventListener('click', () => {
      closeMemberEditMenu();
      openMemberPasswordDialog();
    });
    if (els.memberCardPdfBtn) els.memberCardPdfBtn.addEventListener('click', () => {
      closeMemberEditMenu();
      downloadMemberCard();
    });
    if (els.cardZoomDownload) els.cardZoomDownload.addEventListener('click', () => {
      closeCardZoom();
      downloadMemberCard();
    });
    if (els.memberPasswordForm) els.memberPasswordForm.addEventListener('submit', saveMemberPassword);
    if (els.memberPasswordCancel) els.memberPasswordCancel.addEventListener('click', closeMemberPasswordDialog);
    [els.memberCurrentPassword, els.memberNewPassword, els.memberConfirmPassword].forEach((input) => {
      if (input) input.addEventListener('input', clearMemberPasswordError);
    });
    if (els.memberPasswordDialog) {
      els.memberPasswordDialog.addEventListener('close', () => {
        if (els.memberPasswordForm) els.memberPasswordForm.reset();
        clearMemberPasswordError();
        memberPasswordBusy = false;
        if (els.memberPasswordSubmit) {
          els.memberPasswordSubmit.disabled = false;
          els.memberPasswordSubmit.textContent = 'Save new password';
        }
        syncModalOpenClass();
      });
    }
    if (els.memberProfilePhotoBtn) {
      els.memberProfilePhotoBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        const member = (memberProfileData && memberProfileData.member) || {};
        if (isSafePhoto(member.photo)) openPhotoDialog(member.photo, member.name || 'Member');
      });
    }
    if (els.memberEditPhotoBtn) {
      els.memberEditPhotoBtn.addEventListener('click', () => {
        if (isSafePhoto(memberEditPhotoData)) openPhotoDialog(memberEditPhotoData, 'Photo preview');
      });
    }
    if (els.memberEditForm) els.memberEditForm.addEventListener('submit', saveMemberEdit);
    if (els.memberEditCancel) els.memberEditCancel.addEventListener('click', closeMemberEditDialog);
    if (els.memberPhotoInput) els.memberPhotoInput.addEventListener('change', handleMemberPhotoPick);
    if (els.memberPhotoRemoveBtn) {
      els.memberPhotoRemoveBtn.addEventListener('click', () => {
        memberEditPhotoData = '';
        memberEditPhotoTouched = true;
        if (els.memberPhotoInput) els.memberPhotoInput.value = '';
        clearMemberEditError();
        renderMemberEditPhoto();
      });
    }
    if (els.memberEditName) {
      els.memberEditName.addEventListener('input', () => {
        clearMemberEditError();
        renderMemberEditPhoto();
      });
    }
    [els.memberEditUsername, els.memberEditAddress].forEach((input) => {
      if (input) input.addEventListener('input', clearMemberEditError);
    });
    if (els.memberEditDialog) {
      els.memberEditDialog.addEventListener('close', () => {
        memberEditPhotoData = '';
        memberEditPhotoTouched = false;
        clearMemberEditError();
        if (els.memberEditSubmit) els.memberEditSubmit.disabled = false;
        syncModalOpenClass();
      });
    }
    if (els.memberInfoView) {
      els.memberInfoView.addEventListener('click', (event) => {
        const button = event.target.closest('[data-action="open-photo"]');
        if (!button) return;
        const img = button.querySelector('img');
        if (img) openPhotoDialog(img.src, button.dataset.photoName || '');
      });
    }
    if (els.photoDialogClose) els.photoDialogClose.addEventListener('click', () => closeDialogIfOpen(els.photoDialog));
    const memberIdCard = document.getElementById('memberIdCard');
    if (memberIdCard) {
      memberIdCard.addEventListener('click', openCardZoom);
      memberIdCard.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openCardZoom();
        }
      });
    }
    if (els.cardZoomClose) els.cardZoomClose.addEventListener('click', closeCardZoom);
    if (els.cardZoomDialog) els.cardZoomDialog.addEventListener('close', () => document.body.classList.remove('modal-open'));
    if (els.photoDialog) {
      els.photoDialog.addEventListener('click', (event) => {
        if (event.target === els.photoDialog) closeDialogIfOpen(els.photoDialog);
      });
      els.photoDialog.addEventListener('close', () => {
        if (els.photoDialogImg) els.photoDialogImg.removeAttribute('src');
        syncModalOpenClass();
      });
    }

    els.editForm.addEventListener('submit', saveStudentEdit);
    els.editCancel.addEventListener('click', () => els.editDialog.close());
    els.editName.addEventListener('input', clearEditError);
    els.editDialog.addEventListener('close', () => {
      editingStudentId = null;
      editInFlight = false;
      els.editSubmit.disabled = false;
      document.body.classList.remove('modal-open');
      clearEditError();
    });

    if (els.classBarToggle && els.classMenu) {
      els.classBarToggle.addEventListener('click', (event) => {
        event.stopPropagation();
        const willOpen = els.classMenu.hidden;
        els.classMenu.hidden = !willOpen;
        els.classBarToggle.setAttribute('aria-expanded', String(willOpen));
      });
      document.addEventListener('click', (event) => {
        if (!els.classMenu || els.classMenu.hidden) return;
        const target = event.target;
        if (els.classMenu.contains(target)) return;
        if (els.classBarToggle.contains(target)) return;
        closeClassMenu();
      });
    }
    els.classSelect.addEventListener('change', () => switchClass(els.classSelect.value));
    els.newClassBtn.addEventListener('click', () => {
      closeHeaderMenu();
      openClassDialog();
    });
    if (els.headerMenuAdmin) {
      els.headerMenuAdmin.addEventListener('click', () => {
        closeHeaderMenu();
        window.location.assign('/admin');
      });
    }
    if (els.adminClassForm) els.adminClassForm.addEventListener('submit', createClassFromAdmin);
    if (els.adminTakeAttendanceBtn) {
      els.adminTakeAttendanceBtn.addEventListener('click', () => {
        const classes = state.classes || [];
        if (!classes.length) return;
        if (!activeClass()) switchClass(classes[0].id);
        router.navigate('/attendance');
      });
    }
    if (els.adminClassList) {
      els.adminClassList.addEventListener('click', (event) => {
        const openBtn = event.target.closest('[data-admin-class-open]');
        if (openBtn) {
          switchClass(openBtn.dataset.adminClassOpen);
          router.navigate('/attendance');
          return;
        }
        const renameBtn = event.target.closest('[data-admin-class-rename]');
        if (renameBtn) { openRenameDialog(renameBtn.dataset.adminClassRename); return; }
        const deleteBtn = event.target.closest('[data-admin-class-delete]');
        if (deleteBtn) { requestDeleteClass(deleteBtn.dataset.adminClassDelete); return; }
      });
    }
    if (els.adminMemberForm) {
      els.adminMemberForm.addEventListener('submit', (event) => createMemberAccount(event, {
        nameInput: els.adminMemberName,
        button: els.adminMemberBtn,
        error: els.adminMemberError
      }));
    }
    if (els.adminMemberList) {
      els.adminMemberList.addEventListener('click', (event) => {
        const deleteBtn = event.target.closest('[data-account-delete]');
        if (deleteBtn) requestDeleteMemberAccount(deleteBtn.dataset.accountDelete);
      });
    }
    els.renameClassBtn.addEventListener('click', () => {
      closeClassMenu();
      openRenameDialog();
    });
    els.deleteClassBtn.addEventListener('click', () => {
      closeClassMenu();
      requestDeleteClass();
    });
    els.classForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (classDialogMode === 'rename') submitRenameClass(els.classNameInput.value);
      else createClass(els.classNameInput.value);
    });
    els.classCancel.addEventListener('click', () => els.classDialog.close());
    els.classNameInput.addEventListener('input', clearClassError);
    els.classDialog.addEventListener('close', () => {
      document.body.classList.remove('modal-open');
      clearClassError();
    });
    if (els.classCopyBox) {
      [els.classStartEmpty, els.classStartCopy].forEach((input) => {
        if (!input) return;
        input.addEventListener('change', () => {
          const copy = Boolean(els.classStartCopy && els.classStartCopy.checked);
          if (els.classCopyFields) els.classCopyFields.hidden = !copy;
          if (copy) renderClassCopyList();
        });
      });
      if (els.classCopySource) els.classCopySource.addEventListener('change', renderClassCopyList);
      if (els.classCopyList) els.classCopyList.addEventListener('change', updateClassCopyHint);
      if (els.classCopySelectAll) {
        els.classCopySelectAll.addEventListener('click', () => {
          els.classCopyList.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = true; });
          updateClassCopyHint();
        });
      }
      if (els.classCopyClear) {
        els.classCopyClear.addEventListener('click', () => {
          els.classCopyList.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = false; });
          updateClassCopyHint();
        });
      }
    }

    if (els.membersPageList) {
      els.membersPageList.addEventListener('click', (event) => {
        const editBtn = event.target.closest('[data-member-edit]');
        if (editBtn) { openEditDialog(editBtn.dataset.memberEdit); return; }
        const resetBtn = event.target.closest('[data-member-reset]');
        if (resetBtn) { requestResetMemberPassword(resetBtn.dataset.memberReset, resetBtn.dataset.memberName || 'This member'); return; }
        const removeBtn = event.target.closest('[data-member-remove]');
        if (removeBtn) { requestRemoveStudent(removeBtn.dataset.memberRemove); return; }
      });
    }
    if (els.membersAddBtn) els.membersAddBtn.addEventListener('click', () => router.navigate('/attendance'));

    if (els.classesPageList) {
      els.classesPageList.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-class-open]');
        if (!btn) return;
        switchClass(btn.dataset.classOpen);
        renderClassesPage();
        router.navigate('/attendance');
      });
    }
    if (els.classesPageNewBtn) els.classesPageNewBtn.addEventListener('click', () => { closeHeaderMenu(); openClassDialog(); });
    if (els.classesPageRenameBtn) els.classesPageRenameBtn.addEventListener('click', () => { closeHeaderMenu(); openRenameDialog(); });
    if (els.classesPageDeleteBtn) els.classesPageDeleteBtn.addEventListener('click', () => { closeHeaderMenu(); requestDeleteClass(); });

    if (els.codesPageList) {
      els.codesPageList.addEventListener('click', async (event) => {
        const resetButton = event.target.closest('[data-reset-password]');
        if (resetButton) { requestResetMemberPassword(resetButton.dataset.resetPassword, resetButton.dataset.resetName || 'This member'); return; }
        const button = event.target.closest('[data-copy-code]');
        if (!button) return;
        try {
          await copyText(formatMemberCode(button.dataset.copyCode));
          showToast('Code copied for ' + (button.dataset.copyName || 'member') + '.');
        } catch (error) {
          showToast('Could not copy the code. Select it and copy it manually.');
        }
      });
    }
    if (els.codesPageCopyAllBtn) els.codesPageCopyAllBtn.addEventListener('click', copyAllMemberCodes);

    if (els.settingsSignOutBtn) els.settingsSignOutBtn.addEventListener('click', signOut);

    if (els.memberProfileEditBtn) els.memberProfileEditBtn.addEventListener('click', openMemberEditDialog);
    if (els.memberProfilePasswordBtn) els.memberProfilePasswordBtn.addEventListener('click', openMemberPasswordDialog);
    if (els.memberProfileSignOutBtn) els.memberProfileSignOutBtn.addEventListener('click', () => memberSignOut('You signed out.'));

    els.memberCodesBtn.addEventListener('click', () => {
      closeHeaderMenu();
      openCodesDialog();
    });
    els.codesCloseBtn.addEventListener('click', () => els.codesDialog.close());
    els.codesDialog.addEventListener('close', () => document.body.classList.remove('modal-open'));
    els.codesCopyAllBtn.addEventListener('click', copyAllMemberCodes);
    els.codesList.addEventListener('click', async (event) => {
      const resetButton = event.target.closest('[data-reset-password]');
      if (resetButton) {
        requestResetMemberPassword(resetButton.dataset.resetPassword, resetButton.dataset.resetName || 'This member');
        return;
      }
      const button = event.target.closest('[data-copy-code]');
      if (!button) return;
      try {
        await copyText(formatMemberCode(button.dataset.copyCode));
        showToast(`Code copied for ${button.dataset.copyName || 'member'}.`);
      } catch (error) {
        showToast('Could not copy the code. Select it and copy it manually.');
      }
    });

    els.scanOpenBtn.addEventListener('click', () => {
      closeHeaderMenu();
      openScanDialog();
    });
    els.scanStartBtn.addEventListener('click', startScanCamera);
    els.scanStopBtn.addEventListener('click', () => {
      stopScanCamera();
      setScanResult('ready', 'Camera stopped', 'Tap Start camera to scan again.');
    });
    els.scanCloseBtn.addEventListener('click', () => els.scanDialog.close());
    els.scanDialog.addEventListener('close', () => {
      stopScanCamera();
      scanLastRaw = '';
      scanLastToken = '';
      scanInFlight = false;
      document.body.classList.remove('modal-open');
    });
    [els.scanClass, els.scanDate, els.scanStatus].forEach((input) => {
      if (!input) return;
      input.addEventListener('change', () => {
        showScanError('');
        setScanResult('ready', 'Ready to scan', "Scan the member's permanent QR code from their ID card.");
      });
    });

    els.addForm.addEventListener('submit', addStudent);
    els.studentName.addEventListener('input', clearFormError);
    els.emptyAddBtn.addEventListener('click', goToAddForm);
    els.jumpAddBtn.addEventListener('click', goToAddForm);
    els.openBulkBtn.addEventListener('click', openBulkDialog);
    els.bulkForm.addEventListener('submit', submitBulk);
    els.bulkCancel.addEventListener('click', () => els.bulkDialog.close());
    els.bulkInput.addEventListener('input', clearBulkError);
    [els.bulkModeNew, els.bulkModeSaved].forEach((input) => {
      if (!input) return;
      input.addEventListener('change', () => setBulkMode(input.value));
    });
    if (els.bulkSavedList) els.bulkSavedList.addEventListener('change', updateBulkSavedHint);
    if (els.bulkSavedSelectAll) {
      els.bulkSavedSelectAll.addEventListener('click', () => {
        if (!els.bulkSavedList) return;
        els.bulkSavedList.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = true; });
        updateBulkSavedHint();
      });
    }
    if (els.bulkSavedClear) {
      els.bulkSavedClear.addEventListener('click', () => {
        if (!els.bulkSavedList) return;
        els.bulkSavedList.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = false; });
        updateBulkSavedHint();
      });
    }
    els.bulkDialog.addEventListener('close', () => {
      bulkInFlight = false;
      els.bulkSubmit.disabled = false;
      els.bulkSubmit.textContent = 'Add members';
      document.body.classList.remove('modal-open');
      clearBulkError();
    });

    els.studentList.addEventListener('change', (event) => {
      const check = event.target.closest('.row-check');
      if (!check || !selectionMode) return;
      const row = check.closest('.student-row');
      if (row) setStudentSelected(row.dataset.id, check.checked);
    });

    els.studentList.addEventListener('click', (event) => {
      const row = event.target.closest('.student-row');
      if (!row) return;

      if (selectionMode) {
        if (event.target.closest('.row-check')) return;
        setStudentSelected(row.dataset.id, !selectedStudentIds.has(row.dataset.id));
        return;
      }

      if (event.target.closest('[data-action="profile"]')) {
        openMemberHistory(row.dataset.id);
        return;
      }

      if (event.target.closest('[data-action="history"]')) {
        openMemberHistory(row.dataset.id);
        return;
      }

      if (event.target.closest('[data-action="edit"]')) {
        openEditDialog(row.dataset.id);
        return;
      }

      if (event.target.closest('[data-action="remove"]')) {
        requestRemoveStudent(row.dataset.id);
        return;
      }

      const statusButton = event.target.closest('.status-btn');
      if (statusButton) markStudent(row.dataset.id, statusButton.dataset.status, row);
    });

    if (els.studentSearch) els.studentSearch.addEventListener('input', () => renderAll());
    if (els.studentSort) els.studentSort.addEventListener('change', () => renderAll());
    if (els.historyCloseBtn) els.historyCloseBtn.addEventListener('click', () => {
      if (typeof els.historyDialog.close === 'function') els.historyDialog.close();
    });
    if (els.historyDialog) {
      els.historyDialog.addEventListener('click', (event) => {
        if (event.target === els.historyDialog) closeDialogIfOpen(els.historyDialog);
      });
      els.historyDialog.addEventListener('close', syncModalOpenClass);
    }

    if (els.dayNote) {
      let dayNoteTimer = null;
      const saveDayNote = async () => {
        const cls = activeClass();
        if (!cls || !canWrite()) return;
        const note = els.dayNote.value.trim().slice(0, 500);
        if (!state.dayNotes[cls.id]) state.dayNotes[cls.id] = {};
        if (note) state.dayNotes[cls.id][selectedDate] = note;
        else delete state.dayNotes[cls.id][selectedDate];
        if (isRemote) {
          try {
            if (note) {
              await apiRequest('day_notes?on_conflict=class_id,note_date', {
                method: 'POST',
                headers: UPSERT_HEADERS,
                body: JSON.stringify({ class_id: cls.id, note_date: selectedDate, note, updated_at: new Date().toISOString() })
              });
            } else {
              await apiRequest(`day_notes?class_id=eq.${encodeURIComponent(cls.id)}&note_date=eq.${encodeURIComponent(selectedDate)}`, {
                method: 'DELETE',
                headers: DELETE_HEADERS
              });
            }
            markRemoteOnline();
            cacheState();
          } catch (error) {
            if (error && error.isAuth) handleAuthLost();
            else markRemoteOffline();
          }
        } else {
          persist();
        }
      };
      els.dayNote.addEventListener('input', () => {
        if (dayNoteTimer) clearTimeout(dayNoteTimer);
        dayNoteTimer = setTimeout(saveDayNote, 600);
      });
      els.dayNote.addEventListener('blur', () => {
        if (dayNoteTimer) { clearTimeout(dayNoteTimer); dayNoteTimer = null; }
        saveDayNote();
      });
    }

    els.markAllBtn.addEventListener('click', markAllPresent);
    els.clearBtn.addEventListener('click', requestClearDay);
    els.selectModeBtn.addEventListener('click', enterSelectionMode);
    els.bulkDoneBtn.addEventListener('click', exitSelectionMode);
    els.bulkSelectAllBtn.addEventListener('click', selectAllStudents);
    els.bulkClearSelBtn.addEventListener('click', clearSelectedStudents);
    els.bulkUnmarkBtn.addEventListener('click', () => markSelectedStudents(null));
    els.bulkRemoveBtn.addEventListener('click', requestBulkRemove);
    els.bulkBar.querySelectorAll('[data-bulk-status]').forEach((button) => {
      button.addEventListener('click', () => markSelectedStudents(button.dataset.bulkStatus));
    });
    els.toastAction.addEventListener('click', () => {
      const action = toastCallback;
      hideToast();
      if (action) action();
    });

    els.prevDate.addEventListener('click', () => changeDateBy(-1));
    els.nextDate.addEventListener('click', () => changeDateBy(1));
    els.todayBtn.addEventListener('click', goToToday);
    els.datePicker.addEventListener('change', () => {
      const value = els.datePicker.value;
      const today = getTodayStr();

      if (!isDateStr(value)) {
        els.datePicker.value = selectedDate;
        return;
      }
      if (value > today) {
        els.datePicker.value = selectedDate;
        showToast('You cannot take attendance for a future day.');
        return;
      }

      hideToast();
      selectedDate = value;
      renderAll();
    });

    els.historyList.addEventListener('click', (event) => {
      const row = event.target.closest('.history-row');
      if (!row || !isDateStr(row.dataset.date)) return;

      hideToast();
      selectedDate = row.dataset.date;
      router.navigate('/attendance?date=' + encodeURIComponent(selectedDate));
      controlsEl.scrollIntoView({
        behavior: reduceMotionQuery.matches ? 'auto' : 'smooth',
        block: 'start'
      });
    });

    els.historyBackBtn.addEventListener('click', () => router.navigate('/attendance'));
    els.exportTop.addEventListener('click', openExportDialog);
    els.exportHistory.addEventListener('click', openExportDialog);
    exportScopeInputs.forEach((input) => input.addEventListener('change', () => {
      const scope = currentExportScope();
      if (scope === 'member') fillMemberExportDates();
      else if (scope === 'range') resetOverallExportDates();
      syncExportScopeUI();
    }));
    if (els.exportMember) {
      els.exportMember.addEventListener('change', () => {
        if (currentExportScope() === 'member') {
          fillMemberExportDates();
          syncExportScopeUI();
        }
      });
    }
    els.exportDay.addEventListener('input', clearExportError);
    els.exportFrom.addEventListener('input', clearExportError);
    els.exportTo.addEventListener('input', clearExportError);
    els.exportCancel.addEventListener('click', () => els.exportDialog.close());
    els.exportForm.addEventListener('submit', submitExport);

    window.addEventListener('online', () => {
      if (session) syncPendingQueue();
    });
    els.exportDialog.addEventListener('close', () => {
      document.body.classList.remove('modal-open');
      clearExportError();
    });
    if (window.AndroidApp && typeof window.AndroidApp.saveCsv === 'function') {
      [els.exportTop, els.exportHistory].forEach((button) => {
        const label = button.querySelector('span');
        if (label) label.textContent = 'Download CSV';
      });
      els.exportSubmit.textContent = 'Download CSV';
      const exportTitle = els.exportDialog.querySelector('h2');
      if (exportTitle) exportTitle.textContent = 'Download CSV report';
    }

    els.confirmCancel.addEventListener('click', () => els.confirmDialog.close());
    els.confirmOk.addEventListener('click', () => {
      const action = pendingConfirm;
      pendingConfirm = null;
      els.confirmDialog.close();
      if (action) action();
    });
    els.confirmDialog.addEventListener('close', () => {
      pendingConfirm = null;
      document.body.classList.remove('modal-open');
    });
  }

