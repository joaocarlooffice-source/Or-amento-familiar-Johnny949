import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// PWA: o service worker é gerado pelo vite-plugin-pwa no build
// (registerType: 'autoUpdate'). Este é o ÚNICO registro de SW do app —
// não há mais registro manual de '/sw.js' aqui.
// Quando uma nova versão estiver disponível, avisa a interface via evento
// (o AppShell pode ouvir 'pwa-update-available' e mostrar um toast;
// com autoUpdate a troca acontece sozinha na próxima abertura).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  registerSW({
    onNeedRefresh() {
      window.dispatchEvent(new CustomEvent('pwa-update-available'));
    },
    onRegisteredSW(_swUrl, registration) {
      // Checa atualização em segundo plano quando o app volta ao foco.
      if (registration) {
        setInterval(() => registration.update().catch(() => undefined), 60 * 60 * 1000);
      }
    },
  });
}
