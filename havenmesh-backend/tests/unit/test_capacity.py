import pytest
from app.domain.capacity import available,transition
from app.core.errors import ApiProblem

def test_admission_respects_capacity():
    c={"total":10,"occupied":8,"reserved":1,"outOfService":0}
    with pytest.raises(ApiProblem) as e: transition(c,"ADMISSION",2)
    assert e.value.code=="INSUFFICIENT_CAPACITY"

def test_reservation_conversion_preserves_total_use():
    c={"total":10,"occupied":5,"reserved":2,"outOfService":1}
    n=transition(c,"RESERVATION_CONVERTED",2)
    assert n=={"total":10,"occupied":7,"reserved":0,"outOfService":1}
    assert available(n)==2

def test_total_cannot_be_reduced_under_commitments():
    with pytest.raises(ApiProblem): transition({"total":10,"occupied":3,"reserved":2,"outOfService":1},"ADJUST_TOTAL",5)

