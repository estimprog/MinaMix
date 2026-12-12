// Consentimiento y borrado de datos locales.

const CONSENT_KEY = 'minamix.consent.v1';
const PREFIX = 'minamix.';

export function getConsent() {
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && (parsed.choice === 'accept' || parsed.choice === 'reject')) {
      return { choice: parsed.choice, date: parsed.date || null };
    }
  } catch {
    // localStorage no disponible o contenido corrupto.
  }
  return null;
}

export function setConsent(choice) {
  const value = choice === 'accept' ? 'accept' : 'reject';
  const data = { choice: value, date: new Date().toISOString() };
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(data));
  } catch {
    // Sin persistencia: la elección vale para esta sesión.
  }
  return data;
}

/**
 * Borra las claves propias de MinaMix en localStorage y sessionStorage.
 * No toca la caché offline del service worker (no contiene datos personales).
 */
export function clearMinaMixData() {
  const removed = [];
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(PREFIX)) {
        localStorage.removeItem(key);
        removed.push(key);
      }
    }
  } catch {
    // Nada que borrar o almacenamiento bloqueado.
  }
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(PREFIX)) {
        sessionStorage.removeItem(key);
        removed.push(key);
      }
    }
  } catch {
    // sessionStorage puede no existir.
  }
  return removed;
}
