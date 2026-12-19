from app.core.errors import conflict, invalid

def available(c): return c["total"] - c["occupied"] - c["reserved"] - c["outOfService"]

def transition(c: dict, event: str, count: int) -> dict:
    if type(count) is not int or count < 0 or (count == 0 and event != "ADJUST_TOTAL"):
        raise invalid("Count must be a whole number greater than zero.")
    n = dict(c); free = available(c)
    if event in {"ADMISSION","BEDS_OUT_OF_SERVICE","RESERVATION"} and count > free:
        raise conflict("INSUFFICIENT_CAPACITY", f"{event.replace('_',' ').title()} needs {count} places but only {free} are available.", {"available":free,"requested":count})
    if event == "ADMISSION": n["occupied"] += count
    elif event == "DEPARTURE":
        if count > c["occupied"]: raise invalid(f"Only {c['occupied']} places are occupied.")
        n["occupied"] -= count
    elif event == "BEDS_OUT_OF_SERVICE": n["outOfService"] += count
    elif event == "BEDS_RESTORED":
        if count > c["outOfService"]: raise invalid(f"Only {c['outOfService']} beds are out of service.")
        n["outOfService"] -= count
    elif event == "ADJUST_TOTAL":
        if count < c["occupied"]+c["reserved"]+c["outOfService"]: raise conflict("INSUFFICIENT_CAPACITY","Total beds cannot be lower than occupied, reserved and out-of-service beds combined.")
        n["total"] = count
    elif event == "RESERVATION": n["reserved"] += count
    elif event == "RESERVATION_CANCELLED":
        if count > c["reserved"]: raise invalid("Reservation exceeds reserved places.")
        n["reserved"] -= count
    elif event == "RESERVATION_CONVERTED":
        if count > c["reserved"]: raise invalid("Reservation exceeds reserved places.")
        n["reserved"] -= count; n["occupied"] += count
    else: raise invalid(f"Unsupported occupancy event: {event}")
    if available(n) < 0: raise conflict("INSUFFICIENT_CAPACITY","This change would make available capacity negative.")
    return n

