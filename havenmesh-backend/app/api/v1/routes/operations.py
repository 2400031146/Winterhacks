from datetime import datetime,timezone,timedelta
import logging
from fastapi import APIRouter, Depends, Body, Header
from app.api.v1.deps import actor, require, stamp, new_id, audit, get, get_facility, visible_facilities, idempotent
from app.core.errors import invalid, conflict, forbidden
from app.database.dynamodb import store
from app.domain.permissions import can_facility
from app.domain.workflows import TRANSFER, INCIDENT, transition
from app.domain.history import inventory_event

router=APIRouter()
logger=logging.getLogger(__name__)
UTILITIES=["DRINKING_WATER","ELECTRICITY","TOILETS","BATHING","KITCHEN","LIGHTING","FIRE_SAFETY","THERMAL_COMFORT","CONNECTIVITY"]

def _facility_rows(user,kind):
    ids={f["facilityId"] for f in visible_facilities(user)}
    return [x for x in store.list(kind,user.get("organizationId")) if x.get("facilityId") in ids]

@router.get("/transfers")
def list_transfers(user=Depends(actor)):
    if user["role"]=="FIELD_VOLUNTEER": return [t for t in store.list("Transfer",user.get("organizationId")) if t.get("assignedVolunteerId")==user["userId"]]
    ids={f["facilityId"] for f in visible_facilities(user)}
    return [t for t in store.list("Transfer",user.get("organizationId")) if t.get("sourceFacilityId") in ids or t.get("destinationFacilityId") in ids]

@router.post("/transfers")
def create_transfer(body:dict=Body(...),user=Depends(actor)):
    require(user,"transfer.create"); src=get_facility(user,body.get("sourceFacilityId","")); dst=get("Facility",body.get("destinationFacilityId",""))
    if dst["organizationId"]!=src["organizationId"]: raise invalid("Destination must be a facility in the same organization.")
    if src["facilityId"]==dst["facilityId"]: raise invalid("Source and destination must differ.")
    try: deadline=datetime.fromisoformat(str(body.get("collectionDeadline",stamp())).replace("Z","+00:00"))
    except (AttributeError,TypeError,ValueError): raise invalid("Choose a valid collection deadline.")
    if deadline<=datetime.now(timezone.utc): raise invalid("Collection deadline must be in the future.")
    items=[]
    seen_lots=set()
    requirement_totals={}
    for it in body.get("items",[]):
        lot=get("InventoryLot",it.get("lotId",""),"Lot")
        if lot["facilityId"]!=src["facilityId"]: raise invalid("Every lot must belong to the source facility.")
        if lot["lotId"] in seen_lots: raise invalid("Each source lot can appear only once in a transfer.")
        seen_lots.add(lot["lotId"])
        q=it.get("quantity")
        if not isinstance(q,int) or q<1: raise invalid("Transfer quantity must be a whole number of at least 1.")
        if q>lot["availableQuantity"]: raise invalid(f"{lot['lotId']} has only {lot['availableQuantity']} {lot['unit']} available.")
        if it.get("requirementId"):
            req=get("Requirement",it["requirementId"])
            if req["facilityId"]!=dst["facilityId"] or req["resourceId"]!=lot["resourceId"]: raise invalid("Requirement must match the destination facility and resource.")
            if req["status"] not in {"OPEN","PARTIALLY_FULFILLED"}: raise invalid("Choose an open requirement for the destination facility.")
            requirement_totals[req["requirementId"]]=requirement_totals.get(req["requirementId"],0)+q
        items.append({"lotId":lot["lotId"],"resourceId":lot["resourceId"],"resourceName":lot["resourceName"],"unit":lot["unit"],"quantity":q,"receivedQuantity":None,"requirementId":it.get("requirementId"),"reservationId":None})
    for requirement_id,quantity in requirement_totals.items():
        req=get("Requirement",requirement_id)
        if quantity>req["remainingQuantity"]-req["pledgedQuantity"]: raise invalid("Linked transfer quantities cannot exceed the requirement's unfilled quantity.")
    if not items: raise invalid("Add at least one resource.")
    if len(items)>16: raise invalid("A transfer can contain at most 16 resource lots.")
    ts=stamp(); t={"transferId":new_id("TRF"),"organizationId":src["organizationId"],"sourceFacilityId":src["facilityId"],"destinationFacilityId":dst["facilityId"],"items":items,"status":"SUBMITTED" if body.get("submit") else "DRAFT","initiatedBy":user["userId"],"approvedBy":None,"dispatchedBy":None,"receivedBy":None,"assignedVolunteerId":None,"volunteerAccepted":False,"collectionDeadline":deadline.isoformat().replace("+00:00","Z"),"instructions":str(body.get("instructions","" )).strip(),"discrepancyNote":"","allocationId":None,"version":1,"createdAt":ts,"updatedAt":ts}
    aud=audit(user,"transfer.created","Transfer",t["transferId"],t["organizationId"],dst["facilityId"],f"Transfer created from {src['name']} to {dst['name']}.",persist=False)
    store.put("Transfer",t,create_only=True)
    try:
        store.put("AuditEvent",aud,create_only=True)
    except Exception:
        logger.exception("Transfer %s was created but its audit event could not be stored",t["transferId"])
    return t

def _reserve_transfer(user,t):
    grouped={}; req_quantities={}; entries=[]; lots={}; reqs={}
    for it in t["items"]: grouped[it["lotId"]]=grouped.get(it["lotId"],0)+it["quantity"]
    for lot_id,qty in grouped.items():
        lot=get("InventoryLot",lot_id,"Lot")
        if lot["availableQuantity"]<qty: raise conflict("INSUFFICIENT_STOCK",f"{lot_id} has {lot['availableQuantity']} {lot['unit']} available; {qty} requested.",{"lotId":lot_id,"available":lot["availableQuantity"],"requested":qty})
        lots[lot_id]=lot
    for it in t["items"]:
        r={"reservationId":new_id("RSV"),"kind":"INVENTORY","organizationId":t["organizationId"],"facilityId":t["destinationFacilityId"],"sourceLotId":it["lotId"],"requirementId":it.get("requirementId"),"caseRef":None,"quantity":it["quantity"],"status":"ACTIVE","expiresAt":(datetime.now(timezone.utc)+timedelta(hours=72)).isoformat().replace("+00:00","Z"),"createdBy":user["userId"],"createdAt":stamp(),"version":1}
        entries.append(("Reservation",r,None,True)); it["reservationId"]=r["reservationId"]
        if it.get("requirementId"):
            req_id=it["requirementId"]; reqs.setdefault(req_id,get("Requirement",req_id)); req_quantities[req_id]=req_quantities.get(req_id,0)+it["quantity"]
    for lot_id,lot in lots.items():
        old=lot["version"]; qty=grouped[lot_id]; av,res,alloc=lot["availableQuantity"],lot["reservedQuantity"],lot["allocatedQuantity"]; lot.update(availableQuantity=av-qty,reservedQuantity=res+qty,version=old+1,updatedAt=stamp()); entries.append(("InventoryLot",lot,old,False)); entries.append(("InventoryHistory",inventory_event(lot,user["userId"],"TRANSFER_RESERVED",available_before=av,available_after=av-qty,reserved_before=res,reserved_after=res+qty,allocated_before=alloc,allocated_after=alloc,quantity=qty,related_id=t["transferId"]),None,True))
    for req_id,req in reqs.items():
        old=req["version"]; req.update(pledgedQuantity=req["pledgedQuantity"]+req_quantities[req_id],version=old+1); entries.append(("Requirement",req,old,False))
    return entries

def _release_transfer(t,actor_id):
    entries=[]; lots={}; reqs={}; quantities={}; req_quantities={}
    for it in t["items"]:
        if not it.get("reservationId"): continue
        r=store.get("Reservation",it["reservationId"])
        if not r or r["status"]!="ACTIVE": continue
        old_r=r.get("version"); r.update(status="CANCELLED",version=(old_r or 1)+1); entries.append(("Reservation",r,old_r,False))
        lots.setdefault(it["lotId"],get("InventoryLot",it["lotId"])); quantities[it["lotId"]]=quantities.get(it["lotId"],0)+it["quantity"]
        if it.get("requirementId"):
            reqs.setdefault(it["requirementId"],get("Requirement",it["requirementId"])); req_quantities[it["requirementId"]]=req_quantities.get(it["requirementId"],0)+it["quantity"]
    for ident,lot in lots.items():
        old=lot["version"]; qty=quantities[ident]; av,res,alloc=lot["availableQuantity"],lot["reservedQuantity"],lot["allocatedQuantity"]; lot.update(reservedQuantity=max(0,res-qty),availableQuantity=av+qty,version=old+1,updatedAt=stamp()); entries.append(("InventoryLot",lot,old,False)); entries.append(("InventoryHistory",inventory_event(lot,actor_id,"TRANSFER_RELEASED",available_before=av,available_after=av+qty,reserved_before=res,reserved_after=max(0,res-qty),allocated_before=alloc,allocated_after=alloc,quantity=qty,related_id=t["transferId"]),None,True))
    for ident,req in reqs.items():
        old=req["version"]; req.update(pledgedQuantity=max(0,req["pledgedQuantity"]-req_quantities[ident]),version=old+1); entries.append(("Requirement",req,old,False))
    return entries

@router.patch("/transfers/{transfer_id}/status")
def update_transfer(transfer_id:str,body:dict=Body(...),user=Depends(actor),idem_key:str|None=Header(default=None,alias="Idempotency-Key")):
    t=get("Transfer",transfer_id); visible={f["facilityId"] for f in visible_facilities(user)}
    mine=t.get("assignedVolunteerId")==user["userId"] if user["role"]=="FIELD_VOLUNTEER" else t["sourceFacilityId"] in visible or t["destinationFacilityId"] in visible
    if not mine: raise forbidden("You do not have access to this transfer.")
    target=body.get("status")
    if target in {"RECEIVED","PARTIALLY_RECEIVED"}: raise invalid("Receipt is confirmed by the receiving facility with counted quantities.")
    transition(TRANSFER,t["status"],target,"Transfer")
    action="transfer.create" if target=="SUBMITTED" else "transfer.approve" if target=="APPROVED" else "transfer.dispatch" if target in {"RESERVED","CANCELLED"} else "transfer.carry"
    try: require(user,action)
    except Exception:
        if target in {"PICKED_UP","IN_TRANSIT","FAILED"}: require(user,"transfer.dispatch")
        else: raise
    if user["role"]=="FIELD_VOLUNTEER" and not t["volunteerAccepted"]: raise conflict("INVALID_STATE_TRANSITION","Accept the task before updating its status.")
    def action_fn():
        cur=get("Transfer",transfer_id); transition(TRANSFER,cur["status"],target,"Transfer")
        if target=="APPROVED": cur["approvedBy"]=user["userId"]
        entries=[]
        if target=="RESERVED": entries.extend(_reserve_transfer(user,cur))
        if target=="PICKED_UP": cur["dispatchedBy"]=user["userId"]
        if target in {"CANCELLED","FAILED"}: entries.extend(_release_transfer(cur,user["userId"]))
        old=cur["version"]; cur.update(status=target,version=old+1,updatedAt=stamp())
        aud=audit(user,f"transfer.{target.lower()}","Transfer",transfer_id,cur["organizationId"],cur["destinationFacilityId"],f"{transfer_id} is now {target.lower()}.",persist=False)
        if entries:
            entries.append(("Transfer",cur,old,False))
            store.transaction_puts(entries)
        else:
            # A one-record transaction adds no atomicity and has surfaced DynamoDB
            # key-marshalling failures. Use the resource API's conditional write.
            store.put("Transfer",cur,expected_version=old)
        try: store.put("AuditEvent",aud,create_only=True)
        except Exception: logger.exception("Transfer %s changed state but its audit event could not be stored",transfer_id)
        return cur
    return idempotent(user,idem_key,{"transferId":transfer_id,"status":target},action_fn)

@router.patch("/transfers/{transfer_id}/assignment")
def assign_volunteer(transfer_id:str,body:dict=Body(...),user=Depends(actor)):
    require(user,"transfer.dispatch"); t=get("Transfer",transfer_id); get_facility(user,t["sourceFacilityId"]); v=get("User",body.get("userId",""),"User")
    if v["role"]!="FIELD_VOLUNTEER" or v.get("organizationId")!=t["organizationId"]: raise invalid("Choose a field volunteer from this organization.")
    if t["status"] in {"RECEIVED","PARTIALLY_RECEIVED","FAILED","CANCELLED"}: raise conflict("INVALID_STATE_TRANSITION","This transfer is already closed.")
    old=t["version"]; t.update(assignedVolunteerId=v["userId"],volunteerAccepted=False,version=old+1,updatedAt=stamp()); aud=audit(user,"transfer.assigned","Transfer",transfer_id,t["organizationId"],t["destinationFacilityId"],f"{transfer_id} assigned to {v['name']}.",persist=False); store.put("Transfer",t,expected_version=old)
    try: store.put("AuditEvent",aud,create_only=True)
    except Exception: logger.exception("Transfer %s was assigned but its audit event could not be stored",transfer_id)
    return t

@router.post("/transfers/{transfer_id}/accept")
def accept_transfer(transfer_id:str,user=Depends(actor)):
    t=get("Transfer",transfer_id)
    if t.get("assignedVolunteerId")!=user["userId"]: raise forbidden("This task is not assigned to you.")
    if user["role"]!="FIELD_VOLUNTEER": raise forbidden()
    old=t["version"]; t.update(volunteerAccepted=True,version=old+1,updatedAt=stamp()); aud=audit(user,"transfer.accepted","Transfer",transfer_id,t["organizationId"],t["destinationFacilityId"],f"{user['name']} accepted {transfer_id}.",persist=False); store.put("Transfer",t,expected_version=old)
    try: store.put("AuditEvent",aud,create_only=True)
    except Exception: logger.exception("Transfer %s was accepted but its audit event could not be stored",transfer_id)
    return t

@router.post("/transfers/{transfer_id}/receive")
def receive_transfer(transfer_id:str,body:dict=Body(...),user=Depends(actor),idem_key:str|None=Header(default=None,alias="Idempotency-Key")):
    require(user,"transfer.receive"); t=get("Transfer",transfer_id); dest=get_facility(user,t["destinationFacilityId"])
    if t["status"] in {"RECEIVED","PARTIALLY_RECEIVED"}: raise conflict("TRANSFER_ALREADY_RECEIVED",f"{transfer_id} was already confirmed as received.")
    if t["status"]!="IN_TRANSIT": raise conflict("INVALID_STATE_TRANSITION","Only a transfer in transit can be received.")
    def action():
        cur=get("Transfer",transfer_id); received=body.get("received",{}); note=str(body.get("note"," ")).strip(); ts=stamp()
        partial=False
        for it in cur["items"]:
            got=received.get(it["lotId"])
            if not isinstance(got,int) or got<0 or got>it["quantity"]: raise invalid(f"Enter a received quantity between 0 and {it['quantity']} for {it['resourceName']}.")
            partial |= got<it["quantity"]
        if partial and not note: raise invalid("Describe the discrepancy when fewer items arrive than were sent.")
        entries=[]; lot_records={}; lot_quantities={}; req_records={}; req_sent={}; req_got={}
        for it in cur["items"]:
            got=received.get(it["lotId"])
            it["receivedQuantity"]=got
            lot_records.setdefault(it["lotId"],get("InventoryLot",it["lotId"])); lot_quantities[it["lotId"]]=lot_quantities.get(it["lotId"],0)+it["quantity"]
            if got:
                lot=lot_records[it["lotId"]]; destlot={**lot,"lotId":new_id("LOT"),"facilityId":dest["facilityId"],"totalQuantity":got,"availableQuantity":got,"reservedQuantity":0,"allocatedQuantity":0,"source":"TRANSFER_RECEIPT","sourceNote":f"Received from {transfer_id}","version":1,"createdAt":ts,"updatedAt":ts}; entries.append(("InventoryLot",destlot,None,True)); entries.append(("InventoryHistory",inventory_event(destlot,user["userId"],"TRANSFER_RECEIVED",available_before=0,available_after=got,reserved_before=0,reserved_after=0,allocated_before=0,allocated_after=0,quantity=got,related_id=transfer_id),None,True))
            if it.get("reservationId"):
                r=store.get("Reservation",it["reservationId"])
                if r:
                    old_r=r.get("version"); r.update(status="CONSUMED",version=(old_r or 1)+1); entries.append(("Reservation",r,old_r,False))
            if it.get("requirementId"):
                req_id=it["requirementId"]; req_records.setdefault(req_id,get("Requirement",req_id)); req_sent[req_id]=req_sent.get(req_id,0)+it["quantity"]; req_got[req_id]=req_got.get(req_id,0)+got
        for ident,lot in lot_records.items():
            old=lot["version"]; qty=lot_quantities[ident]; av,res,alloc=lot["availableQuantity"],lot["reservedQuantity"],lot["allocatedQuantity"]; lot.update(reservedQuantity=max(0,res-qty),allocatedQuantity=alloc+qty,version=old+1,updatedAt=ts); entries.append(("InventoryLot",lot,old,False)); entries.append(("InventoryHistory",inventory_event(lot,user["userId"],"TRANSFER_DISPATCHED",available_before=av,available_after=av,reserved_before=res,reserved_after=max(0,res-qty),allocated_before=alloc,allocated_after=alloc+qty,quantity=qty,related_id=transfer_id),None,True))
        for ident,req in req_records.items():
            old=req["version"]; req["pledgedQuantity"]=max(0,req["pledgedQuantity"]-req_sent[ident]); req["remainingQuantity"]=max(0,req["remainingQuantity"]-req_got[ident])
            if req["remainingQuantity"]==0: req["status"]="FULFILLED"
            elif req["remainingQuantity"]<req["requestedQuantity"]: req["status"]="PARTIALLY_FULFILLED"
            req["version"]=old+1; entries.append(("Requirement",req,old,False))
        old=cur["version"]; cur.update(status="PARTIALLY_RECEIVED" if partial else "RECEIVED",receivedBy=user["userId"],discrepancyNote=note,version=old+1,updatedAt=ts); entries.append(("Transfer",cur,old,False)); aud=audit(user,"transfer.received","Transfer",transfer_id,cur["organizationId"],dest["facilityId"],f"{transfer_id} received at {dest['name']}.",persist=False); store.transaction_puts(entries)
        try: store.put("AuditEvent",aud,create_only=True)
        except Exception: logger.exception("Transfer %s was received but its audit event could not be stored",transfer_id)
        return cur
    return idempotent(user,idem_key,{"transferId":transfer_id,"received":body.get("received"),"note":body.get("note")},action)

def utility_states(user):
    fs=visible_facilities(user); out=[]; nowdt=datetime.now(timezone.utc)
    for f in fs:
        org=get("Organization",f["organizationId"]); stale_hours=org.get("configuration",{}).get("staleReportHours",24)
        reports=store.list("UtilityReport",org["organizationId"])
        for utility in UTILITIES:
            rs=sorted((r for r in reports if r["facilityId"]==f["facilityId"] and r["utilityType"]==utility),key=lambda x:x["verifiedAt"])
            last=rs[-1] if rs else None
            age=999999 if not last else (nowdt-datetime.fromisoformat(last["verifiedAt"].replace("Z","+00:00"))).total_seconds()/3600
            out.append({"facilityId":f["facilityId"],"utilityType":utility,"status":last["status"] if last else "UNKNOWN","verifiedAt":last["verifiedAt"] if last else None,"reportedBy":last["reportedBy"] if last else None,"notes":last["notes"] if last else "","incidentId":last.get("incidentId") if last else None,"stale":age>stale_hours})
    return out

@router.get("/utilities")
def list_utilities(user=Depends(actor)): return utility_states(user)

@router.post("/facilities/{facility_id}/utilities/reports")
def report_utility(facility_id:str,body:dict=Body(...),user=Depends(actor)):
    require(user,"utility.report"); f=get_facility(user,facility_id)
    if body.get("status")=="UNKNOWN": raise invalid("Report what you verified; unknown is only used when nothing was reported.")
    if body.get("utilityType") not in UTILITIES or body.get("status") not in {"OPERATIONAL","LIMITED","UNAVAILABLE","UNDER_INSPECTION"}: raise invalid("Choose a valid utility type and status.")
    if body.get("incidentId"):
        i=get("Incident",body["incidentId"])
        if i["facilityId"]!=facility_id: raise invalid("The linked incident does not belong to this facility.")
    r={"reportId":new_id("UTL"),"facilityId":facility_id,"organizationId":f["organizationId"],"utilityType":body["utilityType"],"status":body["status"],"verifiedAt":stamp(),"reportedBy":user["userId"],"notes":str(body.get("notes","" )).strip(),"incidentId":body.get("incidentId")}
    aud=audit(user,"utility.reported","Facility",facility_id,f["organizationId"],facility_id,f"{r['utilityType'].lower()} reported {r['status'].lower()}.",persist=False)
    store.put("UtilityReport",r,create_only=True)
    try:
        store.put("AuditEvent",aud,create_only=True)
    except Exception:
        logger.exception("Utility report %s was saved but its audit event could not be stored",r["reportId"])
    return next(x for x in utility_states(user) if x["facilityId"]==facility_id and x["utilityType"]==r["utilityType"])

@router.get("/incidents")
def list_incidents(user=Depends(actor)): return sorted(_facility_rows(user,"Incident"),key=lambda x:x["createdAt"],reverse=True)

@router.post("/incidents")
def create_incident(body:dict=Body(...),user=Depends(actor)):
    require(user,"incident.create"); f=get_facility(user,body.get("facilityId","")); desc=str(body.get("description"," ")).strip()
    if len(desc)<10: raise invalid("Describe the problem in at least 10 characters.")
    if body.get("category") not in {"WATER_OUTAGE","POWER_FAILURE","SANITATION","DAMAGED_EQUIPMENT","FIRE_SAFETY","FACILITY_MAINTENANCE","CLEANING","OTHER"}: raise invalid("Choose a valid incident category.")
    if body.get("severity") not in {"CRITICAL","HIGH","MEDIUM","LOW"}: raise invalid("Invalid incident severity.")
    try: due=datetime.fromisoformat(str(body.get("dueAt","")).replace("Z","+00:00"))
    except (AttributeError,TypeError,ValueError): raise invalid("Choose a valid due date and time.")
    if due<=datetime.now(timezone.utc): raise invalid("Incident due time must be in the future.")
    ts=stamp(); i={"incidentId":new_id("INC"),"organizationId":f["organizationId"],"facilityId":f["facilityId"],"category":body["category"],"severity":body["severity"],"description":desc,"reporterId":user["userId"],"assigneeId":None,"createdAt":ts,"dueAt":due.isoformat().replace("+00:00","Z"),"status":"OPEN","resolutionNotes":"","resolvedAt":None,"escalated":False,"version":1,"updatedAt":ts}
    aud=audit(user,"incident.opened","Incident",i["incidentId"],i["organizationId"],i["facilityId"],f"{i['incidentId']} opened at {f['name']}.",persist=False)
    store.put("Incident",i,create_only=True)
    try:
        store.put("AuditEvent",aud,create_only=True)
    except Exception:
        logger.exception("Incident %s was created but its audit event could not be stored",i["incidentId"])
    return i

@router.patch("/incidents/{incident_id}")
def update_incident(incident_id:str,body:dict=Body(...),user=Depends(actor),idem_key:str|None=Header(default=None,alias="Idempotency-Key")):
    i=get("Incident",incident_id); f=get_facility(user,i["facilityId"]); manager=user["role"] in {"NETWORK_COORDINATOR","FACILITY_MANAGER"}; worker=user["role"] in {"MAINTENANCE_STAFF","FACILITY_MANAGER"} and (i.get("assigneeId")==user["userId"] or user["role"]=="FACILITY_MANAGER")
    if not manager and not worker and not (user["role"]=="MAINTENANCE_STAFF" and body.get("status")=="ACKNOWLEDGED"): raise forbidden("Only the assignee or a manager can update this incident.")
    def action():
        cur=get("Incident",incident_id)
        if body.get("escalate"): cur["escalated"]=True
        if body.get("assigneeId"):
            if not manager: raise forbidden("Only a manager or coordinator can assign incidents.")
            target=get("User",body["assigneeId"],"Staff member")
            if target.get("organizationId")!=cur["organizationId"]: raise invalid("Choose a staff member from this organization.")
            cur["assigneeId"]=target["userId"]
        if "resolutionNotes" in body: cur["resolutionNotes"]=str(body["resolutionNotes"]).strip()
        status=body.get("status")
        if status and status!=cur["status"]:
            transition(INCIDENT,cur["status"],status,"Incident")
            if status=="ASSIGNED" and not cur.get("assigneeId"): raise invalid("Choose who is responsible before marking the incident assigned.")
            if status=="RESOLVED" and len(cur.get("resolutionNotes",""))<5: raise invalid("Resolution notes are required to resolve an incident.")
            if status in {"VERIFIED","CLOSED"} and not manager: raise forbidden("Verification and closure are done by a manager or coordinator.")
            if status=="VERIFIED" and cur.get("assigneeId")==user["userId"]: raise forbidden("The person who resolved the incident cannot verify it.")
            cur["status"]=status
            if status=="RESOLVED": cur["resolvedAt"]=stamp()
            if status=="IN_PROGRESS" and cur.get("resolvedAt"): cur["resolvedAt"]=None
        old=cur["version"]; cur.update(version=old+1,updatedAt=stamp()); aud=audit(user,f"incident.{cur['status'].lower()}","Incident",incident_id,cur["organizationId"],cur["facilityId"],f"{incident_id} at {f['name']} updated.",persist=False)
        store.put("Incident",cur,expected_version=old)
        try:
            store.put("AuditEvent",aud,create_only=True)
        except Exception:
            logger.exception("Incident %s was updated but its audit event could not be stored",incident_id)
        return cur
    if idem_key: return idempotent(user,idem_key,{"incidentId":incident_id,**body},action)
    return action()

@router.get("/handoffs")
def list_handoffs(user=Depends(actor)): return sorted(_facility_rows(user,"Handoff"),key=lambda x:x["createdAt"],reverse=True)

@router.post("/handoffs")
def create_handoff(body:dict=Body(...),user=Depends(actor)):
    require(user,"handoff.write"); f=get_facility(user,body.get("facilityId","")); condition=str(body.get("facilityCondition"," ")).strip()
    if len(condition)<10: raise invalid("Describe the current facility condition.")
    ts=stamp(); h={"handoffId":new_id("HND"),"organizationId":f["organizationId"],"facilityId":f["facilityId"],"shiftLabel":body["shiftLabel"],"createdBy":user["userId"],"createdAt":ts,"facilityCondition":condition,"unresolvedIncidentIds":body.get("unresolvedIncidentIds",[]),"pendingTransferIds":body.get("pendingTransferIds",[]),"capacityNotes":str(body.get("capacityNotes","" )).strip(),"outstandingTasks":[x.strip() for x in body.get("outstandingTasks",[]) if x.strip()],"instructions":str(body.get("instructions","" )).strip(),"status":"PENDING_REVIEW","reviewedBy":None,"acknowledgedAt":None,"version":1}
    for ident in h["unresolvedIncidentIds"]:
        if get("Incident",ident)["facilityId"]!=f["facilityId"]: raise invalid("Every incident must belong to the handoff facility.")
    for ident in h["pendingTransferIds"]:
        t=get("Transfer",ident)
        if f["facilityId"] not in {t["sourceFacilityId"],t["destinationFacilityId"]}: raise invalid("Every transfer must involve the handoff facility.")
    aud=audit(user,"handoff.created","Handoff",h["handoffId"],h["organizationId"],h["facilityId"],f"{h['shiftLabel']} handoff recorded at {f['name']}; awaiting review.",persist=False)
    store.put("Handoff",h,create_only=True)
    try:
        store.put("AuditEvent",aud,create_only=True)
    except Exception:
        logger.exception("Handoff %s was created but its audit event could not be stored",h["handoffId"])
    return h

@router.post("/handoffs/{handoff_id}/acknowledge")
def acknowledge_handoff(handoff_id:str,user=Depends(actor)):
    require(user,"handoff.write"); h=get("Handoff",handoff_id); get_facility(user,h["facilityId"])
    if h["status"]=="ACKNOWLEDGED": raise conflict("INVALID_STATE_TRANSITION","This handoff was already acknowledged.")
    # A network coordinator can review and acknowledge a handoff they created
    # when coordinating a small site or acting as the incoming supervisor.
    # Other roles must keep the independent incoming-staff acknowledgment.
    if h["createdBy"]==user["userId"] and user["role"]!="NETWORK_COORDINATOR": raise forbidden("Incoming staff must acknowledge a handoff — not the person who wrote it.")
    old=h.get("version",1); h.update(status="ACKNOWLEDGED",reviewedBy=user["userId"],acknowledgedAt=stamp(),version=old+1); aud=audit(user,"handoff.acknowledged","Handoff",handoff_id,h["organizationId"],h["facilityId"],f"{h['shiftLabel']} handoff acknowledged.",persist=False)
    store.put("Handoff",h,expected_version=old)
    try:
        store.put("AuditEvent",aud,create_only=True)
    except Exception:
        logger.exception("Handoff %s was acknowledged but its audit event could not be stored",handoff_id)
    return h

@router.get("/shifts")
def shifts(user=Depends(actor)): return _facility_rows(user,"Shift")

@router.get("/audit-events")
def audit_events(user=Depends(actor)):
    require(user,"audit.view"); rows=store.list("AuditEvent",None if user["role"]=="PLATFORM_ADMIN" else user.get("organizationId")); ids={f["facilityId"] for f in visible_facilities(user)}
    return sorted([x for x in rows if user["role"]=="PLATFORM_ADMIN" or not x.get("facilityId") or x.get("facilityId") in ids],key=lambda x:x["timestamp"],reverse=True)

