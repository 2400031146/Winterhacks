from app.core.errors import forbidden

ROLE_ACTIONS = {
 "org.manage":{"PLATFORM_ADMIN"}, "facility.create":{"PLATFORM_ADMIN","NETWORK_COORDINATOR"},
 "facility.update":{"NETWORK_COORDINATOR","FACILITY_MANAGER"}, "capacity.update":{"NETWORK_COORDINATOR","FACILITY_MANAGER"},
 "capacity.reserve":{"NETWORK_COORDINATOR","FACILITY_MANAGER"}, "inventory.write":{"NETWORK_COORDINATOR","FACILITY_MANAGER","INVENTORY_COORDINATOR"},
 "inventory.correct":{"NETWORK_COORDINATOR","INVENTORY_COORDINATOR"}, "requirement.write":{"NETWORK_COORDINATOR","FACILITY_MANAGER"},
 "allocation.plan":{"NETWORK_COORDINATOR"}, "allocation.commit":{"NETWORK_COORDINATOR"}, "transfer.create":{"NETWORK_COORDINATOR","FACILITY_MANAGER","INVENTORY_COORDINATOR"},
 "transfer.approve":{"NETWORK_COORDINATOR"}, "transfer.dispatch":{"NETWORK_COORDINATOR","FACILITY_MANAGER","INVENTORY_COORDINATOR"},
 "transfer.carry":{"FIELD_VOLUNTEER","INVENTORY_COORDINATOR"}, "transfer.receive":{"NETWORK_COORDINATOR","FACILITY_MANAGER","INVENTORY_COORDINATOR"},
 "utility.report":{"NETWORK_COORDINATOR","FACILITY_MANAGER","MAINTENANCE_STAFF"}, "incident.create":{"NETWORK_COORDINATOR","FACILITY_MANAGER","INVENTORY_COORDINATOR","MAINTENANCE_STAFF","FIELD_VOLUNTEER"},
 "incident.manage":{"NETWORK_COORDINATOR","FACILITY_MANAGER"}, "incident.work":{"MAINTENANCE_STAFF","FACILITY_MANAGER"}, "handoff.write":{"NETWORK_COORDINATOR","FACILITY_MANAGER","INVENTORY_COORDINATOR","MAINTENANCE_STAFF"},
 "analytics.view":{"PLATFORM_ADMIN","NETWORK_COORDINATOR","FACILITY_MANAGER"}, "thresholds.update":{"NETWORK_COORDINATOR"}, "staff.view":{"PLATFORM_ADMIN","NETWORK_COORDINATOR","FACILITY_MANAGER"},
 "staff.manage":{"PLATFORM_ADMIN","NETWORK_COORDINATOR"}, "audit.view":{"PLATFORM_ADMIN","NETWORK_COORDINATOR"}}

def require(user: dict, action: str):
    if user.get("role") not in ROLE_ACTIONS.get(action, set()):
        raise forbidden()

def can_org(user: dict, org_id: str) -> bool:
    return user.get("role") == "PLATFORM_ADMIN" or user.get("organizationId") == org_id

def can_facility(user: dict, facility: dict) -> bool:
    return user.get("role") == "PLATFORM_ADMIN" or (user.get("organizationId") == facility.get("organizationId") and (user.get("role") == "NETWORK_COORDINATOR" or facility.get("facilityId") in user.get("facilityIds", [])))

