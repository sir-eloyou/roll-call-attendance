  /* ---------- Local storage, session, and sync status ---------- */

  function checkStorage() {
    try {
      const testKey = '__rollcall_test__';
      localStorage.setItem(testKey, '1');
      localStorage.removeItem(testKey);
      return true;
    } catch (error) {
      return false;
    }
  }

  let storageOK = checkStorage();
  let session = null;
  let currentUser = null;
  let authMode = 'signin';
  let authBusy = false;
  let memberNeedsPassword = false;
  let memberAwaitingPassword = false;
  let oauthBusy = false;
  let refreshPromise = null;
  let state = emptyState();
  let selectedDate = getTodayStr();
  let activeView = 'attendance';
  let pendingConfirm = null;
  let toastTimer = null;
  let toastCallback = null;

  // Database mode state.
  let remoteOnline = !isRemote;
  let dbAvailable = !isRemote;
  let initialSyncDone = !isRemote;
  let pendingMarks = 0;
  let pendingBulk = false;
  let addInFlight = false;
  let bulkInFlight = false;
  let bulkMode = 'new';
  let classInFlight = false;
  let switchingClass = false;
  let syncingQueue = false;
  let classDialogMode = 'create';
  let classRenameId = '';
  let memberCreateInFlight = false;
  let editingStudentId = null;
  let editInFlight = false;
  let selectionMode = false;
  const selectedStudentIds = new Set();

  // Member portal state.
  let memberSession = null;
  let memberProfileData = null;
  let memberPollTimer = null;
  let memberQrRenderedId = '';
  let memberScanSeeded = false;
  let memberScanPollBusy = false;
  const memberScanSeen = new Map();
  let memberSelectedClassId = '';
  let memberCalendarMonth = '';
  let memberEditPhotoData = '';
  let memberEditPhotoTouched = false;
  let memberProfileBusy = false;
  let memberPasswordBusy = false;

  const router = createRouter({
    routes: [
      { path: '/login' },
      { path: '/signup' },
      { path: '/attendance' },
      { path: '/history' },
      { path: '/members' },
      { path: '/classes' },
      { path: '/codes' },
      { path: '/settings' },
      { path: '/admin' },
      { path: '/me' },
      { path: '/me/history' },
      { path: '/me/profile' }
    ],
    onChange: handleRouteChange
  });

  // Teacher scanner state.
  let scanStream = null;
  let scanLoopTimer = null;
  let scanInFlight = false;
  let scanLastToken = '';
  let scanLastAt = 0;
  let scanLastRaw = '';
  let scanLastRawAt = 0;

  function emptyState() {
    return { classes: [], activeClassId: null, students: [], members: [], records: {}, dayNotes: {} };
  }

  function cacheKey() {
    return currentUser ? `${STORAGE_KEY}:${currentUser.id}` : STORAGE_KEY;
  }

  function sanitizeState(data) {
    const classes = [];
    const seenClasses = new Set();
    if (data && Array.isArray(data.classes)) {
      for (const item of data.classes) {
        if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
        const name = item.name.trim().slice(0, 60);
        const id = item.id.slice(0, 80);
        if (!name || !id || seenClasses.has(id)) continue;
        seenClasses.add(id);
        classes.push({ id, name });
      }
    }

    const students = [];
    const seenIds = new Set();
    if (data && Array.isArray(data.students)) {
      for (const item of data.students) {
        if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
        const name = item.name.trim().slice(0, 60);
        const id = item.id.slice(0, 80);
        const classId = typeof item.class_id === 'string' ? item.class_id : '';
        if (!name || !id || seenIds.has(id) || !seenClasses.has(classId)) continue;
        seenIds.add(id);
        students.push({
          id,
          name,
          class_id: classId,
          note: typeof item.note === 'string' ? item.note.trim().slice(0, 500) : '',
          member_id: typeof item.member_id === 'string' ? item.member_id : ''
        });
      }
    }

    const members = [];
    const seenMembers = new Set();
    if (data && Array.isArray(data.members)) {
      for (const item of data.members) {
        if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
        const id = item.id.slice(0, 80);
        const accessCode = typeof item.access_code === 'string' ? item.access_code : '';
        if (!id || !accessCode || seenMembers.has(id)) continue;
        seenMembers.add(id);
        members.push({ id, name: item.name.trim().slice(0, 60), access_code: accessCode });
      }
    }

    const records = {};
    if (data && data.records && typeof data.records === 'object' && !Array.isArray(data.records)) {
      for (const [date, record] of Object.entries(data.records)) {
        if (!isDateStr(date) || !record || typeof record !== 'object') continue;
        const clean = {};
        for (const [id, status] of Object.entries(record)) {
          if (seenIds.has(id) && STATUSES.includes(status)) clean[id] = status;
        }
        if (Object.keys(clean).length) records[date] = clean;
      }
    }

    const activeClassId =
      data && typeof data.activeClassId === 'string' && seenClasses.has(data.activeClassId)
        ? data.activeClassId
        : classes.length
          ? classes[0].id
          : null;

    const dayNotes = {};
    if (data && data.dayNotes && typeof data.dayNotes === 'object' && !Array.isArray(data.dayNotes)) {
      for (const [classId, notes] of Object.entries(data.dayNotes)) {
        if (!seenClasses.has(classId) || !notes || typeof notes !== 'object' || Array.isArray(notes)) continue;
        const clean = {};
        for (const [date, note] of Object.entries(notes)) {
          if (!isDateStr(date) || typeof note !== 'string') continue;
          clean[date] = note.trim().slice(0, 500);
        }
        if (Object.keys(clean).length) dayNotes[classId] = clean;
      }
    }

    return { classes, activeClassId, students, members, records, dayNotes };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(cacheKey());
      if (!raw) return emptyState();
      return sanitizeState(JSON.parse(raw));
    } catch (error) {
      return emptyState();
    }
  }

  function setSaveStatus(kind) {
    const meta = SAVE_STATES[kind] || SAVE_STATES.local;
    els.saveStatus.classList.toggle('is-error', kind === 'offline' || kind === 'local-error');
    els.saveStatus.classList.toggle('is-syncing', kind === 'connecting');
    els.saveText.textContent = meta.text;
    els.saveStatus.title = meta.title;
  }

  // Used in local-only mode.
  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      if (!storageOK) {
        storageOK = true;
        setSaveStatus('local');
      }
      return true;
    } catch (error) {
      storageOK = false;
      setSaveStatus('local-error');
      return false;
    }
  }

  // Used in database mode to keep a copy for quick and offline loading.
  function cacheState() {
    try {
      localStorage.setItem(cacheKey(), JSON.stringify(state));
      return true;
    } catch (error) {
      return false;
    }
  }

  function pendingQueueKey() {
    return `${STORAGE_KEY}:pending:${currentUser ? currentUser.id : 'anon'}`;
  }

  function loadPendingQueue() {
    try {
      const raw = localStorage.getItem(pendingQueueKey());
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }

  function savePendingQueue(queue) {
    try {
      localStorage.setItem(pendingQueueKey(), JSON.stringify(queue));
      return true;
    } catch (error) {
      return false;
    }
  }

  function enqueueAttendance(op) {
    const queue = loadPendingQueue();
    queue.push({ ...op, createdAt: new Date().toISOString() });
    savePendingQueue(queue);
  }

  async function syncPendingQueue() {
    if (!isRemote || !session || syncingQueue) return;
    const queue = loadPendingQueue();
    if (!queue.length) return;

    syncingQueue = true;
    let syncedAny = false;
    try {
      for (let index = 0; index < queue.length; index += 1) {
        const op = queue[index];
        try {
          if (op.type === 'upsert') {
            await apiRequest('attendance?on_conflict=attendance_date,student_id', {
              method: 'POST',
              headers: UPSERT_HEADERS,
              body: JSON.stringify(op.rows)
            });
          } else if (op.type === 'delete') {
            await apiRequest(`attendance?attendance_date=eq.${op.date}&student_id=in.(${op.ids.map(encodeURIComponent).join(',')})`, {
              method: 'DELETE',
              headers: DELETE_HEADERS
            });
          }
          syncedAny = true;
        } catch (error) {
          savePendingQueue(loadPendingQueue().slice(index));
          if (error && error.isAuth) {
            handleAuthLost();
            return;
          }
          markRemoteOffline();
          return;
        }
      }

      const leftover = loadPendingQueue().slice(queue.length);
      savePendingQueue(leftover);
      if (!leftover.length) {
        try {
          state = await fetchRemoteState();
          markRemoteOnline();
          cacheState();
          renderAll();
          renderClassBar();
        } catch (refreshError) {
          markRemoteOffline();
        }
      }
      if (syncedAny) showToast('Offline changes synced.');
    } finally {
      syncingQueue = false;
    }
  }

  function notifyStorageBlocked() {
    showToast('Changes are not saved. This browser is blocking local storage.');
  }

  function markRemoteOnline() {
    remoteOnline = true;
    dbAvailable = true;
    setSaveStatus('online');
  }

  function markRemoteOffline() {
    remoteOnline = false;
    setSaveStatus('offline');
  }

  function canWrite() {
    if (!isRemote || dbAvailable) return true;
    showToast(
      initialSyncDone
        ? 'Cannot reach the database. Check your connection, then reload the page.'
        : 'Still connecting to the database. Please try again in a moment.'
    );
    return false;
  }

