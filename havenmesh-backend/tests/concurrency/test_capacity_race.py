import os
from concurrent.futures import ThreadPoolExecutor
import pytest

pytestmark=pytest.mark.concurrency

@pytest.mark.skipif(os.getenv("RUN_DYNAMODB_TESTS")!="1",reason="Set RUN_DYNAMODB_TESTS=1 with a freshly seeded DynamoDB Local table")
def test_parallel_reservations_cannot_overbook_capacity():
    from fastapi.testclient import TestClient
    from app.main import app
    client=TestClient(app); token=client.post("/api/v1/dev/sessions",json={"userId":"USR-COORD"}).json()["accessToken"]
    headers={"Authorization":f"Bearer {token}"}; payloads=[{"count":20,"caseRef":"CASE-RACE-A"},{"count":20,"caseRef":"CASE-RACE-B"}]
    def reserve(pair):
        n,p=pair; return client.post("/api/v1/facilities/FAC-0001/capacity/reservations",json=p,headers={**headers,"Idempotency-Key":f"race-{n}"})
    with ThreadPoolExecutor(max_workers=2) as pool: responses=list(pool.map(reserve,enumerate(payloads)))
    assert sum(r.status_code==200 for r in responses)==1
    assert all(r.status_code in {200,409} for r in responses)

