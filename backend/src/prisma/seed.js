const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

const prisma = new PrismaClient();

async function main() {
  const hashedPassword = await bcrypt.hash("password123", 10);

  const user = await prisma.user.upsert({
    where: { email: "demo@taskm.com" },
    update: {},
    create: {
      name: "Demo User",
      email: "demo@taskm.com",
      password: hashedPassword,
    },
  });

  console.log(`Seed complete. Demo user: ${user.email} / password123`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
