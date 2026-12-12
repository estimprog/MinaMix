// Contador anónimo de visitas con la API de Abacus.
// Si falla la red, se muestra el último valor cacheado o un guion, sin romper el juego.

const CACHE_KEY = 'minamix.visits';
const API_URL = 'https://abacus.jasoncameron.dev/hit/estimprog/minamix';
const TIMEOUT_MS = 4000;

let hitSent = false;

function readCached() {
  try {
    return localStorage.getItem(CACHE_KEY);
  } catch {
    return null;
  }
}

function formatVisits(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  try {
    return n.toLocaleString('es-ES');
  } catch {
    return String(n);
  }
}

export async function initVisitCounter(element, { shouldUpdate = null } = {}) {
  if (!element) return;

  const mayUpdate = () => !shouldUpdate || shouldUpdate();
  const cached = readCached();
  element.textContent = cached ? formatVisits(cached) : '…';

  // Solo se envía un hit por carga de página, aunque se cambie el consentimiento.
  if (hitSent) {
    element.title = 'Contador anónimo de visitas';
    return;
  }

  if (navigator.onLine === false) {
    element.textContent = cached ? formatVisits(cached) : '—';
    element.title = 'Contador no disponible sin conexión';
    return;
  }

  if (!mayUpdate()) return;

  hitSent = true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(API_URL, {
      method: 'GET',
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const value = data?.value ?? data?.count ?? data?.hits ?? data?.visits;
    if (!Number.isFinite(Number(value))) throw new Error('Respuesta sin contador');
    if (!mayUpdate()) return;
    try {
      localStorage.setItem(CACHE_KEY, String(value));
    } catch {
      // Sin caché, pero mostramos el valor.
    }
    element.textContent = formatVisits(value);
    element.title = 'Contador anónimo de visitas';
  } catch {
    if (!mayUpdate()) return;
    element.textContent = cached ? formatVisits(cached) : '—';
    element.title = 'Contador no disponible sin conexión';
  } finally {
    clearTimeout(timer);
  }
}
