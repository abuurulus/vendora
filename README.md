# Vendora

An online shop for Bangladesh where you sell your own stock and, if you want, let other sellers sell next to you.

- **The shop:** search, filters, options, bulk prices, offers, discount codes, cart, account before checkout (or orders without one, if you allow it), live order tracking, returns, reviews, questions, wishlist, store credit, refer a friend, guides, a home page whose pictures you change yourself
- **Admin** (`/admin`): orders by parcel, counter sales with barcode scanning, returns, payments, riders and their cash, products, CSV import and export, stock ledger with a buying list, customers, inbox, offers, email and SMS, sellers and payouts, reports, staff roles, activity log, settings
- **Sellers** (`/seller`): their products, stock, orders, questions, balance and payouts
- **Riders** (`/rider`): deliveries and the cash to collect, made for a phone
- **Payments:** cash on delivery, bKash, SSLCommerz (cards, Nagad, Rocket, banks), or "send money and enter the transaction ID"
- **Messages:** email, SMS (BulkSMSBD, Alpha SMS, Twilio) and WhatsApp order updates

Built with Next.js 16, React 19, TypeScript, Tailwind CSS 4, Prisma 6 and SQLite.

## Try it

You need Node.js 22 or newer.

```bash
npm install
npm run setup -- --demo
npm run dev
```

Open http://localhost:3000. The demo accounts (owner, staff, seller, rider, customer) and their password are at the top of [prisma/seed.ts](prisma/seed.ts). To try online payment, set `PAYMENTS_TEST_MODE="1"` in `.env`.

For an empty shop, run `npm run setup` without `--demo`, then create the owner:

```bash
npm run admin:create -- you@example.com "Your Name"
```

## Before you open the shop

1. Start from an empty database. The demo accounts have a public password, so never put them online.
2. Replace the demo photos and texts. See [docs/ASSETS.md](docs/ASSETS.md): you have no licence for the photos.
3. In `.env`, set `APP_URL` to your https address and keep `PAYMENTS_TEST_MODE="0"`.
4. Under Admin, Settings: fill in the shop details, delivery prices, payment services and email. Email, SMS and WhatsApp each have a button to send a test. Try bKash and SSLCommerz in their sandbox first. Only owners can open these services and the staff list. Once email or SMS works, new customers confirm their address with a code.
5. Read the pages under Admin, Pages, change what does not fit, and publish them. A new shop starts with drafts. The terms, privacy and return texts are examples, not legal advice.
6. Run `npm run smoke -- https://your-address` and place one real order yourself.

## Put it online

The shop needs one small server with a disk that keeps its files. Hosts without a permanent disk (Vercel, Netlify) do not fit, because orders and photos are stored on it.

**With Docker.** Copy `.env.example` to `.env`, fill it in, add `DOMAIN=shop.example.com`, then:

```bash
docker compose up -d --build
docker compose exec shop npx tsx scripts/create-admin.ts you@example.com "Your Name"
```

Caddy gets the HTTPS certificate by itself.

**Without Docker.** Run `npm ci`, `npm run setup` and `npm run build`, then keep `npm start` running with systemd or pm2, behind Caddy or nginx. The proxy must set `X-Forwarded-For`, because sign-in limits count per address.

**To update:** pull the new version, then `npm ci`, `npm run db:migrate`, `npm run build` and restart. With Docker, `docker compose up -d --build` does all of it. Customers now need an account before they can order. To keep taking orders without one, switch that on under Admin, Settings, Checkout.

## Backups

The running shop writes a copy of the database to `storage/backups` once a day and keeps the last 14. Copy the whole `storage` folder to another machine as well, and keep `APP_SECRET` somewhere safe: without it, saved payment passwords cannot be read.

To go back to a copy: stop the shop, delete `storage/vendora.db-wal` and `storage/vendora.db-shm`, put the copy in place of `storage/vendora.db`, and start again.

## For developers

| Command | What it does |
| --- | --- |
| `npm run check` | Lint, types and tests |
| `npm test` | Tests against a separate database |
| `npm run smoke` | Checks a running shop from the outside, without changing it |
| `npm run db:dev` | Creates a migration after you change `prisma/schema.prisma` |
| `npm run db:reset` | Deletes the local database and fills it with demo data |

| Folder | What is in it |
| --- | --- |
| `src/app/(shop)`, `admin`, `seller`, `rider` | Pages, each with its server actions beside it |
| `src/server` | Everything that touches the database: orders, products, payments, reports |
| `src/lib` | Pure functions without a database: prices, formatting, CSV, barcodes |
| `src/components` | Shared parts of the interface |

Rules the code relies on:

- **Money is whole poisha** (1 taka = 100) and percentages are basis points (1% = 100). Nothing is a decimal.
- **Stock, store credit, seller balances and rider cash are ledgers.** Go through `moveStock` and the functions beside it. Never set a balance directly.
- **Every seller gets a parcel of their own.** An order is as far along as its slowest parcel.
- **Server actions** start with `action("permission", schema, …)`, which checks who is asking and what they sent.
- **Inside `db.$transaction`, use only `tx`.** SQLite runs on one connection, so calling `db` there waits for itself.
- **To add an admin list** such as brands, add an entry to `src/server/resources.tsx`. It gets its pages, form and checks from there.

## Limits to know about

- One server. SQLite and live updates both live inside it, which is enough for thousands of orders a day. Two servers would need PostgreSQL and a shared message channel. The database code is ordinary Prisma, but nobody has tested it on PostgreSQL.
- The interface is in English. Product names and texts can be in Bangla.
- Parcels are booked with couriers by hand. See [docs/ROADMAP.md](docs/ROADMAP.md).

The Anek typeface is used under the [SIL Open Font License](src/app/fonts/LICENSE-OFL.txt).
