// First run: writes .env with a fresh secret, creates the database, and optionally fills it with demo data.
//   npm run setup            an empty shop, then `npm run admin:create`
//   npm run setup -- --demo  a shop with products, orders and demo accounts
import { execSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"

if (!existsSync(".env")) {
  const secret = randomBytes(32).toString("base64url")
  writeFileSync(".env", readFileSync(".env.example", "utf8").replace('APP_SECRET=""', `APP_SECRET="${secret}"`))
  console.log("Created .env with a new APP_SECRET.")
}
mkdirSync("storage/uploads", { recursive: true })

const run = (command) => execSync(command, { stdio: "inherit" })
run("npx prisma generate")
run("npx prisma migrate deploy")
if (process.argv.includes("--demo")) run("npx tsx --env-file=.env prisma/seed.ts")
else console.log("\nThe database is ready. Create the first admin with:\n  npm run admin:create -- you@example.com \"Your Name\"")
