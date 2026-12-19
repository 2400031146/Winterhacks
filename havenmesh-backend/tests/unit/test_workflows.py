import pytest
from app.domain.workflows import TRANSFER,INCIDENT,transition
from app.domain.permissions import can_facility
from app.core.errors import ApiProblem

def test_transfer_rejects_skipping_approval():
    with pytest.raises(ApiProblem): transition(TRANSFER,"SUBMITTED","IN_TRANSIT","Transfer")

def test_transfer_terminal_state_cannot_reopen():
    with pytest.raises(ApiProblem): transition(TRANSFER,"RECEIVED","RESERVED","Transfer")

def test_incident_resolution_requires_valid_path():
    with pytest.raises(ApiProblem): transition(INCIDENT,"OPEN","RESOLVED","Incident")

def test_facility_visibility_is_tenant_and_assignment_scoped():
    user={"role":"FACILITY_MANAGER","organizationId":"ORG-A","facilityIds":["FAC-1"]}
    assert can_facility(user,{"facilityId":"FAC-1","organizationId":"ORG-A"})
    assert not can_facility(user,{"facilityId":"FAC-2","organizationId":"ORG-A"})
    assert not can_facility(user,{"facilityId":"FAC-1","organizationId":"ORG-B"})

