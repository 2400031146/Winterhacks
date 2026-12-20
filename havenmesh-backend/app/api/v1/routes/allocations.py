from datetime import datetime,timezone,timedelta
import logging
from fastapi import APIRouter, Depends, Body, Header
from app.api.v1.deps import actor, require, stamp, new_id, audit, get, visible_facilities, idempotent
from app.core.errors import invalid, conflict
from app.database.dynamodb import store
from app.domain.capacity import available
from app.domain.catalogue import CATALOGUE
from app.domain.history import inventory_event

router=APIRouter(); logger=logging.getLogger(__name__); RANK={"POOR":0,"FAIR":1,"GOOD":2,"NEW":3}; PW={"CRITICAL":1,"HIGH":.75,"MEDIUM":.5,"LOW":.25}; WEIGHTS={"urgency":.35,"proximity":.25,"expiry":.15,"coverage":.25}; DAY=86400000

def _distance(a,b):
    x=math.radians(b["lat"]-a["lat"]); y=math.radians(b["lng"]-a["lng"]); q=math.sin(x/2)**2+math.cos(math.radians(a["lat"]))*math.cos(math.radians(b["lat"]))*math.sin(y/2)**2
    return 6371*2*math.asin(math.sqrt(q))
import math

def _plan(user):
    org=get("Organization",user["organizationId"]); fs={f["facilityId"]:f for f in visible_facilities(user)}
    reqs=[r for r in store.list("Requirement",org["organizationId"]) if r["status"] in {"OPEN","PARTIALLY_FULFILLED"} and r["remainingQuantity"]-r["pledgedQuantity"]>0]
    lots=[l for l in store.list("InventoryLot",org["organizationId"]) if l["facilityId"] in fs]
    plan_id=new_id("PLN"); now=datetime.now(timezone.utc); candidates=[]; rejections=[]
    for req in reqs:
        for lot in lots:
            if lot["resourceId"]!=req["resourceId"]: continue
            fails=[]
            if lot["facilityId"]==req["facilityId"]: fails.append(("SAME_FACILITY","Stock is already at the requesting facility."))
            for key,wanted in req.get("requiredAttributes",{}).items():
                actual=lot.get("attributes",{}).get(key)
                if wanted and (not actual or actual.strip().lower()!=wanted.strip().lower()): fails.append(("ATTRIBUTE_MISMATCH",f"Requires {key} {wanted}; lot has {actual or 'no value'}."))
            if RANK.get(lot["condition"],0)<RANK.get(req["minCondition"],1): fails.append(("CONDITION_BELOW_MINIMUM","Lot condition is below the required minimum."))
            if lot.get("expiryAt") and datetime.fromisoformat(lot["expiryAt"].replace("Z","+00:00"))<=now: fails.append(("EXPIRED","Lot is expired."))
            if lot.get("attributes",{}).get("packaging")=="Damaged": fails.append(("PACKAGING_DAMAGED","Packaging is recorded as damaged."))
            if lot["trackingType"]=="REUSABLE_ASSET" and (lot.get("inspectionStatus")=="FAILED" or lot.get("maintenanceStatus")=="NEEDS_REPAIR"): fails.append(("ASSET_NOT_SERVICEABLE","Asset failed inspection or needs repair."))
            src=fs.get(lot["facilityId"]); dst=fs.get(req["facilityId"])
            if not src or not dst: fails.append(("TRANSFER_NOT_FEASIBLE","Source or destination is not visible."))
            else:
                km=_distance(src,dst)
                if dst["operationalStatus"]=="TEMPORARILY_CLOSED": fails.append(("DESTINATION_NOT_ELIGIBLE",f"{dst['name']} is temporarily closed."))
                if src["operationalStatus"]=="TEMPORARILY_CLOSED": fails.append(("TRANSFER_NOT_FEASIBLE",f"{src['name']} is closed."))
                max_km=org.get("configuration",{}).get("maxTransferKm",60)
                if km>max_km: fails.append(("TRANSFER_NOT_FEASIBLE",f"Distance {km:.1f} km exceeds the {max_km} km transfer limit."))
            if lot["organizationId"]!=req["organizationId"]: fails.append(("SOURCE_NOT_AUTHORIZED","Source belongs to another organization."))
            if lot["availableQuantity"]<=0: fails.append(("INSUFFICIENT_STOCK","No unreserved quantity is available."))
            if fails:
                for code,reason in fails: rejections.append({"requirementId":req["requirementId"],"lotId":lot["lotId"],"code":code,"reason":reason})
                continue
            due=(datetime.fromisoformat(req["neededBy"].replace("Z","+00:00"))-now).total_seconds()*1000/DAY
            deadline=max(0,min(1,1-(due-1)/6)); urgency=.7*PW[req["priority"]]+.3*deadline; proximity=max(0,min(1,1-km/max_km))
            expiry=0
            if lot.get("expiryAt"):
                days=(datetime.fromisoformat(lot["expiryAt"].replace("Z","+00:00"))-now).total_seconds()*1000/DAY; expiry=max(0,min(1,1-(days-7)/83))
            need=max(0,req["remainingQuantity"]-req["pledgedQuantity"]); coverage=max(0,min(1,min(lot["availableQuantity"],need)/need))
            factors={"urgency":urgency,"proximity":proximity,"expiry":expiry,"coverage":coverage}; score=round(sum(WEIGHTS[k]*v for k,v in factors.items()),3)
            candidates.append({"req":req,"lot":lot,"score":score,"factors":factors,"km":round(km,1)})
    candidates.sort(key=lambda c:(-c["score"],c["req"]["neededBy"],c["req"]["requirementId"],c["lot"]["lotId"]))
    lot_left={x["lotId"]:x["availableQuantity"] for x in lots}; need_left={x["requirementId"]:x["remainingQuantity"]-x["pledgedQuantity"] for x in reqs}; matches=[]
    for c in candidates:
        lot,req=c["lot"],c["req"]; qty=min(lot_left[lot["lotId"]],need_left[req["requirementId"]])
        if qty<=0: continue
        lot_left[lot["lotId"]]-=qty; need_left[req["requirementId"]]-=qty
        reasons=[f"Same resource: {lot['resourceName']}.",f"Condition {lot['condition']} meets the minimum {req['minCondition']}.",f"{c['km']:.1f} km from source to destination.",f"{req['priority']} priority, needed by {req['neededBy'][:10]}."]
        matches.append({"matchId":f"{plan_id}-M{len(matches)+1:02d}","requirementId":req["requirementId"],"lotId":lot["lotId"],"sourceFacilityId":lot["facilityId"],"destinationFacilityId":req["facilityId"],"resourceName":lot["resourceName"],"unit":lot["unit"],"quantity":qty,"requestedQuantity":req["remainingQuantity"]-req["pledgedQuantity"],"availableQuantity":lot["availableQuantity"],"priority":req["priority"],"distanceKm":c["km"],"score":c["score"],"factors":c["factors"],"reasons":reasons,"lotVersion":lot["version"],"requirementVersion":req["version"]})
    unmet=[]
    for req in reqs:
        left=need_left[req["requirementId"]]
        if left>0:
            had=any(c["req"]["requirementId"]==req["requirementId"] for c in candidates); rejected=any(x["requirementId"]==req["requirementId"] for x in rejections)
            reason="Suitable stock exists but not enough to cover the full quantity." if had else "Stock exists but none passed the hard constraints." if rejected else "No stock of this resource is registered in the network."
            unmet.append({"requirementId":req["requirementId"],"remaining":left,"reason":reason})
    plan={"planId":plan_id,"generatedAt":stamp(),"algorithm":"greedy-best-first/v1 (deterministic, not globally optimal)","weights":WEIGHTS,"matches":matches,"rejections":rejections,"unmet":unmet}
    store.put("AllocationPlan",{**plan,"organizationId":org["organizationId"],"expiresAt":stamp()},create_only=True); return plan

@router.post("/allocations/preview")
def preview(body:dict=Body(default={}),user=Depends(actor)):
    require(user,"allocation.plan"); return _plan(user)

@router.get("/allocations")
def list_allocations(user=Depends(actor)): return store.list("Allocation",None if user["role"]=="PLATFORM_ADMIN" else user.get("organizationId"))

@router.post("/allocations/commit")
def commit(body:dict=Body(...),user=Depends(actor),idem_key:str|None=Header(default=None,alias="Idempotency-Key")):
    require(user,"allocation.commit"); plan=get("AllocationPlan",body.get("planId",""),"Allocation plan"); matches=body.get("matches",[])
    if not matches: raise invalid("The plan has no matches to commit.")
    if plan.get("organizationId")!=user.get("organizationId") and user["role"]!="PLATFORM_ADMIN": raise invalid("This allocation plan belongs to another organization.")
    if datetime.fromisoformat(plan["generatedAt"].replace("Z","+00:00"))<datetime.now(timezone.utc)-timedelta(minutes=30): raise conflict("STALE_VERSION","This allocation plan expired. Generate a new preview.")
    plan_matches={x["matchId"]:x for x in plan["matches"]}
    def action():
        lots={}; reqs={}; clean=[]
        for match in matches:
            original=plan_matches.get(match.get("matchId"))
            if not original or match.get("quantity",0)>original["quantity"] or match.get("quantity",0)<1: raise invalid("Allocation matches must come from the current plan and stay within suggested quantities.")
            lot=get("InventoryLot",original["lotId"]); req=get("Requirement",original["requirementId"])
            if lot["version"]!=original["lotVersion"] or req["version"]!=original["requirementVersion"]: raise conflict("STALE_VERSION","Inventory or shortage changed after this plan was generated.")
            lots[lot["lotId"]]=lot; reqs[req["requirementId"]]=req; clean.append({**original,"quantity":match["quantity"]})
        per_lot={}; per_req={}
        for m in clean: per_lot[m["lotId"]]=per_lot.get(m["lotId"],0)+m["quantity"]; per_req[m["requirementId"]]=per_req.get(m["requirementId"],0)+m["quantity"]
        for ident,q in per_lot.items():
            lot=lots[ident]
            if lot["availableQuantity"]<q: raise conflict("INSUFFICIENT_STOCK",f"{ident} no longer has enough available stock.")
        for ident,q in per_req.items():
            req=reqs[ident]
            if req["remainingQuantity"]-req["pledgedQuantity"]<q: raise conflict("INSUFFICIENT_STOCK","The requested quantity has changed.")
        if len(clean)>16: raise invalid("Commit this plan in batches of 16 matches or fewer.")
        ts=stamp(); allocation_id=new_id("ALC"); transfer_ids=[]; entries=[]
        for ident,q in per_lot.items():
            lot=lots[ident]; old=lot["version"]; av,res,alloc=lot["availableQuantity"],lot["reservedQuantity"],lot["allocatedQuantity"]; lot.update(availableQuantity=av-q,reservedQuantity=res+q,version=old+1,updatedAt=ts); entries.append(("InventoryLot",lot,old,False)); entries.append(("InventoryHistory",inventory_event(lot,user["userId"],"ALLOCATION_RESERVED",available_before=av,available_after=av-q,reserved_before=res,reserved_after=res+q,allocated_before=alloc,allocated_after=alloc,quantity=q,related_id=allocation_id),None,True))
        for ident,q in per_req.items():
            req=reqs[ident]; old=req["version"]; req.update(pledgedQuantity=req["pledgedQuantity"]+q,version=old+1); entries.append(("Requirement",req,old,False))
        for m in clean:
            lot=lots[m["lotId"]]; req=reqs[m["requirementId"]]; rsv={"reservationId":new_id("RSV"),"kind":"INVENTORY","organizationId":plan["organizationId"],"facilityId":req["facilityId"],"sourceLotId":lot["lotId"],"requirementId":req["requirementId"],"caseRef":None,"quantity":m["quantity"],"status":"ACTIVE","expiresAt":(datetime.now(timezone.utc)+timedelta(hours=72)).isoformat().replace("+00:00","Z"),"createdBy":user["userId"],"createdAt":ts,"version":1}; entries.append(("Reservation",rsv,None,True))
            t={"transferId":new_id("TRF"),"organizationId":plan["organizationId"],"sourceFacilityId":lot["facilityId"],"destinationFacilityId":req["facilityId"],"items":[{"lotId":lot["lotId"],"resourceId":lot["resourceId"],"resourceName":lot["resourceName"],"unit":lot["unit"],"quantity":m["quantity"],"receivedQuantity":None,"requirementId":req["requirementId"],"reservationId":rsv["reservationId"]}],"status":"RESERVED","initiatedBy":user["userId"],"approvedBy":user["userId"],"dispatchedBy":None,"receivedBy":None,"assignedVolunteerId":None,"volunteerAccepted":False,"collectionDeadline":ts,"instructions":f"Created from allocation {allocation_id}.","discrepancyNote":"","allocationId":allocation_id,"version":1,"createdAt":ts,"updatedAt":ts}; entries.append(("Transfer",t,None,True)); transfer_ids.append(t["transferId"])
        out={"allocationId":allocation_id,"organizationId":plan["organizationId"],"matches":clean,"transferIds":transfer_ids,"createdBy":user["userId"],"createdAt":ts}; entries.append(("Allocation",out,None,True)); aud=audit(user,"allocation.committed","Allocation",allocation_id,plan["organizationId"],summary=f"Allocation created with {len(clean)} matches.",persist=False); store.transaction_puts(entries)
        try: store.put("AuditEvent",aud,create_only=True)
        except Exception: logger.exception("Allocation %s was committed but its audit event could not be stored",allocation_id)
        return out
    return idempotent(user,idem_key,{"planId":plan["planId"],"matches":matches},action)

from app.core.errors import missing

