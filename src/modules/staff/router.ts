import {
  createTRPCRouter,
  merchantProcedure,
  protectedProcedure,
} from "~/server/trpc/trpc";
import {
  acceptInvitationSchema,
  createRoleSchema,
  deleteRoleSchema,
  inviteMemberSchema,
  listInvitationsSchema,
  listMembersSchema,
  listRolesSchema,
  removeMemberSchema,
  revokeInvitationSchema,
  updateMemberRoleSchema,
  updateRoleSchema,
} from "~/modules/staff/schemas";
import {
  acceptInvitation,
  createCustomRole,
  createInvitation,
  deleteCustomRole,
  listInvitations,
  listMembers,
  listPermissionCatalog,
  listRoles,
  removeMember,
  revokeInvitation,
  updateCustomRole,
  updateMemberRole,
} from "~/modules/staff/service";

export const staffRouter = createTRPCRouter({
  listRoles: merchantProcedure("member.manage")
    .input(listRolesSchema)
    .query(({ input }) => listRoles({ merchantId: input.merchantId })),

  permissionsCatalog: merchantProcedure("role.manage")
    .input(listRolesSchema)
    .query(() => listPermissionCatalog()),

  createRole: merchantProcedure("role.manage")
    .input(createRoleSchema)
    .mutation(({ ctx, input }) =>
      createCustomRole({
        merchantId: input.merchantId,
        callerRoleCode: ctx.membership.roleCode,
        userId: ctx.user.id,
        headers: ctx.headers,
        input: {
          code: input.code,
          name: input.name,
          permissions: input.permissions,
        },
      }),
    ),

  updateRole: merchantProcedure("role.manage")
    .input(updateRoleSchema)
    .mutation(({ ctx, input }) =>
      updateCustomRole({
        merchantId: input.merchantId,
        callerRoleCode: ctx.membership.roleCode,
        userId: ctx.user.id,
        headers: ctx.headers,
        input: {
          roleId: input.roleId,
          name: input.name,
          permissions: input.permissions,
        },
      }),
    ),

  deleteRole: merchantProcedure("role.manage")
    .input(deleteRoleSchema)
    .mutation(({ ctx, input }) =>
      deleteCustomRole({
        merchantId: input.merchantId,
        callerRoleCode: ctx.membership.roleCode,
        userId: ctx.user.id,
        headers: ctx.headers,
        roleId: input.roleId,
      }),
    ),

  listMembers: merchantProcedure("member.manage")
    .input(listMembersSchema)
    .query(({ input }) => listMembers({ merchantId: input.merchantId })),

  listInvitations: merchantProcedure("member.manage")
    .input(listInvitationsSchema)
    .query(({ input }) => listInvitations({ merchantId: input.merchantId })),

  invite: merchantProcedure("member.manage")
    .input(inviteMemberSchema)
    .mutation(({ ctx, input }) =>
      createInvitation({
        merchantId: input.merchantId,
        callerRoleCode: ctx.membership.roleCode,
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),

  revokeInvitation: merchantProcedure("member.manage")
    .input(revokeInvitationSchema)
    .mutation(({ ctx, input }) =>
      revokeInvitation({
        merchantId: input.merchantId,
        invitationId: input.invitationId,
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),

  acceptInvitation: protectedProcedure
    .input(acceptInvitationSchema)
    .mutation(({ ctx, input }) =>
      acceptInvitation({
        token: input.token,
        userId: ctx.user.id,
        userEmail: ctx.user.email,
        headers: ctx.headers,
      }),
    ),

  updateMemberRole: merchantProcedure("member.manage")
    .input(updateMemberRoleSchema)
    .mutation(({ ctx, input }) =>
      updateMemberRole({
        merchantId: input.merchantId,
        memberId: input.memberId,
        roleId: input.roleId,
        callerRoleCode: ctx.membership.roleCode,
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),

  removeMember: merchantProcedure("member.manage")
    .input(removeMemberSchema)
    .mutation(({ ctx, input }) =>
      removeMember({
        merchantId: input.merchantId,
        memberId: input.memberId,
        callerRoleCode: ctx.membership.roleCode,
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),
});
