  /* ---------- Light and dark theme ---------- */

  function currentTheme() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function syncThemeToggles() {
    const dark = currentTheme() === 'dark';
    const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.setAttribute('aria-label', label);
      button.title = label;
      button.setAttribute('aria-pressed', String(dark));
      const text = button.querySelector('.theme-toggle-label');
      if (text) text.textContent = dark ? 'Light mode' : 'Dark mode';
    });
  }

  function applyTheme(theme, persist) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? '#09090b' : '#ffffff');
    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (error) {
        // The theme still changes for this visit.
      }
    }
    syncThemeToggles();
  }

  function toggleTheme() {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark', true);
  }

  function closeDialogIfOpen(dialog) {
    if (dialog && dialog.open && typeof dialog.close === 'function') dialog.close();
  }

  function openPhotoDialog(src, caption) {
    if (!els.photoDialog || !isSafePhoto(src)) return;
    els.photoDialogImg.src = src;
    const text = String(caption || '').trim();
    if (els.photoDialogCaption) {
      els.photoDialogCaption.textContent = text;
      els.photoDialogCaption.hidden = !text;
    }
    if (els.photoDialogImg) els.photoDialogImg.alt = text ? `Photo of ${text}` : 'Member photo';
    if (typeof els.photoDialog.showModal === 'function') {
      els.photoDialog.showModal();
      document.body.classList.add('modal-open');
    }
  }

  function openCardZoom() {
    if (!els.cardZoomDialog || !els.cardZoomStage) return;
    const card = document.querySelector('.id-card');
    if (!card) return;
    els.cardZoomStage.innerHTML = '';
    const clone = card.cloneNode(true);
    // Copy the rendered QR code bitmap into the cloned canvas.
    const srcCanvas = document.getElementById('memberQrCanvas');
    const dstCanvas = clone.querySelector('canvas');
    if (srcCanvas && dstCanvas) {
      dstCanvas.width = srcCanvas.width;
      dstCanvas.height = srcCanvas.height;
      const ctx = dstCanvas.getContext('2d');
      if (ctx) ctx.drawImage(srcCanvas, 0, 0);
    }
    els.cardZoomStage.appendChild(clone);
    // Fit the card to the dialog at the card's own proportions.
    // A transform scale spills past the dialog, and a wider card clips its content.
    const baseWidth = 400;
    const modalWidth = Math.min(window.innerWidth * 0.96, 920);
    // Dialog padding (16px each side).
    const availableWidth = modalWidth - 32;
    const availableHeight = window.innerHeight * 0.55;
    const zoom = Math.min(
      availableWidth / baseWidth,
      availableHeight / (baseWidth / (85.6 / 53.98)),
      1.6
    );
    clone.style.transform = 'none';
    clone.style.margin = '0';
    clone.style.maxWidth = '100%';
    clone.style.width = `${baseWidth}px`;
    clone.style.zoom = Math.max(zoom, 0.3).toFixed(3);
    if (typeof els.cardZoomDialog.showModal === 'function') {
      els.cardZoomDialog.showModal();
      document.body.classList.add('modal-open');
    }
  }

  function closeCardZoom() {
    closeDialogIfOpen(els.cardZoomDialog);
    if (els.cardZoomStage) els.cardZoomStage.innerHTML = '';
    document.body.classList.remove('modal-open');
  }

  // Read a photo file and shrink it to a small JPEG data URL so it loads fast.
  function resizeImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error('Choose a photo first.'));
        return;
      }
      if (!/^image\/(jpeg|png|webp)$/.test(file.type || '')) {
        reject(new Error('Choose a JPEG, PNG, or WebP photo.'));
        return;
      }
      if (file.size > 12 * 1024 * 1024) {
        reject(new Error('That photo is too large. Choose one under 12 MB.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read that photo. Try another one.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Could not open that photo. Try another one.'));
        img.onload = () => {
          const maxSide = 480;
          const sourceWidth = img.naturalWidth || img.width;
          const sourceHeight = img.naturalHeight || img.height;
          const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight, 1));
          const width = Math.max(1, Math.round(sourceWidth * scale));
          const height = Math.max(1, Math.round(sourceHeight * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Could not prepare that photo.'));
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const data = canvas.toDataURL('image/jpeg', 0.82);
          if (!isSafePhoto(data) || data.length > 650000) {
            reject(new Error('Photo is too large. Choose a smaller image.'));
            return;
          }
          resolve(data);
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function activeClass() {
    return state.classes.find((item) => item.id === state.activeClassId) || null;
  }

  function classStudents() {
    return state.students.filter((student) => student.class_id === state.activeClassId);
  }

  function getRecord(date) {
    return state.records[date] || {};
  }

  function countForDate(date) {
    const record = state.records[date] || {};
    const students = classStudents();
    const counts = {
      total: students.length,
      present: 0,
      late: 0,
      absent: 0,
      unmarked: 0,
      marked: 0
    };
    for (const student of students) {
      const status = record[student.id];
      if (STATUSES.includes(status)) counts[status] += 1;
      else counts.unmarked += 1;
    }
    counts.marked = counts.present + counts.late + counts.absent;
    return counts;
  }

  function getRecordDates() {
    const ids = new Set(classStudents().map((student) => student.id));
    return Object.keys(state.records)
      .filter((date) => {
        const record = state.records[date];
        return record && Object.keys(record).some((id) => ids.has(id));
      })
      .sort();
  }

  function cleanRecord(source) {
    const validIds = new Set(classStudents().map((student) => student.id));
    const clean = {};
    for (const [id, status] of Object.entries(source || {})) {
      if (validIds.has(id) && STATUSES.includes(status)) clean[id] = status;
    }
    return clean;
  }

  function setRecordLocal(date, source) {
    const clean = cleanRecord(source);
    if (Object.keys(clean).length) state.records[date] = clean;
    else delete state.records[date];
  }

  function findStudentRow(studentId) {
    return Array.from(els.studentList.querySelectorAll('.student-row'))
      .find((row) => row.dataset.id === studentId) || null;
  }

  function isBusy() {
    return pendingMarks > 0 || pendingBulk || switchingClass || editInFlight;
  }

  function handleAuthLost(message) {
    const oldUserId = currentUser ? currentUser.id : null;
    hideToast();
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
    pendingMarks = 0;
    pendingBulk = false;
    switchingClass = false;
    clearSelectionState();
    showAuth('signin', message || 'Your session ended. Sign in again.');
  }

