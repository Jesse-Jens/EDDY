import os
import io
import wave
import struct
import asyncio
import subprocess
import logging
import shutil

import numpy as np

logger = logging.getLogger("eddy.tts")

PIPER_VOICE = os.getenv("PIPER_VOICE", "nl_NL-mls-medium")
PIPER_SPEAKER_ID = os.getenv("PIPER_SPEAKER_ID", "0")
PIPER_DATA_DIR = os.getenv("PIPER_DATA_DIR", "/data/piper")
PIPER_HOST = os.getenv("PIPER_HOST", "")  # Wyoming protocol host:port if using container

TIMING_CHUNK_MS = 50
SAMPLE_RATE = 22050  # Piper default output rate


class TTSResult:
    def __init__(self, audio: bytes, timing: list[dict], sample_rate: int = SAMPLE_RATE):
        self.audio = audio
        self.timing = timing
        self.sample_rate = sample_rate

    @property
    def duration_s(self) -> float:
        if not self.timing:
            return 0.0
        return self.timing[-1]["t"] + TIMING_CHUNK_MS / 1000.0


def _compute_amplitude_timing(wav_bytes: bytes) -> list[dict]:
    """Bereken amplitude envelope per 50ms chunk voor lipsync."""
    buf = io.BytesIO(wav_bytes)

    try:
        with wave.open(buf, "rb") as wf:
            n_channels = wf.getnchannels()
            sample_width = wf.getsampwidth()
            framerate = wf.getframerate()
            n_frames = wf.getnframes()
            raw = wf.readframes(n_frames)
    except Exception:
        return []

    if sample_width == 2:
        dtype = np.int16
    elif sample_width == 4:
        dtype = np.int32
    else:
        dtype = np.int16

    samples = np.frombuffer(raw, dtype=dtype).astype(np.float32)

    if n_channels > 1:
        samples = samples[::n_channels]

    chunk_size = int(framerate * TIMING_CHUNK_MS / 1000)
    if chunk_size == 0:
        return []

    timing = []
    max_amp = np.max(np.abs(samples)) if len(samples) > 0 else 1.0
    if max_amp < 1.0:
        max_amp = 1.0

    for i in range(0, len(samples), chunk_size):
        chunk = samples[i:i + chunk_size]
        rms = np.sqrt(np.mean(chunk ** 2))
        normalized = min(rms / max_amp, 1.0)

        timing.append({
            "t": round(i / framerate, 3),
            "amp": round(float(normalized), 3),
        })

    return timing


async def synthesize(text: str, voice: str | None = None, language: str = "nl") -> TTSResult:
    """Synthesiseer tekst naar spraak. Probeert eerst Piper Wyoming container, dan lokale binary."""

    if PIPER_HOST:
        return await _synthesize_wyoming(text, voice)

    piper_bin = shutil.which("piper") or shutil.which("piper-tts")
    if piper_bin:
        return await _synthesize_binary(text, piper_bin, voice)

    try:
        return await _synthesize_python(text, voice)
    except ImportError:
        logger.error("Geen Piper installatie gevonden (binary, python, of Wyoming container)")
        return _fallback_silent(text)


async def _synthesize_wyoming(text: str, voice: str | None = None) -> TTSResult:
    """Synthesize via Wyoming protocol (Piper Docker container)."""
    import httpx

    host = PIPER_HOST.rstrip("/")
    if not host.startswith("http"):
        host = f"http://{host}"

    selected_voice = voice or PIPER_VOICE

    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.post(
            f"{host}/api/tts",
            json={
                "text": text,
                "voice": selected_voice,
                "speaker_id": int(PIPER_SPEAKER_ID),
            },
        )

        if response.status_code == 200:
            wav_bytes = response.content
            timing = _compute_amplitude_timing(wav_bytes)
            logger.info("TTS via Wyoming: %d bytes, %d timing punten", len(wav_bytes), len(timing))
            return TTSResult(audio=wav_bytes, timing=timing)

        # Fallback: probeer Wyoming streaming protocol
        response = await client.post(
            f"{host}/synthesize",
            content=text.encode("utf-8"),
            headers={"Content-Type": "text/plain"},
        )
        response.raise_for_status()
        wav_bytes = response.content
        timing = _compute_amplitude_timing(wav_bytes)
        return TTSResult(audio=wav_bytes, timing=timing)


async def _synthesize_binary(text: str, piper_path: str, voice: str | None = None) -> TTSResult:
    """Synthesize via lokale piper binary."""
    selected_voice = voice or PIPER_VOICE
    model_path = os.path.join(PIPER_DATA_DIR, f"{selected_voice}.onnx")

    cmd = [
        piper_path,
        "--model", model_path,
        "--speaker", PIPER_SPEAKER_ID,
        "--output-raw",
        "--length-scale", "1.0",
        "--noise-scale", "0.667",
        "--noise-w", "0.8",
    ]

    # Check for phoneme output support
    json_output = False
    try:
        help_result = subprocess.run([piper_path, "--help"], capture_output=True, text=True)
        if "--output-json" in help_result.stdout or "--output_json" in help_result.stdout:
            json_output = True
    except Exception:
        pass

    loop = asyncio.get_event_loop()
    process = await asyncio.create_subprocess_exec(
        *cmd,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    stdout, stderr = await process.communicate(text.encode("utf-8"))

    if process.returncode != 0:
        logger.error("Piper fout: %s", stderr.decode(errors="replace"))
        return _fallback_silent(text)

    # Raw PCM → WAV
    wav_buf = io.BytesIO()
    with wave.open(wav_buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(stdout)

    wav_bytes = wav_buf.getvalue()
    timing = _compute_amplitude_timing(wav_bytes)

    logger.info("TTS via binary: %d bytes, %d timing punten", len(wav_bytes), len(timing))
    return TTSResult(audio=wav_bytes, timing=timing)


async def _synthesize_python(text: str, voice: str | None = None) -> TTSResult:
    """Synthesize via piper-tts Python package."""
    from piper import PiperVoice

    selected_voice = voice or PIPER_VOICE
    model_path = os.path.join(PIPER_DATA_DIR, f"{selected_voice}.onnx")

    loop = asyncio.get_event_loop()

    def _do_synth():
        piper_voice = PiperVoice.load(model_path)
        wav_buf = io.BytesIO()
        with wave.open(wav_buf, "wb") as wf:
            piper_voice.synthesize(text, wf, speaker_id=int(PIPER_SPEAKER_ID))
        return wav_buf.getvalue()

    wav_bytes = await loop.run_in_executor(None, _do_synth)
    timing = _compute_amplitude_timing(wav_bytes)

    logger.info("TTS via Python: %d bytes, %d timing punten", len(wav_bytes), len(timing))
    return TTSResult(audio=wav_bytes, timing=timing)


def _fallback_silent(text: str) -> TTSResult:
    """Genereer stilte als fallback wanneer TTS niet beschikbaar is."""
    duration_s = max(len(text) * 0.06, 0.5)
    n_samples = int(SAMPLE_RATE * duration_s)

    wav_buf = io.BytesIO()
    with wave.open(wav_buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(b"\x00" * n_samples * 2)

    wav_bytes = wav_buf.getvalue()
    timing = [{"t": round(i * TIMING_CHUNK_MS / 1000, 3), "amp": 0.0}
              for i in range(int(duration_s * 1000 / TIMING_CHUNK_MS))]

    logger.warning("TTS fallback: stilte gegenereerd voor %d chars", len(text))
    return TTSResult(audio=wav_bytes, timing=timing)
