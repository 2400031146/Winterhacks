 <div align="center">

# ❄️ HAVENMESH

### ONE NETWORK. EVERY SHELTER. EVERY NEED.

**A unified command center for shelter operations and winter-relief coordination.**

Connecting facilities, capacity, essential resources, and response teams through one operational network.

<br/>

[![React](https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![AWS](https://img.shields.io/badge/AWS-Cloud_Architecture-FF9900?style=for-the-badge&logo=amazonaws&logoColor=white)](https://aws.amazon.com/)

<br/>

**[Explore Repository](https://github.com/2400031146/Winterhacks) · Built for connected shelter operations**

</div>

---

## ◈ THE CHALLENGE

### When every shelter operates separately, the entire network loses visibility.

A shelter network is a constantly changing operational environment.

One facility might have available beds but insufficient blankets. Another might have excess winter clothing but limited capacity. A third might need urgent supplies while its staff are handling operational incidents.

Without a shared system, coordinating these needs becomes fragmented.

| Operational challenge | What organizations need |
|:--|:--|
| Disconnected facilities | A unified network-wide view |
| Changing occupancy | Current capacity and placement visibility |
| Untracked supplies | Reliable inventory and availability records |
| Uneven distribution | Coordinated resource allocation |
| Cross-facility shortages | Structured transfer workflows |
| Operational disruptions | Incident and utility monitoring |
| Shift changes | Consistent staff handoffs |

## ◈ THE SOLUTION — HAVENMESH

HAVENMESH brings these operational responsibilities into a single connected workspace.

It is designed for organizations that manage shelters throughout the working day — not just during emergencies.

**One platform. Four connected operational layers.**

<div align="center">

| 🏢 FACILITIES | 📦 RESOURCES |
|:---:|:---:|
| Shelter capacity, occupancy, placement and facility operations | Inventory, requirements, allocations and resource transfers |
| 👥 OPERATIONS | 📊 INTELLIGENCE |
| Staff, volunteers, incidents, utilities and shift handoffs | Network dashboards, analytics and winter readiness |

</div>

---

## ◈ THE OPERATIONAL WORKFLOW FOLLOWED

The central idea is simple: understand what each facility has, identify what it needs, and coordinate resources across the network.

```mermaid
flowchart TD
    A["🏢 Shelter Network"] --> B["Facility & Occupancy Monitoring"]
    B --> C["Identify Resource Requirements"]
    C --> D["Check Network Inventory"]
    D --> E{"Resources Available?"}
    E -->|Yes| F["Preview Allocation"]
    E -->|No| G["Identify Shortages"]
    G --> H["Coordinate External Replenishment"]
    H --> F
    F --> I["Commit Allocation"]
    I --> J["Coordinate Transfers"]
    J --> K["Update Facility Inventory"]
    K --> L["Monitor Operations & Analytics"]
    L --> B
```

The result is a continuous coordination cycle rather than disconnected facility-level records.

---

## ◈ PLATFORM CAPABILITIES

### 01 — Network Command Center
A consolidated operational overview for understanding the state of the entire shelter network.

- Network-wide dashboard
- Facility and occupancy visibility
- Map-based facility overview
- Operational indicators
- Winter-readiness overview

### 02 — Facility Operations
Manage the operational foundation of every shelter.

- Facility management
- Occupancy monitoring
- Capacity management
- Placement workflows
- Utility monitoring
- Operational incidents

### 03 — Resource Intelligence
Track what exists, what is required, and where resources should go.

- Resource catalogue
- Inventory management
- Facility-level requirements
- Resource availability
- Allocation preview and commitment
- Inter-facility transfers

### 04 — People & Continuity
Support the teams responsible for keeping facilities operational.

- Staff management
- Volunteer management
- Shift handoffs
- Operational coordination
- Administrative controls

### 05 — Analytics & Readiness
Turn operational information into a clearer picture of network requirements.

- Analytics and reporting
- Facility-level visibility
- Resource coordination insights
- Winter-readiness monitoring

---

## ◈ RESOURCE ECOSYSTEM

Shelter operations require more than beds and blankets. HAVENMESH is designed around a broad catalogue of essential resources.

| Category | Resources covered |
|:--|:--|
| 🛏️ **Bedding & Sleeping** | Blankets, sleeping bags, bedrolls, mattresses |
| 🧥 **Clothing & Footwear** | Jackets, sweaters, shawls, coats, trousers, footwear |
| 🧤 **Winter Essentials** | Socks, gloves, scarves, woollen caps |
| 🥫 **Food & Water** | Packaged dry rations, drinking water, approved essential kits |
| 🧼 **Hygiene & Personal Care** | Hygiene kits, sanitation and personal-care supplies |
| 🍽️ **Kitchen & Household** | Cooking essentials, household supplies, kitchen equipment |
| 🧹 **Cleaning & Sanitation** | Cleaning materials and waste-management supplies |
| 🩹 **First Aid & Accessibility** | Basic first-aid supplies and accessibility essentials |
| 💡 **Lighting & Electrical** | Lighting and electrical supplies |
| 🔧 **Maintenance & Emergency** | Facility maintenance and emergency operational supplies |

**Inventory principle:** Consumable supplies and reusable assets need different tracking and replenishment approaches. HAVENMESH's resource model accounts for this distinction.

---

## ◈ SYSTEM ARCHITECTURE

The project separates the user experience, API layer, and data layer.

```mermaid
flowchart TB
    U["Operations Team"] --> FE["React 19 + TypeScript<br/>Vite Frontend"]
    FE --> API["FastAPI Backend<br/>Python 3.12+"]
    API --> DOMAIN["Application & Domain Logic"]
    DOMAIN --> DB["Amazon DynamoDB"]
    API --> AWS["Boto3 / AWS Integration"]

    subgraph CLOUD["AWS Deployment Direction"]
        GW["Amazon API Gateway"]
        AUTH["Amazon Cognito"]
        LAMBDA["AWS Lambda"]
        TABLE["Amazon DynamoDB"]
        GW --> AUTH
        GW --> LAMBDA
        LAMBDA --> TABLE
    end
```

### Technology Stack

| Layer | Technologies |
|:--|:--|
| Frontend | React 19, TypeScript, Vite |
| Routing | TanStack Router |
| Server State | TanStack Query |
| UI & Styling | Tailwind CSS 4, Radix UI, Motion |
| Visualization | Recharts, Leaflet |
| Forms & Validation | React Hook Form, Zod |
| Backend | Python 3.12+, FastAPI, Pydantic, Uvicorn |
| AWS SDK | Boto3 |
| Database | Amazon DynamoDB |
| Cloud Architecture | API Gateway, Lambda, Cognito, AWS SAM |

---

## ◈ REPOSITORY STRUCTURE

```text
Winterhacks/
│
├── pixel-perfect-vision-main/
│   │
│   ├── src/
│   │   ├── components/
│   │   ├── routes/
│   │   └── ...
│   │
│   ├── public/
│   ├── package.json
│   ├── roadmap.md
│   └── .env.example
│
├── havenmesh-backend/
│   │
│   ├── app/
│   ├── docs/
│   │   ├── api-contract.md
│   │   └── database-design.md
│   │
│   ├── infrastructure/
│   │   └── template.yaml
│   │
│   ├── tests/
│   ├── .env.example
│   └── README.md
│
└── README.md
```

---

## ◈ GETTING STARTED

### Prerequisites

- Node.js
- [Bun](https://bun.sh/)
- Python 3.12+
- Docker Desktop (for the local DynamoDB workflow)

### 1. Clone the repository

```bash
git clone https://github.com/2400031146/Winterhacks.git
cd Winterhacks
```

### 2. Start the frontend

```bash
cd pixel-perfect-vision-main
bun install
```

Configure the environment variables using the provided `.env.example`.

Start the development server:

```bash
bun run dev
```

Other available scripts:

```bash
bun run build
bun run lint
bun run format
bun run test
bun run preview
```

### 3. Start the backend

Open another terminal:

```bash
cd havenmesh-backend
```

Create a virtual environment:

```bash
python -m venv .venv
```

Activate it on Windows:

```bash
.venv\Scripts\activate
```

Configure the backend using its `.env.example` and follow the backend README for dependency installation, local DynamoDB setup, and API startup.

Once the service is running, access the interactive API documentation at:

**http://localhost:8000/docs**

Health endpoints:

- `/health/live`
- `/health/ready`

> **Security:** Development authentication is intended for local development only. Never commit credentials, tokens, or production secrets.

---

## ◈ TECHNICAL DOCUMENTATION

| Document | Purpose |
|:--|:--|
| [`API Contract`](havenmesh-backend/docs/api-contract.md) | API operations, contracts, and workflow definitions |
| [`Database Design`](havenmesh-backend/docs/database-design.md) | DynamoDB data model and access patterns |
| [`Backend Guide`](havenmesh-backend/README.md) | Local backend setup and development instructions |
| [`Frontend Roadmap`](pixel-perfect-vision-main/roadmap.md) | Frontend implementation roadmap |
| [`AWS SAM Template`](havenmesh-backend/infrastructure/template.yaml) | Cloud infrastructure starting point |

---

## ◈ DEVELOPMENT STATUS

HAVENMESH is an active hackathon project.

| Component | Current state |
|:--|:--|
| Frontend workspaces | Core interfaces and operational screens implemented |
| Domain logic | Core domain and demo-data foundations available |
| API integration | Live API client and integration foundations present |
| Authentication | Cognito sign-in foundations present |
| Backend | FastAPI application foundation |
| Database | DynamoDB data-model and integration foundations |
| Cloud infrastructure | AWS SAM template included |
| Production deployment | Not yet established as complete |

Backend integration, end-to-end validation, concurrency testing, and cloud deployment remain important areas of development. The architecture diagram describes the intended deployment direction, not a claim of a live production environment.

---

## ◈ DESIGN PHILOSOPHY

### Aurora Glass

HAVENMESH uses an Aurora Glass visual direction with dark and light interface themes.

The experience prioritizes:

- Clear operational hierarchy.
- Information-dense but readable dashboards.
- Consistent navigation across workspaces.
- Purposeful animations and interaction states.
- Visibility into facilities, resources, and network activity.

The interface is designed around real operational responsibilities rather than a generic analytics dashboard.

---

## ◈ THE VISION

A connected shelter network should be able to answer three fundamental questions:

**WHAT DO WE HAVE?**

Understand available capacity, resources, and facilities.

**WHAT DO WE NEED?**

Identify shortages, changing requirements, and operational issues.

**WHERE SHOULD IT GO?**

Coordinate allocations and transfers across the network.

HAVENMESH aims to bring these answers into one operational system — supporting the people and organizations working to keep shelters running.

<div align="center">

### ❄️ HAVENMESH

**One network. Every shelter. Every need.**

*Built to connect the operations behind every shelter.*

<br/>

[![GitHub Repository](https://img.shields.io/badge/VIEW_PROJECT-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/2400031146/Winterhacks)

</div>

---

<div align="center">
<sub>Developed as a hackathon project · HAVENMESH</sub>
</div>

