# HavenMesh backend

FastAPI backend for the existing Pixel-Perfect Vision / HavenMesh frontend. The API keeps the `HavenApi` paths, data names, enum values, and workflow statuses from `src/services/api/contract.ts` and `src/domain/types.ts`.

## Local setup

Requires Docker Desktop and Python 3.12+. From this directory:

```powershell
Copy-Item .env.example .env
docker compose up --build -d dynamodb
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m app.database.bootstrap
python -m scripts.seed_demo_data
uvicorn app.main:app --reload --port 8001
```

Or run both services in Docker:

```powershell
Copy-Item .env.example .env
docker compose up --build
docker compose exec api python -m scripts.seed_demo_data
```

API docs: `http://localhost:8001/docs`. Health: `/health/live` and `/health/ready`.

## Local authentication

The seeded users are synthetic demo identities. In development, request a signed one-hour token for a seeded user; the role and organization always come from the database record, never from the request:

```powershell
$session = Invoke-RestMethod -Method Post -Uri http://localhost:8001/api/v1/dev/sessions -ContentType 'application/json' -Body '{"userId":"USR-COORD"}'
$token = $session.accessToken
Invoke-RestMethod -Uri http://localhost:8001/api/v1/me -Headers @{ Authorization = "Bearer $token" }
```

Change the development secret in `.env`. Startup rejects development authentication when `APP_ENV=production`. The existing frontend's live sign-in flow uses Cognito directly, so set `VITE_COGNITO_REGION`, `VITE_COGNITO_CLIENT_ID`, and `VITE_API_BASE_URL=http://localhost:8001` when using Cognito. Demo mode remains selected when `VITE_API_BASE_URL` is unset. The frontend archive was not modified.

## Seed and reset

```powershell
python -m scripts.seed_demo_data
python -m scripts.verify_environment
python -m scripts.reset_database
```

The reset script asks for the exact word `RESET` before deleting the configured table. Seeded records use the same demo organization, role, facility and core workflow identifiers as the frontend seed.

## Structure

```text
app/
  api/v1/routes/       contract-aligned route modules
  core/                settings, Cognito/dev auth, errors, JSON logging
  database/             DynamoDB bootstrap and repository access
  domain/               role rules, capacity, workflows, catalogue
scripts/                table, seed, reset and environment commands
tests/                  unit and API smoke tests
docs/                   API inventory and database access patterns
```

## Verification

Run `python -m pytest -q`. The unit suite checks capacity boundaries, workflow transitions, facility visibility and unauthenticated API behavior. Integration and race-condition coverage against DynamoDB Local must be run with Docker Local available before treating this implementation as production-ready.

## Deployment boundary

This is local-first. It does not create AWS resources or deploy anything. The starting AWS SAM template is `infrastructure/template.yaml`; it configures API Gateway, Cognito JWT authorization, Lambda, and the documented DynamoDB table. Run the DynamoDB Local integration and concurrency tests successfully before deployment. When ready, build with `sam build --template-file infrastructure/template.yaml`, then review the generated changes and use `sam deploy --guided --template-file .aws-sam/build/template.yaml`. Deployment was not run for this deliverable.

