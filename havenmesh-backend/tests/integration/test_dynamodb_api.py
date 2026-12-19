import os
import pytest

pytestmark=pytest.mark.integration

@pytest.mark.skipif(os.getenv("RUN_DYNAMODB_TESTS")!="1",reason="Set RUN_DYNAMODB_TESTS=1 with DynamoDB Local running")
def test_seeded_api_reads_real_persisted_records():
    from fastapi.testclient import TestClient
    from app.main import app
    client=TestClient(app)
    token=client.post("/api/v1/dev/sessions",json={"userId":"USR-COORD"}).json()["accessToken"]
    response=client.get("/api/v1/facilities",headers={"Authorization":f"Bearer {token}"})
    assert response.status_code==200
    assert {x["facilityId"] for x in response.json()} >= {"FAC-0001","FAC-0002","FAC-0003"}

