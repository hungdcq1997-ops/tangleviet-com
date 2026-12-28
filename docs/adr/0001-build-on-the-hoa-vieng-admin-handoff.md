# Build on the Hoa Viếng admin handoff

The base is `hoavieng-admin-web-handoff` at commit `e672bfc`: its admin screens, page builder and content API, which use Node.js with SQLite. Our staff get an admin the team already knows. The handoff has no server, login, public site or CRM, so those are written new for Tang Lễ Việt, in this repo with a clean git history.

## Considered Options

- **Stay on WordPress**: rejected by the user; the goal is a lighter site on the team's own platform.

## Consequences

- The screens call `/api/auth/session`, `/api/crm/rbac-roles` and `/api/crm/playbooks`, and the content API needs a `security-middleware` file. None of these are in the handoff.
- `demo-mock-api.js` returns sample data and a fake login. It must not ship.
