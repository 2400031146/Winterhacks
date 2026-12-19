import json, logging, sys, time, uuid
from starlette.middleware.base import BaseHTTPMiddleware

class JsonFormatter(logging.Formatter):
    def format(self, record):
        return json.dumps({"level": record.levelname, "logger": record.name, "message": record.getMessage(), "time": self.formatTime(record), **getattr(record, "fields", {})}, default=str)

def configure(level: str):
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(level.upper())

class RequestLogMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        start, request.state.correlation_id = time.perf_counter(), request.headers.get("x-correlation-id", str(uuid.uuid4()))
        response = await call_next(request)
        response.headers["X-Correlation-Id"] = request.state.correlation_id
        logging.getLogger("havenmesh.http").info("request", extra={"fields": {"method": request.method, "path": request.url.path, "status": response.status_code, "durationMs": round((time.perf_counter()-start)*1000, 2), "correlationId": request.state.correlation_id}})
        return response

