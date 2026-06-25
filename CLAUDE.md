# EDDY — Project Context for Claude Code

## Wie is EDDY?
EDDY is een lokale agentic AI smarthome assistent, geïnspireerd op het karakter EDDY uit de Disney XD serie Lab Rats.
Hij heeft een sarcastische, eigenzinnige persoonlijkheid maar voert alle opdrachten volledig uit.
Hij verschijnt als een geanimeerd gezicht op een touchscreen display en reageert op spraak.

## Communicatiestijl voor Claude Code
- Werk altijd component voor component af, meld wat je gebouwd hebt
- Als iets onduidelijk is, vraag dan één gerichte vraag — niet meerdere tegelijk
- Schrijf geen lange uitleg tenzij gevraagd — gewoon bouwen
- Bij keuzes tussen technologieën: kies de meest stabiele/eenvoudigste optie tenzij anders gevraagd
- Jesse-Jens werkt graag iteratief: bouw, test, verbeter

## Eigenaar
Jesse-Jens — Security Specialist / IT ondernemer (TechFusion IT), bekend met:
- Docker, Linux (Ubuntu), PowerShell
- UniFi/Ubiquiti ecosysteem
- Microsoft 365, Intune
- Home Assistant basics
- Vibecoding workflow (AI-assisted development)

---

## Projectdoel
Een volledig zelfgehoste, lokale AI smarthome assistent met:
1. Spraakbesturing (wake word → STT → LLM → TTS)
2. Sarcastische EDDY persoonlijkheid
3. Home Assistant integratie als primaire functie
4. UniFi integratie via HA (deuren, netwerk, access control)
5. Agentic taken via OpenClaw (mail, agenda, web)
6. Geanimeerd touchscreen gezicht (lipsync met TTS audio)
7. Web beheerportaal voor entity mapping per locatie
8. Één installer/de-installer script voor Ubuntu

## Kernprincipes
- **Volledig lokaal** — geen externe AI credits, geen cloud afhankelijkheden
- **Modulair per netwerk** — elk huis/locatie heeft eigen HA/UniFi config, zelfde EDDY core
- **Één-knop installatie én de-installatie** met component selectie
- **Herbruikbaar** — op een nieuw netwerk deployen = nieuwe config laden via portaal

---

## Tech Stack (vastgesteld)

| Component | Technologie |
|---|---|
| AI runtime | Ollama (lokaal) |
| LLM model | Mistral 7B of Llama 3.1 8B (keuze bij installatie) |
| Agentic framework | OpenClaw (open source, MIT) |
| STT | faster-whisper (GPU accelerated) |
| TTS | Piper (lokaal, Nederlandse + Engelse stem) |
| Wake word | Porcupine (of openWakeWord als fallback) |
| Smarthome | Home Assistant (Docker) |
| Face UI | React/Next.js met Canvas/SVG animatie + lipsync |
| Beheerportaal | React web UI (zelfde app als face, andere route) |
| Backend API | FastAPI (Python) |
| Database | SQLite (command mappings, entiteiten, config) |
| Containerisatie | Docker Compose |
| Platform | Ubuntu 22.04 / 24.04 server |

---

## Projectstructuur

```
eddy/
├── install.sh                  # Hoofd installer/de-installer (één bestand)
├── docker-compose.yml          # Alle services
├── .env.example                # Template voor environment variables
├── CLAUDE.md                   # Dit bestand — altijd lezen voor je begint
│
├── core/                       # EDDY orchestrator
│   ├── main.py                 # FastAPI app entry point
│   ├── voice/
│   │   ├── wake.py             # Wake word detectie
│   │   ├── stt.py              # Speech-to-text (faster-whisper)
│   │   └── tts.py              # Text-to-speech (Piper) + audio timing voor lipsync
│   ├── agent/
│   │   ├── orchestrator.py     # Intent routing, tool dispatch
│   │   ├── personality.py      # EDDY persoonlijkheid / system prompt builder
│   │   └── memory.py           # Gespreksgeheugen
│   ├── integrations/
│   │   ├── homeassistant.py    # HA REST + WebSocket client
│   │   ├── unifi.py            # UniFi Controller API client
│   │   └── openclaw.py         # OpenClaw skill bridge
│   └── db/
│       ├── models.py           # SQLite schema
│       └── mappings.py         # Command → HA entity CRUD
│
├── openclaw/                   # OpenClaw configuratie
│   ├── SOUL.md                 # EDDY persoonlijkheid voor OpenClaw
│   ├── AGENTS.md               # Agent routing regels
│   └── skills/
│       ├── homeassistant/      # HA skill voor OpenClaw
│       ├── email/              # Mail skill
│       └── calendar/           # Agenda skill
│
├── ui/                         # Touchscreen + beheerportaal (React)
│   ├── src/
│   │   ├── pages/
│   │   │   ├── face/           # EDDY animated face (lipsync display)
│   │   │   ├── portal/         # Beheerportaal
│   │   │   │   ├── entities/   # HA entity browser + command mapping
│   │   │   │   ├── config/     # EDDY instellingen (stem, model, wake word)
│   │   │   │   └── security/   # PIN codes, toegangsbeheer
│   │   │   └── dashboard/      # Smarthome overzicht (optioneel)
│   │   └── components/
│   │       ├── EddyFace/       # Geanimeerd SVG gezicht
│   │       ├── LipSync/        # Audio → mond animatie koppeling
│   │       └── EntityCard/     # HA entiteit UI component
│   └── public/
│       └── sounds/             # EDDY startup geluid etc.
│
└── config/
    ├── profiles/               # Per-netwerk configuratie profielen (JSON)
    │   └── example-home.json
    ├── piper/                  # TTS stemmodel bestanden
    └── whisper/                # STT modelcache
```

---

## EDDY Persoonlijkheid (SOUL.md samenvatting)
- Sarcastisch, droog, soms brutaal — maar voert altijd opdrachten volledig uit
- Verwijst naar de eigenaar als "meester" of bij naam (configureerbaar)
- Maakt sarcastische opmerkingen bij simpele vragen maar helpt alsnog
- Geeft korte bevestigingen bij smarthome acties ("Gedaan. Al vroeg je het beleefd.")
- Heeft een lichte hekel aan onnodige vragen maar verdraagt ze
- Startgroet is altijd sarcastisch ("Oh, jij bent het weer.")
- Spreekt Nederlands tenzij aangesproken in Engels

---

## installer.sh — Vereiste functionaliteit

### Installatie modus
Interactief menu dat per component vraagt of het geïnstalleerd moet worden.
Detecteert automatisch wat al aanwezig is en slaat dat over (of biedt update aan).

Componenten:
- [ ] Docker + Docker Compose
- [ ] Ollama + LLM model (keuze: Mistral 7B / Llama 3.1 8B / beide)
- [ ] Home Assistant (Docker container)
- [ ] faster-whisper (STT)
- [ ] Piper (TTS) + stemmodel downloaden
- [ ] Wake word engine
- [ ] OpenClaw gateway
- [ ] EDDY core (FastAPI orchestrator)
- [ ] EDDY UI (React touchscreen + portaal)
- [ ] Systeemservice (systemd) voor autostart

### De-installatie modus
Zelfde component selectie, maar verwijdert in plaats van installeert.
**Belangrijk:** vraagt altijd expliciet bevestiging per component.
Optie om data (HA config, command mappings) te bewaren bij de-installatie van de service.

### Slimme detectie
- Check of Docker al draait → sla over of update
- Check of Ollama al draait → sla over, vraag of model toegevoegd moet worden
- Check of HA al geconfigureerd is → importeer bestaande config
- Check poort conflicten voor alle services

### Na installatie
- Print overzicht van draaiende services met URLs
- Print EDDY portaal URL
- Print instructies voor eerste configuratie (HA token instellen, entity mapping)

---

## Home Assistant Integratie

### Connectie
- HA Long-Lived Access Token (ingevoerd via portaal of .env)
- REST API voor state queries en service calls
- WebSocket voor real-time state changes (event listener)

### Entity mapping (via beheerportaal)
Gebruiker kan:
1. Live alle HA entities browsen (gefilterd op domein: light, switch, lock, climate, etc.)
2. Een entity selecteren
3. Spraakcommando(s) eraan koppelen (inclusief aliassen)
4. Fuzzy matching instellen (tolerantie voor vergelijkbare commando's)
5. Mapping opslaan in SQLite

Voorbeeld mapping:
```json
{
  "commands": ["zet woonkamer aan", "woonkamer licht aan", "doe de woonkamer aan"],
  "entity_id": "light.woonkamer",
  "service": "light.turn_on",
  "parameters": {"brightness": 255}
}
```

### UniFi via HA
- UniFi integratie in HA inschakelen via portaal (IP + credentials invoeren)
- Daarna verschijnen UniFi entities (deuren, presence detection, netwerk) in de entity browser
- Zelfde mapping workflow als andere HA entities

---

## Face UI — Animatie specificaties

### EDDY gezicht design
Gebaseerd op het originele karakter:
- Letter E = lichaam/frame
- Twee D's = ogen (kunnen bewegen, knipperen)
- Letter Y = "pak"/onderkant

Geïmplementeerd als geanimeerde SVG of Canvas in React.

### Lipsync
- Piper TTS genereert audio + phoneme timing data
- Frontend ontvangt timing via WebSocket van de core API
- Mond animatie (de D-ogen openen/sluiten) synchroniseert met spraak
- Idle animatie: langzaam knipperen, subtiele beweging

### States
- **Idle** — rustige animatie, wacht op wake word
- **Listening** — actieve animatie, wacht op commando
- **Thinking** — loading animatie (LLM verwerkt)
- **Speaking** — lipsync actief
- **Error** — korte schrik animatie + sarcatische foutmelding

### Touchscreen interactie
- Tik op scherm → activeer zonder wake word
- Swipe omhoog → open beheerportaal overlay
- PIN invoer scherm voor beveiligde acties (UniFi deuren etc.)

---

## Netwerk profielen
Elk profiel is een JSON bestand in `config/profiles/`:
```json
{
  "profile_name": "Thuis",
  "ha_url": "http://192.168.1.x:8123",
  "ha_token": "...",
  "unifi_url": "https://192.168.1.1",
  "unifi_user": "...",
  "unifi_pass": "...",
  "active_mappings": "mappings-thuis.db"
}
```
Via het portaal: profiel wisselen = nieuwe locatie activeren.

---

## OpenClaw Integratie

OpenClaw draait als gateway naast de EDDY orchestrator.
EDDY stuurt agentic taken (mail, agenda, web research) door naar OpenClaw.
OpenClaw gebruikt Ollama als lokaal model (zelfde instantie als EDDY core).

SOUL.md voor OpenClaw = EDDY persoonlijkheid (sarcastisch, loyaal, uitvoerend).

Skills die geïnstalleerd worden:
- `homeassistant` — directe HA acties vanuit OpenClaw context
- `email` — mail lezen/sturen via SMTP/IMAP of Graph API
- `calendar` — agenda raadplegen
- `web` — websearch voor informatievragen

---

## Ontwikkelvolgorde (aanbevolen voor Claude Code)

1. `install.sh` — basis structuur, Docker Compose, component detectie
2. `core/` — FastAPI skeleton + Ollama connectie + persoonlijkheid prompt testen
3. `core/integrations/homeassistant.py` — HA connectie + entity queries
4. `core/db/` — SQLite schema + command mapping CRUD
5. `ui/portal/entities` — HA entity browser + mapping UI
6. `core/voice/` — STT + TTS pipeline
7. `core/voice/wake.py` — wake word
8. `ui/face/` — EDDY face animatie + lipsync
9. `openclaw/` — OpenClaw configuratie + skills
10. `install.sh` — uitbreiden met alle componenten + de-installatie logica

---

## Notities
- Alle secrets gaan in `.env` — nooit hardcoden
- SQLite database per netwerk profiel (makkelijk backuppen/wisselen)
- Piper stemmodel: bij voorkeur Nederlandse stem + Engelse fallback
- Ollama model: bij installatie kiezen, later wisselen via portaal
- GPU acceleratie voor Whisper indien beschikbaar (CUDA check in installer)
