import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";

import { env } from "~/env";
import { db } from "~/server/db";
import { sendMail } from "~/server/email/mailer";

if (
  env.NODE_ENV === "production" &&
  env.BETTER_AUTH_SECRET.includes("change-me")
) {
  throw new Error(
    "Missing BETTER_AUTH_SECRET. Set a strong secret (min 32 chars) for production.",
  );
}

const emailButtonStyle =
  "background:#4f46e5;color:#fff;padding:12px 18px;text-decoration:none;border-radius:8px;display:inline-block;";

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: prismaAdapter(db, {
    provider: "postgresql",
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    requireEmailVerification: true,
    sendResetPassword: async ({ user, url }) => {
      await sendMail({
        to: user.email,
        subject: "Reset Password Akun Kasirium",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #4f46e5;">Kasirium Security</h1>
            <p>Kami menerima permintaan untuk mereset password akun Anda.</p>
            <div style="margin: 24px 0;">
              <a href="${url}" style="${emailButtonStyle}">Reset Password</a>
            </div>
            <p>Link ini hanya berlaku terbatas. Jika Anda tidak meminta reset password, abaikan email ini.</p>
          </div>
        `,
        text: `Reset password Kasirium: ${url}`,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: false,
    sendVerificationEmail: async ({ user, url }) => {
      await sendMail({
        to: user.email,
        subject: "Verifikasi Email Akun Kasirium",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #4f46e5;">Kasirium Security</h1>
            <p>Terima kasih sudah mendaftar. Klik tombol di bawah untuk memverifikasi email akun Anda.</p>
            <div style="margin: 24px 0;">
              <a href="${url}" style="${emailButtonStyle}">Verifikasi Email</a>
            </div>
            <p>Jika tombol tidak berfungsi, buka link ini:</p>
            <p style="font-size: 14px; word-break: break-all;"><a href="${url}">${url}</a></p>
          </div>
        `,
        text: `Verifikasi email Kasirium: ${url}`,
      });
    },
  },
  user: {
    additionalFields: {
      username: {
        type: "string",
        required: false,
      },
      phone: {
        type: "string",
        required: false,
      },
      isActive: {
        type: "boolean",
        required: false,
        defaultValue: true,
        input: false,
      },
      isPlatformAdmin: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
      lastLoginAt: {
        type: "date",
        required: false,
        input: false,
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  plugins: [
    twoFactor({
      issuer: "Kasirium",
    }),
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
