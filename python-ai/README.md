# DocuGuard Python AI Service

Private FastAPI microservice for document analysis. Node/Express remains the public gateway and must enforce authentication, tenant RBAC, and tenant scoping before forwarding requests.

## Run locally (Windows PowerShell)

```powershell
cd python-ai
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Swagger: http://127.0.0.1:8000/docs  
Health: http://127.0.0.1:8000/health  
Readiness: http://127.0.0.1:8000/ready

## Ollama setup

Install Ollama separately and pull a model:

```powershell
ollama pull qwen3:8b
```

In `.env`, set:

```env
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=qwen3:8b
```

For local development, `AI_PROVIDER=mock` is the default and returns a safe placeholder response so API integration can be tested without a model.

## API

`POST /api/v1/analyze`

```json
{
  "document_name": "sample-contract.txt",
  "analysis_type": "contract_review",
  "document_text": "Paste document text here"
}
```

Returns a summary and evidence-based findings. Every response marks `requires_human_review: true`; this is an assistive tool, not legal/compliance advice.

## Internal authentication

Set a long random `SERVICE_API_KEY` in this service and send the same value from the Node backend in the `X-Service-Key` header. In non-development environments, the service refuses to start serving protected requests if the key is missing. Do not expose the key in frontend code. Keep this service on a private network.

Generate a key with:

```powershell
python -c "import secrets; print(secrets.token_hex(32))"
```

## Tests

```powershell
pytest -q
```
