from app.core.errors import conflict

TRANSFER = {"DRAFT":{"SUBMITTED","CANCELLED"},"SUBMITTED":{"APPROVED","CANCELLED"},"APPROVED":{"RESERVED","CANCELLED"},"RESERVED":{"PICKED_UP","CANCELLED"},"PICKED_UP":{"IN_TRANSIT","FAILED"},"IN_TRANSIT":{"RECEIVED","PARTIALLY_RECEIVED","FAILED"},"RECEIVED":set(),"PARTIALLY_RECEIVED":set(),"FAILED":set(),"CANCELLED":set()}
INCIDENT = {"OPEN":{"ACKNOWLEDGED"},"ACKNOWLEDGED":{"ASSIGNED"},"ASSIGNED":{"IN_PROGRESS"},"IN_PROGRESS":{"RESOLVED"},"RESOLVED":{"VERIFIED","IN_PROGRESS"},"VERIFIED":{"CLOSED"},"CLOSED":set()}

def transition(flow, old, new, entity):
    if new not in flow.get(old, set()): raise conflict("INVALID_STATE_TRANSITION", f"{entity} cannot move from {old} to {new}.", {"from":old,"to":new})

