from fastapi import Request
from fastapi.responses import JSONResponse

class ApiProblem(Exception):
    def __init__(self, status: int, code: str, message: str, details: dict | None = None):
        self.status, self.code, self.message, self.details = status, code, message, details

def invalid(message: str, details: dict | None = None):
    return ApiProblem(422, "VALIDATION_ERROR", message, details)

def missing(what: str):
    return ApiProblem(404, "NOT_FOUND", f"{what} was not found.")

def conflict(code: str, message: str, details: dict | None = None):
    return ApiProblem(409, code, message, details)

def forbidden(message: str = "You do not have permission for this action."):
    return ApiProblem(403, "FORBIDDEN", message)

async def problem_handler(_: Request, exc: ApiProblem):
    error = {"code": exc.code, "message": exc.message}
    if exc.details is not None:
        error["details"] = exc.details
    return JSONResponse(status_code=exc.status, content={"error": error})

