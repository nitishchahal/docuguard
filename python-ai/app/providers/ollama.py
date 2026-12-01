import httpx
from ollama import AsyncClient
from app.core.config import settings
from .base import AIProvider


class OllamaProvider(AIProvider):
    name = "ollama"

    def __init__(self) -> None:
        self.client = AsyncClient(host=settings.ollama_base_url, timeout=settings.request_timeout_seconds)

    async def generate(self, prompt: str) -> str:
        response = await self.client.generate(
            model=settings.ollama_model,
            prompt=prompt,
            format="json",
            options={"temperature": 0.1},
        )
        return response.response

    async def is_available(self) -> bool:
        try:
            async with httpx.AsyncClient(timeout=3) as client:
                response = await client.get(f"{settings.ollama_base_url.rstrip('/')}/api/tags")
            return response.is_success
        except Exception:
            return False
