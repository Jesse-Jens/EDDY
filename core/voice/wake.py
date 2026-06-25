import os
import asyncio
import logging
from typing import Callable, Awaitable

import numpy as np

logger = logging.getLogger("eddy.wakeword")

WAKE_WORD = os.getenv("EDDY_WAKE_WORD", "hey_jarvis")
WAKE_THRESHOLD = float(os.getenv("WAKE_THRESHOLD", "0.5"))
WAKE_COOLDOWN_MS = 2000
SAMPLE_RATE = 16000
CHUNK_SAMPLES = 1280  # 80ms at 16kHz — openWakeWord expects this

_oww_model = None
_oww_lock = asyncio.Lock()


async def _get_model():
    global _oww_model
    if _oww_model is not None:
        return _oww_model

    async with _oww_lock:
        if _oww_model is not None:
            return _oww_model

        import openwakeword
        from openwakeword.model import Model

        openwakeword.utils.download_models()

        _oww_model = Model(
            wakeword_models=[WAKE_WORD],
            inference_framework="onnx",
        )
        logger.info("openWakeWord model geladen: %s (threshold=%.2f)", WAKE_WORD, WAKE_THRESHOLD)
        return _oww_model


class WakeWordDetector:
    """Per-tablet wake word detector instantie."""

    def __init__(self, tablet_id: str, on_wake: Callable[[], Awaitable[None]]):
        self.tablet_id = tablet_id
        self.on_wake = on_wake
        self._model = None
        self._cooldown_until = 0.0
        self._buffer = bytearray()

    async def initialize(self):
        import openwakeword
        from openwakeword.model import Model

        try:
            openwakeword.utils.download_models()
        except Exception:
            pass

        self._model = Model(
            wakeword_models=[WAKE_WORD],
            inference_framework="onnx",
        )
        logger.info("Wake word detector gestart voor tablet %s", self.tablet_id)

    async def process_chunk(self, audio_bytes: bytes):
        """Verwerk een audio chunk (raw 16-bit PCM, 16kHz mono)."""
        if self._model is None:
            await self.initialize()

        import time
        now = time.time() * 1000
        if now < self._cooldown_until:
            return

        self._buffer.extend(audio_bytes)

        chunk_bytes = CHUNK_SAMPLES * 2  # 16-bit = 2 bytes per sample

        while len(self._buffer) >= chunk_bytes:
            raw = bytes(self._buffer[:chunk_bytes])
            del self._buffer[:chunk_bytes]

            samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0

            loop = asyncio.get_event_loop()
            prediction = await loop.run_in_executor(
                None,
                lambda: self._model.predict(samples),
            )

            for model_name, score in prediction.items():
                if score >= WAKE_THRESHOLD:
                    logger.info(
                        "Wake word gedetecteerd voor tablet %s: %s (score=%.3f)",
                        self.tablet_id, model_name, score,
                    )
                    self._cooldown_until = time.time() * 1000 + WAKE_COOLDOWN_MS
                    self._buffer.clear()
                    await self.on_wake()
                    return

    def reset(self):
        self._buffer.clear()
        if self._model:
            self._model.reset()
