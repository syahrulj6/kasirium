"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ChevronDown, LogOut, Menu, Shield } from "lucide-react";

import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
import { selectClassName } from "~/components/app/form-field";
import { NavLinks } from "~/components/layout/nav-links";
import { NotificationBell } from "~/components/layout/notification-bell";
import { ThemeToggle } from "~/components/theme-toggle";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { authClient } from "~/server/auth/auth-client";

export function DashboardShell({
  user,
  children,
}: {
  user: { name: string; email: string };
  children: ReactNode;
}) {
  const router = useRouter();
  const {
    me,
    memberships,
    membership,
    merchantId,
    activeOutlet,
    outlets,
    selectMerchant,
    selectOutlet,
    can,
  } = useActiveMerchant();
  const isPlatformAdmin = me.data?.user.isPlatformAdmin ?? false;
  const [mobileOpen, setMobileOpen] = useState(false);
  const posHref = activeOutlet
    ? `/pos/${activeOutlet.id}`
    : "/dashboard/outlets";

  const initials = user.name
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  const handleLogout = async () => {
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-muted/30">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r bg-sidebar lg:flex">
        <div className="flex h-14 items-center border-b px-4">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 text-lg font-bold text-sidebar-primary"
          >
            <span className="flex size-7 items-center justify-center rounded-md bg-sidebar-primary text-sm text-sidebar-primary-foreground">
              K
            </span>
            Kasirium
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <NavLinks
            can={can}
            posHref={posHref}
            isPlatformAdmin={isPlatformAdmin}
          />
        </div>
      </aside>

      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="lg:hidden"
                aria-label="Buka menu"
              >
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-64 p-0">
              <SheetHeader className="border-b px-4 py-3">
                <SheetTitle className="text-left text-sidebar-primary">
                  Kasirium
                </SheetTitle>
              </SheetHeader>
              <div className="overflow-y-auto px-3 py-4">
                <NavLinks
                  can={can}
                  posHref={posHref}
                  isPlatformAdmin={isPlatformAdmin}
                  onNavigate={() => setMobileOpen(false)}
                />
              </div>
            </SheetContent>
          </Sheet>

          <div className="flex flex-1 flex-wrap items-center gap-2">
            {memberships.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  aria-label="Pilih merchant"
                  className={`${selectClassName} h-8 w-auto max-w-44 text-xs`}
                  value={merchantId ?? ""}
                  onChange={(event) => selectMerchant(event.target.value)}
                >
                  {memberships.map((item) => (
                    <option key={item.memberId} value={item.merchantId}>
                      {item.merchantName}
                    </option>
                  ))}
                </select>
                {outlets.length > 1 && (
                  <select
                    aria-label="Pilih outlet"
                    className={`${selectClassName} h-8 w-auto max-w-40 text-xs`}
                    value={activeOutlet?.id ?? ""}
                    onChange={(event) => selectOutlet(event.target.value)}
                  >
                    {outlets.map((outlet) => (
                      <option key={outlet.id} value={outlet.id}>
                        {outlet.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          <ThemeToggle />
          <NotificationBell merchantId={merchantId} />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-2">
                <Avatar className="size-7">
                  <AvatarFallback className="text-xs">
                    {initials || "U"}
                  </AvatarFallback>
                </Avatar>
                <span className="hidden max-w-32 truncate text-sm sm:inline">
                  {user.name}
                </span>
                <ChevronDown className="size-3.5 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>
                <div className="text-sm font-medium">{user.name}</div>
                <div className="truncate text-xs font-normal text-muted-foreground">
                  {user.email}
                </div>
                {membership && (
                  <div className="mt-1 text-xs font-normal text-muted-foreground">
                    {membership.merchantName} · {membership.roleName}
                  </div>
                )}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/dashboard/account/security">
                  <Shield className="size-4" />
                  Keamanan
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={handleLogout}>
                <LogOut className="size-4" />
                Keluar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
