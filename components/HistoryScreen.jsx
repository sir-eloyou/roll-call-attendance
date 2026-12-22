'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, clearSession, readSession, readActiveClassId, rememberActiveClass } from '../lib/supabase-client.js';
import { loadClassesData } from '../lib/classes.js';
import { buildAttendancePdf } from '../lib/pdf-report.js';
import AppHeader from './AppHeader.jsx';

function todayStr() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function parseDate(value) {
  return new Date(value + 'T00:00:00');
}

export default function HistoryScreen() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [records, setRecords] = useState({});
  const [activeClassId, setActiveClassId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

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
      setError('Could not load history. ' + (loadError && loadError.message ? loadError.message : ''));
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

  const classStudents = students.filter((s) => s.class_id === activeClassId);
  const studentIds = new Set(classStudents.map((s) => s.id));

  const dates = Object.keys(records)
    .filter((date) => records[date] && Object.keys(records[date]).some((id) => studentIds.has(id)))
    .sort()
    .reverse();

  const today = todayStr();
  const activeClass = classes.find((c) => c.id === activeClassId);

  function countsFor(date) {
    const record = records[date] || {};
    const counts = { present: 0, late: 0, absent: 0, unmarked: 0, marked: 0 };
    for (const student of classStudents) {
      const status = record[student.id];
      if (status === 'present' || status === 'late' || status === 'absent') counts[status] += 1;
      else counts.unmarked += 1;
    }
    counts.marked = counts.present + counts.late + counts.absent;
    return counts;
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
    const rows = [['Date', 'Present', 'Late', 'Absent', 'Not marked', 'In class %']];
    for (const date of dates.slice().reverse()) {
      const c = countsFor(date);
      const rate = c.marked ? Math.round(((c.present + c.late) / c.marked) * 100) : 0;
      rows.push([date, c.present, c.late, c.absent, c.unmarked, rate + '%']);
    }
    const csvCell = (value) => {
      let text = String(value ?? '');
      if (/^[=+\-@]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const csv = '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `history-${(activeClass && activeClass.name) || 'class'}.csv`);
  }

  function exportPdf() {
    setExporting(true);
    const ascending = dates.slice().reverse();
    let bytes;
    try {
      bytes = buildAttendancePdf({
        className: (activeClass && activeClass.name) || 'Class',
        students: classStudents,
        dates: ascending,
        records
      });
    } catch (error) {
      setExporting(false);
      setError('Could not make the PDF. Try again.');
      return;
    }
    setExporting(false);
    downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `history-${(activeClass && activeClass.name) || 'class'}.pdf`);
  }

  if (!session) return null;

  return (
    <div className="page">
      <AppHeader
        classes={classes}
        activeClassId={activeClassId}
        onPickClass={setActiveClassId}
        activeTab="History"
        email={session.email}
        onSignOut={() => { clearSession(); router.replace('/login'); }}
      />
      <div className="page-inner">
        <main style={{ padding: '24px 16px 64px' }}>
          <section className="intro" aria-labelledby="historyPageTitle">
            <div className="intro-copy">
              <p className="eyebrow">History</p>
              <h1 id="historyPageTitle">Recorded <em>days</em></h1>
              <p className="lede">
                Every day with attendance marks for {activeClass ? activeClass.name : 'this class or quorum'}. Open a day to change it.
              </p>
            </div>
          </section>

          {error ? <p className="small-note is-error" role="alert">{error}</p> : null}

          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-soft btn-sm" onClick={exportCsv} disabled={loading || !dates.length}>
              Export CSV
            </button>
            <button type="button" className="btn btn-soft btn-sm" onClick={exportPdf} disabled={loading || exporting || !dates.length}>
              {exporting ? 'Making PDF…' : 'Export PDF'}
            </button>
          </div>

          {loading ? (
            <p className="small-note">Loading history…</p>
          ) : dates.length ? (
            <div className="history-list" style={{ marginTop: 16 }}>
              {dates.map((date) => {
                const counts = countsFor(date);
                const dateObj = parseDate(date);
                const rate = counts.marked
                  ? Math.round(((counts.present + counts.late) / counts.marked) * 100)
                  : 0;
                const level = rate >= 90 ? 'high' : rate >= 75 ? 'mid' : 'low';
                const parts = [
                  `${counts.present} present`,
                  `${counts.late} late`,
                  `${counts.absent} absent`
                ];
                if (counts.unmarked > 0) parts.push(`${counts.unmarked} not marked`);
                return (
                  <a
                    className="history-row"
                    key={date}
                    style={{ textDecoration: 'none' }}
                    href={'/attendance?date=' + encodeURIComponent(date)}
                  >
                    <span className="date-tile" aria-hidden="true">
                      <span className="dow">{dateObj.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                      <span className="day">{dateObj.getDate()}</span>
                    </span>
                    <span className="history-info">
                      <span className="history-title">
                        {dateObj.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
                        {date === today ? <span className="today-tag">Today</span> : null}
                      </span>
                      <span className="history-detail">{parts.join(' · ')}</span>
                    </span>
                    <span className="rate-badge" data-level={level}>{rate}% in class</span>
                    <span className="history-arrow" aria-hidden="true">›</span>
                  </a>
                );
              })}
            </div>
          ) : (
            <p className="small-note">No attendance recorded yet. Take attendance to start the history.</p>
          )}
        </main>
      </div>
    </div>
  );
}
