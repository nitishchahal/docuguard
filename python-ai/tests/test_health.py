from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_mock_analyze():
    response = client.post("/api/v1/analyze", json={"document_text": "Example agreement text", "analysis_type": "general"})
    assert response.status_code == 200
    body = response.json()
    assert body["provider"] == "mock"
    assert body["requires_human_review"] is True
