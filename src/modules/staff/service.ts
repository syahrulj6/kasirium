import crypto from "node:crypto";

import { env } from "~/env";
import { db } from "~/server/db";
import { withTransaction } from "~/server/db/transaction";
import { AppError } from "~/server/errors";
import { recordActivity, recordAudit } from "~/server/audit";
import { sendMail } from "~/server/email/mailer";
import { logger } from "~/server/logger";
import {
  assertFeature,
  assertLimit,
  assertWritable,
} from "~/modules/billing/entitlement";
import { createNotification } from "~/modules/notification/service";
import { isPermissionCode, PERMISSION_CODES } from "~/server/auth/permissions";
import type { InviteMemberInput } from "~/modules/staff/schemas";

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function listRoles(params: { merchantId: string }) {
  const roles = await db.role.findMany({
    where: {
      OR: [{ merchantId: null }, { merchantId: params.merchantId }],
    },
    include: {
      rolePermissions: {
        include: { permission: { select: { code: true } } },
      },
    },
    orderBy: [{ isSystem: "desc" }, { name: "asc" }],
  });

  return roles.map((role) => ({
    id: role.id,
    merchantId: role.merchantId,
    code: role.code,
    name: role.name,
    isSystem: role.isSystem,
    permissions: role.rolePermissions.map((rp) => rp.permission.code),
  }));
}

export function listPermissionCatalog() {
  return PERMISSION_CODES.map((code) => ({ code }));
}

function assertPermissionCodes(codes: string[]): string[] {
  const invalid = codes.filter((code) => !isPermissionCode(code));
  if (invalid.length > 0) {
    throw new AppError(
      "BAD_REQUEST",
      `Permission tidak valid: ${invalid.join(", ")}`,
    );
  }
  return [...new Set(codes)];
}

export async function createCustomRole(params: {
  merchantId: string;
  callerRoleCode: string;
  userId: string;
  headers: Headers;
  input: { code: string; name: string; permissions: string[] };
}) {
  const { merchantId, callerRoleCode, userId, headers, input } = params;
  if (callerRoleCode !== "OWNER") {
    throw new AppError("FORBIDDEN", "Hanya Owner yang dapat mengelola role", {
      httpStatus: 403,
    });
  }
  await assertWritable(merchantId);
  await assertFeature(
    merchantId,
    "custom_role",
    "Role kustom memerlukan plan Pro",
  );
  const permissions = assertPermissionCodes(input.permissions);
  const code = input.code.trim().toUpperCase();

  return withTransaction(async (tx) => {
    const duplicate = await tx.role.findUnique({
      where: { merchantId_code: { merchantId, code } },
      select: { id: true },
    });
    if (duplicate) {
      throw new AppError("CONFLICT", "Kode role sudah digunakan", {
        httpStatus: 409,
      });
    }

    const permissionRows = await tx.permission.findMany({
      where: { code: { in: permissions } },
      select: { id: true, code: true },
    });
    if (permissionRows.length !== permissions.length) {
      throw new AppError("BAD_REQUEST", "Permission tidak ditemukan");
    }

    const role = await tx.role.create({
      data: {
        merchantId,
        code,
        name: input.name,
        isSystem: false,
        rolePermissions: {
          create: permissionRows.map((permission) => ({
            permissionId: permission.id,
          })),
        },
      },
    });

    await recordAudit(tx, {
      merchantId,
      actorUserId: userId,
      action: "role.created",
      entityType: "Role",
      entityId: role.id,
      afterData: { code, name: input.name, permissions },
      headers,
    });

    return { id: role.id };
  });
}

export async function updateCustomRole(params: {
  merchantId: string;
  callerRoleCode: string;
  userId: string;
  headers: Headers;
  input: { roleId: string; name?: string; permissions?: string[] };
}) {
  const { merchantId, callerRoleCode, userId, headers, input } = params;
  if (callerRoleCode !== "OWNER") {
    throw new AppError("FORBIDDEN", "Hanya Owner yang dapat mengelola role", {
      httpStatus: 403,
    });
  }
  await assertWritable(merchantId);
  await assertFeature(
    merchantId,
    "custom_role",
    "Role kustom memerlukan plan Pro",
  );
  const permissions = input.permissions
    ? assertPermissionCodes(input.permissions)
    : undefined;

  return withTransaction(async (tx) => {
    const existing = await tx.role.findFirst({
      where: { id: input.roleId },
      include: {
        rolePermissions: {
          include: { permission: { select: { code: true } } },
        },
      },
    });
    if (
      !existing ||
      (existing.merchantId && existing.merchantId !== merchantId)
    ) {
      throw new AppError("NOT_FOUND", "Role tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (existing.isSystem) {
      throw new AppError("BAD_REQUEST", "Role sistem tidak dapat diubah");
    }

    let permissionRows: Array<{ id: string }> | undefined;
    if (permissions) {
      permissionRows = await tx.permission.findMany({
        where: { code: { in: permissions } },
        select: { id: true },
      });
      if (permissionRows.length !== permissions.length) {
        throw new AppError("BAD_REQUEST", "Permission tidak ditemukan");
      }
    }

    if (input.name !== undefined) {
      await tx.role.update({
        where: { id: existing.id },
        data: { name: input.name },
      });
    }

    if (permissionRows) {
      await tx.rolePermission.deleteMany({ where: { roleId: existing.id } });
      await tx.rolePermission.createMany({
        data: permissionRows.map((permission) => ({
          roleId: existing.id,
          permissionId: permission.id,
        })),
      });
    }

    await recordAudit(tx, {
      merchantId,
      actorUserId: userId,
      action: "role.updated",
      entityType: "Role",
      entityId: existing.id,
      beforeData: {
        name: existing.name,
        permissions: existing.rolePermissions.map((rp) => rp.permission.code),
      },
      afterData: {
        name: input.name ?? existing.name,
        permissions:
          permissions ??
          existing.rolePermissions.map((rp) => rp.permission.code),
      },
      headers,
    });

    return { id: existing.id };
  });
}

export async function deleteCustomRole(params: {
  merchantId: string;
  callerRoleCode: string;
  userId: string;
  headers: Headers;
  roleId: string;
}) {
  const { merchantId, callerRoleCode, userId, headers, roleId } = params;
  if (callerRoleCode !== "OWNER") {
    throw new AppError("FORBIDDEN", "Hanya Owner yang dapat mengelola role", {
      httpStatus: 403,
    });
  }
  await assertWritable(merchantId);
  await assertFeature(
    merchantId,
    "custom_role",
    "Role kustom memerlukan plan Pro",
  );

  return withTransaction(async (tx) => {
    const role = await tx.role.findFirst({
      where: { id: roleId },
      include: { _count: { select: { members: true } } },
    });
    if (!role || (role.merchantId && role.merchantId !== merchantId)) {
      throw new AppError("NOT_FOUND", "Role tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (role.isSystem) {
      throw new AppError("BAD_REQUEST", "Role sistem tidak dapat dihapus");
    }
    if (role._count.members > 0) {
      throw new AppError(
        "CONFLICT",
        "Role masih digunakan oleh member. Pindahkan member sebelum menghapus.",
        { httpStatus: 409 },
      );
    }

    await tx.role.delete({ where: { id: role.id } });
    await recordAudit(tx, {
      merchantId,
      actorUserId: userId,
      action: "role.deleted",
      entityType: "Role",
      entityId: role.id,
      beforeData: { code: role.code, name: role.name },
      headers,
    });
    return { id: role.id };
  });
}

export async function listMembers(params: { merchantId: string }) {
  const members = await db.member.findMany({
    where: { merchantId: params.merchantId },
    include: {
      user: { select: { id: true, name: true, email: true, username: true } },
      role: { select: { id: true, code: true, name: true } },
      outlet: { select: { id: true, name: true, code: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return members.map((member) => ({
    id: member.id,
    userId: member.userId,
    userName: member.user.name,
    userEmail: member.user.email,
    status: member.status,
    roleId: member.roleId,
    roleCode: member.role.code,
    roleName: member.role.name,
    outletId: member.outletId,
    outletName: member.outlet?.name ?? null,
    joinedAt: member.joinedAt,
    createdAt: member.createdAt,
  }));
}

export async function listInvitations(params: { merchantId: string }) {
  const invitations = await db.invitation.findMany({
    where: { merchantId: params.merchantId },
    include: {
      role: { select: { id: true, code: true, name: true } },
      outlet: { select: { id: true, name: true, code: true } },
      invitedBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const now = new Date();

  return invitations.map((invitation) => ({
    id: invitation.id,
    email: invitation.email,
    roleId: invitation.roleId,
    roleCode: invitation.role.code,
    roleName: invitation.role.name,
    outletId: invitation.outletId,
    outletName: invitation.outlet?.name ?? null,
    status:
      invitation.status === "PENDING" && invitation.expiresAt <= now
        ? "EXPIRED"
        : invitation.status,
    expiresAt: invitation.expiresAt,
    invitedByName: invitation.invitedBy.name,
    createdAt: invitation.createdAt,
  }));
}

export async function createInvitation(params: {
  merchantId: string;
  callerRoleCode: string;
  userId: string;
  headers: Headers;
  input: InviteMemberInput;
}) {
  const { merchantId, callerRoleCode, userId, headers, input } = params;
  const email = input.email.trim().toLowerCase();
  await assertWritable(merchantId);
  const memberCount = await db.member.count({
    where: { merchantId, status: "ACTIVE" },
  });
  await assertLimit(merchantId, "member_limit", memberCount, 1);

  const result = await withTransaction(async (tx) => {
    const role = await tx.role.findFirst({
      where: {
        id: input.roleId,
        OR: [{ merchantId: null }, { merchantId }],
      },
      select: { id: true, code: true, name: true },
    });
    if (!role) {
      throw new AppError("NOT_FOUND", "Role tidak ditemukan", {
        httpStatus: 404,
      });
    }

    if (role.code === "OWNER" && callerRoleCode !== "OWNER") {
      throw new AppError(
        "FORBIDDEN",
        "Hanya Owner yang dapat mengundang role Owner",
        { httpStatus: 403 },
      );
    }

    if (input.outletId) {
      const outlet = await tx.outlet.findFirst({
        where: { id: input.outletId, merchantId, deletedAt: null },
        select: { id: true },
      });
      if (!outlet) {
        throw new AppError("NOT_FOUND", "Outlet tidak ditemukan", {
          httpStatus: 404,
        });
      }
    }

    const existingUser = await tx.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) {
      const existingMember = await tx.member.findFirst({
        where: { merchantId, userId: existingUser.id },
        select: { id: true },
      });
      if (existingMember) {
        throw new AppError(
          "CONFLICT",
          "Pengguna sudah menjadi member merchant ini",
          { httpStatus: 409 },
        );
      }
    }

    const pendingInvitation = await tx.invitation.findFirst({
      where: {
        merchantId,
        email,
        status: "PENDING",
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    if (pendingInvitation) {
      throw new AppError(
        "CONFLICT",
        "Undangan aktif untuk email tersebut sudah ada",
        { httpStatus: 409 },
      );
    }

    const token = crypto.randomBytes(32).toString("base64url");
    const invitation = await tx.invitation.create({
      data: {
        merchantId,
        outletId: input.outletId ?? null,
        email,
        roleId: role.id,
        tokenHash: hashToken(token),
        status: "PENDING",
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        invitedByUserId: userId,
      },
    });

    await recordActivity(tx, {
      merchantId,
      outletId: input.outletId ?? null,
      type: "MEMBER_INVITED",
      description: `Undangan dikirim ke ${email} sebagai ${role.name}`,
      actorUserId: userId,
    });
    await recordAudit(tx, {
      merchantId,
      outletId: input.outletId ?? null,
      actorUserId: userId,
      action: "member.invited",
      entityType: "Invitation",
      entityId: invitation.id,
      afterData: { email, roleCode: role.code },
      headers,
    });

    return { invitation, role, token };
  });

  const inviteUrl = `${env.NEXT_PUBLIC_BASE_URL}/invitations/accept?token=${result.token}`;

  try {
    await sendMail({
      to: email,
      subject: "Undangan Bergabung ke Kasirium",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h1 style="color: #4f46e5;">Undangan Kasirium</h1>
          <p>Anda diundang untuk bergabung sebagai <strong>${result.role.name}</strong>.</p>
          <div style="margin: 24px 0;">
            <a href="${inviteUrl}" style="background:#4f46e5;color:#fff;padding:12px 18px;text-decoration:none;border-radius:8px;display:inline-block;">Terima Undangan</a>
          </div>
          <p>Jika tombol tidak berfungsi, buka link ini:</p>
          <p style="font-size: 14px; word-break: break-all;">${inviteUrl}</p>
          <p>Link ini berlaku selama 7 hari.</p>
        </div>
      `,
      text: `Terima undangan Kasirium: ${inviteUrl}`,
    });
  } catch (error) {
    logger.error({ err: error, email }, "Failed to send invitation email");
  }

  return {
    id: result.invitation.id,
    expiresAt: result.invitation.expiresAt,
    inviteUrl: env.NODE_ENV !== "production" ? inviteUrl : undefined,
  };
}

export async function revokeInvitation(params: {
  merchantId: string;
  invitationId: string;
  userId: string;
  headers: Headers;
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    const invitation = await tx.invitation.findFirst({
      where: { id: params.invitationId, merchantId: params.merchantId },
    });
    if (!invitation) {
      throw new AppError("NOT_FOUND", "Undangan tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (invitation.status !== "PENDING") {
      throw new AppError("CONFLICT", "Undangan tidak dapat dibatalkan", {
        httpStatus: 409,
      });
    }

    await tx.invitation.update({
      where: { id: invitation.id },
      data: { status: "REVOKED" },
    });

    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "member.invitation_revoked",
      entityType: "Invitation",
      entityId: invitation.id,
      beforeData: { status: invitation.status },
      afterData: { status: "REVOKED" },
      headers: params.headers,
    });

    return { id: invitation.id };
  });
}

export async function acceptInvitation(params: {
  token: string;
  userId: string;
  userEmail: string;
  headers: Headers;
}) {
  const tokenHash = hashToken(params.token);

  return withTransaction(async (tx) => {
    const invitation = await tx.invitation.findUnique({
      where: { tokenHash },
      include: {
        merchant: {
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            deletedAt: true,
          },
        },
        role: { select: { id: true, code: true, name: true } },
      },
    });

    if (!invitation) {
      throw new AppError(
        "BAD_REQUEST",
        "Undangan tidak valid atau sudah digunakan",
      );
    }

    if (invitation.status !== "PENDING") {
      throw new AppError(
        "BAD_REQUEST",
        "Undangan tidak valid atau sudah digunakan",
      );
    }

    if (invitation.expiresAt <= new Date()) {
      await tx.invitation.update({
        where: { id: invitation.id },
        data: { status: "EXPIRED" },
      });
      throw new AppError("BAD_REQUEST", "Undangan sudah kedaluwarsa");
    }

    if (invitation.email.toLowerCase() !== params.userEmail.toLowerCase()) {
      throw new AppError(
        "FORBIDDEN",
        "Email akun tidak sesuai dengan email undangan",
        { httpStatus: 403 },
      );
    }

    if (
      invitation.merchant.status !== "ACTIVE" ||
      invitation.merchant.deletedAt
    ) {
      throw new AppError("BAD_REQUEST", "Merchant tidak aktif");
    }

    const existingMember = await tx.member.findFirst({
      where: {
        merchantId: invitation.merchantId,
        userId: params.userId,
        outletId: invitation.outletId,
      },
      select: { id: true },
    });

    if (existingMember) {
      await tx.member.update({
        where: { id: existingMember.id },
        data: {
          roleId: invitation.roleId,
          status: "ACTIVE",
          joinedAt: new Date(),
        },
      });
    } else {
      await assertWritable(invitation.merchantId);
      const memberCount = await tx.member.count({
        where: { merchantId: invitation.merchantId, status: "ACTIVE" },
      });
      await assertLimit(invitation.merchantId, "member_limit", memberCount, 1);
      await tx.member.create({
        data: {
          merchantId: invitation.merchantId,
          userId: params.userId,
          roleId: invitation.roleId,
          outletId: invitation.outletId,
          status: "ACTIVE",
          joinedAt: new Date(),
          invitedByUserId: invitation.invitedByUserId,
        },
      });
    }

    await tx.invitation.update({
      where: { id: invitation.id },
      data: {
        status: "ACCEPTED",
        acceptedByUserId: params.userId,
        acceptedAt: new Date(),
      },
    });

    await recordActivity(tx, {
      merchantId: invitation.merchantId,
      outletId: invitation.outletId,
      type: "MEMBER_JOINED",
      description: `${params.userEmail} bergabung sebagai ${invitation.role.name}`,
      actorUserId: params.userId,
    });
    await recordAudit(tx, {
      merchantId: invitation.merchantId,
      outletId: invitation.outletId,
      actorUserId: params.userId,
      action: "member.joined",
      entityType: "Invitation",
      entityId: invitation.id,
      afterData: {
        email: invitation.email,
        roleCode: invitation.role.code,
      },
      headers: params.headers,
    });
    await createNotification(tx, {
      merchantId: invitation.merchantId,
      userId: invitation.invitedByUserId,
      type: "MEMBER_JOINED",
      title: "Undangan diterima",
      body: `${params.userEmail} bergabung sebagai ${invitation.role.name}.`,
    });

    return {
      merchantId: invitation.merchantId,
      merchantSlug: invitation.merchant.slug,
    };
  });
}

export async function updateMemberRole(params: {
  merchantId: string;
  memberId: string;
  roleId: string;
  callerRoleCode: string;
  userId: string;
  headers: Headers;
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    const member = await tx.member.findFirst({
      where: { id: params.memberId, merchantId: params.merchantId },
      include: { role: { select: { id: true, code: true, name: true } } },
    });
    if (!member) {
      throw new AppError("NOT_FOUND", "Member tidak ditemukan", {
        httpStatus: 404,
      });
    }

    const role = await tx.role.findFirst({
      where: {
        id: params.roleId,
        OR: [{ merchantId: null }, { merchantId: params.merchantId }],
      },
      select: { id: true, code: true, name: true },
    });
    if (!role) {
      throw new AppError("NOT_FOUND", "Role tidak ditemukan", {
        httpStatus: 404,
      });
    }

    if (
      (member.role.code === "OWNER" || role.code === "OWNER") &&
      params.callerRoleCode !== "OWNER"
    ) {
      throw new AppError(
        "FORBIDDEN",
        "Hanya Owner yang dapat mengubah role Owner",
        { httpStatus: 403 },
      );
    }

    if (member.role.code === "OWNER" && role.code !== "OWNER") {
      const ownerCount = await tx.member.count({
        where: {
          merchantId: params.merchantId,
          status: "ACTIVE",
          role: { code: "OWNER" },
        },
      });
      if (ownerCount <= 1) {
        throw new AppError(
          "BAD_REQUEST",
          "Owner terakhir tidak dapat diturunkan",
        );
      }
    }

    await tx.member.update({
      where: { id: member.id },
      data: { roleId: role.id },
    });

    await recordActivity(tx, {
      merchantId: params.merchantId,
      type: "MEMBER_ROLE_UPDATED",
      description: `Role member diubah menjadi ${role.name}`,
      actorUserId: params.userId,
    });
    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "member.role_updated",
      entityType: "Member",
      entityId: member.id,
      beforeData: { roleCode: member.role.code },
      afterData: { roleCode: role.code },
      headers: params.headers,
    });

    return { id: member.id };
  });
}

export async function removeMember(params: {
  merchantId: string;
  memberId: string;
  callerRoleCode: string;
  userId: string;
  headers: Headers;
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    const member = await tx.member.findFirst({
      where: { id: params.memberId, merchantId: params.merchantId },
      include: { role: { select: { code: true, name: true } } },
    });
    if (!member) {
      throw new AppError("NOT_FOUND", "Member tidak ditemukan", {
        httpStatus: 404,
      });
    }

    if (member.role.code === "OWNER") {
      if (params.callerRoleCode !== "OWNER") {
        throw new AppError(
          "FORBIDDEN",
          "Hanya Owner yang dapat menghapus Owner",
          {
            httpStatus: 403,
          },
        );
      }
      const ownerCount = await tx.member.count({
        where: {
          merchantId: params.merchantId,
          status: "ACTIVE",
          role: { code: "OWNER" },
        },
      });
      if (ownerCount <= 1) {
        throw new AppError("BAD_REQUEST", "Owner terakhir tidak dapat dihapus");
      }
    }

    await tx.member.delete({ where: { id: member.id } });
    await tx.session.deleteMany({ where: { userId: member.userId } });

    await recordActivity(tx, {
      merchantId: params.merchantId,
      type: "MEMBER_REMOVED",
      description: `Member dengan role ${member.role.name} dihapus`,
      actorUserId: params.userId,
    });
    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "member.removed",
      entityType: "Member",
      entityId: member.id,
      beforeData: { userId: member.userId, roleCode: member.role.code },
      headers: params.headers,
    });

    return { id: member.id };
  });
}
