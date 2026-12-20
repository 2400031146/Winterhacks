from datetime import datetime,timezone
import logging
from fastapi import APIRouter, Depends, Body
from app.api.v1.deps import actor, require, stamp, new_id, audit, get, get_facility, visible_facilities
from app.core.errors import invalid, conflict, forbidden
from app.database.dynamodb import store
from app.domain.catalogue import get_resource,catalogue_response,validate_lot_attributes,validate_requirement_attributes,CATS
from app.domain.history import inventory_event

router=APIRouter()
logger=logging.getLogger(__name__)

@router.get("/resources/catalogue")
def catalogue(user=Depends(actor)): return catalogue_response()

@router.get("/inventory/lots")
def lots(user=Depends(actor)):
    ids={f["facilityId"] for f in visible_facilities(user)}
    return [x for x in store.list("InventoryLot",user.get("organizationId")) if x.get("facilityId") in ids]

@router.post("/inventory/lots")
def create_lot(body:dict=Body(...),user=Depends(actor)):
    require(user,"inventory.write"); f=get_facility(user,body.get("facilityId","")); res=get_resource(body.get("resourceId",""))
    if not res: raise invalid("Choose a resource from the catalogue.")
    q=body.get("quantity")
    if not isinstance(q,int) or q<1: raise invalid("Quantity must be a whole number of at least 1.")
    if body.get("source")=="CORRECTION": require(user,"inventory.correct")
    if body.get("source","DONATION") not in {"DONATION","PURCHASE","CORRECTION"}: raise invalid("Transfer receipt lots are created only by the receipt workflow.")
    if body.get("source")=="CORRECTION" and not str(body.get("sourceNote","")).strip(): raise invalid("Add a reason for this stock correction.")
    validate_lot_attributes(res["category"],body.get("attributes",{}))
    _,_,expiry_tracked,batch_tracked,_=CATS[res["category"]]
    if batch_tracked and not body.get("batchNumber"): raise invalid("Batch number is required for this resource.")
    if expiry_tracked and not body.get("expiryAt"): raise invalid("Expiry date is required for this resource.")
    if expiry_tracked:
        try: datetime.fromisoformat(body["expiryAt"].replace("Z","+00:00"))
        except Exception: raise invalid("Expiry date must be an ISO-8601 timestamp.")
    if res["trackingType"]=="CONSUMABLE" and body.get("inspectionStatus") is not None: raise invalid("Consumable lots do not use asset inspection status.")
    ts=stamp(); lot={"lotId":new_id("LOT"),"organizationId":f["organizationId"],"facilityId":f["facilityId"],"resourceId":res["resourceId"],"category":res["category"],"resourceName":res["name"],"unit":res["unit"],"trackingType":res["trackingType"],"totalQuantity":q,"availableQuantity":q,"reservedQuantity":0,"allocatedQuantity":0,"condition":body.get("condition","GOOD"),"attributes":body.get("attributes",{}),"expiryAt":body.get("expiryAt") if res["category"] in {"food","firstaid"} else None,"batchNumber":body.get("batchNumber"),"source":body.get("source","DONATION"),"sourceNote":str(body.get("sourceNote","")),"inspectionStatus":body.get("inspectionStatus","DUE") if res["reusable"] else None,"maintenanceStatus":body.get("maintenanceStatus","SERVICEABLE") if res["reusable"] else None,"version":1,"createdAt":ts,"updatedAt":ts}
    if lot["condition"] not in {"NEW","GOOD","FAIR","POOR"}: raise invalid("Invalid item condition.")
    aud=audit(user,"inventory.registered","InventoryLot",lot["lotId"],f["organizationId"],f["facilityId"],f"{q} {lot['unit']} of {lot['resourceName'].lower()} registered.",persist=False); hist=inventory_event(lot,user["userId"],"REGISTERED",available_before=0,available_after=q,quantity=q,reason=lot["sourceNote"])
    # Keep stock registration from surfacing a misleading stale-version error
    # when DynamoDB cancels the multi-item transaction for another condition.
    store.put("InventoryLot",lot,create_only=True)
    store.put("InventoryHistory",hist,create_only=True)
    store.put("AuditEvent",aud,create_only=True)
    return lot

@router.patch("/inventory/lots/{lot_id}")
def update_lot(lot_id:str,body:dict=Body(...),user=Depends(actor)):
    require(user,"inventory.write"); lot=get("InventoryLot",lot_id,"Lot"); get_facility(user,lot["facilityId"])
    if lot["version"]!=body.get("version"): raise conflict("STALE_VERSION","This lot changed after you opened it. Reload and try again.")
    changes=[]; available_before=lot["availableQuantity"]; reserved_before=lot["reservedQuantity"]; allocated_before=lot["allocatedQuantity"]
    if "correctedAvailable" in body:
        require(user,"inventory.correct"); q=body["correctedAvailable"]
        if type(q) is not int or q<0: raise invalid("Corrected quantity must be a whole number of zero or more.")
        if not str(body.get("correctionReason"," ")).strip(): raise invalid("A reason is required for a stock correction.")
        diff=q-lot["availableQuantity"]; lot["availableQuantity"]=q; lot["totalQuantity"]+=diff; changes.append(f"available corrected by {diff:+d} ({body['correctionReason'].strip()})")
    for key in ("condition","inspectionStatus","maintenanceStatus"):
        if key in body:
            if key=="condition" and body[key] not in {"NEW","GOOD","FAIR","POOR"}: raise invalid("Invalid item condition.")
            if key in {"inspectionStatus","maintenanceStatus"} and lot["trackingType"]!="REUSABLE_ASSET": raise invalid("Inspection and maintenance fields are only available for reusable assets.")
            lot[key]=body[key]; changes.append(key)
    old=lot["version"]; lot.update(version=old+1,updatedAt=stamp()); aud=audit(user,"inventory.updated","InventoryLot",lot_id,lot["organizationId"],lot["facilityId"],"Inventory lot updated: "+", ".join(changes),{"version":lot["version"]},persist=False); hist=inventory_event(lot,user["userId"],"CORRECTED" if "correctedAvailable" in body else "UPDATED",available_before=available_before,available_after=lot["availableQuantity"],reserved_before=reserved_before,reserved_after=lot["reservedQuantity"],allocated_before=allocated_before,allocated_after=lot["allocatedQuantity"],quantity=lot["availableQuantity"]-available_before,related_id=lot_id,reason=str(body.get("correctionReason",""))); store.transaction_puts([("InventoryLot",lot,old,False),("InventoryHistory",hist,None,True)])
    try: store.put("AuditEvent",aud,create_only=True)
    except Exception: logger.exception("Inventory lot %s was updated but its audit event could not be stored",lot_id)
    return lot

@router.get("/inventory/lots/{lot_id}/history")
def lot_history(lot_id:str,user=Depends(actor)):
    lot=get("InventoryLot",lot_id,"Lot"); get_facility(user,lot["facilityId"])
    return sorted((x for x in store.list("InventoryHistory",lot["organizationId"],[lot["facilityId"]]) if x["lotId"]==lot_id),key=lambda x:x["timestamp"],reverse=True)

@router.get("/requirements")
def requirements(user=Depends(actor)):
    ids={f["facilityId"] for f in visible_facilities(user)}
    return [x for x in store.list("Requirement",user.get("organizationId")) if x.get("facilityId") in ids]

@router.post("/requirements")
def create_requirement(body:dict=Body(...),user=Depends(actor)):
    require(user,"requirement.write"); f=get_facility(user,body.get("facilityId","")); res=get_resource(body.get("resourceId",""))
    if not res: raise invalid("Choose a resource from the catalogue.")
    qty=body.get("quantity")
    if not isinstance(qty,int) or qty<1: raise invalid("Quantity must be a whole number of at least 1.")
    try: needed=datetime.fromisoformat(body["neededBy"].replace("Z","+00:00"))
    except (KeyError,AttributeError,TypeError,ValueError): raise invalid("Choose a valid needed-by date and time.")
    if needed<=datetime.now(timezone.utc): raise invalid("Needed-by time must be in the future.")
    if body.get("priority") not in {"CRITICAL","HIGH","MEDIUM","LOW"}: raise invalid("Invalid priority.")
    if body.get("minCondition","FAIR") not in {"NEW","GOOD","FAIR","POOR"}: raise invalid("Invalid minimum condition.")
    validate_requirement_attributes(res["category"],body.get("requiredAttributes",{}))
    notes=str(body.get("notes","")).strip()
    if len(notes)<5: raise invalid("Add a short justification of at least 5 characters.")
    ts=stamp(); r={"requirementId":new_id("REQ"),"organizationId":f["organizationId"],"facilityId":f["facilityId"],"resourceId":res["resourceId"],"category":res["category"],"resourceName":res["name"],"unit":res["unit"],"requestedQuantity":qty,"remainingQuantity":qty,"pledgedQuantity":0,"priority":body["priority"],"requiredAttributes":{k:v for k,v in body.get("requiredAttributes",{}).items() if v},"minCondition":body.get("minCondition","FAIR"),"neededBy":body["neededBy"],"notes":notes,"status":"OPEN","createdBy":user["userId"],"version":1,"createdAt":ts}
    aud=audit(user,"requirement.created","Requirement",r["requirementId"],f["organizationId"],f["facilityId"],f"{f['name']} requested {qty} {res['unit']} of {res['name'].lower()}.",persist=False)
    store.put("Requirement",r,create_only=True)
    store.put("AuditEvent",aud,create_only=True)
    return r

@router.patch("/requirements/{requirement_id}")
def cancel_requirement(requirement_id:str,body:dict=Body(...),user=Depends(actor)):
    require(user,"requirement.write"); r=get("Requirement",requirement_id); get_facility(user,r["facilityId"])
    if body.get("status")!="CANCELLED": raise invalid("Only cancellation is supported.")
    if r["status"] in {"FULFILLED","CANCELLED"} or r["pledgedQuantity"]>0: raise conflict("INVALID_STATE_TRANSITION","Requirement cannot be cancelled while stock is pledged or after closure.")
    old=r["version"]
    r.update(status="CANCELLED",version=old+1,updatedAt=stamp())
    aud=audit(user,"requirement.cancelled","Requirement",requirement_id,r["organizationId"],r["facilityId"],"Requirement cancelled.",persist=False)
    # Persist the guarded state transition on its own. A transaction that also
    # writes the audit event can fail validation before DynamoDB evaluates the
    # version condition, which incorrectly surfaces as a stale-version error.
    store.put("Requirement",r,expected_version=old)
    try:
        store.put("AuditEvent",aud,create_only=True)
    except Exception:
        logger.exception("Requirement %s was cancelled but its audit event could not be stored",requirement_id)
    return r

