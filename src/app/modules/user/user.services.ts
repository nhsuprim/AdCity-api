import { Prisma, UserStatus } from "@prisma/client";
import { prisma } from "../../config/db";
import { ApiError } from "../../helpers/ApiError";
import { IAuthUser } from "../../interface/auth";
import { hash } from "../../utils/hash";

// password কখনো response-এ যাবে না
const userSelect = {
    id: true,
    name: true,
    email: true,
    phone: true,
    avatar: true,
    type: true,
    status: true,
    lastLoginAt: true,
    createdAt: true,
    updatedAt: true,
    role: { select: { id: true, name: true } },
} as const;

// নিজের নেই এমন permission-ওয়ালা role অন্যকে দেওয়া যাবে না
const assertCanAssignRole = async (actor: IAuthUser, roleId: string) => {
    const role = await prisma.role.findUnique({
        where: { id: roleId },
        include: { permissions: { select: { key: true } } },
    });
    if (!role) throw ApiError.badRequest("Invalid role");

    if (actor.type === "SUPER_ADMIN") return;

    const missing = role.permissions.filter((p) => !actor.permissions.includes(p.key));
    if (missing.length > 0) {
        throw ApiError.forbidden("You cannot assign a role with more permissions than yours");
    }
};

// Super admin বা নিজেকে নিয়ন্ত্রণ করা যাবে না
const getManageableUser = async (actor: IAuthUser, id: string) => {
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw ApiError.notFound("Staff not found");

    if (user.type === "SUPER_ADMIN") {
        throw ApiError.forbidden("Super admin cannot be modified from here");
    }
    if (user.id === actor.id) {
        throw ApiError.forbidden("Use your profile page to update your own account");
    }

    return user;
};

const getAllStaff = async (query: {
    search?: string;
    status?: string;
    roleId?: string;
    page?: string;
    limit?: string;
}) => {
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(query.limit) || 12, 1), 100);

    const andConditions: Prisma.UserWhereInput[] = [];

    if (query.search) {
        andConditions.push({
            OR: [
                { name: { contains: query.search, mode: "insensitive" } },
                { email: { contains: query.search, mode: "insensitive" } },
                { phone: { contains: query.search, mode: "insensitive" } },
            ],
        });
    }
    if (query.status === "ACTIVE" || query.status === "BLOCKED") {
        andConditions.push({ status: query.status as UserStatus });
    }
    if (query.roleId) andConditions.push({ roleId: query.roleId });

    const where: Prisma.UserWhereInput = andConditions.length ? { AND: andConditions } : {};

    const [data, total] = await Promise.all([
        prisma.user.findMany({
            where,
            select: userSelect,
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.user.count({ where }),
    ]);

    return {
        data,
        meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
};

const getStaffById = async (id: string) => {
    const user = await prisma.user.findUnique({ where: { id }, select: userSelect });
    if (!user) throw ApiError.notFound("Staff not found");
    return user;
};

const createStaff = async (
    actor: IAuthUser,
    payload: { name: string; email: string; phone?: string; password: string; roleId: string },
) => {
    const exists = await prisma.user.findUnique({ where: { email: payload.email } });
    if (exists) throw ApiError.conflict("A user with this email already exists");

    await assertCanAssignRole(actor, payload.roleId);

    return prisma.user.create({
        data: {
            name: payload.name,
            email: payload.email,
            phone: payload.phone,
            password: await hash.hashPassword(payload.password),
            type: "STAFF",
            roleId: payload.roleId,
            createdById: actor.id,
        },
        select: userSelect,
    });
};

const updateStaff = async (
    actor: IAuthUser,
    id: string,
    payload: { name?: string; phone?: string | null; roleId?: string },
) => {
    const user = await getManageableUser(actor, id);

    if (payload.roleId && payload.roleId !== user.roleId) {
        await assertCanAssignRole(actor, payload.roleId);
    }

    return prisma.user.update({
        where: { id },
        data: payload,
        select: userSelect,
    });
};

const updateStatus = async (actor: IAuthUser, id: string, status: UserStatus) => {
    await getManageableUser(actor, id);

    // block করলে সাথে সাথে সব device-এর session বাতিল
    if (status === "BLOCKED") await prisma.userSession.deleteMany({ where: { userId: id } });
    return prisma.user.update({
        where: { id },
        data: { status },
        select: userSelect,
    });
};

const resetStaffPassword = async (actor: IAuthUser, id: string, newPassword: string) => {
    await getManageableUser(actor, id);

    await prisma.user.update({
        where: { id },
        data: {
            password: await hash.hashPassword(newPassword),
            passwordChangedAt: new Date(),
        },
    });
    await prisma.userSession.deleteMany({ where: { userId: id } });

    return null;
};

const deleteStaff = async (actor: IAuthUser, id: string) => {
    await getManageableUser(actor, id);

    await prisma.otp.deleteMany({ where: { userId: id } });
    await prisma.userSession.deleteMany({ where: { userId: id } });
    await prisma.trustedDevice.deleteMany({ where: { userId: id } });
    return prisma.user.delete({ where: { id }, select: userSelect });
};

const getStats = async () => {
    const [totalStaff, activeStaff, blockedStaff, totalRoles] = await Promise.all([
        prisma.user.count({ where: { type: "STAFF" } }),
        prisma.user.count({ where: { type: "STAFF", status: "ACTIVE" } }),
        prisma.user.count({ where: { type: "STAFF", status: "BLOCKED" } }),
        prisma.role.count(),
    ]);

    return { totalStaff, activeStaff, blockedStaff, totalRoles };
};

export const userService = {
    getAllStaff,
    getStaffById,
    createStaff,
    updateStaff,
    updateStatus,
    resetStaffPassword,
    deleteStaff,
    getStats,
};
