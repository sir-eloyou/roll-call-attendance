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
import { buildAttendancePdf, formatLong } from '../lib/pdf-report.js';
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
  const [members, setMembers] = useState([]);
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
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 50;
  const [addName, setAddName] = useState('');
  const [addError, setAddError] = useState('');
  const [adding, setAdding] = useState(false);
  const [noteValue, setNoteValue] = useState('');
  const [noteReady, setNoteReady] = useState(false);
  const noteTimer = useRef(null);
  const exportDialogRef = useRef(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportScope, setExportScope] = useState('all');
  const [exportDay, setExportDay] = useState('');
  const [exportFrom, setExportFrom] = useState('');
  const [exportTo, setExportTo] = useState('');
  const [exportMember, setExportMember] = useState('');
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const bulkDialogRef = useRef(null);
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState('new');
  const [bulkText, setBulkText] = useState('');
  const [bulkSavedSelected, setBulkSavedSelected] = useState(() => new Set());
  const [bulkError, setBulkError] = useState('');
  const [bulkAdding, setBulkAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      setError('');
      const data = await loadClassesData();
      const [attendanceRows, noteRows, memberRows] = await Promise.all([
        api.get('attendance?select=attendance_date,student_id,status'),
        api.get('day_notes?select=class_id,note_date,note'),
        api.get('members?select=id,name&order=created_at.asc')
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
      setMembers(Array.isArray(memberRows) ? memberRows : []);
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
    setPage(1);
  }, [search, sort, activeClassId, selectedDate]);

  useEffect(() => {
    const dialog = exportDialogRef.current;
    if (!dialog) return;
    if (exportOpen && !dialog.open) {
      try { dialog.showModal(); } catch (e) {}
      document.body.classList.add('modal-open');
    } else if (!exportOpen && dialog.open) {
      try { dialog.close(); } catch (e) {}
      document.body.classList.remove('modal-open');
    }
  }, [exportOpen]);

  useEffect(() => {
    const dialog = bulkDialogRef.current;
    if (!dialog) return;
    if (bulkDialogOpen && !dialog.open) {
      try { dialog.showModal(); } catch (e) {}
      document.body.classList.add('modal-open');
    } else if (!bulkDialogOpen && dialog.open) {
      try { dialog.close(); } catch (e) {}
      document.body.classList.remove('modal-open');
    }
  }, [bulkDialogOpen]);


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

  const totalPages = Math.max(1, Math.ceil(visibleStudents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedStudents = visibleStudents.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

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
      const savedRows = await api.insert('students', { id: makeId(), name, class_id: activeClassId });
      const savedRow = Array.isArray(savedRows) ? savedRows[0] : savedRows;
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

  // ---------- Bulk selection ----------
  function enterSelectionMode() {
    if (!classStudents.length) return;
    setSelectionMode(true);
    setSelectedIds(new Set());
  }

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }

  function toggleSelect(studentId) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  }

  function selectAllStudents() {
    setSelectedIds(new Set(classStudents.map((s) => s.id)));
  }

  function clearSelectedStudents() {
    setSelectedIds(new Set());
  }

  async function markSelectedStudents(targetStatus) {
    const selected = classStudents.filter((s) => selectedIds.has(s.id));
    if (!selected.length) return;
    const date = selectedDate;
    const record = records[date] || {};
    const changes = selected.filter((s) => (record[s.id] || null) !== targetStatus);
    if (!changes.length) {
      setNotice(
        targetStatus
          ? `Selected members are already marked ${STATUS_LABELS[targetStatus].toLowerCase()}.`
          : 'Selected members are already not marked.'
      );
      return;
    }
    const before = { ...record };
    const nextRecord = { ...record };
    for (const s of changes) {
      if (targetStatus) nextRecord[s.id] = targetStatus;
      else delete nextRecord[s.id];
    }
    setRecords((current) => {
      const next = { ...current };
      if (Object.keys(nextRecord).length) next[date] = nextRecord;
      else delete next[date];
      return next;
    });
    setSelectionMode(false);
    setSelectedIds(new Set());

    const count = changes.length;
    const message = targetStatus
      ? `${count} ${count === 1 ? 'member' : 'members'} marked ${STATUS_LABELS[targetStatus].toLowerCase()}.`
      : `Marks cleared for ${count} ${count === 1 ? 'member' : 'members'}.`;

    try {
      if (targetStatus) {
        await api.upsert(
          'attendance?on_conflict=attendance_date,student_id',
          changes.map((s) => ({
            attendance_date: date,
            student_id: s.id,
            status: targetStatus,
            updated_at: new Date().toISOString()
          }))
        );
      } else {
        const ids = changes.map((s) => s.id);
        await api.remove(
          'attendance?attendance_date=eq.' + encodeURIComponent(date) +
          '&student_id=in.(' + ids.map(encodeURIComponent).join(',') + ')'
        );
      }
      setNotice(message);
    } catch (saveError) {
      if (saveError && saveError.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
        return;
      }
      setRecords((current) => ({ ...current, [date]: before }));
      setNotice('Could not update the selected members. Check your connection and try again.');
    }
  }

  async function removeSelectedStudents() {
    const selected = classStudents.filter((s) => selectedIds.has(s.id));
    if (!selected.length) return;
    const count = selected.length;
    const msg = count === 1
      ? `Remove ${selected[0].name}?\nTheir attendance records will also be removed. This cannot be undone.`
      : `Remove ${count} members?\nTheir attendance records will also be removed. This cannot be undone.`;
    if (!window.confirm(msg)) return;
    const ids = selected.map((s) => s.id);
    const memberIds = students
      .filter((s) => ids.includes(s.id) && s.member_id)
      .map((s) => s.member_id);
    try {
      const deleted = await api.remove('students?id=in.(' + ids.map(encodeURIComponent).join(',') + ')');
      if (Array.isArray(deleted) && deleted.length === 0) {
        setNotice('The database did not delete the members. Check the delete rule for the students table in Supabase.');
        return;
      }
      for (const memberId of memberIds) {
        try {
          const remaining = await api.get('students?select=id&member_id=eq.' + encodeURIComponent(memberId) + '&limit=1');
          if (Array.isArray(remaining) && remaining.length) continue;
          await api.remove('members?id=eq.' + encodeURIComponent(memberId));
        } catch (e) {}
      }
    } catch (saveError) {
      if (saveError && saveError.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
        return;
      }
      setNotice('Could not remove the members. Check your connection and try again.');
      return;
    }
    const removeSet = new Set(ids);
    setStudents((prev) => prev.filter((s) => !removeSet.has(s.id)));
    setRecords((current) => {
      const next = { ...current };
      for (const date of Object.keys(next)) {
        for (const id of removeSet) delete next[date][id];
        if (Object.keys(next[date]).length === 0) delete next[date];
      }
      return next;
    });
    setSelectionMode(false);
    setSelectedIds(new Set());
    const message = removeSet.size === 1
      ? '1 member removed from the class or quorum.'
      : `${removeSet.size} members removed from the class or quorum.`;
    setNotice(message);
  }

  async function removeStudent(studentId) {
    const student = students.find((s) => s.id === studentId);
    if (!student) return;
    if (!window.confirm(`Remove ${student.name}?\nTheir attendance records will also be removed. This cannot be undone.`)) return;
    try {
      const deleted = await api.remove('students?id=eq.' + encodeURIComponent(studentId));
      if (Array.isArray(deleted) && deleted.length === 0) {
        setNotice('The database did not delete this member. Check the delete rule for the students table in Supabase.');
        return;
      }
      if (student.member_id) {
        try {
          const remaining = await api.get('students?select=id&member_id=eq.' + encodeURIComponent(student.member_id) + '&limit=1');
          if (!(Array.isArray(remaining) && remaining.length)) {
            await api.remove('members?id=eq.' + encodeURIComponent(student.member_id));
          }
        } catch (e) {}
      }
    } catch (saveError) {
      if (saveError && saveError.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
        return;
      }
      setNotice('Could not remove the member. Check your connection and try again.');
      return;
    }
    setStudents((prev) => prev.filter((s) => s.id !== studentId));
    setRecords((current) => {
      const next = { ...current };
      for (const date of Object.keys(next)) {
        delete next[date][studentId];
        if (Object.keys(next[date]).length === 0) delete next[date];
      }
      return next;
    });
    setNotice(`${student.name} removed from the class or quorum.`);
  }

  // ---------- Bulk add members ----------
  function savedMembersForClass() {
    const inClass = new Set(classStudents.map((s) => s.member_id).filter(Boolean));
    const namesInClass = new Set(classStudents.map((s) => s.name.toLowerCase()));
    return (members || [])
      .filter((m) => {
        if (!m || !m.id) return false;
        if (inClass.has(m.id)) return false;
        const name = String(m.name || '').trim();
        if (!name) return false;
        return !namesInClass.has(name.toLowerCase());
      })
      .slice()
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }

  function parseBulkStudents(raw) {
    const lines = String(raw || '').split(/\r?\n/);
    const seen = new Set(classStudents.map((s) => s.name.toLowerCase()));
    const out = [];
    let skipped = 0;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim();
      if (!line) continue;
      const name = line.replace(/\s+/g, ' ');
      if (!name) return { error: `Line ${i + 1}: add a member name.` };
      if (name.length > 60) return { error: `Line ${i + 1}: the name has more than 60 characters.` };
      const key = name.toLowerCase();
      if (seen.has(key)) {
        skipped += 1;
        continue;
      }
      seen.add(key);
      out.push({ name });
      if (out.length > 200) return { error: 'Add 200 members or fewer at one time.' };
    }
    if (!out.length && !skipped) return { error: 'Type at least one member, one on each line.' };
    return { students: out, skipped };
  }

  function openBulkDialog() {
    if (!activeClassId) {
      setNotice('Create a class or quorum first, then add members to it.');
      return;
    }
    setBulkText('');
    setBulkError('');
    setBulkMode('new');
    setBulkSavedSelected(new Set());
    setBulkDialogOpen(true);
  }

  function closeBulkDialog() {
    setBulkDialogOpen(false);
  }

  function changeBulkMode(mode) {
    const saved = mode === 'saved';
    setBulkMode(saved ? 'saved' : 'new');
    setBulkError('');
    if (saved) {
      setBulkSavedSelected(new Set(savedMembersForClass().map((m) => m.id)));
    }
  }

  async function submitBulk(event) {
    event.preventDefault();
    if (bulkAdding) return;
    setBulkError('');
    if (!activeClassId) {
      setBulkError('Create a class or quorum first, then add members to it.');
      return;
    }
    const savedMode = bulkMode === 'saved';
    let newStudents = [];
    let parsedSkipped = 0;
    if (savedMode) {
      const byId = new Map(savedMembersForClass().map((m) => [m.id, m]));
      newStudents = Array.from(bulkSavedSelected)
        .map((id) => byId.get(id))
        .filter(Boolean)
        .map((m) => ({
          id: makeId(),
          name: String(m.name || '').trim(),
          class_id: activeClassId,
          member_id: m.id
        }));
      if (!newStudents.length) {
        setBulkError('Select at least one saved member, or choose New members.');
        return;
      }
    } else {
      const parsed = parseBulkStudents(bulkText);
      if (parsed.error) {
        setBulkError(parsed.error);
        return;
      }
      if (!parsed.students.length) {
        const count = parsed.skipped;
        closeBulkDialog();
        setNotice(
          count === 1
            ? 'That member is already in this class or quorum.'
            : `All ${count} members are already in this class or quorum.`
        );
        return;
      }
      parsedSkipped = parsed.skipped;
      newStudents = parsed.students.map((s) => ({
        id: makeId(),
        name: s.name,
        class_id: activeClassId,
        member_id: ''
      }));
    }

    setBulkAdding(true);
    try {
      const savedRows = await api.insert(
        'students',
        newStudents.map((s) => ({
          id: s.id,
          name: s.name,
          class_id: s.class_id,
          ...(s.member_id ? { member_id: s.member_id } : {})
        }))
      );
      if (Array.isArray(savedRows)) {
        const byId = new Map(savedRows.map((r) => [r.id, r.member_id]));
        newStudents.forEach((s) => {
          if (typeof byId.get(s.id) === 'string') s.member_id = byId.get(s.id);
        });
      }
      setStudents((prev) => [...prev, ...newStudents]);
      setBulkText('');
      closeBulkDialog();
      const added = newStudents.length;
      if (savedMode) {
        setNotice(`${added} ${added === 1 ? 'member' : 'members'} copied to the class or quorum.`);
      } else {
        const addedText = `${added} ${added === 1 ? 'member' : 'members'} added`;
        if (!parsedSkipped) setNotice(`${addedText} to the class or quorum.`);
        else setNotice(`${addedText}. ${parsedSkipped} ${parsedSkipped === 1 ? 'duplicate was' : 'duplicates were'} skipped.`);
      }
    } catch (saveError) {
      if (saveError && saveError.message === 'SESSION_ENDED') {
        clearSession();
        router.replace('/login');
        return;
      }
      setBulkError('Could not add the members. Check your connection and try again.');
    } finally {
      setBulkAdding(false);
    }
  }

  const classStudentIds = new Set(classStudents.map((s) => s.id));
  const markedDates = Object.keys(records)
    .filter((date) => {
      const record = records[date];
      return record && Object.keys(record).some((id) => classStudentIds.has(id));
    })
    .sort();

  function openExportDialog() {
    if (!classStudents.length || !markedDates.length) {
      setNotice('No attendance to download yet.');
      return;
    }
    const first = markedDates[0];
    const last = markedDates[markedDates.length - 1];
    const today = todayStr();
    setExportDay(markedDates.includes(selectedDate) ? selectedDate : last);
    setExportFrom(first);
    setExportTo(last);
    setExportScope('all');
    setExportMember(classStudents[0] ? classStudents[0].id : '');
    setExportError('');
    setExportOpen(true);
  }

  function closeExportDialog() {
    setExportOpen(false);
  }

  function exportHintText() {
    if (exportScope === 'member') {
      const student = classStudents.find((s) => s.id === exportMember);
      return student
        ? `The report shows ${student.name} for the marked days in this date range.`
        : 'The report shows one member for the marked days in this date range.';
    }
    if (exportScope === 'all') return 'The report shows every member for each marked day.';
    if (exportScope === 'one') return 'The report shows every member for the chosen day.';
    return 'The report shows every member for each marked day in this range.';
  }

  function slugify(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
  }

  function exportAttendance(dates, stamp, studentIds) {
    const allStudents = classStudents;
    const students = studentIds && studentIds.length
      ? allStudents.filter((student) => studentIds.includes(student.id))
      : allStudents;
    if (!dates || !dates.length || !students.length) {
      setNotice('No attendance to download yet.');
      return;
    }
    const cls = activeClass;
    const className = cls ? cls.name : 'Class';
    const classSlug = slugify(className) || 'class';
    const memberSlug = students.length === 1 ? slugify(students[0].name) : '';
    const slug = memberSlug ? `${classSlug}-${memberSlug}` : classSlug;

    if (window.AndroidApp && typeof window.AndroidApp.saveCsv === 'function') {
      const rows = [['Date', 'Class or Quorum', 'Member', 'Status']];
      for (const date of dates) {
        const record = records[date] || {};
        for (const student of students) {
          const status = record[student.id];
          if (!STATUSES.includes(status)) continue;
          rows.push([date, className, student.name, STATUS_LABELS[status]]);
        }
      }
      if (rows.length === 1) {
        setNotice('No attendance to download yet.');
        return;
      }
      const csvCell = (value) => {
        let text = String(value ?? '');
        if (/^[=+\-@]/.test(text)) text = `'${text}`;
        return `"${text.replace(/"/g, '""')}"`;
      };
      const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
      window.AndroidApp.saveCsv(`attendance-${slug}-${stamp}.csv`, csv);
      return;
    }

    setExporting(true);
    let bytes;
    try {
      bytes = buildAttendancePdf({ className, students, dates, records });
    } catch (error) {
      setExporting(false);
      setNotice('Could not make the PDF. Try again.');
      return;
    }
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance-${slug}-${stamp}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExporting(false);
    setNotice(`Downloaded ${className} attendance PDF for ${dates.length} ${dates.length === 1 ? 'day' : 'days'}.`);
  }

  function submitExport(event) {
    event.preventDefault();
    if (!classStudents.length || !markedDates.length) {
      setExportOpen(false);
      setNotice('No attendance to download yet.');
      return;
    }
    const scope = exportScope;
    const today = todayStr();
    let dates;
    let stamp = today;

    if (scope === 'one') {
      const day = exportDay;
      if (!isDateStr(day)) { setExportError('Choose a day for the report.'); return; }
      if (day > today) { setExportError('You cannot pick a future day.'); return; }
      dates = markedDates.filter((d) => d === day);
      if (!dates.length) { setExportError(`There is no attendance on ${formatLong(day)}.`); return; }
      stamp = day;
    } else if (scope === 'range') {
      const from = exportFrom;
      const to = exportTo;
      if (!isDateStr(from) || !isDateStr(to)) { setExportError('Choose a From date and a To date.'); return; }
      if (from > to) { setExportError('The From date must be on or before the To date.'); return; }
      if (to > today) { setExportError('You cannot pick a future day.'); return; }
      dates = markedDates.filter((d) => d >= from && d <= to);
      if (!dates.length) { setExportError('There is no attendance in this date range.'); return; }
      stamp = dates.length === 1 ? dates[0] : `${dates[0]}-to-${dates[dates.length - 1]}`;
    } else if (scope === 'all') {
      dates = markedDates;
      stamp = today;
    } else if (scope === 'member') {
      const studentId = exportMember;
      const student = classStudents.find((s) => s.id === studentId);
      if (!student) { setExportError('Choose a member for the report.'); return; }
      const memberDates = markedDates.filter((d) => {
        const r = records[d] || {};
        return STATUSES.includes(r[studentId]);
      });
      if (!memberDates.length) { setExportError(`There is no attendance for ${student.name} yet.`); return; }
      const from = exportFrom;
      const to = exportTo;
      if (!isDateStr(from) || !isDateStr(to)) { setExportError('Choose a From date and a To date.'); return; }
      if (from > to) { setExportError('The From date must be on or before the To date.'); return; }
      if (to > today) { setExportError('You cannot pick a future day.'); return; }
      dates = memberDates.filter((d) => d >= from && d <= to);
      if (!dates.length) { setExportError(`There is no attendance for ${student.name} in this date range.`); return; }
      stamp = dates.length === 1 ? dates[0] : `${dates[0]}-to-${dates[dates.length - 1]}`;
    }

    const exportStudentIds = scope === 'member' ? [exportMember] : null;
    setExportOpen(false);
    exportAttendance(dates, stamp, exportStudentIds);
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
            <button
              className="btn export-cta"
              type="button"
              onClick={openExportDialog}
              disabled={exporting}
            >
              <span>Download PDF</span>
            </button>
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
                    {!selectionMode ? (
                      <button className="btn btn-ghost" type="button" onClick={enterSelectionMode} disabled={!classStudents.length}>Select members</button>
                    ) : null}
                  </div>
                </div>

                {selectionMode ? (
                  <div className="bulk-bar">
                    <div className="bulk-bar-top">
                      <strong className="bulk-count">
                        {selectedIds.size === 0
                          ? 'No members selected'
                          : `${selectedIds.size} ${selectedIds.size === 1 ? 'member' : 'members'} selected`}
                      </strong>
                      <div className="bulk-links">
                        <button className="link-btn" type="button" onClick={selectAllStudents} disabled={selectedIds.size === classStudents.length}>Select all</button>
                        <button className="link-btn" type="button" onClick={clearSelectedStudents} disabled={selectedIds.size === 0}>Clear selection</button>
                        <button className="link-btn" type="button" onClick={exitSelectionMode}>Done</button>
                      </div>
                    </div>
                    <div className="bulk-actions" role="group" aria-label="Actions for selected members">
                      <button className="bulk-status-btn" type="button" data-bulk-status="present" onClick={() => markSelectedStudents('present')} disabled={selectedIds.size === 0}>Present</button>
                      <button className="bulk-status-btn" type="button" data-bulk-status="late" onClick={() => markSelectedStudents('late')} disabled={selectedIds.size === 0}>Late</button>
                      <button className="bulk-status-btn" type="button" data-bulk-status="absent" onClick={() => markSelectedStudents('absent')} disabled={selectedIds.size === 0}>Absent</button>
                      <button className="bulk-status-btn bulk-unmark" type="button" onClick={() => markSelectedStudents(null)} disabled={selectedIds.size === 0}>Unmark</button>
                      <button className="bulk-status-btn bulk-remove" type="button" onClick={removeSelectedStudents} disabled={selectedIds.size === 0}>Remove</button>
                    </div>
                    <p className="bulk-note">Tap a member to select or clear them. Mark buttons use the selected day.</p>
                  </div>
                ) : null}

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

                <ul className={'student-list' + (selectionMode ? ' is-selecting' : '')} aria-label="Members">
                  {pagedStudents.map((student) => {
                    const status = STATUSES.includes(record[student.id]) ? record[student.id] : 'unmarked';
                    const isSelected = selectionMode && selectedIds.has(student.id);
                    return (
                      <li
                        className={'student-row' + (isSelected ? ' is-selected' : '') + (pending[student.id] ? ' is-pending' : '')}
                        key={student.id}
                        data-status={status}
                        onClick={(event) => {
                          if (!selectionMode) return;
                          if (event.target.closest('button,input')) return;
                          toggleSelect(student.id);
                        }}
                      >
                        <div className="student-top">
                          <input
                            type="checkbox"
                            className="row-check"
                            aria-label={'Select ' + student.name}
                            checked={selectedIds.has(student.id)}
                            onChange={() => toggleSelect(student.id)}
                          />
                          <span className="avatar" aria-hidden="true">{initials(student.name)}</span>
                          <div className="student-text">
                            <p className="student-name">{student.name}</p>
                            <p className="student-meta"><span className="meta-status">{STATUS_LABELS[status]}</span></p>
                            {student.note ? <p className="student-note">{student.note}</p> : null}
                          </div>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="remove-btn"
                              aria-label={'Remove ' + student.name}
                              title="Remove member"
                              onClick={() => removeStudent(student.id)}
                            >
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                              </svg>
                            </button>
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

                {totalPages > 1 ? (
                  <div className="pagination" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-soft btn-sm" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                      Previous
                    </button>
                    <span className="small-note">Page {safePage} of {totalPages} ({visibleStudents.length} members)</span>
                    <button type="button" className="btn btn-soft btn-sm" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                      Next
                    </button>
                  </div>
                ) : null}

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
                  <button className="btn btn-soft btn-block bulk-open-btn" type="button" onClick={openBulkDialog}>
                    Add many members
                  </button>
                </section>
              </aside>
            </div>
          )}
        </main>

        <dialog
          ref={exportDialogRef}
          className="modal export-modal"
          aria-labelledby="exportDialogTitle"
          onClose={() => setExportOpen(false)}
        >
          <div className="export-head">
            <span className="export-eyebrow">PDF report</span>
            <h2 id="exportDialogTitle">Download attendance report</h2>
            <p>Pick the days and members you want. The PDF saves to your device.</p>
          </div>
          <form onSubmit={submitExport} noValidate>
            <fieldset className="export-scope">
              <legend>What should the report show?</legend>
              <div className="export-scope-grid">
                {[
                  { value: 'all', label: 'All marked days', small: 'Every day with attendance' },
                  { value: 'one', label: 'One day', small: 'Only the day you pick' },
                  { value: 'range', label: 'Date range', small: 'From one date to another' },
                  { value: 'member', label: 'One member', small: 'Pick a member and dates' }
                ].map((opt) => (
                  <label className="scope-option" key={opt.value}>
                    <input
                      type="radio"
                      name="exportScope"
                      value={opt.value}
                      checked={exportScope === opt.value}
                      onChange={() => setExportScope(opt.value)}
                    />
                    <span className="scope-copy">
                      <strong>{opt.label}</strong>
                      <small>{opt.value === 'all' ? (markedDates.length === 1 ? '1 day with attendance' : `${markedDates.length} days with attendance`) : opt.small}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="export-condition" hidden={exportScope === 'all'}>
              <div className="export-one" hidden={exportScope !== 'one'}>
                <div className="field">
                  <label htmlFor="exportDay">Day</label>
                  <input type="date" id="exportDay" value={exportDay} min={markedDates.length ? markedDates[0] : undefined} max={todayStr()} onChange={(e) => setExportDay(e.target.value)} />
                </div>
              </div>
              <div className="export-member" hidden={exportScope !== 'member'}>
                <div className="field">
                  <label htmlFor="exportMember">Member</label>
                  <select id="exportMember" value={exportMember} onChange={(e) => setExportMember(e.target.value)}>
                    {classStudents.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="export-range" hidden={exportScope !== 'range' && exportScope !== 'member'}>
                <p className="export-subhead" id="exportRangeTitle">{exportScope === 'member' ? 'Attendance dates' : 'Dates to include'}</p>
                <div className="export-dates">
                  <div className="field">
                    <label htmlFor="exportFrom">From</label>
                    <input type="date" id="exportFrom" value={exportFrom} min={markedDates.length ? markedDates[0] : undefined} max={todayStr()} onChange={(e) => setExportFrom(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="exportTo">To</label>
                    <input type="date" id="exportTo" value={exportTo} min={markedDates.length ? markedDates[0] : undefined} max={todayStr()} onChange={(e) => setExportTo(e.target.value)} />
                  </div>
                </div>
              </div>
            </div>
            <div className="export-info">
              <p className="export-hint" id="exportHint">{exportHintText()}</p>
            </div>
            {exportError ? <p className="form-error" role="alert">{exportError}</p> : null}
            <div className="modal-actions">
              <button className="btn btn-modal-cancel" type="button" onClick={closeExportDialog}>Cancel</button>
              <button className="btn btn-primary" type="submit" disabled={exporting}>
                <span>Download PDF</span>
              </button>
            </div>
          </form>
        </dialog>

        <dialog
          ref={bulkDialogRef}
          className="modal"
          aria-labelledby="bulkDialogTitle"
          onClose={() => setBulkDialogOpen(false)}
        >
          <h2 id="bulkDialogTitle">Add many members</h2>
          <p>Add new names, or copy members already saved in your database.</p>
          <form onSubmit={submitBulk} noValidate>
            <div className="copy-members-box bulk-mode-box">
              <label className="choice-row">
                <input
                  type="radio"
                  name="bulkMode"
                  value="new"
                  checked={bulkMode === 'new'}
                  onChange={() => changeBulkMode('new')}
                />
                <span><strong>New members</strong><small>Type names to create new member records with a pass code.</small></span>
              </label>
              <label className="choice-row">
                <input
                  type="radio"
                  name="bulkMode"
                  value="saved"
                  checked={bulkMode === 'saved'}
                  onChange={() => changeBulkMode('saved')}
                />
                <span><strong>Copy saved members</strong><small>Pick members already saved in your database.</small></span>
              </label>
            </div>
            <div className="field" hidden={bulkMode === 'saved'}>
              <label htmlFor="bulkInput">Members</label>
              <textarea
                id="bulkInput"
                rows={8}
                maxLength={12000}
                placeholder={'Maya Chen\nLeo Santos\nAna Cruz'}
                autoComplete="off"
                value={bulkText}
                onChange={(event) => setBulkText(event.target.value)}
              />
            </div>
            <div hidden={bulkMode !== 'saved'}>
              <div className="copy-tools">
                <button
                  className="link-btn"
                  type="button"
                  onClick={() => setBulkSavedSelected(new Set(savedMembersForClass().map((m) => m.id)))}
                >
                  Select all
                </button>
                <button
                  className="link-btn"
                  type="button"
                  onClick={() => setBulkSavedSelected(new Set())}
                >
                  Clear selection
                </button>
                <span className="copy-count">{bulkSavedSelected.size} selected</span>
              </div>
              <div className="copy-member-list">
                {savedMembersForClass().length === 0 ? (
                  <p className="copy-empty">Every saved member is already in this class or quorum.</p>
                ) : (
                  savedMembersForClass().map((m) => (
                    <label className="copy-member-row" key={m.id}>
                      <input
                        type="checkbox"
                        checked={bulkSavedSelected.has(m.id)}
                        onChange={() => {
                          setBulkSavedSelected((prev) => {
                            const next = new Set(prev);
                            if (next.has(m.id)) next.delete(m.id);
                            else next.add(m.id);
                            return next;
                          });
                        }}
                      />
                      <span className="copy-member-name">{m.name}</span>
                    </label>
                  ))
                )}
              </div>
              <p className="bulk-hint">
                {savedMembersForClass().length === 0
                  ? 'No saved members can be copied into this class or quorum.'
                  : `${bulkSavedSelected.size} ${bulkSavedSelected.size === 1 ? 'member' : 'members'} selected. Members keep their pass code and QR card.`}
              </p>
            </div>
            <p className="form-error" role="alert" hidden={!bulkError}>{bulkError}</p>
            <p className="bulk-hint" hidden={bulkMode === 'saved'}>One line for each member. Duplicate names are skipped.</p>
            <div className="modal-actions">
              <button className="btn btn-modal-cancel" type="button" onClick={closeBulkDialog}>Cancel</button>
              <button className="btn btn-primary" type="submit" disabled={bulkAdding}>
                {bulkAdding ? 'Adding…' : 'Add members'}
              </button>
            </div>
          </form>
        </dialog>
      </div>
    </div>
  );
}
