  /* ---------- Add student ---------- */

  function clearFormError() {
    els.formError.hidden = true;
    els.formError.textContent = '';
    els.nameField.classList.remove('has-error');
    els.studentName.removeAttribute('aria-invalid');
    els.studentName.removeAttribute('aria-describedby');
  }

  function showFormError(message, fieldName) {
    clearFormError();
    els.formError.textContent = message;
    els.formError.hidden = false;

    const field = els.studentName;
    const wrapper = els.nameField;
    wrapper.classList.add('has-error');
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', 'formError');
    field.focus();
  }

  async function addStudent(event) {
    event.preventDefault();
    if (addInFlight) return;

    const name = els.studentName.value.trim().replace(/\s+/g, ' ');
    clearFormError();

    if (!name) {
      showFormError('Please enter the member’s name.', 'name');
      return;
    }

    if (!state.activeClassId) {
      showFormError('Create a class or quorum first, then add members to it.', 'name');
      return;
    }

    const duplicate = classStudents().some(
      (student) => student.name.toLocaleLowerCase() === name.toLocaleLowerCase()
    );

    if (duplicate) {
      showFormError('A member with this name is already in this class or quorum.', 'name');
      return;
    }

    if (!canWrite()) return;

    const newStudent = { id: makeId(), name, class_id: state.activeClassId, member_id: '' };
    addInFlight = true;
    addSubmitBtn.disabled = true;

    if (isRemote) {
      try {
        const savedRows = await apiRequest('students', {
          method: 'POST',
          headers: REP_HEADERS,
          body: JSON.stringify({
            id: newStudent.id,
            name: newStudent.name,
            class_id: newStudent.class_id
          })
        });
        const savedRow = Array.isArray(savedRows) ? savedRows[0] : savedRows;
        if (savedRow && typeof savedRow.member_id === 'string') newStudent.member_id = savedRow.member_id;
      } catch (error) {
        addInFlight = false;
        addSubmitBtn.disabled = false;
        if (error && error.isAuth) {
          handleAuthLost();
          return;
        }
        markRemoteOffline();
        showToast('Could not add the member. Check your connection and try again.');
        return;
      } finally {
        addInFlight = false;
        addSubmitBtn.disabled = false;
      }
    } else {
      addInFlight = false;
      addSubmitBtn.disabled = false;
    }

    state.students.push(newStudent);
    hideToast();
    els.studentName.value = '';

    if (isRemote) {
      markRemoteOnline();
      cacheState();
      renderAll();
      showToast(`${name} added to the class or quorum.`);
    } else {
      const saved = persist();
      renderAll();
      if (saved) showToast(`${name} added to the class or quorum.`);
      else notifyStorageBlocked();
    }

    els.studentName.focus({ preventScroll: true });
  }

  function goToAddForm() {
    els.studentName.focus({ preventScroll: true });
    els.addPanel.scrollIntoView({
      behavior: reduceMotionQuery.matches ? 'auto' : 'smooth',
      block: 'center'
    });
  }

