# Unterrichtsplaner

Wochenplanung, Stundenplanung und Reflexion für Lehrkräfte – als Web-App (PWA) für PC und iPhone.
Daten liegen im eigenen OneDrive (App-Ordner), Anmeldung über das Schulkonto (Microsoft Entra).

- Einrichtung: siehe [ANLEITUNG.md](ANLEITUNG.md)
- Kein Build-Schritt: reines HTML/CSS/JavaScript, direkt auf GitHub Pages lauffähig.

## Version 1
- Stundenplan-Vorlage für A- und B-Woche, A/B pro Woche händisch (mit Vorausfüllen)
- Wochenansicht (PC: Raster, Handy: Tagesansicht), Ferienwochen, Zusatzstunden, „entfällt“
- Stunde planen: Thema, Schwerpunkt (frei, mit Vorschlägen), Ziel, Ablauf-Tabelle, freie Notizen, Hausübung
- Reflexion: Schnellauswahl-Felder (eigene Felder möglich), „Was war gut“, „Was ich ändern würde“
- Hell/Dunkel, OneDrive-Sync mit Konfliktschutz, offline auf eigenen Geräten, Schul-PC-Modus ohne lokale Speicherung
- Demo-Modus ohne Anmeldung

## Aufbau
- `js/store.js` – Datenmodell, Zusammenführen von Ständen (pro Eintrag gewinnt der neuere)
- `js/sync.js` – Abgleich mit OneDrive über Microsoft Graph (`/me/drive/special/approot`, If-Match/eTag)
- `js/auth.js` – Anmeldung (MSAL, Redirect, PKCE), Gerätemodus
- `js/views/*` – Ansichten
- `sw.js` – Service Worker (nur App-Code, nie Daten)
- `vendor/msal-browser.min.js` – Microsoft Authentication Library 3.30.0 (MIT, siehe `vendor/msal-LICENSE`)
