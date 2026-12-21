  /* ---------- Auth UI ---------- */

  function setAuthMessage(text) {
    els.authMessage.textContent = text || '';
    els.authMessage.hidden = !text;
  }

  function setAuthError(text) {
    els.authError.hidden = !text;
    els.authError.textContent = text || '';
    els.authEmailField.classList.toggle('has-error', Boolean(text));
    els.authPasswordField.classList.toggle('has-error', Boolean(text));
  }

  function setPasswordVisible(visible) {
    els.authPassword.type = visible ? 'text' : 'password';
    els.authPasswordToggle.textContent = visible ? 'Hide' : 'Show';
    els.authPasswordToggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    els.authPasswordToggle.setAttribute('aria-pressed', String(visible));
  }

  function applyAuthMode(mode) {
    authMode = mode === 'signup' ? 'signup' : mode === 'reset' ? 'reset' : mode === 'member' ? 'member' : 'signin';
    if (authMode !== 'member') {
      memberNeedsPassword = false;
      memberAwaitingPassword = false;
    }
    const isReset = authMode === 'reset';
    const isMember = authMode === 'member';
    setPasswordVisible(false);
    const copy = AUTH_COPY[authMode];
    els.authEyebrow.textContent = copy.eyebrow;
    els.authTitle.textContent = copy.title;
    els.authLede.textContent = copy.lede;
    els.authSubmit.textContent = copy.submit;
    els.authSwitchText.textContent = copy.toggle;
    els.authToggle.textContent = copy.toggleLabel;
    els.authPassword.setAttribute('autocomplete', copy.passwordAutocomplete);
    els.authPasswordLabel.textContent = isReset ? 'New password' : 'Password';
    els.authPassword.placeholder = isReset ? 'At least 6 characters' : 'At least 6 characters';
    els.authEmailField.hidden = isReset || isMember;
    if (els.authPasswordField) els.authPasswordField.hidden = isMember;
    if (els.authMemberField) els.authMemberField.hidden = !isMember;
    els.authConfirmField.hidden = !isReset;
    els.authForgotRow.hidden = isReset || isMember;
    els.authSocial.hidden = isReset || isMember;
    els.authDivider.hidden = isReset || isMember;
    els.authSwitch.hidden = isReset;
    if (els.authMemberSwitch) els.authMemberSwitch.hidden = isMember;
    setAuthError('');
    if (els.authMemberField) els.authMemberField.classList.remove('has-error');
  }

  function applyMemberPasswordPrompt() {
    memberAwaitingPassword = true;
    memberNeedsPassword = false;
    els.authPasswordField.hidden = false;
    els.authConfirmField.hidden = true;
    els.authPasswordLabel.textContent = 'Password';
    els.authPassword.placeholder = 'Enter your password';
    els.authPassword.setAttribute('autocomplete', 'current-password');
    setAuthError('');
    setAuthMessage('Enter your password to continue.');
    setTimeout(() => {
      try {
        els.authPassword.focus({ preventScroll: true });
      } catch (error) {
        // Focus is optional.
      }
    }, 60);
  }

  function applyMemberPasswordSetup() {
    memberNeedsPassword = true;
    memberAwaitingPassword = false;
    els.authEyebrow.textContent = 'First visit';
    els.authTitle.textContent = 'Create your password';
    els.authLede.textContent = 'Choose a password for your member record. You will use it with your access code next time.';
    els.authSubmit.textContent = 'Save password and sign in';
    els.authPasswordField.hidden = false;
    els.authConfirmField.hidden = false;
    els.authPasswordLabel.textContent = 'Create a password';
    els.authPassword.placeholder = 'At least 6 characters';
    els.authPassword.setAttribute('autocomplete', 'new-password');
    setAuthError('');
    setAuthMessage('First time here? Create a password for your account.');
    setTimeout(() => {
      try {
        els.authPassword.focus({ preventScroll: true });
      } catch (error) {
        // Focus is optional.
      }
    }, 60);
  }

  function showAuth(mode, message) {
    memberNeedsPassword = false;
    memberAwaitingPassword = false;
    appPage.hidden = true;
    classBar.hidden = true;
    if (els.memberPortal) els.memberPortal.hidden = true;
    stopMemberPortalTimers();
    authScreen.hidden = false;
    const authPath = (mode === 'signup') ? '/signup' : (mode === 'reset' ? '/reset' : '/login');
    if (router.current().path !== authPath) router.navigate(authPath, { replace: true });
    applyAuthMode(mode || 'signin');
    setAuthMessage(message || '');
    els.authForm.reset();
    document.body.classList.remove('modal-open');
    setTimeout(() => {
      try {
        if (authMode === 'member' && els.authMemberCode) els.authMemberCode.focus({ preventScroll: true });
        else els.authEmail.focus({ preventScroll: true });
      } catch (error) {
        // Focus is optional.
      }
    }, 60);
  }

  async function submitAuth(event) {
    event.preventDefault();
    if (authBusy) return;

    if (authMode === 'member') {
      const code = els.authMemberCode ? els.authMemberCode.value.trim() : '';
      const password = els.authPassword ? els.authPassword.value : '';
      const confirm = els.authConfirm ? els.authConfirm.value : '';
      setAuthError('');
      setAuthMessage('');
      if (!code) {
        setAuthError('Enter your member access code.');
        if (els.authMemberField) els.authMemberField.classList.add('has-error');
        if (els.authMemberCode) els.authMemberCode.focus();
        return;
      }
      if (memberNeedsPassword) {
        if (!password) {
          setAuthError('Create a password for your account.');
          if (els.authPassword) els.authPassword.focus();
          return;
        }
        if (password.length < 6) {
          setAuthError('Use at least 6 characters for your password.');
          if (els.authPassword) els.authPassword.focus();
          return;
        }
        if (password !== confirm) {
          setAuthError('The passwords do not match.');
          if (els.authConfirm) els.authConfirm.focus();
          return;
        }
      } else if (memberAwaitingPassword && !password) {
        setAuthError('Enter your password.');
        if (els.authPassword) els.authPassword.focus();
        return;
      }
      authBusy = true;
      els.authSubmit.disabled = true;
      els.authSubmit.textContent = memberNeedsPassword ? 'Saving your password…' : 'Opening your record…';
      try {
        const result = await loginMember(code, memberNeedsPassword || memberAwaitingPassword ? password : '');
        if (result === 'needs_password') {
          applyMemberPasswordSetup();
          if (els.authPassword) els.authPassword.value = '';
          if (els.authConfirm) els.authConfirm.value = '';
          return;
        }
        if (result === 'password_required') {
          applyMemberPasswordPrompt();
          if (els.authPassword) els.authPassword.value = '';
          return;
        }
        memberNeedsPassword = false;
        memberAwaitingPassword = false;
        if (els.authMemberCode) els.authMemberCode.value = '';
        if (els.authPassword) els.authPassword.value = '';
        if (els.authConfirm) els.authConfirm.value = '';
      } catch (error) {
        setAuthError((error && error.message) || 'Could not open your member record. Try again.');
        if (memberNeedsPassword) {
          if (els.authPassword) els.authPassword.focus();
        } else if (memberAwaitingPassword) {
          if (els.authPassword) els.authPassword.focus();
        } else {
          if (els.authMemberField) els.authMemberField.classList.add('has-error');
          if (els.authMemberCode) els.authMemberCode.focus();
        }
      } finally {
        authBusy = false;
        els.authSubmit.disabled = false;
        if (!els.authScreen.hidden) {
          els.authSubmit.textContent = memberNeedsPassword
            ? 'Save password and sign in'
            : AUTH_COPY.member.submit;
        }
      }
      return;
    }

    const isReset = authMode === 'reset';
    const email = els.authEmail.value.trim().toLowerCase();
    const password = els.authPassword.value;
    setAuthError('');
    setAuthMessage('');

    if (!isReset && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAuthError('Please enter a valid email address.');
      els.authEmail.focus();
      return;
    }
    if (password.length < 6) {
      setAuthError('Your password needs at least 6 characters.');
      els.authPassword.focus();
      return;
    }
    if (isReset && password !== els.authConfirm.value) {
      setAuthError('The two passwords do not match.');
      els.authConfirm.focus();
      return;
    }

    authBusy = true;
    els.authSubmit.disabled = true;
    els.authSubmit.textContent = authMode === 'signup' ? 'Creating account…' : isReset ? 'Updating password…' : 'Signing in…';

    try {
      if (isReset) {
        await authRequest('user', {
          method: 'PUT',
          token: session ? session.accessToken : '',
          body: { password }
        });
        els.authPassword.value = '';
        els.authConfirm.value = '';
        await enterApp();
        showToast('Password updated. You are signed in.');
      } else if (authMode === 'signup') {
        const data = await authRequest('signup', { body: { email, password } });
        if (data && data.access_token && setSessionFromAuth(data)) {
          els.authPassword.value = '';
          await enterApp();
          showToast('Account created. Welcome to Roll Call.');
        } else {
          // This project confirms email addresses before the first sign in.
          els.authPassword.value = '';
          applyAuthMode('signin');
          els.authEmail.value = email;
          setAuthMessage('Account created. Open the link in your email to confirm your Roll Call account, then sign in here.');
        }
      } else {
        const data = await authRequest('token?grant_type=password', { body: { email, password } });
        if (!setSessionFromAuth(data)) throw new Error('Could not sign in. Try again.');
        els.authPassword.value = '';
        await enterApp();
      }
    } catch (error) {
      if (error && error.isAuth) {
        els.authPassword.value = '';
      }
      setAuthError(authErrorMessage(error));
    } finally {
      authBusy = false;
      els.authSubmit.disabled = false;
      if (!els.authScreen.hidden) els.authSubmit.textContent = AUTH_COPY[authMode].submit;
    }
  }

  async function requestPasswordReset() {
    if (authBusy) return;
    const email = els.authEmail.value.trim().toLowerCase();
    setAuthError('');
    setAuthMessage('');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAuthError('Enter your email first, then choose Forgot password.');
      els.authEmail.focus();
      return;
    }

    authBusy = true;
    els.authSubmit.disabled = true;
    els.authSubmit.textContent = 'Sending…';
    try {
      const redirect = `${window.location.origin}${window.location.pathname}`;
      await authRequest(`recover?redirect_to=${encodeURIComponent(redirect)}`, { body: { email } });
      setAuthMessage('If this email has an account, a reset link is on its way. Open it to set a new password.');
    } catch (error) {
      setAuthError(authErrorMessage(error));
    } finally {
      authBusy = false;
      els.authSubmit.disabled = false;
      if (!els.authScreen.hidden) els.authSubmit.textContent = AUTH_COPY[authMode].submit;
    }
  }

  async function signOut() {
    const oldUserId = currentUser ? currentUser.id : null;
    const token = session ? session.accessToken : '';
    hideToast();

    if (token) {
      try {
        await authRequest('logout', { method: 'POST', token });
      } catch (error) {
        // Sign out on this device even if the server call fails.
      }
    }

    if (oldUserId) {
      try {
        localStorage.removeItem(`${STORAGE_KEY}:${oldUserId}`);
      } catch (error) {
        // Nothing else to clear.
      }
    }

    forgetSession();
    state = emptyState();
    remoteOnline = false;
    dbAvailable = false;
    initialSyncDone = false;
    pendingMarks = 0;
    pendingBulk = false;
    switchingClass = false;
    showAuth('signin', 'You signed out.');
  }

  async function enterApp() {
    authScreen.hidden = true;
    if (els.memberPortal) els.memberPortal.hidden = true;
    stopMemberPortalTimers();
    appPage.hidden = false;
    try {
      const saved = localStorage.getItem(THEME_KEY) || '';
      applyTheme(saved === 'dark' ? 'dark' : 'light', false);
    } catch (error) {
      applyTheme('light', false);
    }
    classBar.hidden = !isRemote;
    setSaveStatus('connecting');
    renderClassBar();
    renderAll();

    try {
      state = await fetchRemoteState();
      markRemoteOnline();
      cacheState();
      syncPendingQueue();
    } catch (error) {
      if (error && (error.isAuth || error.status === 401)) {
        handleAuthLost('Your session ended. Sign in again.');
        return;
      }
      dbAvailable = false;
      remoteOnline = false;
      state = loadState();
      setSaveStatus('offline');
      renderClassBar();
      renderAll();
      showToast('Could not reach the database. Showing the copy saved on this device.');
    } finally {
      initialSyncDone = true;
    }

    const teacherPaths = ['/attendance', '/history', '/members', '/classes', '/codes', '/admin', '/settings'];
    if (teacherPaths.indexOf(router.current().path) === -1) router.navigate('/admin', { replace: true });
    if (!authScreen.hidden) return;
    renderClassBar();
    renderAll();
  }

