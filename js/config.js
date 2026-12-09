// ─────────────────────────────────────────────────────────────
//  Einstellungen für die Anmeldung mit dem Schulkonto
//  Diese zwei Werte bekommst du bei der App-Registrierung im
//  Microsoft Entra Admin Center (siehe ANLEITUNG.md, Schritt 3).
//  Sie sind NICHT geheim – sie dürfen öffentlich auf GitHub stehen.
// ─────────────────────────────────────────────────────────────
export const CONFIG = {
  // „Anwendungs-ID (Client)“
  clientId: '',
  // „Verzeichnis-ID (Mandant)“
  tenantId: '',

  // Name der Datendatei im App-Ordner deines OneDrive
  fileName: 'planer.json',

  // Schul-PC: automatische Abmeldung nach so vielen Minuten ohne Aktivität
  sharedIdleMinutes: 20,
};

export const SCOPES = ['User.Read', 'Files.ReadWrite.AppFolder'];

export const isConfigured = () => Boolean(CONFIG.clientId && CONFIG.tenantId);
