from datetime import datetime,timezone,timedelta
from fastapi import APIRouter, Depends, Query
from app.api.v1.deps import actor, require, visible_facilities, stamp
from app.database.dynamodb import store
from app.domain.capacity import available
from app.domain.catalogue import get_resource, CATS
from app.api.v1.routes.operations import utility_states

router=APIRouter()
OPEN_REQ={"OPEN","PARTIALLY_FULFILLED"}; CLOSED_TRANSFER={"RECEIVED","PARTIALLY_RECEIVED","FAILED","CANCELLED"}; CLOSED_INCIDENT={"RESOLVED","VERIFIED","CLOSED"}

def _data(user):
    fs=visible_facilities(user); ids={x["facilityId"] for x in fs}; org=user.get("organizationId")
    rows=lambda kind:[x for x in store.list(kind,org) if x.get("facilityId") in ids]
    ts=[x for x in store.list("Transfer",org) if x.get("sourceFacilityId") in ids or x.get("destinationFacilityId") in ids]
    return fs,rows("InventoryLot"),rows("Requirement"),ts,rows("Incident"),rows("Handoff"),utility_states(user),rows("OccupancyEvent"),rows("AuditEvent")

@router.get("/dashboard/network")
def dashboard(user=Depends(actor)):
    require(user,"analytics.view"); fs,lots,reqs,transfers,incidents,handoffs,utilities,events,audit=_data(user); now=datetime.now(timezone.utc); actions=[]
    def name(fid): return next((x["name"] for x in fs if x["facilityId"]==fid),fid)
    for f in fs:
        free=available(f["capacity"]); usable=f["capacity"]["total"]-f["capacity"]["outOfService"]
        if usable and free/usable<=.1: actions.append({"id":f"cap-{f['facilityId']}","kind":"CAPACITY","severity":"critical" if free==0 else "warning","title":f"{f['name']} is full" if free==0 else f"{f['name']} is approaching capacity","detail":f"{free} of {usable} usable places available.","to":"/facilities/$facilityId","facilityId":f["facilityId"]})
        age=(now-datetime.fromisoformat(f["lastReportedAt"].replace("Z","+00:00"))).total_seconds()/3600
        org=store.get("Organization",f["organizationId"]); limit=org.get("configuration",{}).get("staleReportHours",24)
        if age>limit: actions.append({"id":f"stale-{f['facilityId']}","kind":"STALE_REPORT","severity":"warning","title":f"Occupancy report is stale at {f['name']}","detail":f"Last reported {round(age)} hours ago; the limit is {limit} hours.","to":"/facilities/$facilityId","facilityId":f["facilityId"]})
    for r in reqs:
        if r["status"] in OPEN_REQ and r["priority"]=="CRITICAL": actions.append({"id":f"req-{r['requirementId']}","kind":"SHORTAGE","severity":"critical","title":f"Critical shortage: {r['resourceName']} at {name(r['facilityId'])}","detail":f"{r['remainingQuantity']} {r['unit']} still needed by {r['neededBy'][:10]}.","to":"/allocations","facilityId":r["facilityId"]})
    for u in utilities:
        if u["status"]=="UNAVAILABLE": actions.append({"id":f"utl-{u['facilityId']}-{u['utilityType']}","kind":"UTILITY","severity":"critical","title":f"{u['utilityType'].replace('_',' ').title()} unavailable at {name(u['facilityId'])}","detail":u["notes"] or "Reported unavailable.","to":"/utilities","facilityId":u["facilityId"]})
    for i in incidents:
        if i["status"] not in CLOSED_INCIDENT and datetime.fromisoformat(i["dueAt"].replace("Z","+00:00"))<now: actions.append({"id":f"inc-{i['incidentId']}","kind":"MAINTENANCE","severity":"critical" if i["severity"]=="CRITICAL" else "warning","title":f"Overdue: {i['incidentId']} at {name(i['facilityId'])}","detail":i["description"],"to":"/incidents","facilityId":i["facilityId"]})
    for t in transfers:
        if t["status"] not in CLOSED_TRANSFER and datetime.fromisoformat(t["collectionDeadline"].replace("Z","+00:00"))<now: actions.append({"id":f"trf-{t['transferId']}","kind":"TRANSFER","severity":"warning","title":f"Transfer {t['transferId']} not yet received","detail":f"{name(t['sourceFacilityId'])} → {name(t['destinationFacilityId'])}, status {t['status'].lower()}.","to":"/transfers","facilityId":t["destinationFacilityId"]})
    actions.sort(key=lambda x:(x["severity"]!="critical",x["id"]))
    return {"metrics":{"totalShelters":len(fs),"operationalShelters":sum(f["operationalStatus"] in {"OPERATIONAL","FULL"} for f in fs),"totalBeds":sum(f["capacity"]["total"] for f in fs),"occupied":sum(f["capacity"]["occupied"] for f in fs),"available":sum(available(f["capacity"]) for f in fs),"reserved":sum(f["capacity"]["reserved"] for f in fs),"openShortages":sum(r["status"] in OPEN_REQ for r in reqs),"criticalIncidents":sum(i["status"] not in CLOSED_INCIDENT and i["severity"]=="CRITICAL" for i in incidents),"pendingTransfers":sum(t["status"] not in CLOSED_TRANSFER for t in transfers)},"priorityActions":actions,"generatedAt":stamp()}

@router.get("/analytics/overview")
def analytics(days:int=Query(30,ge=1,le=365),organizationId:str|None=None,facilityId:str|None=None,category:str|None=None,user=Depends(actor)):
    require(user,"analytics.view")
    if organizationId and user["role"]!="PLATFORM_ADMIN" and organizationId!=user.get("organizationId"): from app.core.errors import forbidden; raise forbidden()
    fs,lots,reqs,transfers,incidents,handoffs,utilities,events,audits=_data(user)
    if organizationId:
        fs=[x for x in fs if x["organizationId"]==organizationId]; ids={x["facilityId"] for x in fs}
        lots=[x for x in lots if x["facilityId"] in ids]; reqs=[x for x in reqs if x["facilityId"] in ids]
        incidents=[x for x in incidents if x["facilityId"] in ids]; handoffs=[x for x in handoffs if x["facilityId"] in ids]
        utilities=[x for x in utilities if x["facilityId"] in ids]; events=[x for x in events if x["facilityId"] in ids]
        audits=[x for x in audits if x.get("organizationId")==organizationId]
        transfers=[x for x in transfers if x["sourceFacilityId"] in ids or x["destinationFacilityId"] in ids]
    if facilityId: fs=[x for x in fs if x["facilityId"]==facilityId]
    allowed={x["facilityId"] for x in fs}
    reqs=[x for x in reqs if x["facilityId"] in allowed and (not category or x["category"]==category)]
    incidents=[x for x in incidents if x["facilityId"] in allowed]
    handoffs=[x for x in handoffs if x["facilityId"] in allowed]; utilities=[x for x in utilities if x["facilityId"] in allowed]
    cutoff=datetime.now(timezone.utc)-timedelta(days=days)
    transfers=[x for x in transfers if (not facilityId or facilityId in {x["sourceFacilityId"],x["destinationFacilityId"]}) and datetime.fromisoformat(x["createdAt"].replace("Z","+00:00"))>=cutoff]
    incidents_recent=[x for x in incidents if datetime.fromisoformat(x["createdAt"].replace("Z","+00:00"))>=cutoff]
    categories={}
    for r in reqs:
        if r["status"] in OPEN_REQ:
            v=categories.setdefault(r["category"],{"remaining":0,"requirements":0}); v["remaining"]+=r["remainingQuantity"]; v["requirements"]+=1
    shorts=[{"category":CATS.get(k,(k,k))[1],**v} for k,v in categories.items()]
    def counts(rows,key):
        c={}
        for x in rows: c[key(x)]=c.get(key(x),0)+1
        return [{"status":k,"count":v} for k,v in c.items()]
    days_rows=[]
    for n in reversed(range(days)):
        date=(datetime.now(timezone.utc)-timedelta(days=n)).date().isoformat(); end=datetime.fromisoformat(date+"T23:59:59+00:00"); occupied=free=0
        for f in fs:
            prev=[e for e in events if e["facilityId"]==f["facilityId"] and datetime.fromisoformat(e["at"].replace("Z","+00:00"))<=end]
            cap=max(prev,key=lambda e:e["at"])["capacityAfter"] if prev else f["capacity"]; occupied+=cap["occupied"]; free+=available(cap)
        days_rows.append({"day":date,"occupied":occupied,"available":free})
    res={}
    for i in incidents_recent:
        if i.get("resolvedAt"):
            h=(datetime.fromisoformat(i["resolvedAt"].replace("Z","+00:00"))-datetime.fromisoformat(i["createdAt"].replace("Z","+00:00"))).total_seconds()/3600
            x=res.setdefault(i["category"],[]); x.append(h)
    resolution=[{"category":k.replace("_"," ").lower(),"hours":round(sum(v)/len(v),1),"incidents":len(v)} for k,v in res.items()]
    status_trend=[]
    for row in days_rows:
        status={x:0 for x in ["OPERATIONAL","LIMITED","FULL","TEMPORARILY_CLOSED","UNDER_MAINTENANCE"]}
        for f in fs:
            prev=[a for a in audits if a["entityId"]==f["facilityId"] and a["action"] in {"facility.created","facility.status_changed"} and a.get("data",{}).get("status") and a["timestamp"][:10]<=row["day"]]
            state=sorted(prev,key=lambda a:a["timestamp"])[-1]["data"]["status"] if prev else f["operationalStatus"]
            if state in status: status[state]+=1
        status_trend.append({"day":row["day"],**status})
    return {"capacityOverTime":days_rows,"shortagesByCategory":shorts,"fulfillment":counts(reqs,lambda r:r["status"]),"transferCompletion":counts(transfers,lambda t:t["status"]),"incidentResolution":resolution,"statusTrend":status_trend,"utilityAvailability":counts(utilities,lambda u:"STALE" if u["stale"] and u["status"]!="UNKNOWN" else u["status"]),"handoffs":{"acknowledged":sum(h["status"]=="ACKNOWLEDGED" for h in handoffs),"pending":sum(h["status"]=="PENDING_REVIEW" for h in handoffs)},"totals":{"operational":sum(f["operationalStatus"] in {"OPERATIONAL","FULL"} for f in fs),"facilities":len(fs),"unmetQuantity":sum(r["remainingQuantity"] for r in reqs if r["status"] in OPEN_REQ),"receivedTransfers":sum(t["status"] in {"RECEIVED","PARTIALLY_RECEIVED"} for t in transfers),"resolvedIncidents":sum(bool(i.get("resolvedAt")) for i in incidents_recent)},"basis":"Computed from recorded occupancy events, requirements, transfers, incidents, utility reports and handoffs."}

@router.get("/analytics/winter-readiness")
def winter_readiness(user=Depends(actor)):
    require(user,"analytics.view"); fs,lots,reqs,transfers,incidents,handoffs,utilities,events,audits=_data(user); out=[]; nowdt=datetime.now(timezone.utc)
    for f in fs:
        org=store.get("Organization",f["organizationId"]); thresholds=org.get("configuration",{}).get("winterThresholds",{}); mine=[l for l in lots if l["facilityId"]==f["facilityId"] and (not l.get("expiryAt") or datetime.fromisoformat(l["expiryAt"].replace("Z","+00:00"))>nowdt)]; lines=[]
        for rid,threshold in thresholds.items():
            r=get_resource(rid); qty=sum(l["availableQuantity"] for l in mine if l["resourceId"]==rid); lines.append({"resourceId":rid,"resourceName":r["name"] if r else rid,"unit":r["unit"] if r else "units","category":r["category"] if r else "other","onHand":qty,"threshold":threshold,"met":qty>=threshold})
        util=[u for u in utilities if u["facilityId"]==f["facilityId"]]; down=[u["utilityType"].replace("_"," ").lower() for u in util if u["status"] in {"LIMITED","UNAVAILABLE"}]; stale=[u["utilityType"].replace("_"," ").lower() for u in util if u["status"]=="UNKNOWN" or u["stale"]]; open_i=[i for i in incidents if i["facilityId"]==f["facilityId"] and i["status"] not in CLOSED_INCIDENT]; open_r=[r for r in reqs if r["facilityId"]==f["facilityId"] and r["status"] in OPEN_REQ]; below=[x for x in lines if not x["met"]]
        parts=[]
        if not lines: parts.append(f"{f['name']} has no winter thresholds configured yet.")
        elif not below: parts.append(f"{f['name']} meets every configured winter threshold.")
        else: parts.append(f"{f['name']} is below its configured threshold for "+", ".join(f"{x['resourceName'].lower()} ({x['onHand']} of {x['threshold']} {x['unit']})" for x in below)+".")
        if down: parts.append("Reported as limited or unavailable: "+", ".join(down)+".")
        if stale: parts.append(f"Not verified within {org.get('configuration',{}).get('staleReportHours',24)} hours: "+", ".join(stale)+".")
        if open_i: parts.append(f"{len(open_i)} open incident(s).")
        if open_r: parts.append(f"{len(open_r)} unfulfilled requirement(s).")
        out.append({"facilityId":f["facilityId"],"facilityName":f["name"],"lines":lines,"utilitiesNotVerified":stale,"utilitiesDown":down,"openIncidents":len(open_i),"unfulfilledRequirements":len(open_r),"gaps":len(below)+len(down)+len(stale)+len(open_i),"explanation":" ".join(parts)})
    return out

