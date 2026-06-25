import os
import json
from datetime import datetime

from sqlalchemy import create_engine, Column, Integer, String, Text, DateTime, ForeignKey
from sqlalchemy.orm import sessionmaker, declarative_base, relationship

DB_PATH = os.getenv("EDDY_DB_PATH", "eddy.db")
engine = create_engine(f"sqlite:///{DB_PATH}", echo=False)
SessionLocal = sessionmaker(bind=engine)
Base = declarative_base()


class Profile(Base):
    __tablename__ = "profiles"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(100), unique=True, nullable=False)
    ha_url = Column(String(500), nullable=False)
    ha_token = Column(String(500), nullable=False)
    unifi_url = Column(String(500), default="")
    unifi_user = Column(String(100), default="")
    unifi_pass = Column(String(200), default="")
    is_active = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)

    rooms = relationship("Room", back_populates="profile", cascade="all, delete-orphan")
    mappings = relationship("CommandMapping", back_populates="profile", cascade="all, delete-orphan")


class Room(Base):
    __tablename__ = "rooms"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(100), nullable=False)
    profile_id = Column(Integer, ForeignKey("profiles.id"), nullable=False)
    default_entities = Column(Text, default="[]")
    climate_entity = Column(String(200), default="")
    created_at = Column(DateTime, default=datetime.utcnow)

    profile = relationship("Profile", back_populates="rooms")
    tablets = relationship("Tablet", back_populates="room", cascade="all, delete-orphan")

    def get_default_entities(self) -> list[str]:
        return json.loads(self.default_entities) if self.default_entities else []

    def set_default_entities(self, entities: list[str]):
        self.default_entities = json.dumps(entities)


class Tablet(Base):
    __tablename__ = "tablets"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tablet_uuid = Column(String(36), unique=True, nullable=False)
    room_id = Column(Integer, ForeignKey("rooms.id"), nullable=True)
    display_name = Column(String(100), default="")
    last_seen = Column(DateTime, default=datetime.utcnow)

    room = relationship("Room", back_populates="tablets")


class CommandMapping(Base):
    __tablename__ = "command_mappings"

    id = Column(Integer, primary_key=True, autoincrement=True)
    commands = Column(Text, nullable=False)
    entity_id = Column(String(200), nullable=False)
    service = Column(String(200), nullable=False)
    parameters = Column(Text, default="{}")
    room_name = Column(String(100), default="")
    profile_id = Column(Integer, ForeignKey("profiles.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    profile = relationship("Profile", back_populates="mappings")

    def get_commands(self) -> list[str]:
        return json.loads(self.commands) if self.commands else []

    def set_commands(self, cmds: list[str]):
        self.commands = json.dumps(cmds)

    def get_parameters(self) -> dict:
        return json.loads(self.parameters) if self.parameters else {}

    def set_parameters(self, params: dict):
        self.parameters = json.dumps(params)


class Setting(Base):
    __tablename__ = "settings"

    key = Column(String(100), primary_key=True)
    value = Column(Text, default="")


def init_db():
    Base.metadata.create_all(engine)


def get_session():
    return SessionLocal()
