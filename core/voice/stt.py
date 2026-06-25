import os
import io
import wave
import struct
import logging
import asyncio
from collections import deque

logger = logging.getLogger("eddy.stt")

WHISPER_MODEL = os.getenv("WHISPER_MODEL", "small")
WHISPER_LANGUAGE = os.getenv("WHISPER_LANGUAGE", "nl")
SAMPLE_RATE = 16000
CHANNELS = 1
SAMPLE_WIDTH = 2  # 16-bit PCM

# Silence detection: 0.8s of silence after speech triggers transcription
SILENCE_THRESHOLD = 500  # RMS amplitude threshold
SILENCE_DURATION_MS = 800
SPEECH_MIN_DURATION_MS = 300

_model = None
_model_lock = asyncio.Lock()


def _detect_device():
    try:
        import torch
        if torch.cuda.is_available():
            logger.info("CUDA GPU gedetecteerd — whisper draait op GPU")
            return "cuda", "float16"
    except ImportError:
        pass
    logger.info("Geen CUDA — whisper draait op CPU")
    return "cpu", "int8"


async def _get_model():
    global _model
    if _model is not None:
        return _model

    async with _model_lock:
        if _model is not None:
            return _model

        from faster_whisper import WhisperModel

        device, compute_type = _detect_device()
        logger.info("Whisper model laden: %s (device=%s, compute=%s)", WHISPER_MODEL, device, compute_type)

        _model = WhisperModel(
            WHISPER_MODEL,
            device=device,
            compute_type=compute_type,
        )
        logger.info("Whisper model geladen")
        return _model


def _rms(audio_bytes: bytes) -> float:
    if len(audio_bytes) < 2:
        return 0.0
    count = len(audio_bytes) // 2
    samples = struct.unpack(f"<{count}h", audio_bytes[:count * 2])
    if not samples:
        return 0.0
    return (sum(s * s for s in samples) / len(samples)) ** 0.5


class AudioBuffer:
    """Buffert audio chunks en detecteert spraak/stilte voor segmentatie."""

    def __init__(self):
        self.chunks: deque[bytes] = deque()
        self.total_bytes = 0
        self.is_speech_active = False
        self.silence_frames = 0
        self.speech_frames = 0
        self._chunk_duration_ms = 100  # expected chunk duration

    def add_chunk(self, chunk: bytes) -> str:
        """Voeg audio chunk toe. Returns: 'buffering', 'speech', of 'complete'."""
        self.chunks.append(chunk)
        self.total_bytes += len(chunk)

        rms = _rms(chunk)

        if rms > SILENCE_THRESHOLD:
            self.speech_frames += 1
            self.silence_frames = 0

            if not self.is_speech_active and self.speech_frames * self._chunk_duration_ms >= SPEECH_MIN_DURATION_MS:
                self.is_speech_active = True
                return "speech"
            return "buffering" if not self.is_speech_active else "speech"
        else:
            self.silence_frames += 1

            if self.is_speech_active and self.silence_frames * self._chunk_duration_ms >= SILENCE_DURATION_MS:
                return "complete"

            return "buffering" if not self.is_speech_active else "speech"

    def get_audio_bytes(self) -> bytes:
        return b"".join(self.chunks)

    def get_wav_bytes(self) -> bytes:
        raw = self.get_audio_bytes()
        buf = io.BytesIO()
        with wave.open(buf, "wb") as wf:
            wf.setnchannels(CHANNELS)
            wf.setsampwidth(SAMPLE_WIDTH)
            wf.setframerate(SAMPLE_RATE)
            wf.writeframes(raw)
        return buf.getvalue()

    def reset(self):
        self.chunks.clear()
        self.total_bytes = 0
        self.is_speech_active = False
        self.silence_frames = 0
        self.speech_frames = 0


async def transcribe(audio_bytes: bytes, language: str | None = None) -> str:
    """Transcribeer raw PCM audio bytes naar tekst."""
    model = await _get_model()

    wav_buf = io.BytesIO()
    with wave.open(wav_buf, "wb") as wf:
        wf.setnchannels(CHANNELS)
        wf.setsampwidth(SAMPLE_WIDTH)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(audio_bytes)
    wav_buf.seek(0)

    lang = language or WHISPER_LANGUAGE

    loop = asyncio.get_event_loop()
    segments, info = await loop.run_in_executor(
        None,
        lambda: model.transcribe(
            wav_buf,
            language=lang,
            beam_size=5,
            vad_filter=True,
            vad_parameters=dict(
                min_silence_duration_ms=500,
                speech_pad_ms=200,
            ),
        ),
    )

    text_parts = []
    for segment in segments:
        text_parts.append(segment.text.strip())

    result = " ".join(text_parts).strip()
    logger.info("Getranscribeerd (%s, %.1fs): %s", info.language, info.duration, result[:80])
    return result


async def transcribe_wav(wav_bytes: bytes, language: str | None = None) -> str:
    """Transcribeer een WAV bestand (bytes) naar tekst."""
    model = await _get_model()
    wav_buf = io.BytesIO(wav_bytes)
    lang = language or WHISPER_LANGUAGE

    loop = asyncio.get_event_loop()
    segments, info = await loop.run_in_executor(
        None,
        lambda: model.transcribe(wav_buf, language=lang, beam_size=5, vad_filter=True),
    )

    return " ".join(s.text.strip() for s in segments).strip()
