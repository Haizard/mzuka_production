/**
 * Create or update an approved admin account.
 *
 * Usage: npx tsx scripts/create-admin.ts <email> <password> [name]
 */
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { hashPassword } from "../src/lib/password";

async function main() {
  const [email, password, name = "Haitham"] = process.argv.slice(2);

  if (!email || !password) {
    console.error("Usage: npx tsx scripts/create-admin.ts <email> <password> [name]");
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);

  const user = await prisma.user.upsert({
    where: { email },
    create: {
      name,
      email,
      passwordHash,
      role: "ADMIN",
      staffRole: "ADMIN",
      approvalStatus: "APPROVED",
      emailVerifiedAt: new Date(),
    },
    update: {
      passwordHash,
      role: "ADMIN",
      staffRole: "ADMIN",
      approvalStatus: "APPROVED",
      emailVerifiedAt: new Date(),
    },
    select: { id: true, email: true, role: true, staffRole: true, approvalStatus: true },
  });

  console.log("Admin account ready:", user);
}

main()
  .catch((error) => {
    console.error("Failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
