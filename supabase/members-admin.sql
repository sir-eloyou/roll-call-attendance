-- Run this one time in the Supabase SQL editor (project vmtkhhotqbtgzcgkppqp).
-- It lets a signed-in teacher create and delete member accounts from the app.
-- Without these rules the app sends the change, the database refuses it,
-- and the row stays.

-- Create: a signed-in teacher may add a member account.
drop policy if exists "members_insert_teacher" on public.members;
create policy "members_insert_teacher" on public.members
  for insert to authenticated
  with check (true);

-- Delete: a signed-in teacher may delete a member account.
drop policy if exists "members_delete_teacher" on public.members;
create policy "members_delete_teacher" on public.members
  for delete to authenticated
  using (true);

-- Delete roster rows too, so an account that is in classes can be removed.
drop policy if exists "students_delete_teacher" on public.students;
create policy "students_delete_teacher" on public.students
  for delete to authenticated
  using (true);

-- Attendance marks follow their roster row. Add this only if
-- attendance has no ON DELETE CASCADE rule.
-- drop policy if exists "attendance_delete_teacher" on public.attendance;
-- create policy "attendance_delete_teacher" on public.attendance
--   for delete to authenticated
--   using (true);
