# Integration hand-off

- **Backend folder:** repository root
- **Run:** `npm start` (port 3000); **build/check:** `npm run check`; **health:** `GET /api/health`
- **Frontend folder:** `public/`; static app served by Express; **build:** none; **dev/run:** `npm start`
- **API routes:** `GET /api/health`, `/api/cloud`, `/api/vm`, `/api/employees`, `/api/status`
- **Data seam:** browser `public/script.js` fetches `/api/health`, `/api/status`, `/api/employees`; currently live API only. No mock client, mock datasets, duplicate API types, or mock-state switcher.
- **Database:** SQL Server / Azure SQL Managed Instance, configured through `SQL_SERVER`, `SQL_PORT`, `SQL_DATABASE`, `SQL_USER`, `SQL_PASSWORD`, plus pool/timeout variables in `.env.example`. The `VM_SQL_TEST.LocalDB.dbo.Employees` source is the existing MI linked server; `SQL_LINKED_SERVER` defaults to `VM_SQL_TEST`.
- **Migrations:** none required; existing tables only. Do not create migrations or seed data.
- **Shared types:** none; vanilla JavaScript.
- **Services:** backend (essential); static frontend (essential); existing Managed Instance and linked VM SQL Server (essential dependencies).
