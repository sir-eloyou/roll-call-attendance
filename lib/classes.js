// Class actions shared by the Admin page and the Classes page.
import { api, makeId } from './supabase-client.js';

export async function loadClassesData() {
  const [classRows, studentRows] = await Promise.all([
    api.get('classes?select=id,name&order=created_at.asc,id.asc'),
    api.get('students?select=id,name,class_id,member_id')
  ]);
  return {
    classes: Array.isArray(classRows) ? classRows : [],
    students: Array.isArray(studentRows) ? studentRows : []
  };
}

export async function createClass(name) {
  const saved = await api.insert('classes', { id: makeId(), name });
  const row = Array.isArray(saved) ? saved[0] : saved;
  return row && row.id ? row : { id: '', name };
}

export async function renameClass(classId, name) {
  const saved = await api.update('classes?id=eq.' + encodeURIComponent(classId), { name });
  if (Array.isArray(saved) && !saved.length) {
    throw new Error('The database did not rename this class. Check the update rule in Supabase.');
  }
  return true;
}

export async function deleteClass(classId, students) {
  const memberIds = students
    .filter((student) => student.class_id === classId && student.member_id)
    .map((student) => student.member_id);

  const removed = await api.remove('classes?id=eq.' + encodeURIComponent(classId));
  if (Array.isArray(removed) && !removed.length) {
    throw new Error('The database did not delete this class. Check the delete rule in Supabase.');
  }

  for (const memberId of memberIds) {
    try {
      const left = await api.get(
        'students?select=id&member_id=eq.' + encodeURIComponent(memberId) + '&limit=1'
      );
      if (!Array.isArray(left) || !left.length) {
        await api.remove('members?id=eq.' + encodeURIComponent(memberId));
      }
    } catch (error) {
      // The class is gone. The account stays for the Admin page.
    }
  }
  return true;
}
