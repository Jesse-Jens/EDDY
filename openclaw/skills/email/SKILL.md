# Email Skill

## Doel
Lees, stuur en beheer e-mail namens de eigenaar.

## Configuratie
Credentials staan in environment variables:

### SMTP/IMAP (standaard)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` — voor versturen
- `IMAP_HOST`, `IMAP_PORT`, `IMAP_USER`, `IMAP_PASS` — voor lezen

### Microsoft Graph (alternatief)
Als `MAIL_PROVIDER=graph` in .env:
- `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`
- Gebruik Microsoft Graph API voor Outlook/M365 mailboxen

## Acties

### Ongelezen mail ophalen
1. Verbind met IMAP (of Graph API)
2. Haal ongelezen berichten op (max 10)
3. Geef per mail: afzender, onderwerp, korte samenvatting (max 2 zinnen)
4. Formaat: genummerde lijst

### Mail sturen
1. Vraag bevestiging als het naar een nieuw/onbekend adres gaat
2. Stel het bericht op in de toon die de gebruiker vraagt (of zakelijk als niet gespecificeerd)
3. Verstuur via SMTP of Graph
4. Bevestig: "Mail verstuurd naar [ontvanger]. Onderwerp: [onderwerp]."

### Mail beantwoorden
1. Haal het originele bericht op
2. Stel een antwoord op
3. Verstuur als reply (behoud thread)
4. Bevestig kort

### Mails samenvatten
1. Haal de laatste N ongelezen berichten op
2. Geef per mail een samenvatting van 1-2 zinnen
3. Groepeer op urgentie als relevant

## Regels
- Stuur NOOIT een mail zonder expliciete opdracht van de gebruiker
- Bij nieuwe ontvangers: vraag bevestiging
- Toon nooit volledige e-mailadressen van derden in het antwoord (privacy)
- Bij Graph API: gebruik delegated permissions, niet application permissions
- Foutmelding als credentials niet geconfigureerd: "E-mail is niet ingesteld. Configureer SMTP of Graph credentials in het portaal."
