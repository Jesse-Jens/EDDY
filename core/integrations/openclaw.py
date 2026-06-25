import os
import logging

import httpx

logger = logging.getLogger("eddy.openclaw")

OPENCLAW_URL = os.getenv("OPENCLAW_URL", "http://localhost:18789")
OPENCLAW_TIMEOUT = float(os.getenv("OPENCLAW_TIMEOUT", "30"))

# Intent keywords die naar OpenClaw gerouteerd worden
AGENTIC_KEYWORDS = {
    "mail": ["mail", "email", "e-mail", "bericht", "inbox", "stuur", "verstuur"],
    "calendar": ["agenda", "afspraak", "vergadering", "planning", "kalender", "herinner", "reminder"],
    "web": ["zoek", "search", "google", "weer", "nieuws", "wat is", "wie is", "hoe laat"],
}


def is_agentic_intent(message: str) -> str | None:
    msg_lower = message.lower()
    for skill, keywords in AGENTIC_KEYWORDS.items():
        for kw in keywords:
            if kw in msg_lower:
                return skill
    return None


async def check_connection() -> dict:
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.get(f"{OPENCLAW_URL}/health")
            if response.status_code == 200:
                return {"status": "connected", "url": OPENCLAW_URL}
            return {"status": "error", "url": OPENCLAW_URL, "code": response.status_code}
    except Exception as e:
        return {"status": "disconnected", "url": OPENCLAW_URL, "error": str(e)}


async def send_to_openclaw(
    prompt: str,
    context: dict | None = None,
    skill_hint: str | None = None,
) -> dict:
    """Stuur een agentic taak naar OpenClaw en wacht op response.

    Args:
        prompt: de gebruikersvraag of opdracht
        context: extra context (room, user, etc.)
        skill_hint: optionele hint welke skill te gebruiken

    Returns:
        dict met "response" (tekst) en "skill" (welke skill gebruikt is)
    """
    payload = {
        "prompt": prompt,
        "context": context or {},
    }

    if skill_hint:
        payload["skill"] = skill_hint

    try:
        async with httpx.AsyncClient(timeout=OPENCLAW_TIMEOUT) as client:
            response = await client.post(
                f"{OPENCLAW_URL}/api/chat",
                json=payload,
            )
            response.raise_for_status()
            data = response.json()

            result_text = data.get("response", data.get("message", ""))
            skill_used = data.get("skill", skill_hint or "unknown")

            logger.info("OpenClaw response (skill=%s): %s", skill_used, result_text[:80])

            return {
                "response": result_text,
                "skill": skill_used,
                "success": True,
            }

    except httpx.TimeoutException:
        logger.error("OpenClaw timeout na %.0fs", OPENCLAW_TIMEOUT)
        return {
            "response": "OpenClaw reageerde niet op tijd. De taak is afgebroken.",
            "skill": skill_hint or "unknown",
            "success": False,
            "error": "timeout",
        }
    except httpx.HTTPStatusError as e:
        logger.error("OpenClaw HTTP fout: %s", e.response.status_code)
        return {
            "response": f"OpenClaw gaf een fout terug (code {e.response.status_code}). Probeer het later.",
            "skill": skill_hint or "unknown",
            "success": False,
            "error": f"http_{e.response.status_code}",
        }
    except Exception as e:
        logger.error("OpenClaw connectie fout: %s", e)
        return {
            "response": "Kan geen verbinding maken met OpenClaw. Is de service gestart?",
            "skill": skill_hint or "unknown",
            "success": False,
            "error": str(e),
        }
