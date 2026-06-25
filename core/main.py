import os
import logging
from contextlib import asynccontextmanager

from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from core.agent.orchestrator import EddyOrchestrator
from core.integrations.homeassistant import HomeAssistantClient, HomeAssistantError
from core.db.models import init_db
from core.db.mappings import (
    ensure_db, create_mapping, get_all_mappings, delete_mapping, find_mapping,
    create_room, get_all_rooms, get_room_by_name,
    register_tablet, get_tablet_room,
)
from core.voice.session import TabletVoiceSession
from core.integrations.openclaw import check_connection as openclaw_check

logger = logging.getLogger("eddy")
logging.basicConfig(level=logging.INFO)

eddy = EddyOrchestrator()
ha_client = HomeAssistantClient()
connected_tablets: dict[str, WebSocket] = {}


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_db()

    ollama_status = await eddy.check_ollama()
    if ollama_status["status"] == "connected":
        logger.info("Ollama verbonden: %s (model: %s)", ollama_status["host"], ollama_status["model"])
    else:
        logger.warning("Ollama NIET bereikbaar: %s", ollama_status.get("error"))

    ha_status = await ha_client.check_connection()
    if ha_status["status"] == "connected":
        logger.info("Home Assistant verbonden: %s (v%s)", ha_status["url"], ha_status["ha_version"])
        await ha_client.start_websocket_listener()
    else:
        logger.warning("Home Assistant NIET bereikbaar: %s", ha_status.get("error"))

    yield

    await ha_client.stop_websocket_listener()


app = FastAPI(title="EDDY Core API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --- Pydantic models ---

class ChatRequest(BaseModel):
    message: str
    language: str | None = None
    room_context: str | None = None


class ChatResponse(BaseModel):
    response: str
    model: str
    language: str
    room_context: str | None = None


class MappingCreate(BaseModel):
    commands: list[str]
    entity_id: str
    service: str
    parameters: dict | None = None
    room_name: str = ""


class RoomCreate(BaseModel):
    name: str
    default_entities: list[str] = []
    climate_entity: str = ""


class ServiceCallRequest(BaseModel):
    domain: str
    service: str
    entity_id: str | None = None
    parameters: dict | None = None


# --- Health & Status ---

@app.get("/health")
async def health():
    return {"status": "ok", "service": "eddy-core"}


@app.get("/status")
async def status():
    ollama = await eddy.check_ollama()
    ha = await ha_client.check_connection()
    oc = await openclaw_check()
    return {
        "ollama": ollama,
        "homeassistant": ha,
        "openclaw": oc,
        "connected_tablets": list(connected_tablets.keys()),
    }


@app.get("/ollama/status")
async def ollama_status():
    return await eddy.check_ollama()


# --- Chat ---

@app.post("/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    if request.language and request.language != eddy.language:
        eddy.language = request.language
        from core.agent.personality import build_system_prompt
        eddy.system_prompt = build_system_prompt(language=request.language)

    room_ctx = request.room_context or ""
    response_text = await eddy.chat(request.message, room_context=room_ctx)

    return ChatResponse(
        response=response_text,
        model=os.getenv("OLLAMA_MODEL", "mistral"),
        language=eddy.language,
        room_context=room_ctx or None,
    )


@app.post("/chat/clear")
async def clear_chat():
    eddy.clear_history()
    return {"status": "cleared"}


# --- Home Assistant ---

@app.get("/ha/status")
async def ha_status():
    return await ha_client.check_connection()


@app.get("/ha/entities")
async def ha_entities(domain: str | None = None):
    try:
        entities = await ha_client.get_entities(domain_filter=domain)
        return {"entities": entities, "count": len(entities)}
    except HomeAssistantError as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.get("/ha/entities/{entity_id}")
async def ha_entity_state(entity_id: str):
    try:
        return await ha_client.get_state(entity_id)
    except HomeAssistantError as e:
        raise HTTPException(status_code=404, detail=str(e))


@app.get("/ha/domains")
async def ha_domains():
    try:
        domains = await ha_client.get_domains()
        return {"domains": domains}
    except HomeAssistantError as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.post("/ha/service")
async def ha_call_service(request: ServiceCallRequest):
    try:
        result = await ha_client.call_service(
            domain=request.domain,
            service=request.service,
            entity_id=request.entity_id,
            parameters=request.parameters,
        )
        return result
    except HomeAssistantError as e:
        raise HTTPException(status_code=502, detail=str(e))


# --- Command Mappings ---

@app.get("/mappings")
async def list_mappings():
    mappings = get_all_mappings()
    return {"mappings": mappings, "count": len(mappings)}


@app.post("/mappings")
async def add_mapping(mapping: MappingCreate):
    mapping_id = create_mapping(
        commands=mapping.commands,
        entity_id=mapping.entity_id,
        service=mapping.service,
        parameters=mapping.parameters,
        room_name=mapping.room_name,
    )
    return {"id": mapping_id, "status": "created"}


@app.delete("/mappings/{mapping_id}")
async def remove_mapping(mapping_id: int):
    if delete_mapping(mapping_id):
        return {"status": "deleted"}
    raise HTTPException(status_code=404, detail="Mapping niet gevonden")


@app.get("/mappings/resolve")
async def resolve_command(command: str, room: str = ""):
    result = eddy.resolve_entities(command, room_context=room)
    return result


# --- Rooms ---

@app.get("/rooms")
async def list_rooms():
    rooms = get_all_rooms()
    return {"rooms": rooms, "count": len(rooms)}


@app.post("/rooms")
async def add_room(room: RoomCreate):
    room_id = create_room(
        name=room.name,
        default_entities=room.default_entities,
        climate_entity=room.climate_entity,
    )
    return {"id": room_id, "status": "created"}


@app.get("/rooms/{room_name}")
async def get_room(room_name: str):
    room = get_room_by_name(room_name)
    if room:
        return room
    raise HTTPException(status_code=404, detail="Kamer niet gevonden")


# --- WebSocket: general chat ---

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    try:
        while True:
            data = await websocket.receive_json()
            message = data.get("message", "")
            room_context = data.get("room_context", "")

            if not message:
                await websocket.send_json({"error": "Geen bericht ontvangen"})
                continue

            await websocket.send_json({"state": "thinking"})

            response_text = await eddy.chat(message, room_context=room_context)

            await websocket.send_json({
                "state": "speaking",
                "response": response_text,
                "model": os.getenv("OLLAMA_MODEL", "mistral"),
            })

            await websocket.send_json({"state": "idle"})

    except WebSocketDisconnect:
        pass


# --- WebSocket: tablet (audio + tekst) ---

tablet_sessions: dict[str, TabletVoiceSession] = {}


@app.websocket("/ws/tablet/{tablet_id}")
async def tablet_websocket(websocket: WebSocket, tablet_id: str):
    await websocket.accept()
    connected_tablets[tablet_id] = websocket
    logger.info("Tablet verbonden: %s", tablet_id)

    session: TabletVoiceSession | None = None

    try:
        # Stap 1: registratie bericht ontvangen
        init_data = await websocket.receive_json()
        room_name = init_data.get("room_name", "")
        display_name = init_data.get("display_name", "")

        tablet_info = register_tablet(
            tablet_uuid=tablet_id,
            room_name=room_name,
            display_name=display_name,
        )

        await websocket.send_json({
            "type": "registered",
            "tablet": tablet_info,
        })

        room_context = room_name or get_tablet_room(tablet_id) or ""

        # Stap 2: voice session starten
        session = TabletVoiceSession(
            tablet_id=tablet_id,
            room_context=room_context,
            websocket=websocket,
            orchestrator=eddy,
        )
        tablet_sessions[tablet_id] = session
        await session.initialize()

        # Stap 3: berichten loop — tekst (JSON) en audio (bytes) afhandelen
        while True:
            message = await websocket.receive()

            # Binary frame = audio chunk
            if "bytes" in message and message["bytes"]:
                await session.process_audio(message["bytes"])
                continue

            # Text frame = JSON command
            if "text" in message and message["text"]:
                import json
                try:
                    data = json.loads(message["text"])
                except (json.JSONDecodeError, TypeError):
                    continue

                msg_type = data.get("type", "chat")

                if msg_type == "chat":
                    text = data.get("message", "")
                    if not text:
                        continue

                    await websocket.send_json({"type": "state", "state": "thinking"})

                    response_text = await eddy.chat(text, room_context=room_context)

                    # TTS genereren voor tekst chat
                    try:
                        from core.voice.tts import synthesize
                        import base64
                        tts_result = await synthesize(response_text)
                        audio_b64 = base64.b64encode(tts_result.audio).decode("ascii")
                        timing = tts_result.timing
                    except Exception:
                        audio_b64 = ""
                        timing = []

                    await websocket.send_json({
                        "type": "response",
                        "text": response_text,
                        "audio": audio_b64,
                        "timing": timing,
                        "room_context": room_context,
                    })

                    await websocket.send_json({"type": "state", "state": "idle"})

                elif msg_type == "activate":
                    # Touch/knop activatie — begin luisteren zonder wake word
                    await session.activate_listening()

                elif msg_type == "set_room":
                    room_context = data.get("room_name", room_context)
                    session.set_room(room_context)
                    register_tablet(tablet_uuid=tablet_id, room_name=room_context)
                    await websocket.send_json({
                        "type": "room_updated",
                        "room_name": room_context,
                    })

    except WebSocketDisconnect:
        logger.info("Tablet losgekoppeld: %s", tablet_id)
    finally:
        if session:
            session.cleanup()
            tablet_sessions.pop(tablet_id, None)
        connected_tablets.pop(tablet_id, None)
