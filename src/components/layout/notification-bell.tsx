"use client";

import Link from "next/link";
import { Bell } from "lucide-react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { api } from "~/trpc/react";

export function NotificationBell({
  merchantId,
}: {
  merchantId: string | null;
}) {
  const utils = api.useUtils();
  const notifications = api.notification.list.useQuery(
    { merchantId: merchantId ?? "", limit: 10 },
    { enabled: Boolean(merchantId), refetchInterval: 60_000 },
  );
  const markRead = api.notification.markRead.useMutation({
    onSuccess: async () => {
      await utils.notification.list.invalidate();
    },
  });
  const markAllRead = api.notification.markAllRead.useMutation({
    onSuccess: async () => {
      await utils.notification.list.invalidate();
    },
  });

  if (!merchantId) return null;

  const unreadCount = notifications.data?.unreadCount ?? 0;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label="Notifikasi"
        >
          <Bell className="size-5" />
          {unreadCount > 0 && (
            <Badge className="absolute -top-1 -right-1 h-4 min-w-4 justify-center px-1 text-[10px]">
              {unreadCount > 99 ? "99+" : unreadCount}
            </Badge>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <div className="flex items-center justify-between px-2 py-1.5">
          <span className="text-sm font-semibold">Notifikasi</span>
          {unreadCount > 0 && (
            <button
              type="button"
              className="text-xs text-primary hover:underline"
              onClick={() => markAllRead.mutate({ merchantId })}
            >
              Tandai semua dibaca
            </button>
          )}
        </div>
        <DropdownMenuSeparator />
        {notifications.data?.items.length === 0 ? (
          <p className="px-2 py-4 text-center text-sm text-muted-foreground">
            Belum ada notifikasi.
          </p>
        ) : (
          notifications.data?.items.map((notification) => (
            <DropdownMenuItem
              key={notification.id}
              className="flex flex-col items-start gap-0.5 py-2"
              onClick={() => {
                if (!notification.readAt) {
                  markRead.mutate({ notificationId: notification.id });
                }
              }}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-sm font-medium">
                  {notification.title}
                </span>
                {!notification.readAt && (
                  <span className="size-2 shrink-0 rounded-full bg-primary" />
                )}
              </div>
              <span className="line-clamp-2 text-xs whitespace-normal text-muted-foreground">
                {notification.body}
              </span>
              <span className="text-[10px] text-muted-foreground">
                {new Date(notification.createdAt).toLocaleString("id-ID")}
              </span>
            </DropdownMenuItem>
          ))
        )}
        {notifications.data?.items.some(
          (item) => item.type === "LOW_STOCK",
        ) && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/dashboard/inventory">Lihat inventori</Link>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
