from datetime import datetime, timezone
from decimal import Decimal
import logging
import boto3
from boto3.dynamodb.conditions import Key, Attr
from botocore.exceptions import ClientError
from app.core.config import settings
from app.core.errors import conflict

def now() -> str: return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

IDENTIFIERS={"User":"userId","Organization":"organizationId","Facility":"facilityId","InventoryLot":"lotId","InventoryHistory":"historyId","Requirement":"requirementId","Transfer":"transferId","Incident":"incidentId","Handoff":"handoffId","OccupancyEvent":"eventId","Reservation":"reservationId","UtilityReport":"reportId","Allocation":"allocationId","AuditEvent":"eventId","Shift":"shiftId","Idempotency":"idempotencyId","AllocationPlan":"planId"}

class DynamoStore:
    def __init__(self):
        s=settings(); kw={"region_name":s.aws_region}
        if s.dynamodb_endpoint_url: kw.update(endpoint_url=s.dynamodb_endpoint_url,aws_access_key_id="local",aws_secret_access_key="local")
        self.resource=boto3.resource("dynamodb",**kw); self.table=self.resource.Table(s.dynamodb_table_name)
    @staticmethod
    def pk(kind, ident): return f"ENTITY#{kind}#{ident}"
    def get(self, kind, ident):
        r=self.table.get_item(Key={"PK":self.pk(kind,ident),"SK":"RECORD"},ConsistentRead=True).get("Item")
        return self.clean(r) if r else None
    @staticmethod
    def clean(item):
        def plain(v):
            if isinstance(v,dict): return {k:plain(x) for k,x in v.items()}
            if isinstance(v,list): return [plain(x) for x in v]
            if isinstance(v,Decimal): return int(v) if v==v.to_integral_value() else float(v)
            return v
        return plain({k:v for k,v in item.items() if k not in {"PK","SK","GSI1PK","GSI1SK","GSI2PK","GSI2SK","GSI3PK","GSI3SK"}})
    def put(self, kind, item, *, expected_version=None, create_only=False):
        def dynamo(v):
            if isinstance(v,float): return Decimal(str(v))
            if isinstance(v,dict): return {k:dynamo(x) for k,x in v.items()}
            if isinstance(v,list): return [dynamo(x) for x in v]
            return v
        data=dynamo(dict(item)); org=data.get("organizationId") or "_platform"; facility=data.get("facilityId")
        stamp=data.get("updatedAt") or data.get("createdAt") or now(); ident=data.get(IDENTIFIERS.get(kind,"id"))
        if not ident: raise ValueError(f"Missing primary identifier for {kind}")
        data.update({"PK":self.pk(kind,str(ident)),"SK":"RECORD","GSI1PK":f"ORG#{org}","GSI1SK":f"{kind}#{stamp}#{ident}","GSI2PK":f"TYPE#{kind}","GSI2SK":f"{stamp}#{ident}"})
        if facility: data["GSI3PK"]=f"FACILITY#{facility}"; data["GSI3SK"]=f"{kind}#{stamp}#{ident}"
        kwargs={"Item":data}
        if create_only: kwargs["ConditionExpression"]="attribute_not_exists(PK)"
        elif expected_version is not None: kwargs["ConditionExpression"]="#v = :v"; kwargs["ExpressionAttributeNames"]={"#v":"version"}; kwargs["ExpressionAttributeValues"]={":v":expected_version}
        try: self.table.put_item(**kwargs)
        except ClientError as e:
            if e.response.get("Error",{}).get("Code")=="ConditionalCheckFailedException": raise conflict("STALE_VERSION","This record changed. Reload and try again.")
            raise
        return self.clean(data)
    def list(self, kind, org_id=None, facility_ids=None):
        if facility_ids and kind!="Transfer":
            rows=[]
            for facility in facility_ids:
                resp=self.table.query(IndexName="GSI3",KeyConditionExpression=Key("GSI3PK").eq(f"FACILITY#{facility}") & Key("GSI3SK").begins_with(f"{kind}#"))
                rows.extend(self.clean(x) for x in resp.get("Items",[]))
                while resp.get("LastEvaluatedKey"):
                    resp=self.table.query(IndexName="GSI3",KeyConditionExpression=Key("GSI3PK").eq(f"FACILITY#{facility}") & Key("GSI3SK").begins_with(f"{kind}#"),ExclusiveStartKey=resp["LastEvaluatedKey"])
                    rows.extend(self.clean(x) for x in resp.get("Items",[]))
            return rows
        if org_id: resp=self.table.query(IndexName="GSI1",KeyConditionExpression=Key("GSI1PK").eq(f"ORG#{org_id}") & Key("GSI1SK").begins_with(f"{kind}#"))
        else: resp=self.table.query(IndexName="GSI2",KeyConditionExpression=Key("GSI2PK").eq(f"TYPE#{kind}"))
        rows=[self.clean(x) for x in resp.get("Items",[])]
        while resp.get("LastEvaluatedKey"):
            if org_id: resp=self.table.query(IndexName="GSI1",KeyConditionExpression=Key("GSI1PK").eq(f"ORG#{org_id}") & Key("GSI1SK").begins_with(f"{kind}#"),ExclusiveStartKey=resp["LastEvaluatedKey"])
            else: resp=self.table.query(IndexName="GSI2",KeyConditionExpression=Key("GSI2PK").eq(f"TYPE#{kind}"),ExclusiveStartKey=resp["LastEvaluatedKey"])
            rows.extend(self.clean(x) for x in resp.get("Items",[]))
        if facility_ids is not None: rows=[x for x in rows if x.get("facilityId") in facility_ids or (kind=="Transfer" and (x.get("sourceFacilityId") in facility_ids or x.get("destinationFacilityId") in facility_ids))]
        return rows
    def delete(self, kind, ident, version=None):
        kw={"Key":{"PK":self.pk(kind,ident),"SK":"RECORD"}}
        if version is not None: kw.update(ConditionExpression="version = :v",ExpressionAttributeValues={":v":version})
        self.table.delete_item(**kw)
    def transaction(self, actions): self.resource.meta.client.transact_write_items(TransactItems=actions)
    def transaction_puts(self, entries):
        """Atomically write (kind, item, expected_version, create_only) tuples."""
        from boto3.dynamodb.types import TypeSerializer
        from botocore.exceptions import ClientError
        serializer=TypeSerializer(); actions=[]; seen_keys=set()
        if len(entries)>100: raise ValueError("DynamoDB transactions support at most 100 records")
        for kind,item,expected,create_only in entries:
            def dynamo(v):
                if isinstance(v,float): return Decimal(str(v))
                if isinstance(v,dict): return {k:dynamo(x) for k,x in v.items()}
                if isinstance(v,list): return [dynamo(x) for x in v]
                return v
            data=dynamo(dict(item)); org=data.get("organizationId") or "_platform"; facility=data.get("facilityId"); ident=data.get(IDENTIFIERS.get(kind,"id")); stamp=data.get("updatedAt") or data.get("createdAt") or now()
            if not ident: raise ValueError(f"Missing primary identifier for {kind}")
            record_key=self.pk(kind,str(ident))
            if record_key in seen_keys:
                logging.getLogger("havenmesh.dynamodb").error("duplicate record in transaction: kind=%s identifier=%s",kind,ident)
                raise conflict("DUPLICATE_TRANSACTION_ITEM","This operation attempted to update the same record more than once. Reload and retry.")
            seen_keys.add(record_key)
            data.update({"PK":self.pk(kind,str(ident)),"SK":"RECORD","GSI1PK":f"ORG#{org}","GSI1SK":f"{kind}#{stamp}#{ident}","GSI2PK":f"TYPE#{kind}","GSI2SK":f"{stamp}#{ident}"})
            if facility: data["GSI3PK"]=f"FACILITY#{facility}"; data["GSI3SK"]=f"{kind}#{stamp}#{ident}"
            # Always encode the table's primary keys explicitly.  Keeping the
            # serialized key separate prevents a nested application value from
            # being interpreted as a DynamoDB map for PK or SK.
            serialized={k:serializer.serialize(v) for k,v in data.items() if k not in {"PK","SK"}}
            serialized["PK"]={"S":self.pk(kind,str(ident))}; serialized["SK"]={"S":"RECORD"}
            put={"TableName":self.table.name,"Item":serialized}
            if create_only: put["ConditionExpression"]="attribute_not_exists(PK)"
            elif expected is not None: put["ConditionExpression"]="#v = :v"; put["ExpressionAttributeNames"]={"#v":"version"}; put["ExpressionAttributeValues"]={":v":serializer.serialize(expected)}
            actions.append({"Put":put})
        try: self.resource.meta.client.transact_write_items(TransactItems=actions)
        except ClientError as e:
            if e.response.get("Error",{}).get("Code")=="TransactionCanceledException":
                reasons=e.response.get("CancellationReasons",[])
                codes={x.get("Code") for x in reasons}
                details=[{"code":r.get("Code"),"message":r.get("Message")} for r in reasons]
                records=[{"kind":kind,"identifier":str(item.get(IDENTIFIERS.get(kind,"id"))),"pkType":list(action.get("Put",{}).get("Item",{}).get("PK",{}).keys())} for (kind,item,_,_),action in zip(entries,actions)]
                logging.getLogger("havenmesh.dynamodb").error("transaction canceled; records=%s reasons=%s",records,details)
                failed=[(entry,reason) for entry,reason in zip(entries,reasons) if reason.get("Code")=="ConditionalCheckFailed"]
                if any(expected is not None for (_,_,expected,_),_ in failed):
                    raise conflict("STALE_VERSION","This record changed during the operation. Reload it and retry.")
                if failed:
                    raise conflict("RECORD_ALREADY_EXISTS","A record created by this operation already exists. Reload and retry.")
                if "TransactionConflict" in codes:
                    raise conflict("CONCURRENT_UPDATE","Another update is in progress. Reload and retry.")
            raise

store=DynamoStore()

