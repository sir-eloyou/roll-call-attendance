  /* ---------- Start ---------- */

  async function init() {
    bindEvents();
    if (window.matchMedia) {
      const scheme = window.matchMedia('(prefers-color-scheme: dark)');
      const onSchemeChange = (event) => {
        let saved = '';
        try {
          saved = localStorage.getItem(THEME_KEY) || '';
        } catch (error) {
          saved = '';
        }
        if (saved !== 'dark' && saved !== 'light') applyTheme(event.matches ? 'dark' : 'light', false);
      };
      if (typeof scheme.addEventListener === 'function') scheme.addEventListener('change', onSchemeChange);
    }

    if (!isRemote) {
      authScreen.hidden = true;
      appPage.hidden = false;
      try {
        const saved = localStorage.getItem(THEME_KEY) || '';
        applyTheme(saved === 'dark' ? 'dark' : 'light', false);
      } catch (error) {
        applyTheme('light', false);
      }
      classBar.hidden = true;
      setSaveStatus(storageOK ? 'local' : 'local-error');
      state = loadState();
      renderAll();
      if (!storageOK) {
        showToast('This browser is blocking local storage. Records will not be kept after you close the page.');
      }
      router.start();
      return;
    }

    const redirect = readAuthRedirect();
    if (redirect) {
      try {
        window.history.replaceState(null, '', window.location.pathname);
      } catch (error) {
        // The tokens stay out of the address bar when the browser allows it.
      }
      if (redirect.tokens) {
        if (redirect.tokens.type === 'recovery') await completePasswordRecovery(redirect.tokens);
        else await completeEmailConfirmation(redirect.tokens);
      } else if (redirect.params.type === 'recovery') {
        showAuth('signin');
        setAuthError('That reset link is old or already used. Request a new one.');
      } else {
        await completeOAuth(redirect.params);
      }
      router.start();
      return;
    }

    const stored = readStoredSession();
    if (stored) {
      session = stored;
      currentUser = stored.user;
      await enterApp();
    } else {
      const storedMember = readStoredMemberSession();
      if (storedMember) {
        memberSession = storedMember;
        await enterMemberPortal();
      } else {
        showAuth('signin');
      }
    }
    router.start();
  }

  init();
})();
