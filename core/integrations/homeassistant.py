import os
import asyncio
import json
import logging

import httpx

logger = logging.getLogger("eddy.homeassistant")

HA_URL = os.getenv("HA_URL", "http://localhost:8123")
HA_TOKEN = os.getenv("HA_TOKEN", "")


class HomeAssistantClient:
    def __init__(self, url: str | None = None, token: str | None = None):
        self.url = (url or HA_URL).rstrip("/")
        self.token = token or HA_TOKEN
        self._headers = {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json",
        }
        self._ws_task: asyncio.Task | None = None
        self._state_callbacks: list = []

    async def _request(self, method: str, path: str, **kwargs) -> dict | list:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.request(
                method,
                f"{self.url}/api{path}",
                headers=self._headers,
                **kwargs,
            )
            if response.status_code == 401:
                raise HomeAssistantError("Ongeldige of verlopen HA token")
            if response.status_code == 404:
                raise HomeAssistantError(f"Niet gevonden: {path}")
            response.raise_for_status()
            return response.json()

    async def check_connection(self) -> dict:
        try:
            result = await self._request("GET", "/")
            return {
                "status": "connected",
                "url": self.url,
                "ha_version": result.get("version", "unknown"),
            }
        except HomeAssistantError as e:
            return {"status": "error", "url": self.url, "error": str(e)}
        except Exception as e:
            return {"status": "disconnected", "url": self.url, "error": str(e)}

    async def get_entities(self, domain_filter: str | None = None) -> list[dict]:
        states = await self._request("GET", "/states")
        if domain_filter:
            states = [
                s for s in states
                if s["entity_id"].startswith(f"{domain_filter}.")
            ]
        return [
            {
                "entity_id": s["entity_id"],
                "state": s["state"],
                "friendly_name": s.get("attributes", {}).get("friendly_name", s["entity_id"]),
                "domain": s["entity_id"].split(".")[0],
                "attributes": s.get("attributes", {}),
            }
            for s in states
        ]

    async def get_state(self, entity_id: str) -> dict:
        result = await self._request("GET", f"/states/{entity_id}")
        return {
            "entity_id": result["entity_id"],
            "state": result["state"],
            "friendly_name": result.get("attributes", {}).get("friendly_name", entity_id),
            "attributes": result.get("attributes", {}),
            "last_changed": result.get("last_changed"),
            "last_updated": result.get("last_updated"),
        }

    async def call_service(
        self,
        domain: str,
        service: str,
        entity_id: str | None = None,
        parameters: dict | None = None,
    ) -> dict:
        data: dict = {}
        if entity_id:
            data["entity_id"] = entity_id
        if parameters:
            data.update(parameters)

        result = await self._request(
            "POST",
            f"/services/{domain}/{service}",
            json=data,
        )
        logger.info("Service %s.%s aangeroepen voor %s", domain, service, entity_id)
        return {"success": True, "domain": domain, "service": service, "entity_id": entity_id}

    async def get_domains(self) -> list[str]:
        states = await self._request("GET", "/states")
        domains = sorted({s["entity_id"].split(".")[0] for s in states})
        return domains

    def on_state_change(self, callback):
        self._state_callbacks.append(callback)

    async def start_websocket_listener(self):
        if self._ws_task and not self._ws_task.done():
            return
        self._ws_task = asyncio.create_task(self._ws_listen())

    async def stop_websocket_listener(self):
        if self._ws_task:
            self._ws_task.cancel()
            self._ws_task = None

    async def _ws_listen(self):
        import websockets

        ws_url = self.url.replace("http://", "ws://").replace("https://", "wss://")
        ws_url = f"{ws_url}/api/websocket"
        msg_id = 1

        while True:
            try:
                async with websockets.connect(ws_url) as ws:
                    auth_required = json.loads(await ws.recv())
                    if auth_required.get("type") != "auth_required":
                        logger.error("Onverwacht HA WebSocket bericht: %s", auth_required)
                        return

                    await ws.send(json.dumps({
                        "type": "auth",
                        "access_token": self.token,
                    }))

                    auth_result = json.loads(await ws.recv())
                    if auth_result.get("type") != "auth_ok":
                        logger.error("HA WebSocket authenticatie mislukt")
                        return

                    logger.info("HA WebSocket verbonden")

                    await ws.send(json.dumps({
                        "id": msg_id,
                        "type": "subscribe_events",
                        "event_type": "state_changed",
                    }))
                    msg_id += 1

                    async for raw_msg in ws:
                        msg = json.loads(raw_msg)
                        if msg.get("type") == "event":
                            event_data = msg.get("event", {}).get("data", {})
                            for cb in self._state_callbacks:
                                try:
                                    await cb(event_data)
                                except Exception:
                                    logger.exception("State change callback fout")

            except asyncio.CancelledError:
                logger.info("HA WebSocket listener gestopt")
                return
            except Exception:
                logger.exception("HA WebSocket fout, herverbinden over 5s...")
                await asyncio.sleep(5)


class HomeAssistantError(Exception):
    pass
