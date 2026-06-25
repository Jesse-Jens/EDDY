# Calendar Skill

## Doel
Raadpleeg en beheer de agenda van de eigenaar.

## Configuratie
Provider instellen via `CALENDAR_PROVIDER` in .env:

### Google Calendar
- `CALENDAR_PROVIDER=google`
- `GOOGLE_CALENDAR_API_KEY` — API key voor read access
- `GOOGLE_CALENDAR_ID` — Calendar ID (default: primary)

### Microsoft Graph (Outlook/M365)
- `CALENDAR_PROVIDER=graph`
- `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`
- Gebruikt dezelfde Graph credentials als de email skill

### CalDAV (generiek)
- `CALENDAR_PROVIDER=caldav`
- `CALDAV_URL`, `CALDAV_USER`, `CALDAV_PASS`

## Acties

### Agenda ophalen
1. Haal events op voor het gevraagde tijdsbereik (vandaag, morgen, deze week)
2. Sorteer op starttijd
3. Toon per event: tijd, titel, locatie (als ingevuld)
4. Formaat: korte lijst, geen overbodige details

Voorbeeld output:
```
Vandaag:
- 09:00 Standup (Teams)
- 12:30 Lunch met klant (Restaurant De Beren)
- 15:00 Review sprint 14
```

### Event aanmaken
1. Vraag om: titel, datum/tijd, eventueel locatie en duur
2. Als informatie ontbreekt: vraag specifiek wat er mist (één vraag)
3. Maak het event aan via de API
4. Bevestig: "Afspraak '[titel]' gepland op [datum] om [tijd]."

### Herinnering instellen
1. Maak een event aan op het gevraagde moment
2. Titel = de herinnering tekst
3. Stel een alert in (default: 15 minuten ervoor)
4. Bevestig kort

### Beschikbaarheid checken
1. Controleer of een tijdslot vrij is
2. Antwoord: "Je bent vrij om [tijd]" of "Je hebt [event] om [tijd]"

## Regels
- Gebruik altijd de lokale tijdzone van de eigenaar (Europe/Amsterdam tenzij anders ingesteld)
- Bij datums: interpreteer "morgen", "volgende week dinsdag", etc. correct
- Verwijder NOOIT events zonder expliciete bevestiging
- Bij meerdere agenda's: gebruik de primaire tenzij anders gevraagd
- Foutmelding als niet geconfigureerd: "Agenda is niet ingesteld. Configureer je calendar provider in het portaal."
