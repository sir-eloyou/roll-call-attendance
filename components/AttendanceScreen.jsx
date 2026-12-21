'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  api,
  clearSession,
  makeId,
  readSession,
  readActiveClassId,
  rememberActiveClass
} from '../lib/supabase-client.js';
import { loadClassesData } from '../lib/classes.js';
import AppHeader from './AppHeader.jsx';

const STATUSES = ['present', 'late', 'absent'];
const STATUS_LABELS = { present: 'Present', late: 'Late', absent: 'Absent', unmarked: 'Not marked' };

function todayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function isDateStr(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function shiftDate(value, delta) {
  const date = new Date(value + 'T00:00:00');
  date.setDate(date.getDate() + delta);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatDate(value) {
  return new Date(value + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });
}

function initials(name) {
  return String(name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

function StatusIcon({ status }) {
  if (status === 'present') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="m8.5 12 2.5 2.5 4.5-5" />
      </svg>
    );
  }
  if (status === 'late') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" /><path d="m9 9 6 6m0-6-6 6" />
    </svg>
  );
}

export default function AttendanceScreen() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [records, setRecords] = useState({});
  const [dayNotes, setDayNotes] = useState({});
  const [activeClassId, setActiveClassId] = useState('');
  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState({});
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('name');
  const [addName, setAddName] = useState('');
  const [addError, setAddError] = useState('');
  const [adding, setAdding] = useState(false);
  const [noteValue, setNoteValue] = useState('');
  const [noteReady, setNoteReady] = useState(false);
  const noteTimer = useRef(null);

  const load = useCallback(async () => {
    try {
      setError('');
      const data = await loadClassesData();
      const [attendanceRows, noteRows] = await Promise.all([
        api.get('attendance?select=attendance_date,student_id,status'),
        api.get('day_notes?select=class_id,note_date,note')
      ]);
      const map = {};
      for (const row of Array.isArray(attendanceRows) ? attendanceRows : []) {
        if (!row || !row.attendance_date || !row.student_id || !row.status) continue;
        if (!map[row.attendance_date]) map[row.attendance_date] = {};
        map[row.attendance_date][row.student_id] = row.status;
      }
      const notes = {};
      for (const row of Array.isArray(noteRows) ? noteRows : []) {
        if (!row || !row.class_id || !row.note_date) continue;
        if (!notes[row.class_id]) notes[row.class_id] = {};
        notes[row.class_id][row.note_date] = row.note || '';
      }
      setClasses(data.classes);
      setStudents(data.students);
      setRecords(map);
      setDayNotes(notes);
      setActiveClassId((current) => {
        if (current && data.classes.some((item) => item.id === current)) return current;
        const cached = readActiveClassId();
        if (cached && data.classes.some((item) => item.id === cached)) return cached;
        return data.classes.length ? data.classes[0].id : '';
      });
      const query = new URLSearchParams(window.location.search).get('date');
      if (isDateStr(query)) setSelectedDate(query);
      setNoteReady(false);
    } catch (loadError) {
      if (loadError && loadError.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
        return;
      }
      setError('Could not load attendance. ' + (loadError && loadError.message ? loadError.message : ''));
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const current = readSession();
    if (!current) {
      router.replace('/login');
      return;
    }
    setSession(current);
    load();
  }, [router, load]);

  useEffect(() => {
    if (activeClassId) rememberActiveClass(activeClassId);
  }, [activeClassId]);

  useEffect(() => {
    setNoteValue((dayNotes[activeClassId] && dayNotes[activeClassId][selectedDate]) || '');
    setNoteReady(true);
  }, [activeClassId, selectedDate, dayNotes]);

  useEffect(() => {
    if (!noteReady || !activeClassId) return undefined;
    const saved = (dayNotes[activeClassId] && dayNotes[activeClassId][selectedDate]) || '';
    if (noteValue === saved) return undefined;
    const timer = setTimeout(() => {
      saveNote(noteValue);
    }, 600);
    noteTimer.current = timer;
    return () => clearTimeout(timer);
  }, [noteValue, noteReady, activeClassId, selectedDate, dayNotes]);

  const classStudents = students.filter((s) => s.class_id === activeClassId);
  const record = records[selectedDate] || {};

  const counts = { present: 0, late: 0, absent: 0, unmarked: 0, marked: 0 };
  for (const student of classStudents) {
    const status = record[student.id];
    if (STATUSES.includes(status)) counts[status] += 1;
    else counts.unmarked += 1;
  }
  counts.marked = counts.present + counts.late + counts.absent;
  const total = classStudents.length;
  const activeClass = classes.find((c) => c.id === activeClassId);
  const isToday = selectedDate === todayStr();

  const statusRank = { present: 0, late: 1, absent: 2, unmarked: 3 };
  const visibleStudents = classStudents
    .filter((student) => !search.trim() || student.name.toLowerCase().includes(search.trim().toLowerCase()))
    .slice()
    .sort((a, b) => {
      if (sort === 'status') {
        const as = STATUSES.includes(record[a.id]) ? record[a.id] : 'unmarked';
        const bs = STATUSES.includes(record[b.id]) ? record[b.id] : 'unmarked';
        const diff = statusRank[as] - statusRank[bs];
        if (diff !== 0) return diff;
      }
      return a.name.localeCompare(b.name);
    });

  function pickDate(next) {
    if (!isDateStr(next)) return;
    if (next > todayStr()) {
      setNotice('You cannot take attendance for a future day.');
      return;
    }
    setSelectedDate(next);
    try {
      window.history.replaceState(null, '', '/attendance?date=' + encodeURIComponent(next));
    } catch (e) {}
    setNotice('');
  }

  async function setStatus(studentId, status) {
    if (!STATUSES.includes(status)) return;
    if (record[studentId] === status) return;
    const date = selectedDate;
    const previous = records[date] || {};
    setRecords((current) => ({
      ...current,
      [date]: { ...(current[date] || {}), [studentId]: status }
    }));
    setPending((current) => ({ ...current, [studentId]: true }));
    try {
      await api.upsert('attendance?on_conflict=attendance_date,student_id', {
        attendance_date: date,
        student_id: studentId,
        status,
        updated_at: new Date().toISOString()
      });
    } catch (saveError) {
      if (saveError && saveError.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
        return;
      }
      setRecords((current) => {
        const next = { ...current, [date]: { ...(current[date] || {}) } };
        if (previous[studentId]) next[date][studentId] = previous[studentId];
        else delete next[date][studentId];
        return next;
      });
      setNotice('Could not save that mark. Check your connection and try again.');
    } finally {
      setPending((current) => {
        const next = { ...current };
        delete next[studentId];
        return next;
      });
    }
  }

  async function markAllPresent() {
    if (!total) return;
    if (classStudents.every((student) => record[student.id] === 'present')) return;
    const date = selectedDate;
    const previous = { ...record };
    const next = { ...record };
    for (const student of classStudents) next[student.id] = 'present';
    setRecords((current) => ({ ...current, [date]: next }));
    try {
      await api.upsert(
        'attendance?on_conflict=attendance_date,student_id',
        classStudents.map((student) => ({
          attendance_date: date,
          student_id: student.id,
          status: 'present',
          updated_at: new Date().toISOString()
        }))
      );
      setNotice(`All ${total} ${total === 1 ? 'member' : 'members'} marked present.`);
    } catch (saveError) {
      if (saveError && saveError.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
        return;
      }
      setRecords((current) => ({ ...current, [date]: previous }));
      setNotice('Could not mark everyone present. Check your connection and try again.');
    }
  }

  async function clearDay() {
    if (!counts.marked) return;
    if (!window.confirm('Clear all marks for this day? Every member will go back to Not marked.')) return;
    const date = selectedDate;
    const previous = { ...record };
    const next = { ...records };
    next[date] = {};
    setRecords(next);
    const ids = classStudents.map((student) => student.id);
    try {
      if (ids.length) {
        await api.remove(
          'attendance?attendance_date=eq.' + encodeURIComponent(date) +
          '&student_id=in.(' + ids.map(encodeURIComponent).join(',') + ')'
        );
      }
      setNotice('All marks cleared for this day.');
    } catch (saveError) {
      if (saveError && saveError.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
        return;
      }
      setRecords((current) => ({ ...current, [date]: previous }));
      setNotice('Could not clear the marks. Check your connection and try again.');
    }
  }

  async function saveNote(value) {
    const cls = activeClassId;
    const date = selectedDate;
    if (!cls) return;
    const note = value.trim().slice(0, 500);
    setDayNotes((current) => {
      const next = { ...current, [cls]: { ...(current[cls] || {}) } };
      if (note) next[cls][date] = note;
      else delete next[cls][date];
      return next;
    });
    try {
      if (note) {
        await api.upsert('day_notes?on_conflict=class_id,note_date', {
          class_id: cls,
          note_date: date,
          note,
          updated_at: new Date().toISOString()
        });
      } else {
        await api.remove(
          'day_notes?class_id=eq.' + encodeURIComponent(cls) +
          '&note_date=eq.' + encodeURIComponent(date)
        );
      }
    } catch (saveError) {
      if (saveError && saveError.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
      }
    }
  }

  async function addMember(event) {
    event.preventDefault();
    if (adding) return;
    const name = addName.trim().replace(/\s+/g, ' ');
    setAddError('');
    setNotice('');
    if (!name) {
      setAddError('Please enter the member name.');
      return;
    }
    if (!activeClassId) {
      setAddError('Create a class or quorum first, then add members to it.');
      return;
    }
    if (classStudents.some((student) => student.name.toLowerCase() === name.toLowerCase())) {
      setAddError('A member with this name is already in this class or quorum.');
      return;
    }
    setAdding(true);
    try {
      await api.insert('students', { id: makeId(), name, class_id: activeClassId });
      setAddName('');
      setNotice(name + ' added to the class or quorum.');
      await load();
      setNoteReady(false);
    } catch (saveError) {
      if (saveError && saveError.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
        return;
      }
      setAddError('Could not add the member. Check your connection and try again.');
    } finally {
      setAdding(false);
    }
  }

  if (!session) return null;

  return (
    <div className="page">
      <AppHeader
        classes={classes}
        activeClassId={activeClassId}
        onPickClass={setActiveClassId}
        activeTab="Take attendance"
        email={session.email}
        onSignOut={() => { clearSession(); router.replace('/login'); }}
      />
      <div className="page-inner">
        <main>
          <section className="intro" aria-labelledby="attendanceTitle">
            <div className="intro-copy">
              <p className="eyebrow">{isToday ? 'Today' : formatDate(selectedDate)}</p>
              <h1 id="attendanceTitle">
                Who's in class or quorum <em>{isToday ? 'today?' : 'on this day?'}</em>
              </h1>
              <p className="lede">Tap a name to mark present, late, or absent. Your changes save as you go.</p>
            </div>
            <a
              className="btn export-cta"
              href={'/#/attendance?date=' + encodeURIComponent(selectedDate)}
              title="Open the PDF export on the old attendance screen"
            >
              <span>Download PDF</span>
            </a>
          </section>

          <section className="stats" aria-label="Attendance summary for the selected day">
            <article className="stat stat-total"><div><span className="stat-label">Total members</span><strong>{total}</strong></div></article>
            <article className="stat stat-present"><div><span className="stat-label">Present</span><strong>{counts.present}</strong></div></article>
            <article className="stat stat-late"><div><span className="stat-label">Late</span><strong>{counts.late}</strong></div></article>
            <article className="stat stat-absent"><div><span className="stat-label">Absent</span><strong>{counts.absent}</strong></div></article>
            <article className="stat stat-unmarked"><div><span className="stat-label">Not marked</span><strong>{counts.unmarked}</strong></div></article>
          </section>

          <section className="controls" aria-label="Attendance controls">
            <div className="date-nav" aria-label="Choose a day">
              <button className="icon-btn" type="button" aria-label="Previous day" onClick={() => pickDate(shiftDate(selectedDate, -1))}>‹</button>
              <label className="date-field">
                <span className="sr-only">Choose a date</span>
                <input type="date" aria-label="Choose a date" value={selectedDate} max={todayStr()} onChange={(event) => pickDate(event.target.value)} />
              </label>
              <button className="icon-btn" type="button" aria-label="Next day" onClick={() => pickDate(shiftDate(selectedDate, 1))} disabled={selectedDate >= todayStr()}>›</button>
              <button className="btn btn-today" type="button" onClick={() => pickDate(todayStr())}>Today</button>
            </div>
          </section>

          {error ? <p className="small-note is-error" role="alert">{error}</p> : null}
          {notice ? <p className="small-note" role="status">{notice}</p> : null}

          {loading ? (
            <p className="small-note">Loading attendance…</p>
          ) : (
            <div className="board-layout">
              <section className="panel roll-panel" aria-labelledby="rollTitle">
                <div className="panel-head">
                  <div>
                    <h2 id="rollTitle">Attendance roll</h2>
                    <p>{activeClass ? activeClass.name : 'Pick a class or quorum.'} · {formatDate(selectedDate)}</p>
                  </div>
                  <div className="panel-actions">
                    <button className="btn btn-soft" type="button" onClick={markAllPresent} disabled={!total}>All present</button>
                    <button className="btn btn-ghost" type="button" onClick={clearDay} disabled={!counts.marked}>Clear</button>
                  </div>
                </div>

                <div className="roll-tools">
                  <input type="search" placeholder="Search members by name" aria-label="Search members" value={search} onChange={(event) => setSearch(event.target.value)} />
                  <select aria-label="Sort members" value={sort} onChange={(event) => setSort(event.target.value)}>
                    <option value="name">Sort by name</option>
                    <option value="status">Sort by status</option>
                  </select>
                </div>

                <div className="progress-wrap">
                  <div className="progress-track" aria-hidden="true">
                    <span className="progress-fill" style={{ width: total ? Math.round((counts.marked / total) * 100) + '%' : '0%' }} />
                  </div>
                  <span className="progress-label">{counts.marked} of {total} marked</span>
                </div>

                <div className="day-note" hidden={!activeClassId}>
                  <label htmlFor="dayNote">Day note <span className="optional">Optional</span></label>
                  <textarea
                    id="dayNote"
                    rows={2}
                    maxLength={500}
                    placeholder="Add a note for this day"
                    value={noteValue}
                    onChange={(event) => setNoteValue(event.target.value)}
                  />
                </div>

                <ul className="student-list" aria-label="Members">
                  {visibleStudents.map((student) => {
                    const status = STATUSES.includes(record[student.id]) ? record[student.id] : 'unmarked';
                    return (
                      <li className={'student-row' + (pending[student.id] ? ' is-pending' : '')} key={student.id} data-status={status}>
                        <div className="student-top">
                          <span className="avatar" aria-hidden="true">{initials(student.name)}</span>
                          <div className="student-text">
                            <p className="student-name">{student.name}</p>
                            <p className="student-meta"><span className="meta-status">{STATUS_LABELS[status]}</span></p>
                            {student.note ? <p className="student-note">{student.note}</p> : null}
                          </div>
                        </div>
                        <div className="status-group" role="group" aria-label={'Attendance for ' + student.name}>
                          {STATUSES.map((value) => (
                            <button
                              className={'status-btn' + (status === value ? ' is-active' : '')}
                              key={value}
                              type="button"
                              aria-pressed={status === value}
                              title={'Mark ' + student.name + ' ' + STATUS_LABELS[value].toLowerCase()}
                              onClick={() => setStatus(student.id, value)}
                            >
                              <StatusIcon status={value} />
                              <span>{STATUS_LABELS[value]}</span>
                            </button>
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {!visibleStudents.length ? (
                  <p className="empty-filter">
                    {classStudents.length ? 'No members match your search.' : 'No members yet. Add your first member on the right.'}
                  </p>
                ) : null}
              </section>

              <aside className="side-panel" aria-label="Add members">
                <section className="panel add-panel">
                  <div className="side-heading">
                    <h2>Add a member</h2>
                  </div>
                  <p className="side-copy">Build your class or quorum list. You can add more at any time.</p>
                  <form onSubmit={addMember} noValidate>
                    <div className={'field' + (addError ? ' has-error' : '')}>
                      <label htmlFor="studentName">Member name</label>
                      <input
                        id="studentName"
                        type="text"
                        placeholder="e.g. Maya Chen"
                        maxLength={60}
                        autoComplete="off"
                        value={addName}
                        onChange={(event) => setAddName(event.target.value)}
                      />
                    </div>
                    {addError ? <p className="form-error" role="alert">{addError}</p> : null}
                    <button className="btn btn-primary btn-block" type="submit" disabled={adding}>
                      {adding ? 'Adding…' : 'Add to class or quorum'}
                    </button>
                  </form>
                </section>
              </aside>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
