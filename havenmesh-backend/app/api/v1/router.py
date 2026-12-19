from fastapi import APIRouter
from app.api.v1.routes import identity, organizations, facilities, inventory, allocations, operations, analytics

router=APIRouter()
for module in (identity,organizations,facilities,inventory,allocations,operations,analytics): router.include_router(module.router)

