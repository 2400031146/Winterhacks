import hashlib, json, uuid
from datetime import datetime, timezone
from fastapi import Depends
from app.core.errors import ApiProblem, conflict, forbidden, missing
from app.core.security import current_user
from app.database.dynamodb import store, now
from app.domain.permissions import require, can_org, can_facility

def actor(user=Depends(current_user)): return user
def new_id(prefix): return f"{prefix}-{uuid.uuid4().hex[:10].upper()}"
def stamp(): return now()
def get(kind, ident, what=None):
    obj=store.get(kind,ident)
    if not obj: raise missing(what or kind)
    return obj
def get_facility(user, facility_id):
    f=get("Facility",facility_id)
    if not can_facility(user,f): raise forbidden("You do not have access to this facility.")
    return f
def visible_facilities(user):
    fs=store.list("Facility",None if user.get("role")=="PLATFORM_ADMIN" else user.get("organizationId"))
    if user.get("role")=="PLATFORM_ADMIN" or user.get("role")=="NETWORK_COORDINATOR": return fs
    allowed=set(user.get("facilityIds",[])); return [f for f in fs if f["facilityId"] in allowed]
def audit(user, action, entity_type, entity_id, org=None, facility=None, summary="", data=None, persist=True):
    row={"eventId":new_id("AUD"),"entityId":entity_id,"entityType":entity_type,"organizationId":org or user.get("organizationId"),"facilityId":facility,"actorId":user["userId"],"action":action,"summary":summary,"data":data,"timestamp":stamp(),"correlationId":uuid.uuid4().hex}
    if persist: store.put("AuditEvent",row)
    return row
def idempotent(user,key,payload,fn):
    if not key: raise ApiProblem(400,"IDEMPOTENCY_KEY_REQUIRED","An Idempotency-Key header is required.")
    digest=hashlib.sha256(json.dumps(payload,sort_keys=True,default=str).encode()).hexdigest()
    ident=hashlib.sha256(f"{user['userId']}:{key}".encode()).hexdigest()
    old=store.get("Idempotency",ident)
    if old:
        if old["requestHash"]!=digest: raise conflict("IDEMPOTENCY_KEY_REUSED","This idempotency key was already used for a different request.")
        if old.get("status")=="COMPLETE": return old["result"]
        raise conflict("IDEMPOTENCY_IN_PROGRESS","A request with this idempotency key is in progress.")
    row={"idempotencyId":ident,"organizationId":user.get("organizationId"),"requestHash":digest,"status":"RUNNING","createdAt":stamp(),"version":1}
    try: store.put("Idempotency",row,create_only=True)
    except ApiProblem: return idempotent(user,key,payload,fn)
    try:
        result=fn(); row.update(status="COMPLETE",result=result,updatedAt=stamp()); store.put("Idempotency",row,expected_version=1); return result
    except Exception:
        store.delete("Idempotency",ident)
        raise

