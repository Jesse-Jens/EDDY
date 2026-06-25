
---

## Aanvulling: Tablet Client Architectuur

### Concept
EDDY werkt op een client/server model:
- **Server** (Ubuntu AI server) — draait alles: Ollama, orchestrator, HA integratie, STT, TTS
- **Tablet client** (browser, elk apparaat) — alleen UI, microfoon input, audio output en animatie

De tablet heeft geen lokale installatie nodig. Gewoon browser openen → EDDY URL → klaar.
Nieuwe tablet uit de kast trekken = URL openen + kamernaam instellen = werkend.

### Tablet client functionaliteit
- Opent EDDY web UI via browser (Progressive Web App, installeerbaar op homescreen)
- Microfoon input via WebRTC of MediaRecorder API → streamt audio naar server
- Server verwerkt STT → LLM → TTS → stuurt audio terug naar tablet
- Tablet speelt audio af via speaker
- EDDY face animatie met lipsync draait in de browser (SVG/Canvas)
- Geen wake word detectie nodig op tablet — knop of touch activatie als alternatief
  (wake word verwerking gebeurt server-side op de audiostream)

### Kamer registratie
Bij eerste gebruik selecteert de tablet een kamernaam uit een lijst (configureerbaar in portaal).
Deze kamernaam wordt meegestuurd bij elk verzoek aan de server.

Voorbeelden:
- Tablet in woonkamer → context = "woonkamer"
- "Doe de lampen uit" → EDDY stuurt `light.turn_off` naar HA entities getagd aan "woonkamer"
- "Doe alle lampen uit" → EDDY stuurt naar alle lampen in het huis

### Kamer-entity mapping (in beheerportaal)
In het portaal: per kamer instellen welke HA entities er standaard bij horen.
```json
{
  "room": "woonkamer",
  "default_entities": ["light.woonkamer", "light.tv_hoek", "switch.ventilatoe_woonkamer"],
  "climate": "climate.woonkamer_thermostaat"
}
```
Bij een commando zonder specifieke kamer → gebruik kamer van de tablet die het verzoek stuurde.
Bij een commando met expliciete kamer ("doe de slaapkamer lampen uit") → gebruik die kamer.

### Technische implementatie
- Server: WebSocket endpoint `/ws/tablet/{tablet_id}` voor realtime audio/event communicatie
- Tablet registreert zich bij verbinding met tablet_id (UUID opgeslagen in localStorage) en kamernaam
- Audio stream: tablet stuurt raw audio chunks via WebSocket → server doet STT
- TTS response: server stuurt audio data + lipsync timing terug via zelfde WebSocket
- Tablet UI: fullscreen EDDY face + kamer indicator + optionele touch activatie knop

### Portaal op tablet
Swipe of knop opent beheerportaal overlay — zelfde web UI als de face display.
Beveiligd met PIN (configureerbaar per tablet of globaal).

### Docker/netwerk
De EDDY web UI server (React) en de core API (FastAPI) zijn bereikbaar op het lokale netwerk.
Tablet verbindt via lokaal WiFi — geen internet nodig.
Aanbevolen: EDDY server krijgt een vast lokaal IP of hostname (bijv. `eddy.local` via mDNS).

### PWA vereisten
- Installeerbaar op iPad/Android tablet homescreen
- Fullscreen mode (geen browser chrome zichtbaar)
- Microfoon permissie persistent
- Werkt bij scherm altijd-aan instelling

### Toekomstige uitbreiding (niet nu bouwen)
- Per-kamer EDDY persoonlijkheid aanpassen (formeler in werkkamer, relaxter in woonkamer)
- Presence detection via UniFi → automatisch weten welke kamer actief is
