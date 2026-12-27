import nodemailer from "nodemailer";
import { Resend } from "resend";

import { logger } from "~/server/logger";

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
  from?: string;
}

export interface MailResult {
  success: boolean;
  transport: "smtp" | "resend" | "log";
  id?: string;
}

function getSmtpConfig() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT ?? "587");
  const secure = String(process.env.SMTP_SECURE ?? "false") === "true";
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM ?? user;

  if (!host || !user || !pass || !from) return null;

  return { host, port, secure, auth: { user, pass }, from };
}

export async function sendMail(message: MailMessage): Promise<MailResult> {
  const smtp = getSmtpConfig();

  if (smtp) {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: smtp.auth,
    });

    const info = await transporter.sendMail({
      from: message.from ?? smtp.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });

    return { success: true, transport: "smtp", id: info.messageId };
  }

  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    const resend = new Resend(resendKey);
    const from =
      message.from ??
      process.env.SMTP_FROM ??
      "WarungKu <noreply@warungku.app>";
    const result = await resend.emails.send({
      from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });

    if (result.error) {
      throw new Error(result.error.message);
    }

    return { success: true, transport: "resend", id: result.data?.id };
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("Email service unavailable: no email provider configured");
  }

  logger.info(
    {
      mail: {
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      },
    },
    "Email not configured; logging message instead of sending",
  );

  return { success: true, transport: "log" };
}
