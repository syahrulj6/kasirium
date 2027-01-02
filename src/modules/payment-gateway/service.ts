import { db } from "~/server/db";
import { AppError } from "~/server/errors";
import { recordAudit } from "~/server/audit";
import { decryptSecret, encryptSecret } from "~/server/crypto";
import { assertWritable } from "~/modules/billing/entitlement";
import { checkMidtransServerKey } from "~/modules/payment-gateway/midtrans";
import { withTransaction } from "~/server/db/transaction";

const PROVIDER = "MIDTRANS";

export async function getGatewayConfig(params: { merchantId: string }) {
  const config = await db.merchantPaymentGateway.findUnique({
    where: {
      merchantId_provider: {
        merchantId: params.merchantId,
        provider: PROVIDER,
      },
    },
  });

  if (!config) {
    return {
      configured: false,
      provider: PROVIDER,
      isProduction: false,
      isActive: false,
      maskedServerKey: null,
    };
  }

  let maskedServerKey: string | null = null;
  try {
    const serverKey = decryptSecret(config.serverKeyEncrypted);
    maskedServerKey = `••••••••${serverKey.slice(-4)}`;
  } catch {
    maskedServerKey = "••••••••";
  }

  return {
    configured: true,
    provider: PROVIDER,
    isProduction: config.isProduction,
    isActive: config.isActive,
    maskedServerKey,
  };
}

export async function getGatewayStatus(params: { merchantId: string }) {
  const config = await db.merchantPaymentGateway.findUnique({
    where: {
      merchantId_provider: {
        merchantId: params.merchantId,
        provider: PROVIDER,
      },
    },
    select: { isActive: true, serverKeyEncrypted: true },
  });
  return {
    provider: PROVIDER,
    configured: Boolean(config?.isActive && config.serverKeyEncrypted),
  };
}

export async function saveGatewayConfig(params: {
  merchantId: string;
  userId: string;
  headers: Headers;
  input: { serverKey?: string; isProduction: boolean; isActive: boolean };
}) {
  const { merchantId, userId, headers, input } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const existing = await tx.merchantPaymentGateway.findUnique({
      where: {
        merchantId_provider: { merchantId, provider: PROVIDER },
      },
    });

    const serverKey = input.serverKey?.trim();
    if (!existing && !serverKey) {
      throw new AppError("BAD_REQUEST", "Server Key Midtrans wajib diisi");
    }

    const encrypted = serverKey
      ? encryptSecret(serverKey)
      : existing!.serverKeyEncrypted;

    const config = await tx.merchantPaymentGateway.upsert({
      where: {
        merchantId_provider: { merchantId, provider: PROVIDER },
      },
      update: {
        serverKeyEncrypted: encrypted,
        isProduction: input.isProduction,
        isActive: input.isActive,
      },
      create: {
        merchantId,
        provider: PROVIDER,
        serverKeyEncrypted: encrypted,
        isProduction: input.isProduction,
        isActive: input.isActive,
      },
    });

    await recordAudit(tx, {
      merchantId,
      actorUserId: userId,
      action: "payment_gateway.updated",
      entityType: "MerchantPaymentGateway",
      entityId: config.id,
      afterData: {
        provider: PROVIDER,
        isProduction: config.isProduction,
        isActive: config.isActive,
        serverKeyUpdated: Boolean(serverKey),
      },
      headers,
    });

    return {
      configured: true,
      isProduction: config.isProduction,
      isActive: config.isActive,
      maskedServerKey: serverKey
        ? `••••••••${serverKey.slice(-4)}`
        : "••••••••",
    };
  });
}

export async function testGatewayConnection(params: {
  merchantId: string;
  input: { serverKey?: string; isProduction?: boolean };
}) {
  const existing = await db.merchantPaymentGateway.findUnique({
    where: {
      merchantId_provider: {
        merchantId: params.merchantId,
        provider: PROVIDER,
      },
    },
  });

  let serverKey = params.input.serverKey?.trim();
  if (!serverKey && existing) {
    try {
      serverKey = decryptSecret(existing.serverKeyEncrypted);
    } catch {
      throw new AppError("BAD_REQUEST", "Server key tersimpan tidak valid");
    }
  }
  if (!serverKey) {
    throw new AppError("BAD_REQUEST", "Server Key Midtrans belum diisi");
  }

  return checkMidtransServerKey({
    serverKey,
    isProduction: params.input.isProduction ?? existing?.isProduction ?? false,
  });
}

export async function getActiveMerchantGatewayConfig(merchantId: string) {
  const config = await db.merchantPaymentGateway.findUnique({
    where: {
      merchantId_provider: { merchantId, provider: PROVIDER },
    },
  });
  if (!config?.isActive) return null;
  try {
    const serverKey = decryptSecret(config.serverKeyEncrypted);
    return { serverKey, isProduction: config.isProduction };
  } catch {
    throw new AppError(
      "BAD_REQUEST",
      "Konfigurasi Midtrans merchant tidak valid. Simpan ulang server key.",
    );
  }
}
