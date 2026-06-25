"""
Test Home Assistant connectie.
Gebruik: python -m core.tests.test_ha

Vereist: HA_URL en HA_TOKEN in .env of environment.
"""
import asyncio
import os
import sys

from dotenv import load_dotenv

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
load_dotenv()

from core.integrations.homeassistant import HomeAssistantClient, HomeAssistantError


async def main():
    client = HomeAssistantClient()

    print("=" * 50)
    print("EDDY — Home Assistant Connectie Test")
    print("=" * 50)

    # 1. Verbinding testen
    print("\n[1] Verbinding testen...")
    status = await client.check_connection()
    if status["status"] != "connected":
        print(f"  FOUT: Kan niet verbinden met HA op {status['url']}")
        print(f"  Reden: {status.get('error', 'onbekend')}")
        print("\n  Controleer HA_URL en HA_TOKEN in .env")
        return

    print(f"  Verbonden met Home Assistant v{status['ha_version']}")
    print(f"  URL: {status['url']}")

    # 2. Light entities ophalen
    print("\n[2] Light entities ophalen...")
    try:
        lights = await client.get_entities(domain_filter="light")
        if not lights:
            print("  Geen light entities gevonden")
        else:
            print(f"  {len(lights)} light entities gevonden:")
            for light in lights[:5]:
                state_icon = "💡" if light["state"] == "on" else "⚫"
                print(f"    {state_icon} {light['entity_id']} — {light['friendly_name']} ({light['state']})")
            if len(lights) > 5:
                print(f"    ... en nog {len(lights) - 5} meer")
    except HomeAssistantError as e:
        print(f"  FOUT: {e}")
        return

    # 3. Test service call
    if lights:
        first_light = lights[0]
        print(f"\n[3] Test service call: light.turn_on op {first_light['entity_id']}...")
        try:
            result = await client.call_service(
                domain="light",
                service="turn_on",
                entity_id=first_light["entity_id"],
            )
            print(f"  Resultaat: {result}")
        except HomeAssistantError as e:
            print(f"  FOUT: {e}")

        # State opvragen na call
        print(f"\n[4] State ophalen van {first_light['entity_id']}...")
        try:
            state = await client.get_state(first_light["entity_id"])
            print(f"  State: {state['state']}")
            print(f"  Naam: {state['friendly_name']}")
            print(f"  Laatste wijziging: {state['last_changed']}")
        except HomeAssistantError as e:
            print(f"  FOUT: {e}")
    else:
        print("\n[3] Geen lights beschikbaar — service call overgeslagen")

    # 4. Beschikbare domeinen
    print("\n[5] Beschikbare domeinen:")
    try:
        domains = await client.get_domains()
        print(f"  {', '.join(domains)}")
    except HomeAssistantError as e:
        print(f"  FOUT: {e}")

    print("\n" + "=" * 50)
    print("Test voltooid")


if __name__ == "__main__":
    asyncio.run(main())
