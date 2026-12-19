import { PrismaClient } from "@prisma/client";
import { PERMISSION_LIST } from "../shared/permissions";

/**
 * shared/permissions.ts-এর list → DB
 * - নতুন permission তৈরি, নাম/group বদলালে আপডেট
 * - list থেকে বাদ পড়া permission role গুলো থেকে সরিয়ে মুছে ফেলা
 * Server চালু হওয়ার সময় আর `npm run seed`-এ চলে — Roles page-এ সবসময় সর্বশেষ list দেখায়।
 */
export const syncPermissions = async (prisma: PrismaClient, log = true) => {
    for (const p of PERMISSION_LIST) {
        await prisma.permission.upsert({
            where: { key: p.key },
            update: { name: p.name, group: p.group },
            create: { key: p.key, name: p.name, group: p.group },
        });
    }
    if (log) console.log(`✅ ${PERMISSION_LIST.length} permissions synced`);

    const validKeys = PERMISSION_LIST.map((p) => p.key as string);
    const stale = await prisma.permission.findMany({
        where: { key: { notIn: validKeys } },
        select: { id: true, key: true },
    });

    if (stale.length > 0) {
        const staleIds = stale.map((p) => p.id);

        // আগে role গুলো থেকে সরাই, তারপর delete
        const roles = await prisma.role.findMany({
            where: { permissionIds: { hasSome: staleIds } },
            select: { id: true },
        });
        for (const role of roles) {
            await prisma.role.update({
                where: { id: role.id },
                data: { permissions: { disconnect: staleIds.map((id) => ({ id })) } },
            });
        }

        await prisma.permission.deleteMany({ where: { id: { in: staleIds } } });
        if (log) console.log(`🧹 Removed old permissions: ${stale.map((p) => p.key).join(", ")}`);
    }
};
