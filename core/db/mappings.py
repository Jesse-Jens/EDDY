import json
import logging
from core.db.models import (
    get_session, CommandMapping, Room, Tablet, Profile, Setting, init_db,
)

logger = logging.getLogger("eddy.mappings")

try:
    from rapidfuzz import fuzz, process
    HAS_RAPIDFUZZ = True
except ImportError:
    HAS_RAPIDFUZZ = False
    logger.warning("rapidfuzz niet geïnstalleerd — fuzzy matching uitgeschakeld")


def ensure_db():
    init_db()


# --- Profiles ---

def get_active_profile() -> Profile | None:
    with get_session() as session:
        return session.query(Profile).filter_by(is_active=1).first()


def get_active_profile_id() -> int:
    profile = get_active_profile()
    if profile:
        return profile.id
    with get_session() as session:
        p = session.query(Profile).first()
        if p:
            return p.id
    return create_default_profile()


def create_default_profile() -> int:
    import os
    with get_session() as session:
        p = Profile(
            name="default",
            ha_url=os.getenv("HA_URL", "http://localhost:8123"),
            ha_token=os.getenv("HA_TOKEN", ""),
            is_active=1,
        )
        session.add(p)
        session.commit()
        return p.id


# --- Command Mappings ---

def create_mapping(
    commands: list[str],
    entity_id: str,
    service: str,
    parameters: dict | None = None,
    room_name: str = "",
    profile_id: int | None = None,
) -> int:
    if profile_id is None:
        profile_id = get_active_profile_id()

    with get_session() as session:
        mapping = CommandMapping(
            commands=json.dumps(commands),
            entity_id=entity_id,
            service=service,
            parameters=json.dumps(parameters or {}),
            room_name=room_name,
            profile_id=profile_id,
        )
        session.add(mapping)
        session.commit()
        return mapping.id


def get_all_mappings(profile_id: int | None = None) -> list[dict]:
    if profile_id is None:
        profile_id = get_active_profile_id()

    with get_session() as session:
        mappings = session.query(CommandMapping).filter_by(profile_id=profile_id).all()
        return [
            {
                "id": m.id,
                "commands": m.get_commands(),
                "entity_id": m.entity_id,
                "service": m.service,
                "parameters": m.get_parameters(),
                "room_name": m.room_name,
            }
            for m in mappings
        ]


def delete_mapping(mapping_id: int) -> bool:
    with get_session() as session:
        mapping = session.query(CommandMapping).filter_by(id=mapping_id).first()
        if mapping:
            session.delete(mapping)
            session.commit()
            return True
        return False


def find_mapping(user_command: str, room_context: str = "", threshold: int = 70) -> dict | None:
    mappings = get_all_mappings()

    best_match = None
    best_score = 0

    for m in mappings:
        for cmd in m["commands"]:
            if HAS_RAPIDFUZZ:
                score = fuzz.ratio(user_command.lower(), cmd.lower())
            else:
                score = 100 if user_command.lower().strip() == cmd.lower().strip() else 0

            if score > best_score and score >= threshold:
                best_score = score
                best_match = m

    if best_match and room_context and not best_match["room_name"]:
        best_match["resolved_room"] = room_context

    return best_match


# --- Rooms ---

def create_room(name: str, default_entities: list[str] | None = None, climate_entity: str = "", profile_id: int | None = None) -> int:
    if profile_id is None:
        profile_id = get_active_profile_id()

    with get_session() as session:
        room = Room(
            name=name,
            profile_id=profile_id,
            default_entities=json.dumps(default_entities or []),
            climate_entity=climate_entity,
        )
        session.add(room)
        session.commit()
        return room.id


def get_all_rooms(profile_id: int | None = None) -> list[dict]:
    if profile_id is None:
        profile_id = get_active_profile_id()

    with get_session() as session:
        rooms = session.query(Room).filter_by(profile_id=profile_id).all()
        return [
            {
                "id": r.id,
                "name": r.name,
                "default_entities": r.get_default_entities(),
                "climate_entity": r.climate_entity,
            }
            for r in rooms
        ]


def get_room_by_name(name: str, profile_id: int | None = None) -> dict | None:
    if profile_id is None:
        profile_id = get_active_profile_id()

    with get_session() as session:
        room = session.query(Room).filter_by(name=name, profile_id=profile_id).first()
        if room:
            return {
                "id": room.id,
                "name": room.name,
                "default_entities": room.get_default_entities(),
                "climate_entity": room.climate_entity,
            }
        return None


def get_room_entities(room_name: str) -> list[str]:
    room = get_room_by_name(room_name)
    if room:
        return room["default_entities"]
    return []


# --- Tablets ---

def register_tablet(tablet_uuid: str, room_name: str = "", display_name: str = "") -> dict:
    from datetime import datetime

    with get_session() as session:
        tablet = session.query(Tablet).filter_by(tablet_uuid=tablet_uuid).first()

        room_id = None
        if room_name:
            profile_id = get_active_profile_id()
            room = session.query(Room).filter_by(name=room_name, profile_id=profile_id).first()
            if room:
                room_id = room.id

        if tablet:
            tablet.last_seen = datetime.utcnow()
            if room_id is not None:
                tablet.room_id = room_id
            if display_name:
                tablet.display_name = display_name
        else:
            tablet = Tablet(
                tablet_uuid=tablet_uuid,
                room_id=room_id,
                display_name=display_name or tablet_uuid[:8],
                last_seen=datetime.utcnow(),
            )
            session.add(tablet)

        session.commit()

        return {
            "tablet_uuid": tablet.tablet_uuid,
            "room_id": tablet.room_id,
            "room_name": room_name,
            "display_name": tablet.display_name,
        }


def get_tablet_room(tablet_uuid: str) -> str | None:
    with get_session() as session:
        tablet = session.query(Tablet).filter_by(tablet_uuid=tablet_uuid).first()
        if tablet and tablet.room:
            return tablet.room.name
        return None
