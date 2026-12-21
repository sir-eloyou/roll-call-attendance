  /* ---------- Small helpers ---------- */

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[character]));
  }

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }

    const bytes = new Uint8Array(16);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let index = 0; index < bytes.length; index += 1) {
        bytes[index] = Math.floor(Math.random() * 256);
      }
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'));
    return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
  }

  function avatarTone(name) {
    let hash = 0;
    for (const character of name) {
      hash = (hash * 31 + character.codePointAt(0)) >>> 0;
    }
    return AVATAR_TONES[hash % AVATAR_TONES.length];
  }

  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return Array.from(parts[0]).slice(0, 2).join('').toUpperCase();
    const first = Array.from(parts[0])[0];
    const last = Array.from(parts[parts.length - 1])[0];
    return `${first}${last}`.toUpperCase();
  }

  function isSafePhoto(value) {
    return typeof value === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
  }

  function memberRecordForStudent(student) {
    if (!student || !student.member_id) return null;
    return state.members.find((item) => item.id === student.member_id) || null;
  }

  function studentPhoto(student) {
    const member = memberRecordForStudent(student);
    return member && isSafePhoto(member.photo) ? member.photo : '';
  }

  function avatarInnerHtml(name, photo) {
    if (isSafePhoto(photo)) {
      return `<img class="avatar-img" src="${escapeHtml(photo)}" alt="">`;
    }
    return escapeHtml(getInitials(name));
  }

  function syncModalOpenClass() {
    const hasOpen = Array.from(document.querySelectorAll('dialog[open]')).length > 0;
    document.body.classList.toggle('modal-open', hasOpen);
  }

