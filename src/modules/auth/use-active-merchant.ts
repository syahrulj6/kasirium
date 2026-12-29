"use client";

import { useEffect, useState } from "react";

import { api } from "~/trpc/react";

const MERCHANT_KEY = "kasirium.merchantId";
const OUTLET_KEY = "kasirium.outletId";

export function useActiveMerchant() {
  const me = api.auth.me.useQuery();
  const memberships = me.data?.memberships ?? [];
  const [storedMerchantId, setStoredMerchantId] = useState<string | null>(() =>
    typeof window === "undefined"
      ? null
      : window.localStorage.getItem(MERCHANT_KEY),
  );
  const [storedOutletId, setStoredOutletId] = useState<string | null>(() =>
    typeof window === "undefined"
      ? null
      : window.localStorage.getItem(OUTLET_KEY),
  );

  const membership =
    memberships.find((item) => item.merchantId === storedMerchantId) ??
    memberships[0] ??
    null;

  const updateMerchant = (id: string) => {
    setStoredMerchantId(id);
    setStoredOutletId(null);
    window.localStorage.setItem(MERCHANT_KEY, id);
    window.localStorage.removeItem(OUTLET_KEY);
  };

  const updateOutlet = (id: string | null) => {
    setStoredOutletId(id);
    if (id) window.localStorage.setItem(OUTLET_KEY, id);
    else window.localStorage.removeItem(OUTLET_KEY);
  };

  const outletsQuery = api.merchant.outlets.useQuery(
    { merchantId: membership?.merchantId ?? "" },
    { enabled: Boolean(membership?.merchantId) },
  );

  const outlets = outletsQuery.data ?? [];
  const availableOutlets = membership?.outletId
    ? outlets.filter((outlet) => outlet.id === membership.outletId)
    : outlets;

  const activeOutlet =
    availableOutlets.find((outlet) => outlet.id === storedOutletId) ??
    availableOutlets.find((outlet) => outlet.isDefault) ??
    availableOutlets[0] ??
    null;

  useEffect(() => {
    if (activeOutlet && activeOutlet.id !== storedOutletId) {
      window.localStorage.setItem(OUTLET_KEY, activeOutlet.id);
    }
  }, [activeOutlet, storedOutletId]);

  return {
    me,
    memberships,
    membership,
    merchantId: membership?.merchantId ?? null,
    outletId: activeOutlet?.id ?? membership?.outletId ?? null,
    activeOutlet,
    outlets: availableOutlets,
    selectMerchant: updateMerchant,
    selectOutlet: updateOutlet,
    can: (permission: string) =>
      membership?.permissions.includes(permission) ?? false,
  };
}
