from fastapi import APIRouter, Depends, Body
from app.api.v1.deps import actor, require, stamp, get, audit
from app.core.errors import invalid, forbidden
from app.core.security import issue_dev_session
from app.database.dynamodb import store
from app.domain.permissions import can_facility

router=APIRouter()

@router.post("/dev/sessions")
def dev_session(body:dict=Body(...)):
    """Local-only role selector. The role is always loaded from the seeded user record."""
    from app.core.config import settings
    if not settings().dev_auth_enabled or settings().app_env.lower() in {"prod","production"}: raise invalid("Development authentication is disabled.")
    return issue_dev_session(str(body.get("userId","")))

@router.get("/me")
def me(user=Depends(actor)): return user

@router.patch("/me")
def onboarding(body:dict=Body(...),user=Depends(actor)):
    allowed={f["facilityId"] for f in store.list("Facility",user.get("organizationId"))}
    wanted=[x for x in body.get("requestedFacilityIds",[]) if x in allowed]
    user["responsibilities"]=" ".join(x for x in [str(body.get("responsibilities","")).strip(),f"Requested role: {body.get('requestedRole')}." if body.get("requestedRole") else f"Requested facilities: {', '.join(wanted)}." if wanted else ""] if x)[:400]
    user["onboarded"]=True; user["updatedAt"]=stamp(); store.put("User",user,expected_version=user.get("version") if "version" in user else None)
    return user

@router.get("/staff")
def list_staff(user=Depends(actor)):
    require(user,"staff.view")
    rows=store.list("User",None if user["role"]=="PLATFORM_ADMIN" else user.get("organizationId"))
    if user["role"] not in {"PLATFORM_ADMIN","NETWORK_COORDINATOR"}:
        allowed=set(user.get("facilityIds",[])); rows=[x for x in rows if allowed.intersection(x.get("facilityIds",[])) or x["userId"]==user["userId"]]
    return rows

@router.patch("/staff/{user_id}")
def update_staff(user_id:str,body:dict=Body(...),user=Depends(actor)):
    require(user,"staff.manage"); target=get("User",user_id,"User")
    if target["userId"]==user["userId"]: raise forbidden("You cannot change your own access.")
    if user["role"]!="PLATFORM_ADMIN" and target.get("organizationId")!=user.get("organizationId"): raise forbidden("You can only manage staff in your organization.")
    if user["role"]!="PLATFORM_ADMIN" and (target.get("role") in {"PLATFORM_ADMIN","NETWORK_COORDINATOR"} or body.get("role") in {"PLATFORM_ADMIN","NETWORK_COORDINATOR"}): raise forbidden("Only a platform administrator can grant or change administrator and coordinator roles.")
    valid={"PLATFORM_ADMIN","NETWORK_COORDINATOR","FACILITY_MANAGER","INVENTORY_COORDINATOR","FIELD_VOLUNTEER","MAINTENANCE_STAFF"}
    if body.get("role") not in valid: raise invalid("Choose a valid HavenMesh role.")
    facs={f["facilityId"] for f in store.list("Facility",target.get("organizationId"))}
    if not set(body.get("facilityIds",[])).issubset(facs): raise invalid("Staff assignments must belong to their organization.")
    old=target.get("version",1); target.update(role=body["role"],facilityIds=body["facilityIds"],updatedAt=stamp(),version=old+1)
    aud=audit(user,"user.access_changed","User",target["userId"],target.get("organizationId"),summary=f"{target['name']} set to {target['role'].lower()} with {len(target['facilityIds'])} facilities.",persist=False)
    # Update access with the version guard first; keep audit persistence separate
    # so a canceled multi-item transaction cannot block role changes.
    store.put("User",target,expected_version=old)
    store.put("AuditEvent",aud,create_only=True)
    return target

