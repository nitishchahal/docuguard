from fastapi import APIRouter, Depends, Header, HTTPException
from app.core.config import settings
from app.providers.mock import MockProvider
from app.providers.ollama import OllamaProvider
from app.schemas.analysis import AnalyzeRequest, AnalyzeResponse
from app.services.analyzer import DocumentAnalyzer

router = APIRouter(prefix="/api/v1", tags=["document intelligence"])


def verify_service_key(x_service_key: str | None = Header(default=None)) -> None:
    if settings.app_env.lower() != "development" and not settings.service_api_key:
        raise HTTPException(status_code=503, detail="Internal service authentication is not configured")
    if settings.service_api_key and x_service_key != settings.service_api_key:
        raise HTTPException(status_code=401, detail="Invalid internal service key")


def get_provider():
    if settings.ai_provider.lower() == "ollama":
        return OllamaProvider()
    return MockProvider()


@router.post("/analyze", response_model=AnalyzeResponse, dependencies=[Depends(verify_service_key)])
async def analyze_document(payload: AnalyzeRequest):
    analyzer = DocumentAnalyzer(get_provider())
    try:
        return await analyzer.analyze(payload)
    except ValueError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
