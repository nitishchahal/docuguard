from abc import ABC, abstractmethod


class AIProvider(ABC):
    name: str

    @abstractmethod
    async def generate(self, prompt: str) -> str:
        raise NotImplementedError

    async def is_available(self) -> bool:
        return True
