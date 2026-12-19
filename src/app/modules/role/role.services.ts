import { prisma } from "../../config/db";
import { ApiError } from "../../helpers/ApiError";
import { IAuthUser } from "../../interface/auth";

const roleInclude = {
    permissions: { select: { id: true, key: true, name: true, group: true } },
    _count: { select: { users: true } },
} as const;

// নিজের নেই এমন permission অন্যকে দেওয়া যাবে না (privilege escalation ঠেকাতে)
const assertCanGrant = async (actor: IAuthUser, permissionIds: string[]) => {
    if (actor.type === "SUPER_ADMIN" || permissionIds.length === 0) return;

    const permissions = await prisma.permission.findMany({
        where: { id: { in: permissionIds } },
        select: { key: true },
    });

    const notAllowed = permissions.filter((p) => !actor.permissions.includes(p.key));
    if (notAllowed.length > 0) {
        throw ApiError.forbidden(
            `You cannot grant permissions you don't have: ${notAllowed.map((p) => p.key).join(", ")}`,
        );
    }
};

const validatePermissionIds = async (permissionIds: string[]) => {
    const unique = Array.from(new Set(permissionIds));
    if (unique.length === 0) return unique;

    const count = await prisma.permission.count({ where: { id: { in: unique } } });
    if (count !== unique.length) throw ApiError.badRequest("One or more permissions are invalid");

    return unique;
};

// role বানানোর checkbox-এর জন্য group অনুযায়ী সাজানো
const getAllPermissions = async () => {
    const permissions = await prisma.permission.findMany({
        select: { id: true, key: true, name: true, group: true },
        orderBy: [{ group: "asc" }, { key: "asc" }],
    });

    const grouped = permissions.reduce<Record<string, typeof permissions>>((acc, p) => {
        (acc[p.group] ||= []).push(p);
        return acc;
    }, {});

    return Object.entries(grouped).map(([group, items]) => ({ group, permissions: items }));
};

const getAllRoles = async () => {
    return prisma.role.findMany({
        include: roleInclude,
        orderBy: { createdAt: "desc" },
    });
};

// staff form-এর dropdown — শুধু id আর name
const getRoleOptions = async () => {
    return prisma.role.findMany({
        select: { id: true, name: true },
        orderBy: { name: "asc" },
    });
};

const getRoleById = async (id: string) => {
    const role = await prisma.role.findUnique({ where: { id }, include: roleInclude });
    if (!role) throw ApiError.notFound("Role not found");
    return role;
};

const createRole = async (
    actor: IAuthUser,
    payload: { name: string; description?: string; permissionIds: string[] },
) => {
    const exists = await prisma.role.findFirst({
        where: { name: { equals: payload.name, mode: "insensitive" } },
    });
    if (exists) throw ApiError.conflict("A role with this name already exists");

    const permissionIds = await validatePermissionIds(payload.permissionIds);
    await assertCanGrant(actor, permissionIds);

    return prisma.role.create({
        data: {
            name: payload.name,
            description: payload.description,
            permissions: { connect: permissionIds.map((id) => ({ id })) },
        },
        include: roleInclude,
    });
};

const updateRole = async (
    actor: IAuthUser,
    id: string,
    payload: { name?: string; description?: string | null; permissionIds?: string[] },
) => {
    const role = await prisma.role.findUnique({ where: { id } });
    if (!role) throw ApiError.notFound("Role not found");
    if (role.isSystem) throw ApiError.badRequest("System role cannot be modified");

    // নিজের role নিজে বদলানো যাবে না (নিজেকে বেশি ক্ষমতা দেওয়া ঠেকাতে)
    if (actor.type !== "SUPER_ADMIN" && actor.roleId === id) {
        throw ApiError.forbidden("You cannot modify your own role");
    }

    if (payload.name && payload.name.toLowerCase() !== role.name.toLowerCase()) {
        const exists = await prisma.role.findFirst({
            where: { name: { equals: payload.name, mode: "insensitive" }, id: { not: id } },
        });
        if (exists) throw ApiError.conflict("A role with this name already exists");
    }

    let permissionIds: string[] | undefined;
    if (payload.permissionIds) {
        permissionIds = await validatePermissionIds(payload.permissionIds);
        await assertCanGrant(actor, permissionIds);
    }

    return prisma.role.update({
        where: { id },
        data: {
            name: payload.name,
            description: payload.description,
            ...(permissionIds ? { permissions: { set: permissionIds.map((pid) => ({ id: pid })) } } : {}),
        },
        include: roleInclude,
    });
};

const deleteRole = async (id: string) => {
    const role = await prisma.role.findUnique({
        where: { id },
        include: { _count: { select: { users: true } } },
    });
    if (!role) throw ApiError.notFound("Role not found");
    if (role.isSystem) throw ApiError.badRequest("System role cannot be deleted");

    if (role._count.users > 0) {
        throw ApiError.badRequest(
            `Cannot delete: ${role._count.users} staff are assigned to this role. Reassign them first.`,
        );
    }

    // permission-এর দিকের roleIds থেকেও সরাতে আগে disconnect
    await prisma.role.update({ where: { id }, data: { permissions: { set: [] } } });

    return prisma.role.delete({ where: { id } });
};

export const roleService = {
    getAllPermissions,
    getAllRoles,
    getRoleOptions,
    getRoleById,
    createRole,
    updateRole,
    deleteRole,
};
