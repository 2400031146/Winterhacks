from app.core.config import settings
from app.database.dynamodb import store
from app.database.bootstrap import create_table

def verify():
    s=settings(); s.validate_security(); create_table(); store.table.load()
    print(f"Configuration valid. Table {s.dynamodb_table_name} is reachable at {s.dynamodb_endpoint_url or 'AWS'}.")
if __name__=="__main__": verify()

