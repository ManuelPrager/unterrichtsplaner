// Anmeldung mit dem Schulkonto (Microsoft Entra / MSAL)
//
// Gerätemodus:
//  'own'    – eigenes Gerät: angemeldet bleiben, Daten offline gespeichert
//  'shared' – Schul-PC: nichts bleibt gespeichert, Abmeldung bei Inaktivität
//  'demo'   – Ausprobieren ohne Anmeldung, Daten nur in diesem Browser

import { CONFIG, SCOPES, isConfigured } from './config.js';

let pca = null;
let account = null;

export function getMode() {
  return localStorage.getItem('planer.mode') || sessionStorage.getItem('planer.mode');
}

export function setMode(mode) {
  localStorage.removeItem('planer.mode');
  sessionStorage.removeItem('planer.mode');
  if (mode === 'shared') sessionStorage.setItem('planer.mode', mode);
  else if (mode) localStorage.setItem('planer.mode', mode);
}

export async function initAuth(mode) {
  if (mode === 'demo' || !isConfigured()) return null;
  if (!window.msal) throw new Error('Anmeldebibliothek nicht geladen');
  // Immer dieselbe Adresse (ohne „index.html“), sonst lehnt Microsoft die Anmeldung ab
  const redirectUri = location.origin + location.pathname.replace(/index\.html$/, '');
  pca = new window.msal.PublicClientApplication({
    auth: {
      clientId: CONFIG.clientId,
      authority: `https://login.microsoftonline.com/${CONFIG.tenantId}`,
      redirectUri,
      postLogoutRedirectUri: redirectUri,
      navigateToLoginRequestUrl: false,
    },
    cache: { cacheLocation: mode === 'own' ? 'localStorage' : 'sessionStorage' },
  });
  await pca.initialize();
  const res = await pca.handleRedirectPromise();
  account = res?.account || pca.getAllAccounts()[0] || null;
  if (account) pca.setActiveAccount(account);
  return account;
}

export function currentAccount() { return account; }

export async function login() {
  await pca.loginRedirect({ scopes: SCOPES, prompt: 'select_account' });
}

// Anmeldung abgelaufen: nicht still umleiten (sonst hängt „speichert …“),
// sondern melden – oben erscheint „Neu anmelden“.
export class LoginNeeded extends Error {}

export async function getToken() {
  if (!pca || !account) throw new LoginNeeded('Nicht angemeldet');
  try {
    const r = await pca.acquireTokenSilent({ scopes: SCOPES, account });
    return r.accessToken;
  } catch (e) {
    if (e instanceof window.msal.InteractionRequiredAuthError || /interaction_required|login_required|consent_required|no_tokens_found|monitor_window_timeout|timed_out/i.test(e?.errorCode || e?.message || '')) {
      throw new LoginNeeded('Anmeldung abgelaufen – bitte neu anmelden (' + (e?.errorCode || e?.message || 'interaction_required') + ')');
    }
    throw e;
  }
}

export async function reLogin() {
  if (!pca) { location.reload(); return; }
  try { sessionStorage.removeItem('msal.interaction.status'); } catch { /* egal */ }
  if (account) await pca.acquireTokenRedirect({ scopes: SCOPES, account });
  else await pca.loginRedirect({ scopes: SCOPES, prompt: 'select_account' });
}

export async function logout() {
  const mode = getMode();
  setMode(null);
  if (pca && account) {
    await pca.logoutRedirect({ account });
  } else {
    location.hash = '';
    location.reload();
  }
  return mode;
}

// Schul-PC: Abmeldung nach x Minuten ohne Aktivität
export function startIdleTimer(onIdle) {
  const ms = CONFIG.sharedIdleMinutes * 60 * 1000;
  let t;
  const reset = () => { clearTimeout(t); t = setTimeout(onIdle, ms); };
  for (const ev of ['pointerdown', 'keydown', 'scroll', 'touchstart']) addEventListener(ev, reset, { passive: true });
  reset();
}
