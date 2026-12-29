import { Prisma } from "~/generated/prisma/client";
import { addBillingCycle } from "~/lib/timezone";
import { withTransaction } from "~/server/db/transaction";
import type { BillingProvider } from "~/modules/billing/providers/types";

type VerifiedEvent = Awaited<ReturnType<BillingProvider["verifyWebhook"]>>;

export async function handleBillingWebhook(params: {
  provider: string;
  event: VerifiedEvent;
}) {
  const { provider, event } = params;

  return withTransaction(async (tx) => {
    const existing = await tx.billingWebhookEvent.findUnique({
      where: {
        provider_providerEventId: {
          provider,
          providerEventId: event.eventId,
        },
      },
    });
    if (existing) {
      return { duplicate: true, processed: true };
    }

    const record = await tx.billingWebhookEvent.create({
      data: {
        provider,
        providerEventId: event.eventId,
        eventType: event.type,
        payload: event.raw as Prisma.InputJsonValue,
      },
    });

    try {
      if (event.type === "payment.paid") {
        if (!event.invoiceNo) {
          throw new Error("invoiceNo wajib ada pada event payment.paid");
        }

        const invoice = await tx.billingInvoice.findUnique({
          where: { invoiceNo: event.invoiceNo },
          include: { subscription: true },
        });
        if (!invoice) {
          throw new Error(`Invoice ${event.invoiceNo} tidak ditemukan`);
        }

        const amount = event.amount
          ? new Prisma.Decimal(event.amount)
          : invoice.total;
        if (amount.lt(invoice.total)) {
          throw new Error("Nominal pembayaran kurang dari total invoice");
        }

        const existingPayment = await tx.billingPayment.findFirst({
          where: {
            provider,
            providerPaymentId: event.providerPaymentId,
          },
        });

        if (!existingPayment) {
          await tx.billingPayment.create({
            data: {
              invoiceId: invoice.id,
              merchantId: invoice.merchantId,
              provider,
              providerPaymentId: event.providerPaymentId,
              amount: invoice.total,
              status: "PAID",
              method: "GATEWAY",
              paidAt: event.paidAt ?? new Date(),
              rawPayload: event.raw as Prisma.InputJsonValue,
            },
          });
        } else if (existingPayment.status !== "PAID") {
          await tx.billingPayment.update({
            where: { id: existingPayment.id },
            data: { status: "PAID", paidAt: event.paidAt ?? new Date() },
          });
        }

        if (invoice.status === "OPEN") {
          const now = new Date();
          await tx.billingInvoice.update({
            where: { id: invoice.id },
            data: { status: "PAID", amountPaid: invoice.total, paidAt: now },
          });

          const currentSubscription = invoice.subscription;
          if (currentSubscription) {
            const samePlan =
              currentSubscription.planId === invoice.planId &&
              currentSubscription.billingCycle === invoice.billingCycle &&
              currentSubscription.currentPeriodEnd > now;
            await tx.subscription.update({
              where: { id: currentSubscription.id },
              data: {
                planId: invoice.planId,
                billingCycle: invoice.billingCycle,
                status: "ACTIVE",
                currentPeriodStart: samePlan
                  ? currentSubscription.currentPeriodStart
                  : now,
                currentPeriodEnd: samePlan
                  ? addBillingCycle(
                      currentSubscription.currentPeriodEnd,
                      invoice.billingCycle,
                    )
                  : addBillingCycle(now, invoice.billingCycle),
                trialEndsAt: null,
                pastDueSince: null,
                cancelAtPeriodEnd: false,
                canceledAt: null,
              },
            });
          } else {
            const created = await tx.subscription.create({
              data: {
                merchantId: invoice.merchantId,
                planId: invoice.planId,
                status: "ACTIVE",
                billingCycle: invoice.billingCycle,
                currentPeriodStart: now,
                currentPeriodEnd: addBillingCycle(now, invoice.billingCycle),
              },
            });
            await tx.billingInvoice.update({
              where: { id: invoice.id },
              data: { subscriptionId: created.id },
            });
          }
        }
      }

      await tx.billingWebhookEvent.update({
        where: { id: record.id },
        data: { processedAt: new Date() },
      });

      return { duplicate: false, processed: true };
    } catch (error) {
      await tx.billingWebhookEvent.update({
        where: { id: record.id },
        data: {
          error: error instanceof Error ? error.message : "Unknown error",
        },
      });
      throw error;
    }
  });
}
