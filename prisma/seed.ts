import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import dotenv from "dotenv";
import { syncPermissions } from "../src/app/utils/syncPermissions";

dotenv.config();

const prisma = new PrismaClient();

// ১. Permission sync — utils/syncPermissions.ts (server চালু হলেও নিজে থেকে চলে)
const seedPermissions = () => syncPermissions(prisma);

// ২. প্রথম Super Admin
const seedSuperAdmin = async () => {
    const name = process.env.SUPER_ADMIN_NAME || "Super Admin";
    const email = process.env.SUPER_ADMIN_EMAIL?.toLowerCase().trim();
    const password = process.env.SUPER_ADMIN_PASSWORD;

    if (!email || !password) {
        throw new Error("SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD must be set in .env");
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
        console.log(`ℹ️  Super admin already exists: ${email}`);
        return;
    }

    await prisma.user.create({
        data: {
            name,
            email,
            password: await bcrypt.hash(password, 12),
            type: "SUPER_ADMIN",
            status: "ACTIVE",
        },
    });

    console.log(`✅ Super admin created: ${email}`);
    console.log("⚠️  Login করার পর অবশ্যই password বদলে নিন।");
};

const main = async () => {
    await seedPermissions();
    await seedSuperAdmin();
};

main()
    .catch((error) => {
        console.error("❌ Seed failed:", error);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
