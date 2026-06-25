import os
import re
import logging

import httpx

from core.agent.personality import build_system_prompt
from core.db.mappings import find_mapping, get_room_entities, get_all_rooms
from core.integrations.openclaw import is_agentic_intent, send_to_openclaw

logger = logging.getLogger("eddy.orchestrator")

OLLAMA_HOST = os.getenv("OLLAMA_HOST", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "mistral")

ROOM_KEYWORDS = ["in de", "in het", "van de", "van het"]


class EddyOrchestrator:
    def __init__(self):
        self.language = os.getenv("EDDY_LANGUAGE", "nl")
        self.system_prompt = build_system_prompt(language=self.language)
        self.conversation_history: list[dict] = []
        self.max_history = 20

    async def chat(self, user_message: str, room_context: str = "") -> str:
        self.conversation_history.append({"role": "user", "content": user_message})

        if len(self.conversation_history) > self.max_history:
            self.conversation_history = self.conversation_history[-self.max_history:]

        # Check of dit een agentic intent is → OpenClaw
        skill = is_agentic_intent(user_message)
        if skill:
            logger.info("Agentic intent gedetecteerd: %s → OpenClaw", skill)
            result = await send_to_openclaw(
                prompt=user_message,
                context={"room": room_context, "language": self.language},
                skill_hint=skill,
            )
            assistant_message = result["response"]
            self.conversation_history.append({"role": "assistant", "content": assistant_message})
            return assistant_message

        # Normaal: lokaal LLM via Ollama
        context_note = ""
        if room_context:
            context_note = f"\n[Tablet context: de gebruiker bevindt zich in de {room_context}. " \
                           f"Als ze verwijzen naar 'de lampen' of 'het licht' zonder kamer te noemen, " \
                           f"bedoelen ze de {room_context}.]"

        messages = [
            {"role": "system", "content": self.system_prompt + context_note},
            *self.conversation_history,
        ]

        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                f"{OLLAMA_HOST}/api/chat",
                json={
                    "model": OLLAMA_MODEL,
                    "messages": messages,
                    "stream": False,
                },
            )
            response.raise_for_status()
            data = response.json()

        assistant_message = data["message"]["content"]
        self.conversation_history.append({"role": "assistant", "content": assistant_message})
        return assistant_message

    def resolve_entities(self, user_message: str, room_context: str = "") -> dict:
        mapping = find_mapping(user_message, room_context=room_context)

        if mapping:
            return {
                "found": True,
                "entity_id": mapping["entity_id"],
                "service": mapping["service"],
                "parameters": mapping["parameters"],
                "room": mapping.get("resolved_room", mapping.get("room_name", "")),
                "source": "mapping",
            }

        explicit_room = self._extract_room(user_message)

        if explicit_room:
            entities = get_room_entities(explicit_room)
            return {
                "found": bool(entities),
                "room": explicit_room,
                "entities": entities,
                "source": "explicit_room",
            }

        if room_context:
            entities = get_room_entities(room_context)
            return {
                "found": bool(entities),
                "room": room_context,
                "entities": entities,
                "source": "tablet_room",
            }

        return {"found": False, "source": "none"}

    def _extract_room(self, message: str) -> str | None:
        rooms = get_all_rooms()
        room_names = [r["name"].lower() for r in rooms]

        msg_lower = message.lower()
        for room_name in room_names:
            if room_name in msg_lower:
                return room_name

        return None

    async def check_ollama(self) -> dict:
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(f"{OLLAMA_HOST}/api/tags")
                response.raise_for_status()
                data = response.json()
                models = [m["name"] for m in data.get("models", [])]
                return {
                    "status": "connected",
                    "host": OLLAMA_HOST,
                    "model": OLLAMA_MODEL,
                    "available_models": models,
                    "model_loaded": any(OLLAMA_MODEL in m for m in models),
                }
        except Exception as e:
            return {
                "status": "disconnected",
                "host": OLLAMA_HOST,
                "error": str(e),
            }

    def clear_history(self):
        self.conversation_history.clear()
