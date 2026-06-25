from dataclasses import dataclass, field
from datetime import datetime


@dataclass
class ConversationTurn:
    role: str
    content: str
    timestamp: datetime = field(default_factory=datetime.now)


class ConversationMemory:
    def __init__(self, max_turns: int = 50):
        self.max_turns = max_turns
        self.turns: list[ConversationTurn] = []

    def add(self, role: str, content: str):
        self.turns.append(ConversationTurn(role=role, content=content))
        if len(self.turns) > self.max_turns:
            self.turns = self.turns[-self.max_turns:]

    def get_messages(self) -> list[dict]:
        return [{"role": t.role, "content": t.content} for t in self.turns]

    def clear(self):
        self.turns.clear()

    @property
    def turn_count(self) -> int:
        return len(self.turns)
