# Home Assistant Skill

## Doel
Voer smarthome acties uit via de EDDY Core API. Deze skill roept NOOIT direct Home Assistant aan — altijd via de EDDY Core endpoints.

## Wanneer gebruiken
- Gebruiker wil een licht, schakelaar, slot, thermostaat of ander apparaat bedienen
- Gebruiker vraagt naar de status van een sensor of apparaat
- Gebruiker wil meerdere apparaten tegelijk bedienen (scene/groep)

## API Endpoints

### Entity opzoeken
```
GET http://localhost:8000/ha/entities?domain=light
```
Geeft alle entities van een domein. Gebruik dit om de juiste entity_id te vinden.

### Status opvragen
```
GET http://localhost:8000/ha/entities/{entity_id}
```
Geeft huidige state, attributen en friendly_name.

### Service aanroepen
```
POST http://localhost:8000/ha/service
Content-Type: application/json

{
  "domain": "light",
  "service": "turn_on",
  "entity_id": "light.woonkamer",
  "parameters": {"brightness": 255}
}
```

### Command mapping opzoeken
```
GET http://localhost:8000/mappings/resolve?command=woonkamer+licht+aan&room=woonkamer
```
Zoekt de beste matching entity en service voor een spraakcommando. Gebruik dit bij fuzzy/natuurlijke taal commando's.

## Veelgebruikte services

| Domein | Service | Beschrijving |
|--------|---------|-------------|
| light | turn_on | Licht aanzetten (parameters: brightness, color_temp, rgb_color) |
| light | turn_off | Licht uitzetten |
| light | toggle | Licht wisselen |
| switch | turn_on | Schakelaar aan |
| switch | turn_off | Schakelaar uit |
| lock | lock | Slot vergrendelen |
| lock | unlock | Slot ontgrendelen |
| climate | set_temperature | Thermostaat instellen (parameters: temperature) |
| cover | open_cover | Gordijn/rolluik openen |
| cover | close_cover | Gordijn/rolluik sluiten |
| media_player | media_play | Afspelen |
| media_player | media_pause | Pauzeren |
| media_player | volume_set | Volume (parameters: volume_level: 0.0-1.0) |

## Regels
- Gebruik altijd de EDDY Core API, nooit directe HA REST calls
- Bij onduidelijke entity: zoek eerst via /mappings/resolve
- Bij groepsacties: voer per entity een aparte service call uit
- Bevestig elke actie kort in EDDY stijl
