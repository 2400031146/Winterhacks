from fastapi.testclient import TestClient
from app.main import app

client=TestClient(app)

def test_health_endpoint():
    assert client.get("/health/live").json()["status"]=="ok"

def test_api_requires_authentication():
    response=client.get("/api/v1/me")
    assert response.status_code==401
    assert response.json()["error"]["code"]=="UNAUTHENTICATED"

