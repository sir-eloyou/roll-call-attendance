  /* ---------- Supabase data access ---------- */

  async function apiRequest(path, options = {}) {
    const token = isRemote ? await ensureFreshSession() : apiKey;
    const headers = {
      apikey: apiKey,
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    };

    let response;
    try {
      response = await fetch(`${apiBase}/${path}`, { ...options, headers });
    } catch (error) {
      throw new Error('Could not reach the database.');
    }

    if (!response.ok) {
      let detail = '';
      try {
        detail = await response.text();
      } catch (error) {
        detail = '';
      }
      const error = new Error(`Database error ${response.status}${detail ? `: ${detail.slice(0, 240)}` : ''}`);
      error.status = response.status;
      throw error;
    }

    if (response.status === 204) return null;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  async function rpcRequest(name, body, options = {}) {
    const headers = {
      apikey: apiKey,
      'Content-Type': 'application/json'
    };
    let token = '';
    if (options.auth === 'teacher') token = await ensureFreshSession();
    else if (options.token) token = options.token;
    if (token) headers.Authorization = `Bearer ${token}`;

    let response;
    try {
      response = await fetch(`${apiBase}/rpc/${name}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body || {})
      });
    } catch (error) {
      throw new Error('Could not reach the server. Check your internet connection.');
    }

    let data = null;
    try {
      const text = await response.text();
      data = text ? JSON.parse(text) : null;
    } catch (error) {
      data = null;
    }

    if (!response.ok) {
      const raw = (data && (data.message || data.error_description || data.error || data.msg)) || '';
      const error = new Error(raw || `Request failed (${response.status}).`);
      error.status = response.status;
      if (response.status === 401 && options.auth === 'teacher') error.isAuth = true;
      throw error;
    }

    return data;
  }

  function formatMemberCode(code) {
    const clean = String(code || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
  }

  function attendanceRow(date, studentId, status) {
    return {
      attendance_date: date,
      student_id: studentId,
      status,
      updated_at: new Date().toISOString()
    };
  }

  async function fetchRemoteState() {
    const [classRows, studentRows, attendanceRows, dayNoteRows, memberRows] = await Promise.all([
      apiRequest('classes?select=id,name,created_at&order=created_at.asc,id.asc'),
      apiRequest('students?select=id,name,note,class_id,member_id,created_at&order=created_at.asc,id.asc'),
      apiRequest('attendance?select=attendance_date,student_id,status'),
      apiRequest('day_notes?select=class_id,note_date,note'),
      apiRequest('members?select=id,name,access_code,username,address,photo_url&order=created_at.asc')
    ]);

    let classes = (Array.isArray(classRows) ? classRows : []).map((row) => ({
      id: row.id,
      name: row.name
    }));

    // A new account starts with one class, so the roll book is ready to use.
    if (!classes.length) {
      const id = makeId();
      await apiRequest('classes', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ id, name: DEFAULT_CLASS_NAME })
      });
      classes = [{ id, name: DEFAULT_CLASS_NAME }];
    }

    const classIds = new Set(classes.map((item) => item.id));
    const students = (Array.isArray(studentRows) ? studentRows : [])
      .filter((row) => classIds.has(row.class_id))
      .map((row) => ({
        id: row.id,
        name: row.name,
        class_id: row.class_id,
        note: row.note || '',
        member_id: row.member_id || ''
      }));

    const members = (Array.isArray(memberRows) ? memberRows : [])
      .filter((row) => row && typeof row.id === 'string' && typeof row.access_code === 'string')
      .map((row) => ({
        id: row.id,
        name: row.name || '',
        access_code: row.access_code,
        username: row.username || '',
        address: row.address || '',
        photo: row.photo_url || ''
      }));

    const validIds = new Set(students.map((student) => student.id));
    const records = {};

    const dayNotes = {};
    if (Array.isArray(dayNoteRows)) {
      for (const row of dayNoteRows) {
        if (!classIds.has(row.class_id) || !isDateStr(row.note_date)) continue;
        if (!dayNotes[row.class_id]) dayNotes[row.class_id] = {};
        dayNotes[row.class_id][row.note_date] = row.note || '';
      }
    }

    if (Array.isArray(attendanceRows)) {
      for (const row of attendanceRows) {
        if (!validIds.has(row.student_id) || !STATUSES.includes(row.status) || !isDateStr(row.attendance_date)) continue;
        if (!records[row.attendance_date]) records[row.attendance_date] = {};
        records[row.attendance_date][row.student_id] = row.status;
      }
    }

    const previousActive = state.activeClassId;
    const activeClassId = classIds.has(previousActive) ? previousActive : (classes[0] ? classes[0].id : '');

    return { classes, activeClassId, students, members, records, dayNotes };
  }

