import { z } from "zod";
import { emailSchema, passwordSchema } from "~/schemas/auth";

export const authFormSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export type AuthFormSchema = z.infer<typeof authFormSchema>;

export const loginFormSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password wajib diisi"),
});

export type LoginFormSchema = z.infer<typeof loginFormSchema>;
