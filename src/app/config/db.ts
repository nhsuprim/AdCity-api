import { PrismaClient } from "@prisma/client";
import { env } from "./env";

// Dev-এ hot reload হলে বারবার নতুন client না বানাতে globalThis-এ রাখা হয়
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
    globalForPrisma.prisma ??
    new PrismaClient({
        log: env.isProduction ? ["error"] : ["warn", "error"],
    });

if (!env.isProduction) globalForPrisma.prisma = prisma;

export const connectDB = async () => {
    await prisma.$connect();
    console.log("✅ MongoDB connected");
};
