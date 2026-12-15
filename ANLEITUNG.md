# Unterrichtsplaner – Einrichtung

Einmalig ca. 30 Minuten. Alles ist kostenlos, eine Kreditkarte ist nicht nötig.

**So hängt alles zusammen:**

| Teil | Wo | Was liegt dort |
|---|---|---|
| App-Code | GitHub Pages | nur das Programm, **keine Daten**, keine Passwörter |
| Anmeldung | Microsoft Entra (euer Schul-Microsoft-365) | die Freigabe, dass die App in deinen App-Ordner darf |
| Deine Daten | dein Schul-OneDrive → `Apps/Unterrichtsplaner/planer.json` | Planungen, Reflexionen |

---

## Schritt 1 – GitHub-Konto (5 Min.)

1. Auf **github.com** → „Sign up“ und ein Gratis-Konto anlegen.
2. **Zwei-Faktor-Anmeldung einschalten** (wichtig für die Sicherheit):
   Profilbild rechts oben → *Settings* → *Password and authentication* → *Enable two-factor authentication*.
   Am einfachsten mit der App **Microsoft Authenticator** am iPhone.

## Schritt 2 – App auf GitHub Pages stellen (10 Min.)

1. Rechts oben **+** → *New repository*
   - Repository name: `unterrichtsplaner`
   - **Public** auswählen (GitHub Pages ist nur für öffentliche Repositories gratis. Das ist unbedenklich: Dort liegt nur der Programmcode, keine Daten.)
   - *Create repository*
2. Auf der neuen Seite: *uploading an existing file* anklicken.
3. Die ZIP-Datei entpacken und **den Inhalt des Ordners** (also `index.html`, `css`, `js`, … – nicht den Ordner selbst) ins Browserfenster ziehen → unten *Commit changes*.
4. Im Repository: *Settings* → *Pages* (links) → bei *Branch* **main** und **/ (root)** wählen → *Save*.
5. Nach 1–2 Minuten steht oben deine Adresse, z. B.
   `https://DEINNAME.github.io/unterrichtsplaner/`

👉 Die Adresse funktioniert sofort mit dem **Demo-Modus** („Ohne Anmeldung ausprobieren“).

## Schritt 3 – App im Entra Admin Center registrieren (10 Min.)

Als Admin auf **entra.microsoft.com** anmelden.

### 3a. Registrierung
1. *Identität* → *Anwendungen* → *App-Registrierungen* → **Neue Registrierung**
   - Name: `Unterrichtsplaner` (so heißt später auch der Ordner in OneDrive)
   - Unterstützte Kontotypen: **Nur Konten in diesem Organisationsverzeichnis**
   - Umleitungs-URI: Plattform **Single-Page-Anwendung (SPA)**, URL = deine Adresse aus Schritt 2 **mit** Schrägstrich am Ende, z. B.
     `https://DEINNAME.github.io/unterrichtsplaner/`
   - *Registrieren*
2. Auf der Übersichtsseite **zwei Werte notieren**:
   - **Anwendungs-ID (Client)**
   - **Verzeichnis-ID (Mandant)**

### 3b. Berechtigungen – nur das Nötigste
1. *API-Berechtigungen* → *Berechtigung hinzufügen* → *Microsoft Graph* → **Delegierte Berechtigungen**
2. Suchen und anhaken: **Files.ReadWrite.AppFolder** → *Berechtigungen hinzufügen*
3. `User.Read` ist schon da – passt.
4. **Administratorzustimmung für … erteilen** → Ja.

> ⚠️ Bitte **keine** weiteren Rechte wie `Files.ReadWrite.All` oder `Sites.…` hinzufügen. Die App braucht sie nicht.

### 3c. Nur du darfst dich anmelden
1. *Identität* → *Anwendungen* → **Unternehmensanwendungen** → `Unterrichtsplaner`
2. *Eigenschaften* → **Zuweisung erforderlich?** → **Ja** → *Speichern*
3. *Benutzer und Gruppen* → *Benutzer/Gruppe hinzufügen* → dich selbst auswählen → *Zuweisen*

## Schritt 4 – die zwei Werte eintragen (2 Min.)

1. Im GitHub-Repository die Datei `js/config.js` öffnen → Stift-Symbol (*Edit*).
2. Die beiden Werte zwischen die Anführungszeichen eintragen:
   ```js
   clientId: 'hier die Anwendungs-ID',
   tenantId: 'hier die Verzeichnis-ID',
   ```
3. *Commit changes*. Nach ca. 1 Minute ist die neue Version online.

Diese IDs sind **nicht geheim** – sie dürfen öffentlich sichtbar sein. Ohne Anmeldung mit deinem Konto kann niemand etwas damit anfangen.

## Schritt 5 – Loslegen

1. Deine Adresse öffnen → **Mit Schulkonto anmelden** → „Ja – mein eigenes Gerät“ → anmelden.
2. *Einstellungen*: Fächer und Klassen anlegen.
3. *Vorlage A/B*: Stundenplan eintragen, dann festlegen, welche Woche A und welche B ist.
4. Fertig – die *Woche* zeigt deine Stunden.

### iPhone
Adresse in **Safari** öffnen → *Teilen*-Symbol → **Zum Home-Bildschirm**. Ab dann wie eine App öffnen (wichtig, damit der Offline-Speicher dauerhaft bleibt).
Bitte am iPhone einen Gerätecode / Face ID verwenden.

### Schul-PC
Adresse öffnen → anmelden → **„Nein – Schul-PC“**. Es bleibt nichts auf dem Gerät gespeichert.
Zum Schluss in den *Einstellungen* auf **Abmelden** – das meldet dich auch bei Microsoft in diesem Browser ab. (Nur das Fenster zu schließen löscht die App-Daten, aber je nach Schul-PC bleibt die Microsoft-Anmeldung im Browser bestehen.) Nach 20 Minuten ohne Aktivität meldet dich die App selbst ab. Den Browser das Passwort **nicht** speichern lassen.

---

## Sicherheit auf einen Blick
- Die App darf **nur** ihren eigenen Ordner in **deinem** OneDrive lesen und schreiben.
- Nur du bist der App zugewiesen („Zuweisung erforderlich“).
- Kein App-Passwort/Geheimnis vorhanden (Anmeldung mit PKCE).
- Der Code lädt keine fremden Skripte (alles liegt im Repository, strenge Content-Security-Policy).
- Daten bleiben im Microsoft 365 der Schule; OneDrive speichert automatisch ältere Versionen.
- Notfall (z. B. iPhone verloren): im Entra Admin Center bei deinem Benutzer *Sitzungen widerrufen*.

## Wenn etwas nicht klappt
- **„AADSTS50011 … redirect URI“**: Die Adresse in 3a stimmt nicht genau (Schrägstrich am Ende? https?).
- **„AADSTS50105 … not assigned“**: In 3c dich selbst zuweisen.
- **„Speichern fehlgeschlagen“**: Einstellungen → Konto prüfen; ggf. Administratorzustimmung (3b, Punkt 4) fehlt.
- Schulfilter blockiert `github.io`: als Admin die Adresse in der Firewall/dem Filter freigeben.

## Updates
Neue Versionen bekommst du als ZIP. Hochladen wie in Schritt 2.3 (vorhandene Dateien werden ersetzt) – **`js/config.js` dabei nicht überschreiben**.

Im Update-ZIP ist `js/config.js` absichtlich **nicht** enthalten – du kannst also einfach alles hochladen. Danach die App einmal neu laden (am iPhone: App schließen und wieder öffnen).

### Version 2 – was ist neu
- Zeitraster mit Uhrzeiten und Pausen (Einstellungen → Zeitraster)
- Pausenaufsichten: in der Vorlage oder direkt in der Woche, Ort optional
- Doppelstunden selbst verbinden (Vorlage oder ⛓ in der Woche), pro Woche trennbar (✂)
- Kacheln: direkt hineinschreiben; Inhalt wählbar unter „Kachel anpassen“
- Verschieben: Kachel oben anfassen und ziehen (nur diese Woche, belegte Plätze tauschen). Am iPhone: Stunde öffnen → „Verschieben …“
- Kachelfarbe = Fach, Klassen-Etikett mit eigener Farbe
- Links (Web, OneNote, andere Stunden) und Dateianhänge (landen in deinem OneDrive unter Apps → Anhänge)
- Reflexion kurz und eingeklappt; „Für nächstes Mal“ erscheint bei der nächsten Stunde dieser Klasse

### Version 2.11 – neue Optik, Suche und SuS-Notizen

- **Neue Optik (hell, ruhig):**
  - Weiße Karten auf hellgrauem Grund. Die Fachfarbe steht nur noch als Tönung im Kopf jeder Kachel.
  - Die Spalte „heute“ ist grau hinterlegt. Die laufende Stunde hat einen Rahmen in der Fachfarbe und „JETZT“.
  - Oben in der Woche siehst du, wie viele Stunden fertig geplant sind.
- **Stunde:**
  - Oben ein farbiger Kopf mit Thema, Fach und Klasse, Blättern zwischen den Stunden und – während der Stunde – „noch … min“.
  - Alle Bereiche sind Karten; die Kurznotiz ist gelb markiert (Farbe änderbar).
  - Der Ablauf zeigt zu jeder Zeile die Uhrzeit. Während der Stunde ist die laufende Phase markiert.
- **Suche über alles:** Lupe oben oder **Strg+K**.
  - Sucht in Stunden (Thema, Notizen, Ablauf, Material, Links …), Ideen, Termine, Jahresplan und SuS-Notizen.
  - Umlaute sind egal („hausubung“ findet „Hausübung“). Mit ↑ ↓ und Enter springst du hin.
- **SuS-Notizen:**
  - In jeder Stunde gibt es rechts den Bereich „SuS-Notizen“. Einfach hineinschreiben (z. B. „MaHu: HÜ fehlt“), optional ＋ oder －, Enter.
  - Neuer Menüpunkt **SuS**: alle Notizen einer Klasse mit Datum und Link zur Stunde, mit Filter.
  - Gelöschte Notizen werden wirklich entfernt (es bleibt kein Text zurück).
  - Ab August steht unter **SuS** ein Knopf, um die Notizen des letzten Schuljahres zu löschen.
  - **Bitte Kürzel statt voller Namen und keine Gesundheitsdaten eintragen.**
- **Updates:** Unter Einstellungen → Konto & Gerät steht die App-Version. Nach einem Update meldet der Planer einmal „Aktualisiert auf Version …“.

### Version 2.10.1 – sicher speichern am Schul-PC

- **Wichtig behoben:** Am Schul-PC konnten beim „Abmelden“ die letzten Änderungen verloren gehen, wenn gerade gespeichert wurde (langsames Netz). Jetzt wartet das Abmelden, bis wirklich alles in OneDrive ist.
  - Klappt das nicht, fragt der Planer nach, statt still Daten zu verlieren.
  - Auch das automatische Abmelden nach Inaktivität meldet nur ab, wenn alles gespeichert ist.
- **Schul-PC:** Beim Öffnen steht „Deine Daten werden aus OneDrive geladen …“, bis alles da ist. Vorher lässt sich nichts anklicken, damit nichts versehentlich überschrieben wird.
  - Klappt das Laden nicht, steht dort der Grund, mit „Nochmal versuchen“ und „Neu anmelden“.
- Anmeldung funktioniert auch, wenn die Adresse mit „index.html“ geöffnet wird. Häufige Anmeldefehler der Schule werden verständlich erklärt.
- Kacheln und „Heute“ zeigen keine Vorschläge aus dem Jahresplan mehr. Du füllst alles selbst aus; der Jahresplan steht nur zugeklappt in der Stunde.

### Version 2.10 – ruhiger, Kachel antippen

- **Kachel antippen öffnet die Stunde.** In Thema und Notiz kannst du weiterhin direkt auf der Kachel schreiben. Am Kopf der Kachel ziehst du sie wie bisher woanders hin.
- **Weniger Text:** keine Erklärungen neben den Feldern und keine Beispiele mehr in leeren Feldern.
- **Rechte Spalte:** oben Links & Anhänge, dann Ideen und „Nach der Stunde“.
  - Ganz unten steht der Jahresplan, zugeklappt. Das Plan-Thema steht trotzdem im Kopf.
- **Jahresplan in der Stunde:** ein Knopf „Als Thema übernehmen“. Alles andere liegt unter „Mehr …“.
- Wer die Reihenfolge schon selbst angepasst hat, behält seine linke Spalte. Rechts wird einmalig neu sortiert.

### Version 2.9.1 – Stunden lassen sich wieder umstellen

- **Fehler behoben:** Hatte eine Stunde schon einen Eintrag (Thema, ✓ usw.), blieb sie auf dem alten Fach/der alten Klasse stehen – auch wenn die Vorlage geändert wurde.
  - Leere Stunden folgen jetzt immer der Vorlage.
  - Änderst du die Vorlage, ziehen geplante Stunden **ab heute** mit. Vergangene bleiben, wie sie waren.
- **„✎ Fach/Klasse ändern …“** in jeder Stunde: nur für diese eine Stunde, auf Wunsch gleich als Doppelstunde mit der nächsten Stunde.
- **Hinweis in der Stunde**, wenn sie vom Stundenplan abweicht, mit „Auf … umstellen“.
  - Wird sie dadurch zur 2. Hälfte einer Doppelstunde, wandert ihr Inhalt in die 1. Stunde. Es geht nichts verloren.
- **Vorlage A/B:** Oben stehen alle geplanten Stunden, die nicht mehr zum Stundenplan passen, mit „Alle laut Vorlage umstellen“.
  - Beim Bearbeiten eines Feldes siehst du, was in der anderen Woche (A/B) an dieser Stelle steht.

### Version 2.9 – Speichern abgesichert, Thema auf der Kachel, Farben, Blättern

- **Speichern:** „speichert …“ kann nicht mehr hängen bleiben. Antwortet OneDrive oder die Anmeldung nicht, kommt nach spätestens 25–90 Sekunden „⚠ Speichern fehlgeschlagen“ und ein neuer Versuch.
  - Ist die Microsoft-Anmeldung abgelaufen, steht oben „⚠ Neu anmelden“.
  - Ein Klick auf die Anzeige oben zeigt, wann zuletzt gespeichert wurde und den letzten Fehler. Dort gibt es „Jetzt speichern“ und „Neu anmelden“.
  - Deine Änderungen bleiben bis dahin sicher auf dem Gerät.
- **Thema immer auf der Kachel.** Was du im Stundenbild als Thema eingibst, steht sofort in der Woche.
  - Ist keine Kurznotiz da, zeigt die Kachel den Anfang der Notizen.
- **Felder farbig hervorheben:** In der Detailansicht neben jedem Feld auf den kleinen Kreis klicken und eine Farbe wählen. Das gilt für alle Stunden.
  - „Nach der Stunde“ ist orange voreingestellt; „keine“ nimmt die Farbe weg.
- **Blättern zwischen den Stunden:** Oben in der Detailansicht stehen alle Stunden des Tages.
  - ‹ und › springen zur vorigen bzw. nächsten Stunde, auch über den Tag hinaus.
  - Am PC geht das auch mit Alt+← / Alt+→.
- **Woche merken:** Wenn du gerade in einer anderen Woche geplant hast, öffnet „Woche“ genau diese Woche.
  - Nach 6 Stunden ohne Nutzung beginnt die Ansicht wieder bei der aktuellen Woche.
  - „Heute“ oben in der Woche springt jederzeit zurück.
- Einklappen und Ausblenden von Feldern (Einstellungen → Detailseite) wird jetzt wirklich gespeichert.

### Version 2.8.1 – OneNote-Link wird zuverlässig erkannt

- Beim Einfügen des OneNote-Links erkennt der Planer jetzt alle Formen, die OneNote kopiert: Web-Link, App-Link (onenote:) oder Link hinter dem Abschnittsnamen.
- Bevorzugt wird der Web-Link. Er öffnet OneNote im Browser, auch am Schul-PC.
- Hinweis, wenn der Link in ein privates OneDrive zeigt (geht am Schul-PC mit Schulkonto nicht auf).
- Knopf „Testen ↗“ im Dialog.

### Version 2.8 – Ideen, „▶ Jetzt“, Übernehmen ohne Überschreiben

- **💡 Ideen** (eigener Menüpunkt): Überschrift + aufklappbare Details, Fach/Klasse optional, ⭐ Favoriten oben, ♻ „immer wieder verwendbar“ (z. B. Spiele, Methoden), Suche und Filter (offen / eingeplant / umgesetzt). Neben der Woche stehen nur noch Favoriten und die neuesten.
- **In der Stunde**: Baustein „Ideen“ rechts – zeigt passende Ideen für diese Klasse und „Idee für 2a notieren … (Enter)“.
- **Übernehmen fragt immer „Wohin?“**: als Thema, an die Kurznotiz, an die Notizen oder als Ablauf-Zeile. Hat die Stunde schon ein Thema, ist „Kurznotiz“ vorausgewählt – ersetzt wird nur, wenn du es ausdrücklich wählst. Gilt für Ideen und den Themenpool (Kreativgruppe: „📅 Einplanen …“).
- **▶ Jetzt** (oben): direkt in die laufende Stunde – sonst die nächste von heute.
- **📓 OneNote**: In jeder Stunde gibt es den Knopf „📓 OneNote 2a verknüpfen“. Einmal den Link zum OneNote-Abschnitt der Klasse einfügen – danach öffnet der Knopf OneNote direkt dort.
- Am iPhone ist „Vorlage A/B“ aus der unteren Leiste gewandert (Platz für „Ideen“) – erreichbar unter Einstellungen → „Stundenplan (Vorlage A/B)“.

### Version 2.7 – ohne SuS-Daten

Die App speichert **keine Daten zu Schüler:innen** mehr (kein Menüpunkt „Klassen“, keine SuS-Notizen, Mitarbeit, Leistungen, Noten, Frühwarnungen).

- Was davon bisher gespeichert war, löscht die App beim ersten Öffnen – auf dem Gerät und in OneDrive (planer.json).
- **Notizen zu Kindern stattdessen in OneNote** (Schulkonto). In den *Einstellungen → Klassen* kannst du pro Klasse einen **OneNote-Link** eintragen (in OneNote: Rechtsklick auf den Abschnitt der Klasse → „Link zum Abschnitt kopieren“). Dann gibt es in jeder Stunde und unter „Heute“ einen Knopf **📓 OneNote 1a**.
- Stunden, Jahresplan, Ideen, Termine, To-dos und Reflexionen bleiben unverändert.

### Version 2.6.1 – Vergangene Stunden aus OneNote

Menü **Jahresplan → ⤓ Vergangene Stunden aus OneNote**:

1. In OneNote die Seite einer Woche öffnen, in die Tabelle klicken, **Strg+A** (2–3×, bis alles markiert ist), **Strg+C**.
2. In der App ins Feld klicken, **Strg+V**.
3. Woche prüfen (wird aus dem Titel „Woche 10 (9. - 13.11.)“ erkannt, sonst auswählen) und bei jeder Zeile Klasse/Fach prüfen („1A DG“ → 1a · DG). Das merkt sich die App.
4. **Übernehmen & nächste Woche** – nächste Seite einfügen.

Erste Zeile einer Zelle → Thema, ganzer Text → Notizen, Links → Links & Anhänge, die Spalte rechts neben Freitag → „Nach der Stunde“. Gibt es an dem Tag keine Stunde laut Stundenplan, nimmt die App eine andere Stunde derselben Klasse in dieser Woche. Bestehende Einträge werden nie überschrieben; doppelt einfügen schadet nicht.

### Version 2.6 – Jahresplan

Neuer Menüpunkt **Jahresplan** – ein Fahrplan, der mitrutscht:

- **Importieren** (＋ Plan importieren): Tabelle aus Word/OneNote einfügen oder eine .txt-Datei wählen. Jede Schulstufe einzeln – DG und INF gemeinsam oder pro Fach (Häkchen beim Fach weg = nur das andere importieren). Ferien-Zeilen werden übersprungen, [Check], Schreibtrainer und Puffer erkannt, Links wandern in „Links & Anhänge“ der Stunde.
- **Rutscht mit**: Die Themen legen sich der Reihe nach auf deine Stunden laut Vorlage A/B. Fällt eine Stunde aus (Ferien, Feiertag, „Stunde entfällt“), rutscht der Rest nach – zuerst werden Puffer aufgebraucht. 📌 = fixes Datum (z. B. Safer Internet Day). Reicht es sich bis Schulschluss nicht aus, siehst du das sofort.
- **Stand**: Wer mitten im Jahr importiert, steht automatisch beim Thema, das laut Originaldatum als Nächstes dran ist. Mit „Stand ändern …“ korrigierst du das.
- **In der Woche**: Leere Kacheln zeigen „📋 Thema laut Plan“ – antippen = übernehmen. In der Stunde: Baustein „Jahresplan“ mit Übernehmen, „Anderes Thema – Plan rutscht“ oder einem anderen Punkt.
- **Drei Ansichten**: Aktueller Plan · Ursprünglich (bleibt eingefroren) · Tatsächlich gehalten (füllt sich von selbst).
- **Bildungsplan**: Checkliste pro Klasse (≈ = automatisch aus dem Jahresplan erkannt) und Lehrplan-Matrix.
- **Themenpool** (z. B. Kreativgruppe): Ideen → Geplant → Gemacht, mit Rückmeldung und 🎯 Ziel. In der Gruppenstunde ein Thema aus dem Pool übernehmen.
- **Export**: jederzeit ⇩ Excel; nach Schulschluss speichert die App beim ersten Öffnen automatisch den „Jahresrückblick“ als Excel.

### Version 2.4 – Kacheln & Notizen
- Kacheln: kein „noch nicht geplant“ mehr. Stattdessen ein ✓ zum Abhaken, wenn eine Stunde fertig geplant ist (am PC erscheint der Kreis beim Darüberfahren).
- Die Kachel hat eine eigene **Kurznotiz**. Die ausführlichen **Notizen** in den Details bleiben getrennt und werden von der Kachel nie überschrieben. Bisherige Kachel-Notizen sind automatisch zur Kurznotiz geworden.
- Details: Kurznotiz, Ziel und Notizen stehen oben. Der **Ablauf** ist einklappbar (offen, sobald etwas drinsteht).
- **Dateien hineinziehen**: auf eine Kachel in der Woche oder irgendwo auf die Seite einer Stunde.
- **📌 Notizen** neben der Woche und unter „Heute“: bleiben stehen, bis du sie abhakst oder löschst.
- **To-dos** bleiben sichtbar, bis sie abgehakt sind – auch aus früheren Wochen (rot = überfällig).
- **Nach der Stunde**: ein Notizfeld (ersetzt „Was war gut“ / „Für nächstes Mal“ – Bisheriges wurde übernommen). Es steht in den Details rechts oben. Die Notiz erscheint als ↩-Zeile auf der Kachel der nächsten Stunde dieser Klasse. Wie viele Zeilen und ob nur bis zum ✓ oder immer: „Kachel anpassen“.
- **Bausteine verschieben**: in den Details einer Stunde einen Baustein am ⠿ neben der Überschrift anfassen (am PC erscheint es beim Darüberfahren, am iPhone kurz gedrückt halten) und an die gewünschte Stelle ziehen – auch in die rechte Spalte. Die Reihenfolge gilt für alle Stunden.

### Version 2.3 – Ferien-Countdown
- Countdown bis zu den nächsten Ferien und bis zu den Sommerferien (unter „Heute“ und in der Woche), gezählt in Schultagen.
- Ferien und schulfreie Tage für NÖ 2026/27 sind eingetragen (Einstellungen → Ferien & schulfreie Tage). Bitte mit dem Schulkalender abgleichen und schulautonome Tage ergänzen.
- An schulfreien Tagen werden leere Stunden ausgeblendet.

### Version 2.2 – Ideen
- **Ideen-Speicher** neben der Woche: Idee notieren, auf eine Stunde ziehen (am iPhone: → „In Stunde übernehmen“).

