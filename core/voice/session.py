import asyncio
import base64
import logging

from fastapi import WebSocket

from core.voice.stt import AudioBuffer, transcribe
from core.voice.tts import synthesize
from core.voice.wake import WakeWordDetector
from core.agent.orchestrator import EddyOrchestrator

logger = logging.getLogger("eddy.session")


class TabletVoiceSession:
    """Beheert de volledige voice flow voor één tablet connectie.

    Flow: audio in → wake word → STT → orchestrator → TTS → audio + timing out
    """

    def __init__(
        self,
        tablet_id: str,
        room_context: str,
        websocket: WebSocket,
        orchestrator: EddyOrchestrator,
    ):
        self.tablet_id = tablet_id
        self.room_context = room_context
        self.ws = websocket
        self.orchestrator = orchestrator

        self.is_listening = False
        self.audio_buffer = AudioBuffer()

        self.wake_detector = WakeWordDetector(
            tablet_id=tablet_id,
            on_wake=self._on_wake_detected,
        )

    async def initialize(self):
        try:
            await self.wake_detector.initialize()
            logger.info("Voice session gestart voor tablet %s (kamer: %s)", self.tablet_id, self.room_context)
        except Exception as e:
            logger.warning("Wake word init mislukt voor %s: %s — alleen tekst/touch activatie", self.tablet_id, e)

    async def process_audio(self, audio_bytes: bytes):
        """Verwerk inkomende audio chunk van tablet."""

        if self.is_listening:
            status = self.audio_buffer.add_chunk(audio_bytes)

            if status == "complete":
                await self._process_speech()
        else:
            try:
                await self.wake_detector.process_chunk(audio_bytes)
            except Exception as e:
                logger.debug("Wake word processing fout: %s", e)

    async def activate_listening(self):
        """Activeer luisteren zonder wake word (touch/tekst activatie)."""
        if self.is_listening:
            return

        self.is_listening = True
        self.audio_buffer.reset()
        await self._send_event("wake_detected")
        await self._send_state("listening")

    async def _on_wake_detected(self):
        """Callback wanneer wake word gedetecteerd wordt."""
        self.is_listening = True
        self.audio_buffer.reset()
        await self._send_event("wake_detected")
        await self._send_state("listening")

    async def _process_speech(self):
        """Verwerk gebufferde spraak: STT → LLM → TTS → response naar tablet."""
        self.is_listening = False

        await self._send_state("thinking")

        audio_data = self.audio_buffer.get_audio_bytes()
        self.audio_buffer.reset()

        if len(audio_data) < 3200:  # minder dan 0.1s audio
            logger.debug("Te kort audio fragment — genegeerd")
            await self._send_state("idle")
            return

        try:
            text = await transcribe(audio_data)
        except Exception as e:
            logger.error("STT fout: %s", e)
            await self._send_error("Ik kon je niet verstaan. Probeer het opnieuw.")
            return

        if not text or len(text.strip()) < 2:
            logger.debug("Lege transcriptie — genegeerd")
            await self._send_state("idle")
            return

        logger.info("Tablet %s zegt: %s", self.tablet_id, text)
        await self._send_event("transcription", {"text": text})

        try:
            response_text = await self.orchestrator.chat(text, room_context=self.room_context)
        except Exception as e:
            logger.error("Orchestrator fout: %s", e)
            await self._send_error("Mijn hersenen werken even niet mee. Probeer het later.")
            return

        logger.info("EDDY antwoordt: %s", response_text[:80])

        try:
            tts_result = await synthesize(response_text)
            audio_b64 = base64.b64encode(tts_result.audio).decode("ascii")
        except Exception as e:
            logger.error("TTS fout: %s", e)
            audio_b64 = ""
            tts_result = None

        await self.ws.send_json({
            "type": "response",
            "text": response_text,
            "audio": audio_b64,
            "timing": tts_result.timing if tts_result else [],
            "room_context": self.room_context,
        })

        if tts_result and tts_result.duration_s > 0:
            await self._send_state("speaking")
            await asyncio.sleep(tts_result.duration_s)

        await self._send_state("idle")

    async def _send_state(self, state: str):
        try:
            await self.ws.send_json({"type": "state", "state": state})
        except Exception:
            pass

    async def _send_event(self, event: str, data: dict | None = None):
        try:
            msg = {"type": "event", "event": event}
            if data:
                msg.update(data)
            await self.ws.send_json(msg)
        except Exception:
            pass

    async def _send_error(self, message: str):
        try:
            await self.ws.send_json({
                "type": "response",
                "text": message,
                "audio": "",
                "timing": [],
                "error": True,
            })
            await self._send_state("error")
            await asyncio.sleep(2)
            await self._send_state("idle")
        except Exception:
            pass

    def set_room(self, room_name: str):
        self.room_context = room_name

    def cleanup(self):
        self.wake_detector.reset()
        self.audio_buffer.reset()
