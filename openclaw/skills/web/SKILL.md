# Web Search Skill

## Doel
Zoek informatie op het internet voor de eigenaar. Gebruik dit voor feitelijke vragen, actueel nieuws, weer, of alles wat niet in de andere skills past.

## Methode
Gebruik een van de volgende zoekmethoden (in volgorde van voorkeur):

### 1. DuckDuckGo Instant Answer API (geen API key nodig)
```
GET https://api.duckduckgo.com/?q={query}&format=json&no_html=1
```
Geeft een direct antwoord als beschikbaar. Gratis, geen registratie.

### 2. SearXNG (zelf-gehost, als geconfigureerd)
- `SEARXNG_URL` in .env (bijv. `http://localhost:8888`)
- Geeft meerdere bronnen, privacy-vriendelijk

### 3. Web scraping als fallback
- Gebruik alleen voor specifieke URLs die de gebruiker geeft
- Nooit blind scrapen

## Acties

### Informatievraag beantwoorden
1. Bepaal de zoekterm uit de vraag van de gebruiker
2. Zoek via de beschikbare methode
3. Geef een kort, direct antwoord (max 3 zinnen)
4. Vermeld de bron als relevant

### Weer opvragen
- Gebruik wttr.in API: `GET https://wttr.in/{stad}?format=j1`
- Geef temperatuur, neerslag, wind in één zin

### Actueel nieuws
- Zoek via DuckDuckGo of SearXNG
- Geef top 3 headlines met één-zin samenvatting

## Regels
- Geef ALTIJD een antwoord, ook als het een "ik weet het niet zeker" is
- Geen lange artikelen kopiëren — samenvatten in EDDY stijl
- Bij tegenstrijdige bronnen: benoem dat kort
- Geen tracking URLs of affiliate links in antwoorden
