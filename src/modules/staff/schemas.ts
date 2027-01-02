import { z } from "zod";

import { permissionScopeSchema } from "~/server/trpc/trpc";

export const listMembersSchema = permissionScopeSchema;
export const listInvitationsSchema = permissionScopeSchema;
export const listRolesSchema = permissionScopeSchema;

export const inviteMemberSchema = permissionScopeSchema.extend({
  email: z.email("Format email tidak valid"),
  roleId: z.uuid(),
});

export const revokeInvitationSchema = permissionScopeSchema.extend({
  invitationId: z.uuid(),
});

export const acceptInvitationSchema = z.object({
  token: z.string().trim().min(10).max(200),
});

export const updateMemberRoleSchema = permissionScopeSchema.extend({
  memberId: z.uuid(),
  roleId: z.uuid(),
});

export const removeMemberSchema = permissionScopeSchema.extend({
  memberId: z.uuid(),
});

export const createRoleSchema = permissionScopeSchema.extend({
  code: z
    .string()
    .trim()
    .min(2, "Kode role minimal 2 karakter")
    .max(50)
    .regex(/^[A-Za-z0-9_]+$/, "Kode role hanya huruf, angka, dan _"),
  name: z.string().trim().min(2, "Nama role minimal 2 karakter").max(100),
  permissions: z.array(z.string()).min(1, "Pilih minimal satu permission"),
});

export const updateRoleSchema = permissionScopeSchema.extend({
  roleId: z.uuid(),
  name: z.string().trim().min(2).max(100).optional(),
  permissions: z.array(z.string()).min(1).optional(),
});

export const deleteRoleSchema = permissionScopeSchema.extend({
  roleId: z.uuid(),
});

export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
