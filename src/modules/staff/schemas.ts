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

export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
