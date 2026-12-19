from datetime import datetime,timezone
import uuid

def inventory_event(lot:dict,actor_id:str,action:str,*,available_before:int,available_after:int,reserved_before:int|None=None,reserved_after:int|None=None,allocated_before:int|None=None,allocated_after:int|None=None,quantity:int|None=None,related_id:str|None=None,reason:str=""):
    return {"historyId":f"INVH-{uuid.uuid4().hex[:10].upper()}","organizationId":lot["organizationId"],"facilityId":lot["facilityId"],"lotId":lot["lotId"],"resourceId":lot["resourceId"],"resourceName":lot["resourceName"],"actorId":actor_id,"action":action,"quantity":quantity,"availableBefore":available_before,"availableAfter":available_after,"reservedBefore":reserved_before,"reservedAfter":reserved_after,"allocatedBefore":allocated_before,"allocatedAfter":allocated_after,"relatedId":related_id,"reason":reason,"timestamp":datetime.now(timezone.utc).isoformat().replace("+00:00","Z")}

