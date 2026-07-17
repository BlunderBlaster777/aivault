# What I need from you — just 3 values

Go get these 3 things, drop them into a `.env` file in the project root (already
gitignored, won't get committed), and tell me it's there. I'll handle migrations,
secrets, and deployment myself.

```
DATABASE_URL=
BASE_RPC_URL=
CLOUDFLARE_API_TOKEN=
```

---

## 1. `BASE_RPC_URL` — from your existing Alchemy key

Alchemy dashboard → open your app (or create one) → set network to
**Base Mainnet** → copy the HTTPS URL:

```
https://base-mainnet.g.alchemy.com/v2/<your-api-key>
```

## 2. `DATABASE_URL` — from Neon (new account needed)

[neon.tech](https://neon.tech) → sign up → create a project → copy the
**pooled** connection string (Neon labels it "Pooled connection" — needs to
be the pooled one, not direct, since Workers can open many concurrent
connections):

```
postgresql://<user>:<password>@<host>-pooler.<region>.aws.neon.tech/<db>?sslmode=require
```

## 3. `CLOUDFLARE_API_TOKEN` — from your existing paid Workers plan

Cloudflare dashboard → My Profile → API Tokens → Create Token → use the
**"Edit Cloudflare Workers"** template → copy the token.

---

That's it. Once the `.env` is in place, I'll run the migrations, set the
Worker secrets, and deploy.
