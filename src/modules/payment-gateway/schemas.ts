import { z } from "zod";

import { permissionScopeSchema } from "~/server/trpc/trpc";

export const getGatewayConfigSchema = permissionScopeSchema;
export const gatewayStatusSchema = permissionScopeSchema;

export const saveGatewayConfigSchema = permissionScopeSchema.extend({
  serverKey: z.string().trim().min(10).max(255).optional(),
  isProduction: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const testGatewayConnectionSchema = permissionScopeSchema.extend({
  serverKey: z.string().trim().min(10).max(255).optional(),
  isProduction: z.boolean().optional(),
});
