from fastapi import FastAPI
from app.api.routes import router, get_provider
from app.core.config import settings

app = FastAPI(title="DocuGuard Python AI Service", version="0.1.0")
app.include_router(router)


@app.get("/health", tags=["health"])
async def health():
    return {"status": "ok", "service": "python-ai"}


@app.get("/ready", tags=["health"])
async def ready():
    provider = get_provider()
    available = await provider.is_available()
    return {"status": "ready" if available else "not_ready", "provider": provider.name, "model": settings.ollama_model if provider.name == "ollama" else None}
