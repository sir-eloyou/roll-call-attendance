  /* ---------- Toast and dialog ---------- */

  function showToast(message, actionLabel, action) {
    clearTimeout(toastTimer);
    toastCallback = typeof action === 'function' ? action : null;
    els.toastMessage.textContent = message;

    if (toastCallback) {
      els.toastAction.textContent = actionLabel || 'Undo';
      els.toastAction.hidden = false;
    } else {
      els.toastAction.hidden = true;
      els.toastAction.textContent = '';
    }

    els.toast.classList.add('is-visible');
    toastTimer = setTimeout(hideToast, toastCallback ? 6500 : 3800);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    toastTimer = null;
    toastCallback = null;
    els.toast.classList.remove('is-visible');
    els.toastAction.hidden = true;
  }

  function openConfirm({ title, message, confirmLabel, onConfirm, icon = 'trash' }) {
    els.confirmTitle.textContent = title;
    els.confirmMessage.textContent = message;
    els.confirmOk.textContent = confirmLabel || 'Remove';
    els.confirmOk.className = `btn ${icon === 'key' ? 'btn-primary' : 'btn-danger'}`;
    if (els.confirmIcon) {
      els.confirmIcon.innerHTML = icon === 'key'
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M15 12v2"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>';
    }

    if (typeof els.confirmDialog.showModal === 'function') {
      pendingConfirm = onConfirm;
      els.confirmDialog.showModal();
      document.body.classList.add('modal-open');
    } else if (window.confirm(`${title}\n\n${message}`)) {
      onConfirm();
    }
  }

