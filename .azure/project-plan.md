# Azure SQL Connectivity Monitor

**Status**: Approved
**Created**: 2026-12-18
**Mode**: New project

## 1. Project Overview

Build a responsive web dashboard that reports application and database connectivity for the existing Azure SQL Managed Instance and the SQL Server reachable through the linked VM. The dashboard consists of a vanilla HTML/CSS/JavaScript frontend and a Node.js/Express API using `mssql` and `dotenv`.

The application will use the existing databases and network paths only. It will not provision Azure resources, Docker configuration, or CI/CD. Database connectivity is expected only when the application is deployed on a VM with the required network access; local development and tests must not imply that the developer workstation can reach the databases.

## 2. Goals and Scope

- Present clear, current health and connection status for the application, Managed Instance, and VM SQL target.
- Provide the requested API routes: `/api/health`, `/cloud`, `/vm`, `/employees`, and `/status`.
- Implement secure SQL connection pooling and parameterized, read-only query handling.
- Deliver a responsive dashboard with useful loading, success, unavailable, and error states.
- Support local development and non-database tests without mock or fabricated database responses.
- Leave production process management and reverse-proxy setup for a later deployment phase using PM2 and Nginx.

Out of scope: adding Azure resources, changing database schemas, seeding data, Docker, CI/CD, user authentication, and presenting synthetic employee or connectivity data as real.

## 3. Users and User Experience

The primary user is an operator checking whether the application can reach its configured SQL targets and viewing employee records from the existing database. The dashboard should:

- Show distinct status for application health, the cloud Managed Instance, and VM SQL connectivity.
- Make connection failures and unavailable targets explicit; do not report an untested target as healthy.
- Load employee data only from the live `/employees` endpoint and show a clear unavailable/error state if retrieval fails.
- Remain usable on desktop and narrow mobile screens, with accessible labels, keyboard navigation, and readable status text that does not rely on color alone.

## 4. Architecture and Services

**Application Type**: SPA + API

**Services**:
- **frontend**: Static vanilla HTML, CSS, and JavaScript dashboard. Calls the backend API and renders only returned data.
- **backend**: Node.js with Express, using `mssql` for SQL Server connectivity and `dotenv` for local environment configuration.

**Data Stores**: Existing SQL Server databases: Azure SQL Managed Instance and SQL Server reachable through the linked VM. No new datastore or Azure resource is required.

The backend owns configuration, connection pools, query execution, and response shaping. Credentials are supplied through environment variables and excluded from source control. The frontend must not contain database credentials or connect directly to SQL. Configure target hosts, database names, and authentication according to the existing environment; do not invent credentials or assume network reachability.

## 5. API and Data Handling

Implement these routes:

| Route | Responsibility |
|---|---|
| `GET /api/health` | Report process/API health without claiming database reachability. |
| `GET /api/cloud` | Return live records from `CloudDB.dbo.Employees` on the existing Azure SQL Managed Instance. |
| `GET /api/vm` | Return live records from `VM_SQL_TEST.LocalDB.dbo.Employees` through the existing linked server. |
| `GET /api/employees` | Return live records from both sources with a `Source` column using `UNION ALL`. |
| `GET /api/status` | Independently test both SQL targets and report response times. |

Use a pooled connection to the Managed Instance. The VM's employee records are accessed through the existing `VM_SQL_TEST` linked server from the Managed Instance connection, not a separately invented VM connection path. The optional `SQL_LINKED_SERVER` setting defaults to `VM_SQL_TEST` and must be validated as a SQL identifier before use in a query. Apply finite connection/query timeouts and handle connection errors without exposing credentials, connection strings, SQL internals, or stack traces to clients. Use parameterized queries for all variable values. The specified employee table is `dbo.Employees`; do not fabricate records, insert seed data, or substitute sample results when a database is unavailable.

Return consistent JSON and appropriate HTTP status codes. Distinguish application health from database health: the API can be healthy while one or both SQL targets are unreachable. `/status` must preserve this distinction and identify partial failure rather than masking it as overall database success.

## 6. Design System & UI

**Component Library**: None; use native HTML and CSS.
**Visual Direction**: Lightweight operational dashboard; clear typography, restrained status colors, compact status cards, and a responsive employee table.
**Layout**: A dashboard header and summary area, separate cards for application/Managed Instance/VM SQL status, followed by the live employee list. Use semantic HTML and responsive CSS; vanilla JavaScript handles API requests and state updates.
**Interaction States**: Loading, connected, disconnected, partial failure, empty live result, and request error. Never fill these states with mock data.
**Accessibility**: Semantic landmarks and headings, keyboard-accessible controls, visible focus, sufficient contrast, and textual status labels in addition to icons or color.

## 7. Security and Configuration

- Keep all database access on the backend; do not expose credentials to the browser.
- Read secrets and connection settings from environment variables. Provide only a placeholder environment example if needed; never commit real credentials.
- Exclude local environment files containing secrets from version control.
- Use least-privilege database identities and read-only access for connectivity checks and employee retrieval.
- Validate request inputs, use parameterized SQL, set connection/query timeouts, and avoid returning sensitive SQL error details.
- Serve the frontend from Express on port 3000 and avoid unnecessary cross-origin access.
- Do not log passwords, tokens, full connection strings, or employee data unnecessarily.

## 8. Deployment and Operations

Run the application locally for frontend and API development, but treat database connectivity as deployment-environment dependent. Real connectivity checks require deployment on a VM that has the necessary routing, firewall rules, DNS, and credentials for the existing Managed Instance and VM SQL target. A failed local database connection is not evidence that the deployment VM path works or is broken.

Later deployment may run the Node.js service under PM2 behind Nginx. That deployment setup is not part of this plan's implementation scope. No Docker, CI/CD, or Azure resource provisioning is included.

## 9. Testing and Acceptance Criteria

- Frontend renders and responds at mobile and desktop viewport sizes, including accessible loading and error states.
- API route tests cover response shape, status codes, and failure handling without requiring real credentials or returning fake database records.
- SQL integration checks run only in an authorized environment with real configuration; they verify connection and read-only behavior against the existing targets.
- `/api/health` reports application health independently from SQL status.
- `/cloud`, `/vm`, and `/status` accurately distinguish reachable, unreachable, and unconfigured targets and do not report success without a successful check.
- `/employees` returns only records obtained from the live database; unavailable database access produces an explicit error rather than sample data.
- No credentials are committed or sent to the frontend, and SQL parameters are bound rather than interpolated.
- Document that database connectivity requires execution on the appropriately networked deployment VM; local tests must not claim to verify that connectivity.
