  /* ---------- Member profile editing ---------- */

  function clearMemberEditError() {
    if (els.memberEditError) {
      els.memberEditError.hidden = true;
      els.memberEditError.textContent = '';
    }
    [els.memberEditNameField, els.memberEditUsernameField, els.memberEditAddressField].forEach((field) => {
      if (field) field.classList.remove('has-error');
    });
    [els.memberEditName, els.memberEditUsername, els.memberEditAddress].forEach((input) => {
      if (input) input.removeAttribute('aria-invalid');
    });
  }

  function showMemberEditError(message, fieldName) {
    clearMemberEditError();
    if (els.memberEditError) {
      els.memberEditError.textContent = message;
      els.memberEditError.hidden = false;
    }
    const map = {
      name: [els.memberEditNameField, els.memberEditName],
      username: [els.memberEditUsernameField, els.memberEditUsername],
      address: [els.memberEditAddressField, els.memberEditAddress]
    };
    const pair = map[fieldName];
    if (pair && pair[0] && pair[1]) {
      pair[0].classList.add('has-error');
      pair[1].setAttribute('aria-invalid', 'true');
      pair[1].focus();
    }
  }

  function renderMemberEditPhoto() {
    const show = isSafePhoto(memberEditPhotoData);
    if (els.memberEditPhotoPreview) {
      if (show) {
        els.memberEditPhotoPreview.src = memberEditPhotoData;
        els.memberEditPhotoPreview.hidden = false;
      } else {
        els.memberEditPhotoPreview.removeAttribute('src');
        els.memberEditPhotoPreview.hidden = true;
      }
    }
    if (els.memberEditInitials) {
      els.memberEditInitials.hidden = show;
      els.memberEditInitials.textContent = getInitials(els.memberEditName ? els.memberEditName.value : '');
    }
    if (els.memberEditPhotoBtn) {
      els.memberEditPhotoBtn.disabled = !show;
      els.memberEditPhotoBtn.title = show ? 'View selected photo larger' : 'Upload a photo to see it here.';
    }
    if (els.memberPhotoRemoveBtn) els.memberPhotoRemoveBtn.hidden = !show;
  }

  function closeMemberEditDialog() {
    closeDialogIfOpen(els.memberEditDialog);
  }

  function openMemberEditDialog() {
    if (!memberProfileData || !els.memberEditDialog) return;
    const member = memberProfileData.member || {};
    memberEditPhotoData = isSafePhoto(member.photo) ? member.photo : '';
    memberEditPhotoTouched = false;
    clearMemberEditError();
    if (els.memberEditName) els.memberEditName.value = member.name || '';
    if (els.memberEditUsername) els.memberEditUsername.value = member.username || '';
    if (els.memberEditAddress) els.memberEditAddress.value = member.address || '';
    if (els.memberPhotoInput) els.memberPhotoInput.value = '';
    renderMemberEditPhoto();
    if (typeof els.memberEditDialog.showModal === 'function') {
      els.memberEditDialog.showModal();
      document.body.classList.add('modal-open');
      setTimeout(() => { if (els.memberEditName) els.memberEditName.focus(); }, 40);
    }
  }

  async function handleMemberPhotoPick() {
    if (!els.memberPhotoInput) return;
    const file = els.memberPhotoInput.files && els.memberPhotoInput.files[0];
    if (!file) return;
    clearMemberEditError();
    try {
      const data = await resizeImageFile(file);
      memberEditPhotoData = data;
      memberEditPhotoTouched = true;
      renderMemberEditPhoto();
    } catch (error) {
      els.memberPhotoInput.value = '';
      showMemberEditError((error && error.message) || 'Could not use that photo. Try another one.');
    }
  }

  async function saveMemberEdit(event) {
    if (event) event.preventDefault();
    if (memberProfileBusy || !memberSession || !memberProfileData) return;
    const member = memberProfileData.member || {};
    const name = (els.memberEditName ? els.memberEditName.value : '').trim().replace(/\s+/g, ' ');
    const username = (els.memberEditUsername ? els.memberEditUsername.value : '').trim().toLowerCase();
    const address = (els.memberEditAddress ? els.memberEditAddress.value : '').trim();
    clearMemberEditError();

    if (!name) {
      showMemberEditError('Enter your full name.', 'name');
      return;
    }
    if (name.length > 60) {
      showMemberEditError('Name must be 60 characters or less.', 'name');
      return;
    }
    if (username && !/^[a-z0-9._-]{3,30}$/.test(username)) {
      showMemberEditError('Username must be 3 to 30 characters using letters, numbers, dots, dashes, or underscores.', 'username');
      return;
    }
    if (address.length > 300) {
      showMemberEditError('Address must be 300 characters or less.', 'address');
      return;
    }

    const updates = { name, username, address };
    if (memberEditPhotoTouched) updates.photo = memberEditPhotoData || '';
    const unchanged =
      name === (member.name || '') &&
      username === (member.username || '') &&
      address === (member.address || '') &&
      !memberEditPhotoTouched;
    if (unchanged) {
      closeMemberEditDialog();
      return;
    }

    memberProfileBusy = true;
    if (els.memberEditSubmit) els.memberEditSubmit.disabled = true;
    try {
      const data = await rpcRequest('member_update_profile', { p_token: memberSession.token, p_updates: updates });
      if (!data || data.error || !data.member) {
        const message = (data && data.error) || 'Could not save your profile. Try again.';
        if (/expired|missing|sign in/i.test(message)) {
          closeMemberEditDialog();
          memberSignOut(message);
          return;
        }
        showMemberEditError(message);
        return;
      }
      memberProfileData.member = Object.assign({}, memberProfileData.member, data.member);
      closeMemberEditDialog();
      renderMemberPortal();
      showToast('Profile saved.');
    } catch (error) {
      showMemberEditError((error && error.message) || 'Could not save your profile. Check your connection and try again.');
    } finally {
      memberProfileBusy = false;
      if (els.memberEditSubmit) els.memberEditSubmit.disabled = false;
    }
  }

  function closeMemberPasswordDialog() {
    closeDialogIfOpen(els.memberPasswordDialog);
  }

  function clearMemberPasswordError() {
    if (!els.memberPasswordError) return;
    els.memberPasswordError.hidden = true;
    els.memberPasswordError.textContent = '';
    [els.memberCurrentPasswordField, els.memberNewPasswordField, els.memberConfirmPasswordField].forEach((wrapper) => {
      if (wrapper) wrapper.classList.remove('has-error');
    });
    [els.memberCurrentPassword, els.memberNewPassword, els.memberConfirmPassword].forEach((input) => {
      if (input) input.removeAttribute('aria-invalid');
    });
  }

  function showMemberPasswordError(message, fieldName) {
    clearMemberPasswordError();
    if (!els.memberPasswordError) return;
    els.memberPasswordError.textContent = message;
    els.memberPasswordError.hidden = false;
    const fields = {
      current: [els.memberCurrentPassword, els.memberCurrentPasswordField],
      new: [els.memberNewPassword, els.memberNewPasswordField],
      confirm: [els.memberConfirmPassword, els.memberConfirmPasswordField]
    };
    const [field, wrapper] = fields[fieldName] || fields.current;
    if (wrapper) wrapper.classList.add('has-error');
    if (field) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    }
  }

  function openMemberPasswordDialog() {
    if (!memberSession || !els.memberPasswordDialog) return;
    if (els.memberPasswordForm) els.memberPasswordForm.reset();
    clearMemberPasswordError();
    if (typeof els.memberPasswordDialog.showModal === 'function') {
      els.memberPasswordDialog.showModal();
      document.body.classList.add('modal-open');
      setTimeout(() => { if (els.memberCurrentPassword) els.memberCurrentPassword.focus(); }, 40);
    }
  }

  async function saveMemberPassword(event) {
    if (event) event.preventDefault();
    if (memberPasswordBusy || !memberSession) return;

    const currentPassword = els.memberCurrentPassword ? els.memberCurrentPassword.value : '';
    const newPassword = els.memberNewPassword ? els.memberNewPassword.value : '';
    const confirmPassword = els.memberConfirmPassword ? els.memberConfirmPassword.value : '';
    clearMemberPasswordError();

    if (!currentPassword) {
      showMemberPasswordError('Enter your current password.', 'current');
      return;
    }
    if (newPassword.length < 6) {
      showMemberPasswordError('Use at least 6 characters for your new password.', 'new');
      return;
    }
    if (newPassword.length > 72) {
      showMemberPasswordError('Use 72 characters or less for your new password.', 'new');
      return;
    }
    if (newPassword !== confirmPassword) {
      showMemberPasswordError('The new passwords do not match.', 'confirm');
      return;
    }
    if (newPassword === currentPassword) {
      showMemberPasswordError('Choose a different password from your current one.', 'new');
      return;
    }

    memberPasswordBusy = true;
    if (els.memberPasswordSubmit) {
      els.memberPasswordSubmit.disabled = true;
      els.memberPasswordSubmit.textContent = 'Saving…';
    }

    try {
      const data = await rpcRequest('member_change_password', {
        p_token: memberSession.token,
        p_current_password: currentPassword,
        p_new_password: newPassword
      });
      if (!data || data.error || !data.ok) {
        const message = (data && data.error) || 'Could not change your password. Try again.';
        if (/expired|missing|sign in/i.test(message)) {
          closeMemberPasswordDialog();
          memberSignOut(message);
          return;
        }
        showMemberPasswordError(message, /current password/i.test(message) ? 'current' : 'new');
        return;
      }
      closeMemberPasswordDialog();
      showToast('Password changed.');
    } catch (error) {
      const message = (error && error.message) || 'Could not change your password. Check your connection and try again.';
      if (/expired|missing|sign in/i.test(message)) {
        closeMemberPasswordDialog();
        memberSignOut(message);
        return;
      }
      showMemberPasswordError(message);
    } finally {
      memberPasswordBusy = false;
      if (els.memberPasswordSubmit) {
        els.memberPasswordSubmit.disabled = false;
        els.memberPasswordSubmit.textContent = 'Save new password';
      }
    }
  }

  function renderStaticMemberQr(memberId) {
    if (!els.memberQrCanvas) return;
    if (memberId && memberId === memberQrRenderedId) return;
    if (!memberId) {
      memberQrRenderedId = '';
      if (els.memberQrError) {
        els.memberQrError.textContent = 'Your member ID is missing. Sign in again.';
        els.memberQrError.hidden = false;
      }
      return;
    }
    memberQrRenderedId = memberId;
    if (els.memberQrError) {
      els.memberQrError.hidden = true;
      els.memberQrError.textContent = '';
    }
    try {
      QRCode.toCanvas(els.memberQrCanvas, String(memberId), {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0b2a4a', light: '#ffffff' }
      }, (error) => {
        if (error) {
          memberQrRenderedId = '';
          if (els.memberQrError) {
            els.memberQrError.textContent = 'Could not show your QR code. Reload the page.';
            els.memberQrError.hidden = false;
          }
        } else if (els.memberQrCanvas) {
          els.memberQrCanvas.style.width = '';
          els.memberQrCanvas.style.height = '';
        }
      });
    } catch (error) {
      memberQrRenderedId = '';
      if (els.memberQrError) {
        els.memberQrError.textContent = 'Could not show your QR code. Reload the page.';
        els.memberQrError.hidden = false;
      }
    }
  }

  async function downloadMemberCard() {
    const member = (memberProfileData && memberProfileData.member) || null;
    if (!memberSession || !member) {
      showToast('Sign in to download your card.');
      return;
    }
    const qr = els.memberQrCanvas;
    if (!qr || !member.id) {
      showToast('Your QR code is not ready yet. Sign in again.');
      return;
    }
    if (!memberQrRenderedId || memberQrRenderedId !== member.id) {
      showToast('The QR code is still loading. Try again in a moment.');
      return;
    }
    const shortId = String(member.id).replace(/-/g, '').slice(-10).toUpperCase();
    let bytes;
    try {
      bytes = await buildMemberCardPdf({
        name: member.name || 'Member',
        username: member.username || '',
        address: member.address || '',
        code: shortId,
        qrCanvas: qr,
        photo: isSafePhoto(member.photo) ? member.photo : '',
        printed: `Printed ${formatRollDate(getTodayStr())}`
      });
    } catch (error) {
      showToast('Could not make the card PDF. Try again.');
      return;
    }

    const slug = (member.name || 'member').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'member';
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rollcall-card-${slug}-${shortId.toLowerCase()}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    showToast('Card PDF downloaded. Print it at 100% size.');
  }

  function startMemberPortalPoll() {
    if (memberPollTimer) clearInterval(memberPollTimer);
    memberPollTimer = setInterval(() => {
      if (!memberSession || document.hidden || !els.memberPortal || els.memberPortal.hidden) return;
      pollMemberScan();
    }, 2000);
  }

  function refreshMemberPortalIfVisible() {
    if (!memberSession || !els.memberPortal || els.memberPortal.hidden) return;
    pollMemberScan();
    loadMemberProfile(true);
  }

  async function enterMemberPortal() {
    if (!isRemote || !memberSession) {
      showAuth('signin');
      return;
    }
    if (authScreen) authScreen.hidden = true;
    if (appPage) appPage.hidden = true;
    if (classBar) classBar.hidden = true;
    if (els.memberPortal) els.memberPortal.hidden = false;
    try {
      const saved = localStorage.getItem(THEME_KEY) || '';
      applyTheme(saved === 'dark' ? 'dark' : 'light', false);
    } catch (error) {
      applyTheme('light', false);
    }
    stopMemberPortalTimers();
    memberProfileData = null;
    memberQrRenderedId = '';
    memberScanSeeded = false;
    memberScanSeen.clear();
    memberScanPollBusy = false;
    memberSelectedClassId = '';
    document.body.classList.remove('modal-open');
    const ok = await loadMemberProfile();
    if (!ok) return;
    seedMemberScanSeen();
    const memberPaths = ['/me', '/me/history', '/me/profile'];
    if (memberPaths.indexOf(router.current().path) === -1) router.navigate('/me', { replace: true });
    startMemberPortalPoll();
  }

