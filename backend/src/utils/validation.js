function validateFullNameRu(fullName) {
  const value = String(fullName || '').trim();
  if (!value) return { ok: false, error: 'Укажите ФИО' };
  if (!/[a-zA-Zа-яА-ЯёЁіІўЎ]/.test(value)) {
    return { ok: false, error: 'ФИО должно содержать буквы; нельзя только цифры' };
  }
  return { ok: true, value };
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

module.exports = { validateFullNameRu, isValidEmail };
