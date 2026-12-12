// Extensiones de tipos para APIs del navegador que TypeScript no incluye
// (o que solo existen en algunos motores) y para el global de depuración.

interface Navigator {
  globalPrivacyControl?: boolean | string;
  msDoNotTrack?: string;
  standalone?: boolean;
}

interface Window {
  doNotTrack?: string;
  webkitAudioContext?: typeof AudioContext;
  minamix?: import('./app.js').App;
}
