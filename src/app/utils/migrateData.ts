import { PrismaClient } from "@prisma/client";

// পুরোনো data নতুন নিয়মে আনা — প্রতিবার চালু হলে চলে, কাজ শেষ হলে আর কিছু বদলায় না
export const migrateData = async (prisma: PrismaClient) => {
    // ১) Matter no. এখন ঐচ্ছিক — পুরোনো unique index থাকলে খালি matter no.-র দ্বিতীয় অর্ডার আটকে যেত
    try {
        await prisma.$runCommandRaw({ dropIndexes: "ad_orders", index: "ad_orders_matterNumber_key" });
        console.log("🛠  Removed old unique index on matter number");
    } catch {
        /* index আগেই নেই */
    }

    // ২) এক পত্রিকার পুরোনো অর্ডার → এক লাইনের "পত্রিকা" তালিকা
    try {
        const result = (await prisma.$runCommandRaw({
            update: "ad_orders",
            updates: [
                {
                    q: { items: { $exists: false }, newspaperId: { $exists: true } },
                    u: [
                        {
                            $set: {
                                items: [
                                    {
                                        newspaperId: "$newspaperId",
                                        newspaperName: "$newspaperName",
                                        size: { $ifNull: ["$size", "-"] },
                                        publishDate: { $ifNull: ["$publishDate", "$orderDate"] },
                                        amount: "$totalAmount",
                                        publisherPayment: null,
                                    },
                                ],
                                newspaperIds: ["$newspaperId"],
                            },
                        },
                    ],
                    multi: true,
                },
            ],
        })) as { nModified?: number };
        if (result.nModified)
            console.log(`🛠  Moved ${result.nModified} old business order(s) to the multi-newspaper format`);
    } catch (error) {
        console.error("⚠️  Business order migration failed:", error);
    }

    // ৩) ডিসপ্লে অর্ডার — পুরোনো "Business Order হয়েছে" অবস্থা → "নিশ্চিত", এক-পত্রিকা → items
    try {
        await prisma.$runCommandRaw({
            update: "display_ad_requests",
            updates: [
                { q: { status: "CONVERTED" }, u: { $set: { status: "CONFIRMED" } }, multi: true },
                {
                    q: { items: { $exists: false }, newspaperId: { $type: "objectId" } },
                    u: [
                        {
                            $set: {
                                items: [
                                    {
                                        newspaperId: "$newspaperId",
                                        newspaperName: { $ifNull: ["$newspaperName", ""] },
                                        size: { $ifNull: ["$size", null] },
                                        publishDate: { $ifNull: ["$publishDate", null] },
                                    },
                                ],
                                newspaperIds: ["$newspaperId"],
                            },
                        },
                    ],
                    multi: true,
                },
                { q: { items: { $exists: false } }, u: { $set: { items: [], newspaperIds: [] } }, multi: true },
            ],
        });
    } catch (error) {
        console.error("⚠️  Display order migration failed:", error);
    }

    // ৪) কিছুদিন website-এর ডিসপ্লে অর্ডার Business Order-এ যেত — দাম/পেমেন্ট না বসে থাকলে "ডিসপ্লে অর্ডার"-এ ফেরত
    try {
        type Raw = Record<string, unknown>;
        const oid = (v: unknown) => (v && typeof v === "object" && "$oid" in v ? String((v as Raw).$oid) : null);
        const date = (v: unknown) =>
            v && typeof v === "object" && "$date" in v
                ? new Date(
                      typeof (v as Raw).$date === "object"
                          ? Number(((v as Raw).$date as Raw).$numberLong)
                          : ((v as Raw).$date as string),
                  )
                : null;
        const found = (await prisma.$runCommandRaw({
            find: "ad_orders",
            filter: { source: "WEBSITE" },
            limit: 5000,
        })) as { cursor?: { firstBatch?: Raw[] } };
        let moved = 0;
        for (const o of found.cursor?.firstBatch ?? []) {
            const id = oid(o._id);
            if (!id) continue;
            const paid = Number(o.paidAmount ?? 0);
            if (paid > 0 || o.totalAmount != null) {
                // দাম বা পেমেন্ট বসানো হয়েছে — আসল Business Order হিসেবে থাকুক
                await prisma.$runCommandRaw({
                    update: "ad_orders",
                    updates: [{ q: { _id: { $oid: id } }, u: { $unset: { source: "" } } }],
                });
                continue;
            }
            const items = ((o.items as Raw[] | undefined) ?? []).map((i) => ({
                newspaperId: oid(i.newspaperId),
                newspaperName: String(i.newspaperName ?? ""),
                size: i.size && i.size !== "-" ? String(i.size) : null,
                publishDate: date(i.publishDate),
            }));
            const status = o.status === "CANCELLED" ? "CANCELLED" : o.status === "NEW" ? "NEW" : "CONFIRMED";
            const requestNumber = String(o.matterNumber || `DA-OLD-${id.slice(-8)}`);
            const exists = await prisma.displayAdRequest.findUnique({ where: { requestNumber } });
            const created =
                exists ??
                (await prisma.displayAdRequest.create({
                    data: {
                        requestNumber,
                        name: (o.name as string) || (o.organization as string) || "—",
                        organization: (o.organization as string) || null,
                        phone: String(o.phone ?? ""),
                        address: (o.address as string) || null,
                        message: (o.description as string) || null,
                        items,
                        newspaperIds: items.map((i) => i.newspaperId).filter((x): x is string => Boolean(x)),
                        newspaperName: [...new Set(items.map((i) => i.newspaperName))].join(", ") || null,
                        fileUrl: (o.fileUrl as string) || null,
                        filePublicId: (o.filePublicId as string) || null,
                        fileName: (o.fileName as string) || null,
                        fileMimeType: (o.fileMimeType as string) || null,
                        fileResourceType: (o.fileResourceType as string) || null,
                        status,
                        createdAt: date(o.createdAt) ?? new Date(),
                    },
                }));
            await prisma.notification.updateMany({
                where: { refId: id },
                data: {
                    type: "DISPLAY_REQUEST_NEW",
                    refId: created.id,
                    link: `/admin/display-orders?open=${created.id}`,
                },
            });
            await prisma.staffBonusPayment.deleteMany({ where: { orderId: id } });
            await prisma.adOrder.delete({ where: { id } });
            moved++;
        }
        if (moved) console.log(`🛠  Moved ${moved} website display order(s) back to "Display Orders"`);

        // আলাদা "ডিসপ্লে বিজ্ঞাপন" module — খালি হলে মুছে, না হলে সাধারণ module
        const mods = (await prisma.$runCommandRaw({
            find: "business_modules",
            filter: { systemKey: "DISPLAY" },
        })) as { cursor?: { firstBatch?: Raw[] } };
        for (const m of mods.cursor?.firstBatch ?? []) {
            const id = oid(m._id);
            if (!id) continue;
            const count = await prisma.adOrder.count({ where: { moduleId: id } });
            if (count === 0) await prisma.businessModule.delete({ where: { id } });
            else
                await prisma.$runCommandRaw({
                    update: "business_modules",
                    updates: [{ q: { _id: { $oid: id } }, u: { $unset: { systemKey: "" } } }],
                });
        }
    } catch (error) {
        console.error("⚠️  Website order migration failed:", error);
    }

    // ৫) পুরোনো notification link
    try {
        const old = await prisma.notification.findMany({
            where: { type: "DISPLAY_REQUEST_NEW", link: { startsWith: "/admin/display-requests/" } },
            select: { id: true, refId: true },
        });
        for (const n of old) {
            await prisma.notification.update({
                where: { id: n.id },
                data: { link: `/admin/display-orders?open=${n.refId ?? ""}` },
            });
        }
    } catch (error) {
        console.error("⚠️  Notification link migration failed:", error);
    }

    // ৬) Bill-এর প্রতিষ্ঠান — এক ব্যাংক → ব্যাংকের তালিকা; পুরোনো bill-এ তখনকার ব্যাংক
    try {
        // ঘরটা না থাকলে Prisma পড়তে পারে না — আগে খালি তালিকা
        await prisma.$runCommandRaw({
            update: "bill_companies",
            updates: [{ q: { banks: { $exists: false } }, u: { $set: { banks: [] } }, multi: true }],
        });
        const companies = await prisma.billCompany.findMany({
            select: { id: true, banks: true, accountNo: true, bankName: true, branch: true },
        });
        for (const c of companies) {
            if (c.banks.length === 0 && (c.bankName || c.accountNo)) {
                const bank = { id: "main", accountNo: c.accountNo, bankName: c.bankName || "Bank", branch: c.branch };
                await prisma.billCompany.update({
                    where: { id: c.id },
                    data: { banks: [bank], accountNo: null, bankName: null, branch: null },
                });
                // এই প্রতিষ্ঠানের যেসব bill-এ banks নেই — সেই ব্যাংকটাই
                await prisma.$runCommandRaw({
                    update: "bills",
                    updates: [
                        {
                            q: { companyId: { $oid: c.id }, banks: { $exists: false } },
                            u: {
                                $set: {
                                    banks: [
                                        { accountNo: bank.accountNo, bankName: bank.bankName, branch: bank.branch },
                                    ],
                                },
                            },
                            multi: true,
                        },
                    ],
                });
            }
        }
        await prisma.$runCommandRaw({
            update: "bills",
            updates: [{ q: { banks: { $exists: false } }, u: { $set: { banks: [] } }, multi: true }],
        });
    } catch (error) {
        console.error("⚠️  Bill bank migration failed:", error);
    }

    // ৭) "Order given by" এখন একটাই — Office আর Staff দুটো থাকলে Staff রাখা (commission না হারায়)
    try {
        await prisma.$runCommandRaw({
            update: "ad_orders",
            updates: [
                {
                    q: { givenByStaffId: { $type: "objectId" }, givenByOffice: { $nin: [null, ""] } },
                    u: { $set: { givenByOffice: null } },
                    multi: true,
                },
            ],
        });
    } catch (error) {
        console.error("⚠️  Given-by migration failed:", error);
    }
};
