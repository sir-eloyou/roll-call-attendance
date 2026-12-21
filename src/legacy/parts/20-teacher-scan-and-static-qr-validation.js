  /* ---------- Teacher scan and static QR validation ---------- */

  function setScanResult(kind, title, text) {
    if (els.scanResult) els.scanResult.dataset.state = kind || 'ready';
    if (els.scanResultTitle) els.scanResultTitle.textContent = title || '';
    if (els.scanResultText) els.scanResultText.textContent = text || '';
  }

  function showScanError(message) {
    if (!els.scanError) return;
    els.scanError.textContent = message || '';
    els.scanError.hidden = !message;
  }

  function openScanDialog() {
    const cls = activeClass();
    if (!cls) {
      showToast('Create a class or quorum first.');
      return;
    }
    hideToast();
    showScanError('');
    els.scanClass.innerHTML = state.classes.map((item) =>
      `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`
    ).join('');
    els.scanClass.value = cls.id;
    const today = getTodayStr();
    els.scanDate.max = today;
    els.scanDate.value = selectedDate <= today ? selectedDate : today;
    els.scanStatus.value = 'present';
    setScanResult('ready', 'Ready to scan', "Scan the member's permanent QR code from their ID card.");
    els.scanPlaceholder.hidden = false;
    els.scanStartBtn.hidden = false;
    els.scanStopBtn.hidden = true;
    if (typeof els.scanDialog.showModal === 'function') {
      els.scanDialog.showModal();
      document.body.classList.add('modal-open');
    }
  }

  function stopScanCamera(updateUi = true) {
    if (scanLoopTimer) {
      clearTimeout(scanLoopTimer);
      scanLoopTimer = null;
    }
    if (scanStream) {
      scanStream.getTracks().forEach((track) => track.stop());
      scanStream = null;
    }
    if (els.scanVideo) {
      try { els.scanVideo.pause(); } catch (error) { /* Pause is optional. */ }
      els.scanVideo.srcObject = null;
    }
    if (updateUi) {
      if (els.scanPlaceholder) els.scanPlaceholder.hidden = false;
      if (els.scanStartBtn) els.scanStartBtn.hidden = false;
      if (els.scanStopBtn) els.scanStopBtn.hidden = true;
    }
  }

  function scanLoop() {
    if (scanLoopTimer) clearTimeout(scanLoopTimer);
    scanLoopTimer = setTimeout(() => {
      if (!scanStream || !els.scanDialog || !els.scanDialog.open) return;
      if (!scanInFlight && els.scanVideo && els.scanVideo.readyState >= 2) {
        const video = els.scanVideo;
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (width && height) {
          const scale = Math.min(1, 720 / Math.max(width, height));
          const canvas = els.scanCanvas;
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const result = jsQR(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' });
            if (result && result.data) handleScannedPass(result.data);
          }
        }
      }
      scanLoop();
    }, 180);
  }

  async function startScanCamera() {
    showScanError('');
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      showScanError('The camera is not available in this browser. Open the site in a browser that allows camera access.');
      return;
    }
    try {
      stopScanCamera(false);
      scanStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      els.scanVideo.srcObject = scanStream;
      await els.scanVideo.play();
      els.scanPlaceholder.hidden = true;
      els.scanStartBtn.hidden = true;
      els.scanStopBtn.hidden = false;
      setScanResult('ready', 'Scanning…', 'Hold the member pass inside the frame.');
      scanLoop();
    } catch (error) {
      stopScanCamera();
      const denied = error && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
      showScanError(denied
        ? 'Camera access was blocked. Allow camera access in your browser and try again.'
        : 'Could not open the camera. Check that another app is not using it.');
    }
  }

  async function handleScannedPass(raw) {
    const text = String(raw || '').trim();
    if (!text) return;
    const now = Date.now();
    if (text === scanLastRaw && now - scanLastRawAt < 1500) return;
    scanLastRaw = text;
    scanLastRawAt = now;

    const match = text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    if (!match) {
      setScanResult('error', 'Not a member pass', 'Ask the member to show the QR pass from their Roll Call profile.');
      return;
    }
    const token = match[0];
    if (scanInFlight || (token === scanLastToken && now - scanLastAt < 1800)) return;
    scanLastToken = token;
    scanLastAt = now;
    scanInFlight = true;

    const classId = els.scanClass.value;
    const date = els.scanDate.value;
    const status = els.scanStatus.value === 'late' ? 'late' : 'present';
    if (!classId) {
      scanInFlight = false;
      showScanError('Choose a class or quorum first.');
      return;
    }
    if (!isDateStr(date)) {
      scanInFlight = false;
      showScanError('Choose the meeting date first.');
      return;
    }
    showScanError('');
    setScanResult('checking', 'Checking pass…', 'Please wait.');

    try {
      const data = await rpcRequest('claim_attendance_by_qr', {
        p_token: token,
        p_class_id: classId,
        p_date: date,
        p_status: status
      }, { auth: 'teacher' });

      if (data && data.ok) {
        if (!state.records[date]) state.records[date] = {};
        state.records[date][data.student_id] = data.status;
        cacheState();
        renderAll();
        setScanResult('success', data.message || 'Attendance recorded.', 'Pass accepted. You can scan the next member.');
        showToast(data.message || 'Attendance recorded.');
      } else {
        const code = data && data.code;
        const message = (data && data.message) || 'Could not record attendance.';
        if (code === 'already_marked' && data.student_id) {
          if (!state.records[date]) state.records[date] = {};
          state.records[date][data.student_id] = data.status;
          cacheState();
          renderAll();
          setScanResult('warn', message, 'No change was made.');
        } else {
          setScanResult('error', message, code === 'not_in_class' ? 'Choose the right class or quorum.' : 'No attendance was recorded.');
        }
        showToast(message);
      }
    } catch (error) {
      if (error && error.isAuth) {
        handleAuthLost();
        return;
      }
      setScanResult('error', 'Could not check the pass.', (error && error.message) || 'Check your connection and try again.');
    } finally {
      scanInFlight = false;
    }
  }

