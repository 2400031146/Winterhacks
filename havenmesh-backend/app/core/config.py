from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    app_env: str = "development"
    app_name: str = "HavenMesh API"
    api_v1_prefix: str = "/api/v1"
    dynamodb_endpoint_url: str | None = "http://localhost:8000"
    aws_region: str = "ap-south-1"
    dynamodb_table_name: str = "havenmesh-local"
    cognito_user_pool_id: str = ""
    cognito_client_id: str = ""
    cognito_region: str = "ap-south-1"
    dev_auth_enabled: bool = True
    dev_auth_secret: str = "replace-this-local-only-secret"
    log_level: str = "INFO"
    cors_origins: str = "http://localhost:5173,http://localhost:3000"

    def validate_security(self) -> None:
        if self.app_env.lower() in {"prod", "production"} and self.dev_auth_enabled:
            raise RuntimeError("DEV_AUTH_ENABLED must be false in production")
        if self.dev_auth_enabled and len(self.dev_auth_secret) < 24:
            raise RuntimeError("DEV_AUTH_SECRET must contain at least 24 characters")

    @property
    def allowed_origins(self) -> list[str]:
        return [x.strip() for x in self.cors_origins.split(",") if x.strip()]

@lru_cache
def settings() -> Settings:
    s = Settings()
    s.validate_security()
    return s

