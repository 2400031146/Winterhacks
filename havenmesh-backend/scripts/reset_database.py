import boto3
from app.core.config import settings
from app.database.bootstrap import create_table

def reset():
    answer=input("This deletes the local HavenMesh DynamoDB table and all its records. Type RESET to continue: ")
    if answer!="RESET": print("Cancelled."); return
    s=settings(); kw={"region_name":s.aws_region,"aws_access_key_id":"local","aws_secret_access_key":"local"}
    if s.dynamodb_endpoint_url: kw["endpoint_url"]=s.dynamodb_endpoint_url
    db=boto3.client("dynamodb",**kw)
    try: db.delete_table(TableName=s.dynamodb_table_name); db.get_waiter("table_not_exists").wait(TableName=s.dynamodb_table_name)
    except db.exceptions.ResourceNotFoundException: pass
    create_table(); print("Local table reset. Run scripts/seed_demo_data.py to repopulate it.")
if __name__=="__main__": reset()

