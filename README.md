# DealForge 

DealForge pools buyers interested in the same car and gives dealerships a live, transparent leaderboard to compete for their business.

## Project structure

- `client/src/` — React pages, role-specific controls, and Tailwind CSS styles.
- `client/public/` — locally served automotive artwork.
- `server/index.js` — Express REST API, JWT authentication, live updates, and deadline worker.
- `server/db.js` — MongoDB setup, offer ranking, and winner selection.
- `server/seed.js` — sample accounts, Mercedes-Benz, BMW and Audi cohorts, bids, and a Volvo request.
- `.env.example` — configuration template.

## Run locally

1. Install Node.js 22 or later and start MongoDB 7 or later locally, or use a MongoDB Atlas connection string.
2. From this directory, run `npm ci`.
3. Copy `.env.example` to `.env` using `cp .env.example .env` (macOS/Linux) or `Copy-Item .env.example .env` (PowerShell). Set `JWT_SECRET` to a random secret of at least 32 characters. For example, run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Set `MONGODB_URI` and `MONGODB_DB` for your database.
4. Run `npm run seed` for sample content. Use a development database. Rerunning the seed preserves existing demo accounts, cohort deadlines and bids.
5. Run `npm run dev` and open http://localhost:5173. Express listens on port 4000 by default and Vite proxies `/api`.

For a production build, run `npm run build` followed by `npm start`. Express serves the UI and API together on port 4000 by default. Use HTTPS when hosting. Seed accounts are for local demos. Set a strong, private `ADMIN_SIGNUP_CODE` only if you want invite-based admin registration. Leave it empty to disable admin signup.

## Demo logins

Select the matching role on the sign-in page. The password comes from `SEED_PASSWORD` in your `.env`. The template uses `DealForgeDemo2026!`.

| Role | Email |
| --- | --- |
| Buyer | buyer@dealforge.test |
| Dealership | dealer@dealforge.test |
| Dealership | autobahn@dealforge.test |
| Admin | admin@dealforge.test |

## How the marketplace works

- A buyer joins a model cohort and supplies a desired variant and per-car budget. Budgets are visible to that buyer and admins. Signed-in users can see member names and desired variants.
- The target is a participation goal. Cohorts accept bids while open, move to Bidding after the first offer, and stay available for buyer membership changes until the deadline or an admin closes bidding. Admins can manage buyer membership in any cohort.
- All prices are in INR. The effective price is the dealership’s quoted per-car price after discounts. The discount percentage, extras and delivery time are displayed alongside it. Each dealership can improve its own offer by submitting a lower effective price. Every submitted offer remains in history.
- The lowest current effective price wins. Ties go to the earliest submission at that price. The deadline worker closes bidding automatically, and admins can close it early using the same rules. A cohort with a winner becomes Won. A cohort with no submitted offers becomes Closed.
- Requesting a model counts as its first vote. Each buyer gets one vote per request. When the configurable threshold is reached (three by default), an admin can approve the request and set the variant, target size and deadline. Votes express interest and buyers join the resulting cohort themselves.
- Cohort members and participating dealerships receive in-app notifications for new bids, the target being reached, and bidding closing. Server-Sent Events refresh open screens, with periodic REST refreshes as a fallback.

## REST API

Authenticated requests use `Authorization: Bearer <token>`. Public cohort summaries and offers are readable without an account.

| Method | Route under `/api` | Access |
| --- | --- | --- |
| POST | `/auth/signup`, `/auth/login` | Public |
| GET | `/me`, `/notifications` | Signed in |
| GET | `/cohorts`, `/cohorts/:id`, `/requests`, `/updates` | Public |
| POST | `/cohorts/:id/members` | Buyer or admin |
| DELETE | `/cohorts/:id/members/:buyerId` | That buyer or admin |
| POST | `/cohorts/:id/bids` | Dealership |
| POST | `/requests`, `/requests/:id/vote` | Buyer |
| GET | `/buyers` | Admin |
| POST | `/cohorts`, `/cohorts/:id/close`, `/requests/:id/approve` | Admin |
