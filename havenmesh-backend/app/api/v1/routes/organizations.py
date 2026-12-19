from fastapi import APIRouter, Depends, Body
from app.api.v1.deps import actor, require, stamp, new_id, audit, get
from app.core.errors import invalid, forbidden
from app.database.dynamodb import store
from app.domain.permissions import can_org

router=APIRouter()

@router.get("/organizations")
def list_organizations(user=Depends(actor)):
    rows=store.list("Organization",None if user["role"]=="PLATFORM_ADMIN" else user.get("organizationId"))
    return [x for x in rows if can_org(user,x["organizationId"])]

@router.post("/organizations")
def create_organization(body:dict=Body(...),user=Depends(actor)):
    require(user,"org.manage")
    if len(str(body.get("name","")).strip())<3: raise invalid("Organization name is too short.")
    if body.get("type") not in {"NGO_NETWORK","MUNICIPAL","COMMUNITY_RELIEF"}: raise invalid("Choose a valid organization type.")
    ts=stamp(); row={"organizationId":new_id("ORG"),"name":body["name"].strip(),"type":body["type"],"contact":str(body.get("contact","")).strip(),"status":"PENDING","configuration":{"winterThresholds":{},"staleReportHours":24,"maxTransferKm":60},"createdAt":ts}
    store.put("Organization",row,create_only=True); audit(user,"organization.registered","Organization",row["organizationId"],row["organizationId"],summary=f"{row['name']} registered; awaiting approval."); return row

@router.patch("/organizations/{organization_id}")
def patch_organization(organization_id:str,body:dict=Body(...),user=Depends(actor)):
    row=get("Organization",organization_id)
    if "status" in body:
        require(user,"org.manage")
        if not can_org(user,organization_id): raise forbidden()
        if body["status"] not in {"PENDING","ACTIVE","SUSPENDED"}: raise invalid("Invalid organization status.")
        row["status"]=body["status"]; audit(user,"organization.status_changed","Organization",organization_id,organization_id,summary=f"{row['name']} is now {row['status'].lower()}.")
    if "winterThresholds" in body:
        require(user,"thresholds.update")
        if not can_org(user,organization_id): raise forbidden()
        thresholds=body["winterThresholds"]
        from app.domain.catalogue import get_resource
        if not isinstance(thresholds,dict) or any(not get_resource(k) or not isinstance(v,int) or v<0 for k,v in thresholds.items()): raise invalid("Thresholds must be whole numbers for known resources.")
        row["configuration"]["winterThresholds"]=thresholds
    row["updatedAt"]=stamp(); store.put("Organization",row); return row

