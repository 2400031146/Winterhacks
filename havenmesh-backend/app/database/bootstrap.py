import boto3
from botocore.exceptions import ClientError
from app.core.config import settings

def create_table():
    s=settings(); kw={"region_name":s.aws_region}
    if s.dynamodb_endpoint_url: kw.update(aws_access_key_id="local",aws_secret_access_key="local")
    if s.dynamodb_endpoint_url: kw["endpoint_url"]=s.dynamodb_endpoint_url
    db=boto3.client("dynamodb",**kw)
    try: db.describe_table(TableName=s.dynamodb_table_name); return
    except ClientError as e:
        if e.response.get("Error",{}).get("Code")!="ResourceNotFoundException": raise
    db.create_table(TableName=s.dynamodb_table_name,KeySchema=[{"AttributeName":"PK","KeyType":"HASH"},{"AttributeName":"SK","KeyType":"RANGE"}],AttributeDefinitions=[{"AttributeName":"PK","AttributeType":"S"},{"AttributeName":"SK","AttributeType":"S"},{"AttributeName":"GSI1PK","AttributeType":"S"},{"AttributeName":"GSI1SK","AttributeType":"S"},{"AttributeName":"GSI2PK","AttributeType":"S"},{"AttributeName":"GSI2SK","AttributeType":"S"},{"AttributeName":"GSI3PK","AttributeType":"S"},{"AttributeName":"GSI3SK","AttributeType":"S"}],GlobalSecondaryIndexes=[{"IndexName":"GSI1","KeySchema":[{"AttributeName":"GSI1PK","KeyType":"HASH"},{"AttributeName":"GSI1SK","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},{"IndexName":"GSI2","KeySchema":[{"AttributeName":"GSI2PK","KeyType":"HASH"},{"AttributeName":"GSI2SK","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},{"IndexName":"GSI3","KeySchema":[{"AttributeName":"GSI3PK","KeyType":"HASH"},{"AttributeName":"GSI3SK","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}],BillingMode="PAY_PER_REQUEST")
    db.get_waiter("table_exists").wait(TableName=s.dynamodb_table_name)
if __name__=="__main__": create_table()

