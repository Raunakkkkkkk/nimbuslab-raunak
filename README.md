# NimbusLab

Raunak Mishra · 2500321540148 · CSE DS B · Problem 1

Simulate shared lab servers, allocate virtual machines and bill tenants for actual running time.

## System parameters

See [config/cloud.js](config/cloud.js). Four simulated hosts each have 16 cores and 32 GB of RAM. CPU overcommit of 1.5 gives 24 vCPUs per host. RAM cannot be overcommitted. The initial Best-Fit setting is seeded by database/seed.js from config/cloud.js and persisted in settings. An admin can select First-Fit. Best-Fit minimises the sum of the remaining CPU and RAM fractions. The hourly rates are ₹3 per vCPU and ₹0.50 per GB of RAM. The start and stop or termination events define each chargeable period. Moving a running VM does not start a second period.

## Technical architecture

![Deployment diagram](architecture.png)

The console simulates IaaS by letting tenants request compute capacity. Vercel Hobby serves public/ and runs Express as a managed function (public PaaS), so the lab does not manage servers. Neon Postgres (managed database PaaS) stores accounts, hosts, VMs, settings and events across restarts. No separate file store is needed. GitHub (SaaS) stores source and supplies deployment revisions. The browser keeps a bearer token in memory. Reloading ends the browser session. Use Refresh for a current resource snapshot.

## Proof of zero cost

The intended tiers are GitHub Free, Neon Free and Vercel Hobby. The rupee amounts are simulated.
[Raunak must verify the actual account plans and confirm whether any payment card was entered or paid plan started.]

## Scaling to 800 users

The first likely bottleneck during simultaneous launches is the transaction that locks all four hosts to prevent over-allocation. Requests queue even if Vercel adds function instances. Database connection limits can amplify the wait. Use pooled connections, limit concurrent writes and queue bursts with idempotency keys. For larger pools, lock candidate hosts in a consistent order and recheck capacity. Cache shared catalogue data separately from tenant records. Scaling the API cannot increase the simulated pool of 96 vCPUs and 128 GB.

## Setup and API

Use Node.js 24. On Windows, extract the ZIP and run `START.cmd`. See [START-HERE.txt](START-HERE.txt) for setup and Git recovery. On other systems run `npm ci`, set DATABASE_URL in a private .env file to the pooled Neon URL, run `npm run setup`, then `npm start`. Setup generates JWT_SECRET if missing. ADMIN_EMAIL and ADMIN_PASSWORD are needed only if there is no existing admin. TENANT_EMAIL and TENANT_PASSWORD are optional for separate local test scripts. Never put secrets in the repository.

The setup transaction creates missing tables, hosts and images without deleting existing records. Visit http://localhost:3000. Sign in or register a tenant. Run `npm test` for the placement checks.

For Vercel, import the repository on Hobby and set DATABASE_URL and JWT_SECRET. Leave automatic system environment variables enabled for VERCEL_GIT_COMMIT_SHA.

Send JSON and use Authorization with a Bearer token for protected endpoints.

| Method and route | Access and input |
|---|---|
| GET /health | Public. Roll number, problem, revision and DB status |
| GET /api/rates | Public. Simulated hourly rates |
| POST /api/auth/register | Public. name, email, password. Creates a tenant |
| POST /api/auth/login | Public. email, password. Returns token and user |
| GET /api/auth/me | Signed-in profile |
| GET /api/images | Signed-in OS catalogue |
| GET /api/hosts | Admin capacity and current usage |
| GET /api/tenants | Admin tenant list |
| GET /api/settings | Admin placement policy |
| PATCH /api/settings | Admin sets placement_policy to best-fit or first-fit |
| GET /api/vms | Own machines or all for admin |
| POST /api/vms | name, vcpu, ram, image_id and tenant_id for admin |
| PATCH /api/vms/:id | Owner or admin. action is start, stop or terminate. Only admin can migrate with target_host |
| GET /api/events | Latest 100 visible events |
| GET /api/tenants/:id/bill | Tenant's own bill or admin access |

## Important links

- Live demo — [insert verified deployment URL]
- Health — [insert deployment URL with /health]
- [GitHub](https://github.com/Raunakkkkkkk/nimbuslab-raunak)
- Demo video — [insert accessible recording URL]

## Declaration

ChatGPT (Codex) generated substantial backend and frontend code, test scripts, configuration, diagram and documentation, and guided debugging. A roommate assisted with setup and testing. [Raunak should state his actual contributions and confirm eligibility with the coordinator before making any individual-work declaration.]
