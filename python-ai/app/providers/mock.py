import json
from .base import AIProvider


class MockProvider(AIProvider):
    name = "mock"

    async def generate(self, prompt: str) -> str:
        return json.dumps({
            "summary": "Mock analysis completed. Configure Ollama for real document analysis.",
            "findings": []
        })
