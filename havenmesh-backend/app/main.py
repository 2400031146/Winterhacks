import logging
from fastapi import FastAPI, Request, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.core.config import settings
from app.core.errors import ApiProblem, problem_handler
from app.core.logging import configure, RequestLogMiddleware
from app.api.v1.router import router
from app.database.dynamodb import store

s=settings(); configure(s.log_level)
app=FastAPI(title=s.app_name,version="1.0.0",docs_url="/docs",redoc_url="/redoc")
app.add_exception_handler(ApiProblem,problem_handler)
app.add_middleware(RequestLogMiddleware)
app.add_middleware(CORSMiddleware,allow_origins=s.allowed_origins,allow_credentials=True,allow_methods=["GET","POST","PATCH","OPTIONS"],allow_headers=["Authorization","Content-Type","Accept","Idempotency-Key","X-Correlation-Id"])
app.include_router(router,prefix=s.api_v1_prefix)

@app.exception_handler(RequestValidationError)
async def request_validation(_:Request,exc:RequestValidationError):
    return JSONResponse(status_code=422,content={"error":{"code":"VALIDATION_ERROR","message":"Request validation failed.","details":{"errors":[{"path":".".join(str(x) for x in e["loc"]),"message":e["msg"]} for e in exc.errors()]}}})

@app.exception_handler(HTTPException)
async def http_error(_:Request,exc:HTTPException):
    code={401:"UNAUTHENTICATED",403:"FORBIDDEN",404:"NOT_FOUND",409:"CONFLICT"}.get(exc.status_code,"HTTP_ERROR")
    message=exc.detail if isinstance(exc.detail,str) else "The request could not be completed."
    return JSONResponse(status_code=exc.status_code,content={"error":{"code":code,"message":message}})

@app.exception_handler(Exception)
async def unexpected_error(_:Request,exc:Exception):
    logging.getLogger("havenmesh.errors").error(
        "unhandled application error: %s: %s",
        type(exc).__name__,
        exc,
        exc_info=(type(exc),exc,exc.__traceback__),
    )
    return JSONResponse(status_code=500,content={"error":{"code":"INTERNAL_ERROR","message":"The server could not complete this request."}})

@app.get("/health/live",tags=["health"])
def live(): return {"status":"ok","service":"havenmesh-api"}

@app.get("/health/ready",tags=["health"])
def ready():
    try: store.table.table_status
    except Exception as e:
        logging.getLogger("havenmesh.health").exception("dynamodb unavailable")
        return JSONResponse(status_code=503,content={"status":"not_ready","dependency":"dynamodb"})
    return {"status":"ready","dependency":"dynamodb"}

