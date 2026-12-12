// Interfaz de consentimiento, privacidad y borrado de datos.

import { getConsent, setConsent, clearMinaMixData } from '../consent.js';
import { initVisitCounter } from '../abacus.js';

export class ConsentUI {
  constructor({ elements, notify, openDialog, getPrivacySignal = () => false, focusBoard = null }) {
    this.el = elements;
    this.notify = notify;
    this.openDialog = openDialog;
    this.getPrivacySignal = getPrivacySignal;
    this.focusBoard = focusBoard;
    this.consent = null;
    this.armedDelete = false;
    this.deleteTimer = null;

    this.el.cookieAccept.addEventListener('click', () => this.accept());
    this.el.cookieReject.addEventListener('click', () => this.reject());
    this.el.cookieInfo.addEventListener('click', () => this.openPrivacy());
    this.el.privacyBtn.addEventListener('click', () => this.openPrivacy());
    this.el.termsBtn.addEventListener('click', () => this.openDialog(this.el.termsDialog));
    this.el.cookiesBtn.addEventListener('click', () => this.showBanner({ focus: true }));
    this.el.manageConsentBtn.addEventListener('click', () => {
      this.el.privacyDialog.close();
      this.showBanner({ focus: true });
    });
    this.el.deleteDataBtn.addEventListener('click', () => this.handleDelete());
    this.el.exportDataBtn.addEventListener('click', () => this.exportData());
  }

  init() {
    this.consent = getConsent();
    if (this.getPrivacySignal()) {
      this.hideBanner();
      this.disableVisitCounter('Contador desactivado por GPC/DNT');
    } else if (this.consent?.choice === 'accept') {
      this.hideBanner();
      this.loadVisitCounter();
    } else if (this.consent?.choice === 'reject') {
      this.hideBanner();
      this.disableVisitCounter();
    } else {
      this.el.visitCount.textContent = '—';
      this.el.visitCount.title = 'Contador pendiente de consentimiento';
      this.showBanner();
    }
    this.renderStatus();
  }

  accept() {
    this.consent = setConsent('accept');
    this.hideBanner();
    this.renderStatus();
    this.loadVisitCounter();
    this.notify(
      this.getPrivacySignal()
        ? 'Preferencia guardada. El contador sigue desactivado por GPC/DNT.'
        : 'Contador de visitas anónimo activado.',
    );
    this.focusBoard?.();
  }

  reject() {
    this.consent = setConsent('reject');
    this.hideBanner();
    this.disableVisitCounter();
    this.renderStatus();
    this.notify('Solo se guardarán tus preferencias y récords locales.');
    this.focusBoard?.();
  }

  loadVisitCounter() {
    if (this.getPrivacySignal()) {
      this.disableVisitCounter('Contador desactivado por GPC/DNT');
      return;
    }
    initVisitCounter(this.el.visitCount, {
      shouldUpdate: () => this.consent?.choice === 'accept',
    });
  }

  disableVisitCounter(title = 'Contador de visitas desactivado') {
    this.el.visitCount.textContent = '—';
    this.el.visitCount.title = title;
  }

  showBanner({ focus = false } = {}) {
    this.el.cookieBanner.hidden = false;
    document.body.classList.add('cookie-open');
    this.renderStatus();
    if (focus) this.el.cookieAccept.focus({ preventScroll: true });
  }

  hideBanner() {
    this.el.cookieBanner.hidden = true;
    document.body.classList.remove('cookie-open');
  }

  renderStatus() {
    const consent = this.consent;
    const state = consent ? (consent.choice === 'accept' ? 'aceptado' : 'rechazado') : 'pendiente';
    const date = consent?.date ? new Date(consent.date) : null;
    const when = date && !Number.isNaN(date.valueOf()) ? date.toLocaleDateString('es-ES') : null;
    const signal = this.getPrivacySignal() ? ' · GPC/DNT activo: contador desactivado' : '';

    if (this.el.consentStatus) {
      this.el.consentStatus.textContent = `Contador de visitas opcional: ${state}${when ? ` · ${when}` : ''}${signal}.`;
    }
    if (this.el.consentDate) {
      this.el.consentDate.textContent = consent
        ? `Última elección: ${state}${when ? ` · ${when}` : ''}.`
        : 'Aún no has elegido. Puedes cambiar de opinión cuando quieras.';
    }
  }

  openPrivacy() {
    this.renderStatus();
    this.openDialog(this.el.privacyDialog);
  }

  handleDelete() {
    if (!this.armedDelete) {
      this.armedDelete = true;
      this.el.deleteDataBtn.textContent = '¿Seguro? Pulsa otra vez';
      this.el.deleteDataNote.textContent =
        'Se borrarán estadísticas, preferencias, consentimiento y contador cacheado. La caché offline no contiene datos personales.';
      clearTimeout(this.deleteTimer);
      this.deleteTimer = setTimeout(() => {
        this.armedDelete = false;
        this.el.deleteDataBtn.textContent = 'Eliminar mis datos';
      }, 4000);
      return;
    }

    clearTimeout(this.deleteTimer);
    this.armedDelete = false;
    this.el.deleteDataBtn.disabled = true;
    const removed = clearMinaMixData();
    this.consent = null;
    this.el.deleteDataNote.textContent = `Eliminados ${removed.length} registro${removed.length === 1 ? '' : 's'}. Recargando…`;
    setTimeout(() => window.location.reload(), 900);
  }

  exportData() {
    const data = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('minamix.')) data[key] = localStorage.getItem(key);
      }
    } catch {
      // Sin almacenamiento disponible.
    }
    const payload = {
      app: 'MinaMix',
      exportedAt: new Date().toISOString(),
      origin: location.origin,
      localData: data,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `minamix-datos-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
    this.notify('Copia de tus datos descargada.');
  }
}
