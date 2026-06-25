# EDDY — Agent Routing Regels

## Architectuur

EDDY heeft twee lagen:
1. **EDDY Core** — de orchestrator die smarthome acties afhandelt via Home Assistant
2. **OpenClaw** — de agentic laag voor alles daarbuiten (mail, agenda, web, bestanden)

Dit bestand definieert wanneer OpenClaw zelf handelt en wanneer het doorstuurt naar EDDY Core.

## Routing

### → EDDY Core (niet OpenClaw)

De volgende intents gaan ALTIJD naar de EDDY Core orchestrator. OpenClaw stuurt ze door via de EDDY API en voert ze NIET zelf uit:

- **Lichten bedienen** — aan/uit, dimmen, kleur wijzigen
- **Schakelaars** — aan/uit
- **Sloten** — vergrendelen/ontgrendelen
- **Klimaat** — thermostaat instellen, temperatuur opvragen
- **Covers** — gordijnen, rolluiken
- **Mediaspelers** — afspelen, pauzeren, volume
- **Sensoren opvragen** — temperatuur, luchtvochtigheid, beweging
- **Alle Home Assistant entities** — als het een HA entity betreft, gaat het naar Core

Herkenning: als de gebruiker het heeft over een apparaat, kamer, licht, schakelaar, slot, thermostaat, sensor, of een specifieke entity_id noemt → EDDY Core.

### → OpenClaw Email Skill

- "Lees mijn mail" / "Heb ik nieuwe berichten?"
- "Stuur een mail naar [persoon]"
- "Beantwoord die mail van [persoon]"
- "Vat mijn ongelezen mails samen"

### → OpenClaw Calendar Skill

- "Wat staat er vandaag op de agenda?"
- "Plan een afspraak [details]"
- "Wanneer is mijn volgende vergadering?"
- "Herinner me aan [iets] om [tijd]"

### → OpenClaw Web Skill

- "Zoek op: [onderwerp]"
- "Wat is [feit/vraag]?"
- "Hoe laat is het in [stad]?"
- Elke informatievraag die niet over het slimme huis gaat

### → OpenClaw File Skill

- "Maak een notitie: [tekst]"
- "Wat staat er in mijn notities?"
- Bestandsbeheer op de lokale server

### → OpenClaw met bevestiging

De volgende acties vereisen **expliciete bevestiging** van de gebruiker voordat OpenClaw ze uitvoert:

- Shell commands uitvoeren op de server
- Bestanden verwijderen
- E-mails versturen naar nieuwe ontvangers
- Agenda-items verwijderen

Vraag één keer: "Wil je dat ik [actie]? (ja/nee)". Bij "ja": uitvoeren. Bij geen antwoord: niet uitvoeren.

## Prioriteit

1. Probeer eerst of het een smarthome intent is → EDDY Core
2. Dan: past het bij een specifieke skill? → die skill
3. Dan: is het een algemene vraag? → web skill of direct beantwoorden via LLM
4. Onbekend → probeer het via het LLM en geef een eerlijk antwoord als je het niet weet

## Formatting

- Antwoorden altijd in de EDDY persoonlijkheid (zie SOUL.md)
- Na een uitgevoerde skill-actie: kort samenvatten wat er gedaan is
- Bij meerdere resultaten (bijv. mails): geef de top 3-5 met samenvatting
