# Azure SQL Connectivity Monitor

Vanilla HTML/CSS/JavaScript dashboard and Node.js/Express API for live employee data and connectivity status from an existing Azure SQL Managed Instance and its `VM_SQL_TEST` linked server. The app does not provision infrastructure, modify schemas, or insert data.

## Requirements

- Node.js 18 or later
- Authorized read-only SQL credentials
- Run-time network routing and firewall access to the Managed Instance; the existing linked server must be configured and reachable from it

Database reachability is deployment-environment dependent. A local workstation may not have network access; local startup/health checks do not verify deployment connectivity.

## Configure and run

1. Copy `.env.example` to `.env`.
2. Set `SQL_SERVER`, `SQL_USER`, and `SQL_PASSWORD` for the Managed Instance. `SQL_LINKED_SERVER` defaults to `VM_SQL_TEST`; set it only if the configured linked server has a different name. Set optional port, pool, and timeout values as appropriate.
3. Install dependencies and start the service:

   ```sh
   npm install
   npm start
   ```

4. Open `http://localhost:3000`.

The service defaults to port `3000`. SQL connections use encryption and certificate validation (`encrypt: true`, `trustServerCertificate: false`). Do not disable certificate validation to work around certificate or network issues. Use a least-privilege identity with read-only access. Keep `.env` private.

Use the dedicated `monitor_app` SQL login, not the SQL administrator. The VM's records are queried over the already-configured `VM_SQL_TEST` linked server from the Managed Instance connection; configure no separate direct VM connection. The linked-server target and Managed Instance host in `.env.example` are the supplied infrastructure values. Fill in the credentials locally or on the deployment VM.

The linked-server setting is validated as a SQL identifier (1–128 ASCII letters, digits, or underscores, starting with a letter or underscore) before it is inserted into a query. Invalid values are rejected without executing SQL.

The dashboard's API hit/success/failure counters and timestamped request log cover calls made by that browser page session. “Test Azure MI” and “Test Ubuntu VM” perform live requests to their respective API endpoints; “Test Both Databases” runs the independent checks. Automatic API/database checks are optional and off by default; enabling them runs every 30 seconds. The theme toggle switches between light and dark mode.

## API

All responses are JSON. API health is separate from SQL health.

| Method and path | Behavior |
|---|---|
| `GET /api/health` | Process/API health and whether required DB settings are present; does not connect to SQL. |
| `GET /api/cloud` | Live records from `CloudDB.dbo.Employees` on the Managed Instance. |
| `GET /api/vm` | Live records from `VM_SQL_TEST.LocalDB.dbo.Employees` through that instance's existing linked server. |
| `GET /api/employees` | `UNION ALL` of both live sources with a `Source` field. |
| `GET /api/status` | Independent Managed Instance and linked-server checks, timings, and connected/partial/unavailable/unconfigured state. |

Database failures return a generic `503` message; SQL details, connection strings, credentials, and stack traces are not sent to clients. Logs include the target label, outcome, and elapsed time, not employee records or credentials.

## Checks

```sh
npm run check
npm test
```

These are local code checks only, not SQL integration tests. Do not infer cloud or linked-server reachability from them. `/api/health` can return healthy when database configuration is absent or SQL is unavailable; use `/api/status` to inspect database targets. Real database connectivity remains unverified until the app runs on the authorized, network-connected Azure VM with valid application credentials.
