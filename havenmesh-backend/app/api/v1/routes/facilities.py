import math
from datetime import datetime,timezone,timedelta
from fastapi import APIRouter, Depends, Body, Header
import logging
from app.api.v1.deps import actor, require, stamp, new_id, audit, get, get_facility, visible_facilities, idempotent
from app.core.errors import invalid, conflict, forbidden
from app.database.dynamodb import store
from app.domain.capacity import available, transition
from app.domain.permissions import can_org

router=APIRouter()
logger=logging.getLogger(__name__)

def _capacity_save(f, cap, persist=True):
    old=f.get("version",1); f.update(capacity=cap,version=old+1,updatedAt=stamp(),lastReportedAt=stamp())
    f["operationalStatus"]="FULL" if f["operationalStatus"]=="OPERATIONAL" and available(cap)==0 else "OPERATIONAL" if f["operationalStatus"]=="FULL" and available(cap)>0 else f["operationalStatus"]
    if persist: store.put("Facility",f,expected_version=old)
    return f

def _event(user, f, kind, count, case_ref=None, persist=True):
    row={"eventId":new_id("OCC"),"facilityId":f["facilityId"],"organizationId":f["organizationId"],"type":kind,"count":count,"caseRef":case_ref,"actorId":user["userId"],"at":stamp(),"capacityAfter":f["capacity"]}
    if persist:
        store.put("OccupancyEvent",row,create_only=True)
        audit(user,"capacity.event_recorded","OccupancyEvent",row["eventId"],f["organizationId"],f["facilityId"],f"{kind.replace('_',' ').lower()} {count} places.")
    return row

@router.get("/facilities")
def list_facilities(user=Depends(actor)): return visible_facilities(user)

@router.get("/facilities/{facility_id}")
def get_facility_route(facility_id:str,user=Depends(actor)): return get_facility(user,facility_id)

@router.post("/facilities")
def create_facility(body:dict=Body(...),user=Depends(actor)):
    require(user,"facility.create"); org_id=body.get("organizationId")
    if not can_org(user,org_id): raise forbidden("You can only register facilities for your organization.")
    org=get("Organization",org_id)
    if org["status"]!="ACTIVE": raise invalid("The organization must be approved before facilities are added.")
    if len(str(body.get("name","")).strip())<3: raise invalid("Facility name is too short.")
    beds=body.get("totalBeds")
    if not isinstance(beds,int) or beds<1: raise invalid("Total beds must be a whole number of at least 1.")
    try:
        lat,lng=float(body["lat"]),float(body["lng"])
    except (KeyError,TypeError,ValueError):
        raise invalid("Enter valid latitude and longitude coordinates.")
    if not str(body.get("address"," ")).strip() or not str(body.get("city"," ")).strip(): raise invalid("Enter both an address and a city or area.")
    if body.get("facilityType") not in {"NIGHT_SHELTER","FAMILY_SHELTER","WINTER_TEMPORARY","COMMUNITY_HALL"}: raise invalid("Choose a valid facility type.")
    if abs(lat)>90 or abs(lng)>180: raise invalid("Coordinates are out of range.")
    if body.get("managerId"):
        manager=get("User",body["managerId"],"Manager")
        if manager.get("organizationId")!=org_id or manager.get("role") not in {"FACILITY_MANAGER","NETWORK_COORDINATOR"}: raise invalid("Manager must be an organization facility manager or coordinator.")
    ts=stamp(); f={"facilityId":new_id("FAC"),"organizationId":org_id,"name":body["name"].strip(),"facilityType":body["facilityType"],"address":body["address"].strip(),"city":body["city"].strip(),"lat":lat,"lng":lng,"capacity":{"total":beds,"occupied":0,"reserved":0,"outOfService":0},"accessibility":body.get("accessibility",[]),"amenities":body.get("amenities",[]),"schedule":body.get("schedule",""),"managerId":body.get("managerId"),"operationalStatus":"OPERATIONAL","acceptingPlacements":True,"lastReportedAt":ts,"version":1,"createdAt":ts,"updatedAt":ts}
    event=_event(user,f,"ADJUST_TOTAL",beds,persist=False)
    capacity_audit=audit(user,"capacity.event_recorded","OccupancyEvent",event["eventId"],org_id,f["facilityId"],f"adjust total {beds} places.",persist=False)
    created_audit=audit(user,"facility.created","Facility",f["facilityId"],org_id,f["facilityId"],f"{f['name']} registered with {beds} beds.",{"status":"OPERATIONAL"},persist=False)
    store.put("Facility",f,create_only=True)
    for kind,row,label in (("OccupancyEvent",event,"initial capacity event"),("AuditEvent",capacity_audit,"capacity audit event"),("AuditEvent",created_audit,"facility audit event")):
        try:
            store.put(kind,row,create_only=True)
        except Exception:
            logger.exception("Facility %s was created but its %s could not be stored",f["facilityId"],label)
    return f

@router.patch("/facilities/{facility_id}/status")
def facility_status(facility_id:str,body:dict=Body(...),user=Depends(actor)):
    require(user,"facility.update"); f=get_facility(user,facility_id)
    if f["version"]!=body.get("version"): raise conflict("STALE_VERSION","This facility changed after you opened it. Reload and try again.",{"current":f["version"]})
    status=body.get("status"); allowed={"OPERATIONAL","LIMITED","FULL","TEMPORARILY_CLOSED","UNDER_MAINTENANCE"}
    if status not in allowed: raise invalid("Invalid facility status.")
    if status=="FULL" and available(f["capacity"])>0: raise invalid("A facility with available places cannot be marked full.")
    if status=="OPERATIONAL" and available(f["capacity"])==0: raise invalid("No places are available; the facility stays full until capacity frees up.")
    old=f["version"]; f.update(operationalStatus=status,acceptingPlacements=bool(body.get("acceptingPlacements",f["acceptingPlacements"])),version=old+1,updatedAt=stamp())
    aud=audit(user,"facility.status_changed","Facility",facility_id,f["organizationId"],facility_id,f"{f['name']} is now {status.lower()}.",{"status":status},persist=False); store.put("Facility",f,expected_version=old)
    try: store.put("AuditEvent",aud,create_only=True)
    except Exception: logger.exception("Facility %s status changed but its audit event could not be stored",facility_id)
    return f

@router.get("/facilities/{facility_id}/occupancy-events")
def occupancy_events(facility_id:str,user=Depends(actor)):
    get_facility(user,facility_id); return sorted(store.list("OccupancyEvent",user.get("organizationId"),[facility_id]),key=lambda x:x["at"],reverse=True)

@router.post("/facilities/{facility_id}/occupancy-events")
def post_occupancy_event(facility_id:str,body:dict=Body(...),user=Depends(actor),idem_key:str|None=Header(default=None,alias="Idempotency-Key")):
    require(user,"capacity.update"); f=get_facility(user,facility_id); kind=body.get("type"); count=body.get("count")
    if str(kind).startswith("RESERVATION"): raise invalid("Use the reservation actions for reserved places.")
    def action():
        cur=get("Facility",facility_id); old=cur["version"]; next_cap=transition(cur["capacity"],kind,count); saved=_capacity_save(cur,next_cap,persist=False); ev=_event(user,saved,kind,count,body.get("caseRef"),persist=False)
        aud=audit(user,"capacity.event_recorded","OccupancyEvent",ev["eventId"],cur["organizationId"],facility_id,f"{kind.replace('_',' ').lower()} {count} places.",persist=False)
        store.transaction_puts([("Facility",saved,old,False),("OccupancyEvent",ev,None,True)])
        try: store.put("AuditEvent",aud,create_only=True)
        except Exception: logger.exception("Facility %s occupancy changed but its audit event could not be stored",facility_id)
        return saved
    return idempotent(user,idem_key,body,action)

@router.post("/facilities/{facility_id}/capacity/reservations")
def reserve_capacity(facility_id:str,body:dict=Body(...),user=Depends(actor),idem_key:str|None=Header(default=None,alias="Idempotency-Key")):
    require(user,"capacity.reserve"); f=get_facility(user,facility_id)
    if not isinstance(body.get("count"),int) or body["count"]<1: raise invalid("Count must be a whole number greater than zero.")
    case=body.get("caseRef","")
    if not __import__("re").fullmatch(r"[A-Z0-9-]{4,20}",case): raise invalid("Use an anonymous reference such as CASE-4K2P — never a name.")
    if f["operationalStatus"] not in {"OPERATIONAL","FULL"}: raise conflict("FACILITY_NOT_OPERATIONAL",f"{f['name']} is not operational and cannot take a reservation.")
    if body.get("expectedVersion") is not None and body["expectedVersion"]!=f["version"]: raise conflict("STALE_VERSION","Capacity changed since the recommendation was made.")
    def action():
        if any(x.get("kind")=="CAPACITY" and x.get("caseRef")==case and x.get("status")=="ACTIVE" for x in store.list("Reservation",f["organizationId"])): raise conflict("RESERVATION_ALREADY_EXISTS",f"An active reservation already exists for {case}.")
        cur=get("Facility",facility_id); old=cur["version"]; cap=transition(cur["capacity"],"RESERVATION",body["count"]); saved=_capacity_save(cur,cap,persist=False); ts=stamp()
        r={"reservationId":new_id("RSV"),"kind":"CAPACITY","organizationId":f["organizationId"],"facilityId":facility_id,"sourceLotId":None,"requirementId":None,"caseRef":case,"quantity":body["count"],"status":"ACTIVE","expiresAt":body.get("expiresAt") or (datetime.now(timezone.utc)+timedelta(hours=12)).isoformat().replace("+00:00","Z"),"createdBy":user["userId"],"createdAt":ts,"version":1}
        ev=_event(user,saved,"RESERVATION",r["quantity"],case,persist=False); event_audit=audit(user,"capacity.event_recorded","OccupancyEvent",ev["eventId"],f["organizationId"],facility_id,f"reservation {r['quantity']} places.",persist=False); res_audit=audit(user,"capacity.reserved","Reservation",r["reservationId"],f["organizationId"],facility_id,f"{r['quantity']} places reserved.",persist=False)
        store.transaction_puts([("Facility",saved,old,False),("Reservation",r,None,True),("OccupancyEvent",ev,None,True)])
        for aud,label in ((event_audit,"capacity event"),(res_audit,"reservation")):
            try: store.put("AuditEvent",aud,create_only=True)
            except Exception: logger.exception("Reservation %s was saved but its %s audit event could not be stored",r["reservationId"],label)
        return r
    return idempotent(user,idem_key,body,action)

@router.get("/reservations")
def reservations(user=Depends(actor)):
    ids={f["facilityId"] for f in visible_facilities(user)}; rows=store.list("Reservation",user.get("organizationId"))
    return [x for x in rows if x.get("facilityId") in ids]

@router.post("/reservations/{reservation_id}/{action}")
def resolve_reservation(reservation_id:str,action:str,user=Depends(actor)):
    require(user,"capacity.reserve"); r=get("Reservation",reservation_id)
    if r.get("kind")!="CAPACITY": raise invalid("This is not a capacity reservation.")
    f=get_facility(user,r["facilityId"])
    if r["status"]!="ACTIVE": raise conflict("INVALID_STATE_TRANSITION",f"Reservation is already {r['status'].lower()}.")
    if action not in {"cancel","convert"}: raise invalid("Use cancel or convert.")
    typ="RESERVATION_CANCELLED" if action=="cancel" else "RESERVATION_CONVERTED"; old=f["version"]; saved=_capacity_save(f,transition(f["capacity"],typ,r["quantity"]),persist=False)
    r_old=r.get("version",1); r["status"]="CANCELLED" if action=="cancel" else "CONSUMED"; r["version"]=r_old+1; ev=_event(user,saved,typ,r["quantity"],r.get("caseRef"),persist=False); aud=audit(user,"capacity.event_recorded","OccupancyEvent",ev["eventId"],f["organizationId"],f["facilityId"],f"{typ.lower()} {r['quantity']} places.",persist=False); store.transaction_puts([("Facility",saved,old,False),("Reservation",r,r_old,False),("OccupancyEvent",ev,None,True)])
    try: store.put("AuditEvent",aud,create_only=True)
    except Exception: logger.exception("Reservation %s was resolved but its audit event could not be stored",reservation_id)
    return r

@router.post("/placements/recommendations")
def placement_recommendation(body:dict=Body(...),user=Depends(actor)):
    require(user,"capacity.reserve"); group=body.get("groupSize")
    if not isinstance(group,int) or group<1: raise invalid("Group size must be at least 1.")
    fs=visible_facilities(user); origin=next((x for x in fs if x["facilityId"]==body.get("originFacilityId")),None); options=[]; rejected=[]
    for f in fs:
        if origin and f["facilityId"]==origin["facilityId"]: continue
        free=available(f["capacity"]); reason=None; code=None
        if f["operationalStatus"]!="OPERATIONAL": code,reason="FACILITY_NOT_OPERATIONAL",f"Status is {f['operationalStatus'].lower()}."
        elif not f["acceptingPlacements"]: code,reason="NOT_ACCEPTING","Facility is not accepting placements."
        elif free<group: code,reason="INSUFFICIENT_CAPACITY",f"{free} places available, {group} needed."
        elif body.get("facilityType") and f["facilityType"]!=body["facilityType"]: code,reason="TYPE_NOT_APPROPRIATE","Facility type does not match the request."
        elif any(x not in f["accessibility"] for x in body.get("accessibilityNeeds",[])): code,reason="ACCESSIBILITY_NOT_SUPPORTED","Facility lacks requested accessibility features."
        if code: rejected.append({"facilityId":f["facilityId"],"facilityName":f["name"],"code":code,"reason":reason}); continue
        km=None if not origin else round(6371*2*math.asin(math.sqrt(math.sin(math.radians(f["lat"]-origin["lat"])/2)**2+math.cos(math.radians(origin["lat"]))*math.cos(math.radians(f["lat"]))*math.sin(math.radians(f["lng"]-origin["lng"])/2)**2)),1)
        load=(f["capacity"]["occupied"]+f["capacity"]["reserved"]+group)/max(1,f["capacity"]["total"]-f["capacity"]["outOfService"]); dist=.5 if km is None else max(0,1-km/40); balance=max(0,1-load); services=min(1,len(f["amenities"])/6); score=round(.4*dist+.35*balance+.25*services,3)
        stale=(datetime_now()-datetime_parse(f["lastReportedAt"])).total_seconds()>86400
        options.append({"facilityId":f["facilityId"],"facilityName":f["name"],"available":free,"distanceKm":km,"score":score,"factors":{"distance":dist,"balance":balance,"services":services},"reasons":["Operational and accepting placements.",f"{free} places available for a group of {group}."]+( [f"{km:.1f} km from {origin['name']}."] if km is not None else []),"cautions":["Capacity report is stale; confirm before sending anyone."] if stale else [],"facilityVersion":f["version"]})
    options.sort(key=lambda x:(-x["score"],x["facilityId"])); return {"request":body,"options":options,"rejected":rejected,"note":"Recommendation only. Authorized staff must confirm placement with the receiving facility."}

def datetime_now():
    from datetime import datetime,timezone
    return datetime.now(timezone.utc)
def datetime_parse(value):
    from datetime import datetime
    return datetime.fromisoformat(value.replace("Z","+00:00"))

