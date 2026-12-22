'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  api,
  clearSession,
  readSession,
  readActiveClassId,
  rememberActiveClass,
  rpc
} from '../lib/supabase-client.js';
import { loadClassesData } from '../lib/classes.js';
import AppHeader from './AppHeader.jsx';

export default function MembersScreen() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [activeClassId, setActiveClassId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(null);
  const [editName, setEditName] = useState('');
  const [editNote, setEditNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [records, setRecords] = useState({});
  const PAGE_SIZE = 50;

  const load = useCallback(async () => {
    try {
      setError('');
      const data = await loadClassesData();
      const rows = await api.get('attendance?select=attendance_date,student_id,status');
      const map = {};
      for (const row of Array.isArray(rows) ? rows : []) {
        if (!row || !row.attendance_date || !row.student_id || !row.status) continue;
        if (!map[row.attendance_date]) map[row.attendance_date] = {};
        map[row.attendance_date][row.student_id] = row.status;
      }
      setClasses(data.classes);
      setStudents(data.students);
      setRecords(map);
      setActiveClassId((current) => {
        if (current && data.classes.some((item) => item.id === current)) return current;
        const cached = readActiveClassId();
        if (cached && data.classes.some((item) => item.id === cached)) return cached;
        return data.classes.length ? data.classes[0].id : '';
      });
    } catch (loadError) {
      if (loadError && loadError.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
        return;
      }
      setError('Could not load members. ' + (loadError && loadError.message ? loadError.message : ''));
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
    setPage(1);
  }, [activeClassId]);

  const classStudents = students
    .filter((s) => s.class_id === activeClassId)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));

  const totalPages = Math.max(1, Math.ceil(classStudents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedStudents = classStudents.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const activeClass = classes.find((c) => c.id === activeClassId);

  function startEdit(student) {
    setEditing(student.id);
    setEditName(student.name);
    setEditNote(student.note || '');
    setError('');
    setNotice('');
  }

  async function saveEdit(event) {
    event.preventDefault();
    if (!editing) return;
    const student = students.find((item) => item.id === editing);
    if (!student) return;
    const name = editName.trim().replace(/\s+/g, ' ');
    const note = editNote.trim().slice(0, 500);
    if (!name) { setError('Please enter the member name.'); return; }
    const duplicate = classStudents.some(
      (item) => item.id !== editing && item.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) { setError('Another member in this class has this name.'); return; }
    if (name === student.name && note === (student.note || '')) {
      setEditing(null);
      return;
    }
    setBusy(true);
    try {
      await api.update('students?id=eq.' + encodeURIComponent(editing), { name, note });
      if (student.member_id && name !== student.name) {
        await api.update(
          'students?member_id=eq.' + encodeURIComponent(student.member_id) + '&id=neq.' + encodeURIComponent(editing),
          { name }
        );
        await api.update('members?id=eq.' + encodeURIComponent(student.member_id), { name });
      }
      setNotice(name + ' updated.');
      setEditing(null);
      await load();
    } catch (err) {
      if (err && err.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
        return;
      }
      setError('Could not save the changes. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(memberId, memberName) {
    if (!memberId) return;
    if (!window.confirm(`Reset password for ${memberName}? They will create a new one at sign in.`)) return;
    setError('');
    setNotice('');
    try {
      const data = await rpc('teacher_reset_member_password', { p_member_id: memberId }, { auth: 'teacher' });
      if (data && data.error) {
        setError(data.error);
        return;
      }
      setNotice(`Password reset for ${memberName}. They will create a new one at sign in.`);
    } catch (err) {
      if (err && err.isAuth) {
        clearSession();
        router.replace('/login');
        return;
      }
      setError('Could not reset the password. Check your connection and try again.');
    }
  }

  async function removeMember(student) {
    const ok = window.confirm(
      `Remove ${student.name}?\n\nTheir attendance records will also be removed. This cannot be undone.`
    );
    if (!ok) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      let accountWarning = false;
      const removed = await api.remove('students?id=eq.' + encodeURIComponent(student.id));
      if (Array.isArray(removed) && !removed.length) {
        setError('The database did not delete this member. Check the delete rule in Supabase.');
        return;
      }
      if (student.member_id) {
        try {
          const left = await api.get(
            'students?select=id&member_id=eq.' + encodeURIComponent(student.member_id) + '&limit=1'
          );
          if (!Array.isArray(left) || !left.length) {
            await api.remove('members?id=eq.' + encodeURIComponent(student.member_id));
          }
        } catch (e) {
          accountWarning = true;
        }
      }
      setNotice(accountWarning
        ? `${student.name} removed, but their sign-in account could not be deleted.`
        : `${student.name} removed from the class or quorum.`);
      await load();
    } catch (err) {
      if (err && err.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
        return;
      }
      setError('Could not remove the member. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportCsv() {
    const rows = [['Name', 'Note', 'Has code', 'Present', 'Late', 'Absent', 'Meetings']];
    for (const student of classStudents) {
      const counts = { present: 0, late: 0, absent: 0 };
      let meetings = 0;
      for (const date of Object.keys(records)) {
        const status = records[date] && records[date][student.id];
        if (status === 'present' || status === 'late' || status === 'absent') {
          counts[status] += 1;
          meetings += 1;
        }
      }
      rows.push([
        student.name,
        student.note || '',
        student.member_id ? 'Yes' : 'No',
        counts.present,
        counts.late,
        counts.absent,
        meetings
      ]);
    }
    const csvCell = (value) => {
      let text = String(value ?? '');
      if (/^[=+\-@]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const csv = '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `members-${(activeClass && activeClass.name) || 'class'}.csv`);
  }

  if (!session) return null;

  return (
    <div className="page">
      <AppHeader
        classes={classes}
        activeClassId={activeClassId}
        onPickClass={setActiveClassId}
        activeTab="Members"
        email={session.email}
        onSignOut={() => { clearSession(); router.replace('/login'); }}
      />
      <div className="page-inner">
        <main style={{ padding: '24px 16px 64px' }}>
          <section className="intro" aria-labelledby="membersPageTitle">
            <div className="intro-copy">
              <p className="eyebrow">Roster</p>
              <h1 id="membersPageTitle">Members <em>in this class or quorum</em></h1>
              <p className="lede">Edit a name, reset a password, or remove a member. Attendance marks stay with each member.</p>
            </div>
            <a className="btn btn-primary" href="/attendance">Add members</a>
            <button type="button" className="btn btn-soft" onClick={exportCsv} disabled={!classStudents.length}>
              Export CSV
            </button>
          </section>

          {error ? <p className="small-note is-error" role="alert">{error}</p> : null}
          {notice ? <p className="small-note" role="status">{notice}</p> : null}

          <section className="panel page-panel" aria-labelledby="membersListTitle" style={{ marginTop: 16 }}>
            <div className="panel-head">
              <div>
                <h2 id="membersListTitle">Member list</h2>
                <p>
                  {activeClass
                    ? `${classStudents.length} member${classStudents.length === 1 ? '' : 's'} in ${activeClass.name}.`
                    : 'No class or quorum selected.'}
                </p>
              </div>
            </div>

            {loading ? (
              <p className="small-note">Loading members…</p>
            ) : classStudents.length ? (
              <>
                <div className="page-list">
                {pagedStudents.map((student) => (
                  <div className="page-list-row" key={student.id}>
                    <div className="page-list-main">
                      <strong>{student.name}</strong>
                      {student.note ? <span className="page-list-note">{student.note}</span> : null}
                      {student.member_id ? <span className="page-list-badge">Has code</span> : null}
                    </div>
                    <div className="page-list-actions">
                      <button className="btn btn-soft btn-sm" type="button" onClick={() => startEdit(student)}>Edit</button>
                      {student.member_id ? (
                        <button className="btn btn-ghost btn-sm" type="button" onClick={() => resetPassword(student.member_id, student.name)}>
                          Reset password
                        </button>
                      ) : null}
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => removeMember(student)} disabled={busy}>
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {totalPages > 1 ? (
                <div className="pagination" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-soft btn-sm" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                    Previous
                  </button>
                  <span className="small-note">Page {safePage} of {totalPages} ({classStudents.length} members)</span>
                  <button type="button" className="btn btn-soft btn-sm" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                    Next
                  </button>
                </div>
              ) : null}
              </>
            ) : (
              <p className="small-note">No members yet. Add them from the attendance page.</p>
            )}
          </section>

          {editing ? (
            <section className="panel page-panel" aria-labelledby="editMemberTitle" style={{ marginTop: 16 }}>
              <div className="panel-head">
                <div>
                  <h2 id="editMemberTitle">Edit member</h2>
                  <p>Change the name or note for this member.</p>
                </div>
              </div>
              <form onSubmit={saveEdit} noValidate>
                <div className="field">
                  <label htmlFor="edit-member-name">Member name</label>
                  <input id="edit-member-name" type="text" value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={60} autoFocus />
                </div>
                <div className="field">
                  <label htmlFor="edit-member-note">Note <span className="optional">Optional</span></label>
                  <textarea id="edit-member-note" rows={2} value={editNote} onChange={(e) => setEditNote(e.target.value)} maxLength={500} />
                </div>
                <div className="form-actions">
                  <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
                  <button className="btn btn-ghost" type="button" onClick={() => setEditing(null)}>Cancel</button>
                </div>
              </form>
            </section>
          ) : null}
        </main>
      </div>
    </div>
  );
}
