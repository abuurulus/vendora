// npm run admin:create -- you@example.com "Your Name"
// Prints a one-time password. Running it again for the same address resets that password.
// The first run also adds the usual information pages as drafts.
import { pages } from "../prisma/demo-content"
import { randomToken, hashPassword } from "../src/server/crypto"
import { db } from "../src/server/db"

const [email, name = "Shop owner"] = process.argv.slice(2)
if (!email?.includes("@")) {
  console.error('Usage: npm run admin:create -- you@example.com "Your Name"')
  process.exit(1)
}
async function main() {
  const password = randomToken().slice(0, 14)
  const data = { name, role: "ADMIN", passwordHash: await hashPassword(password), isSuspended: false, emailVerifiedAt: new Date() }
  const user = await db.user.upsert({ where: { email: email.toLowerCase() }, create: { email: email.toLowerCase(), ...data }, update: data })
  await db.session.deleteMany({ where: { userId: user.id } })
  if (!(await db.page.count())) {
    await db.page.createMany({ data: pages.map((p, position) => ({ ...p, position, isPublished: false })) })
    console.log("\nAdded drafts for delivery, returns, privacy and terms. Read and publish them under Pages.")
  }
  console.log(`\nAdmin ready.\n  Email:    ${user.email}\n  Password: ${password}\n\nSign in at /admin/login and change the password under Account.`)
}
main().finally(() => db.$disconnect())
