from types import SimpleNamespace
import pytest
from app.core import security
from app.core.errors import ApiProblem

def test_tampered_development_token_is_rejected(monkeypatch):
    monkeypatch.setattr(security,"settings",lambda:SimpleNamespace(dev_auth_enabled=True,dev_auth_secret="test-secret-long-enough-for-hmac"))
    with pytest.raises(ApiProblem) as exc: security._verify_dev("dev.eyJzdWIiOiJVU1ItQURNSU4ifQ.bad")
    assert exc.value.status==401

def test_development_auth_can_be_disabled(monkeypatch):
    monkeypatch.setattr(security,"settings",lambda:SimpleNamespace(dev_auth_enabled=False))
    with pytest.raises(ApiProblem) as exc: security._verify_dev("dev.any.signature")
    assert exc.value.code=="UNAUTHENTICATED"

