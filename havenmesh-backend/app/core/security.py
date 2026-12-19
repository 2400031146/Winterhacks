import base64, hashlib, hmac, json, time
from fastapi import Header
from jose import jwt
from app.core.config import settings
from app.core.errors import ApiProblem
from app.database.dynamodb import store, now

def _dev_token(user_id: str):
    s=settings(); payload={"sub":user_id,"iss":"havenmesh-local","exp":int(time.time())+3600,"dev":True}
    raw=base64.urlsafe_b64encode(json.dumps(payload,separators=(",",":")).encode()).decode().rstrip("=")
    sig=hmac.new(s.dev_auth_secret.encode(),raw.encode(),hashlib.sha256).hexdigest()
    return f"dev.{raw}.{sig}"

def issue_dev_session(user_id: str):
    user=store.get("User",user_id)
    if not user: raise ApiProblem(404,"NOT_FOUND","Demo user was not found.")
    return {"accessToken":_dev_token(user_id),"tokenType":"Bearer","expiresIn":3600,"user":user,"developmentOnly":True}

def _verify_dev(token: str):
    if not settings().dev_auth_enabled: raise ApiProblem(401,"UNAUTHENTICATED","Development authentication is disabled.")
    try:
        _,raw,sig=token.split(".",2); expected=hmac.new(settings().dev_auth_secret.encode(),raw.encode(),hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig,expected): raise ValueError()
        payload=json.loads(base64.urlsafe_b64decode(raw+"="*((4-len(raw)%4)%4)))
        if payload.get("iss")!="havenmesh-local" or payload.get("exp",0)<time.time(): raise ValueError()
        user=store.get("User",payload["sub"])
        if not user: raise ValueError()
        return user
    except Exception as e: raise ApiProblem(401,"UNAUTHENTICATED","The development session is invalid or expired.") from e

def _verify_cognito(token: str):
    s=settings()
    if not s.cognito_user_pool_id or not s.cognito_client_id: raise ApiProblem(401,"UNAUTHENTICATED","Cognito authentication is not configured.")
    issuer=f"https://cognito-idp.{s.cognito_region}.amazonaws.com/{s.cognito_user_pool_id}"
    try:
        import urllib.request
        with urllib.request.urlopen(issuer+"/.well-known/jwks.json",timeout=5) as r: jwks=json.loads(r.read())
        header=jwt.get_unverified_header(token); key=next(k for k in jwks["keys"] if k["kid"]==header["kid"])
        claims=jwt.decode(token,key,algorithms=["RS256"],issuer=issuer,options={"verify_aud":False})
        token_use=claims.get("token_use")
        # Cognito ID tokens identify the app with `aud`; access tokens use `client_id`.
        # API Gateway's JWT authorizer validates the same issuer and client audience first.
        if token_use=="id":
            if claims.get("aud")!=s.cognito_client_id: raise ValueError("ID token audience")
        elif token_use=="access":
            if claims.get("client_id")!=s.cognito_client_id: raise ValueError("access token client")
        else:
            raise ValueError("token use")
        user=store.get("User",claims["sub"])
        if not user:
            org=claims.get("custom:requested_org")
            organization=store.get("Organization",org) if org else None
            if not organization or organization.get("status")!="ACTIVE": raise ApiProblem(403,"ORGANIZATION_REQUIRED","An approved organization is required.")
            user=store.put("User",{"userId":claims["sub"],"name":claims.get("name",claims.get("email","User")),"email":claims.get("email",""),"role":"FIELD_VOLUNTEER","organizationId":org,"facilityIds":[],"availability":"AVAILABLE","responsibilities":"","onboarded":False,"version":1,"createdAt":now()},create_only=True)
        return user
    except ApiProblem: raise
    except Exception as e: raise ApiProblem(401,"UNAUTHENTICATED","The sign-in token is invalid or expired.") from e

def current_user(authorization: str|None=Header(default=None)):
    if not authorization or not authorization.startswith("Bearer "): raise ApiProblem(401,"UNAUTHENTICATED","Sign in to continue.")
    token=authorization[7:]
    return _verify_dev(token) if token.startswith("dev.") else _verify_cognito(token)

