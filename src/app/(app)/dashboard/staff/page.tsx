"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "~/components/app/confirm-dialog";
import { DataTable } from "~/components/app/data-table";
import { FormField } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
import { StatusBadge } from "~/components/app/status-badge";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

export default function StaffPage() {
  const { merchantId, can } = useActiveMerchant();
  const utils = api.useUtils();
  const canManage = can("member.manage");

  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const [outletId, setOutletId] = useState("");
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [roleForm, setRoleForm] = useState<{
    roleId: string | null;
    code: string;
    name: string;
    permissions: string[];
  }>({ roleId: null, code: "", name: "", permissions: [] });
  const [deleteRoleId, setDeleteRoleId] = useState<string | null>(null);

  const canManageRoles = can("role.manage");

  const roles = api.staff.listRoles.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) && canManage },
  );
  const permissionCatalog = api.staff.permissionsCatalog.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) && canManageRoles },
  );
  const members = api.staff.listMembers.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) && canManage },
  );
  const invitations = api.staff.listInvitations.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) && canManage },
  );
  const outlets = api.merchant.outlets.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) && canManage },
  );

  const invite = api.staff.invite.useMutation({
    onSuccess: async (data) => {
      toast.success("Undangan dibuat");
      setEmail("");
      setRoleId("");
      setOutletId("");
      setOpen(false);
      setInviteUrl(data.inviteUrl ?? null);
      await utils.staff.listInvitations.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const revoke = api.staff.revokeInvitation.useMutation({
    onSuccess: async () => {
      toast.success("Undangan dibatalkan");
      await utils.staff.listInvitations.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const updateRole = api.staff.updateMemberRole.useMutation({
    onSuccess: async () => {
      toast.success("Role diperbarui");
      await utils.staff.listMembers.invalidate();
      await utils.auth.me.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const removeMember = api.staff.removeMember.useMutation({
    onSuccess: async () => {
      toast.success("Member dihapus");
      await utils.staff.listMembers.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const createRole = api.staff.createRole.useMutation({
    onSuccess: async () => {
      toast.success("Role berhasil dibuat");
      setRoleDialogOpen(false);
      await utils.staff.listRoles.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const updateCustomRole = api.staff.updateRole.useMutation({
    onSuccess: async () => {
      toast.success("Role berhasil diperbarui");
      setRoleDialogOpen(false);
      await utils.staff.listRoles.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const deleteRole = api.staff.deleteRole.useMutation({
    onSuccess: async () => {
      toast.success("Role dihapus");
      setDeleteRoleId(null);
      await utils.staff.listRoles.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const groupedPermissions = (permissionCatalog.data ?? []).reduce<
    Record<string, string[]>
  >((groups, permission) => {
    const group = permission.code.split(".")[0] ?? "lainnya";
    groups[group] = [...(groups[group] ?? []), permission.code];
    return groups;
  }, {});

  if (!merchantId) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Belum ada merchant. Buka menu Onboarding terlebih dahulu.
      </div>
    );
  }
  if (!canManage) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Anda tidak memiliki izin untuk mengelola staf.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staf & Akses"
        description="Kelola member dan undangan staf merchant."
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus className="size-4" />
            Undang Staf
          </Button>
        }
      />

      {inviteUrl && (
        <div className="rounded-lg border border-success/40 bg-success p-3 text-sm break-all text-success-foreground">
          Link undangan (development):{" "}
          <a href={inviteUrl} className="font-medium underline">
            {inviteUrl}
          </a>
        </div>
      )}

      <Tabs defaultValue="members">
        <TabsList>
          <TabsTrigger value="members">
            Member ({members.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="invitations">
            Undangan ({invitations.data?.length ?? 0})
          </TabsTrigger>
          {canManageRoles && (
            <TabsTrigger value="roles">
              Role ({roles.data?.length ?? 0})
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="members">
          <DataTable
            loading={members.isLoading}
            rows={members.data}
            rowKey={(member) => member.id}
            empty="Belum ada member."
            columns={[
              {
                key: "name",
                header: "Nama",
                cell: (member) => (
                  <div>
                    <p className="font-medium">{member.userName}</p>
                    <p className="text-xs text-muted-foreground">
                      {member.userEmail}
                    </p>
                  </div>
                ),
              },
              {
                key: "outlet",
                header: "Outlet",
                cell: (member) => member.outletName ?? "Semua outlet",
              },
              {
                key: "role",
                header: "Role",
                cell: (member) => (
                  <select
                    aria-label={`Role ${member.userName}`}
                    className="h-8 rounded-md border bg-transparent px-2 text-sm"
                    value={member.roleId}
                    disabled={updateRole.isPending}
                    onChange={(event) =>
                      updateRole.mutate({
                        merchantId,
                        memberId: member.id,
                        roleId: event.target.value,
                      })
                    }
                  >
                    {roles.data?.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                ),
              },
              {
                key: "status",
                header: "Status",
                cell: (member) => <StatusBadge status={member.status} />,
              },
              {
                key: "actions",
                header: "",
                className: "text-right",
                cell: (member) => (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    disabled={removeMember.isPending}
                    onClick={() =>
                      removeMember.mutate({
                        merchantId,
                        memberId: member.id,
                      })
                    }
                  >
                    Hapus
                  </Button>
                ),
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="invitations">
          <DataTable
            loading={invitations.isLoading}
            rows={invitations.data}
            rowKey={(invitation) => invitation.id}
            empty="Belum ada undangan."
            columns={[
              {
                key: "email",
                header: "Email",
                cell: (invitation) => invitation.email,
              },
              {
                key: "role",
                header: "Role",
                cell: (invitation) => invitation.roleName,
              },
              {
                key: "outlet",
                header: "Outlet",
                cell: (invitation) => invitation.outletName ?? "Semua outlet",
              },
              {
                key: "status",
                header: "Status",
                cell: (invitation) => (
                  <StatusBadge status={invitation.status} />
                ),
              },
              {
                key: "actions",
                header: "",
                className: "text-right",
                cell: (invitation) =>
                  invitation.status === "PENDING" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={revoke.isPending}
                      onClick={() =>
                        revoke.mutate({
                          merchantId,
                          invitationId: invitation.id,
                        })
                      }
                    >
                      Batalkan
                    </Button>
                  ) : null,
              },
            ]}
          />
        </TabsContent>

        {canManageRoles && (
          <TabsContent value="roles" className="space-y-4">
            <div className="flex justify-end">
              <Button
                onClick={() => {
                  setRoleForm({
                    roleId: null,
                    code: "",
                    name: "",
                    permissions: [],
                  });
                  setRoleDialogOpen(true);
                }}
              >
                <Plus className="size-4" />
                Tambah Role
              </Button>
            </div>
            <DataTable
              loading={roles.isLoading}
              rows={roles.data}
              rowKey={(role) => role.id}
              empty="Belum ada role."
              columns={[
                {
                  key: "name",
                  header: "Role",
                  cell: (role) => (
                    <div>
                      <p className="font-medium">{role.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {role.code}
                      </p>
                    </div>
                  ),
                },
                {
                  key: "type",
                  header: "Tipe",
                  cell: (role) =>
                    role.isSystem ? (
                      <Badge variant="secondary">Sistem</Badge>
                    ) : (
                      <Badge variant="info">Kustom</Badge>
                    ),
                },
                {
                  key: "permissions",
                  header: "Permission",
                  cell: (role) => `${role.permissions.length} permission`,
                },
                {
                  key: "actions",
                  header: "",
                  className: "text-right",
                  cell: (role) =>
                    !role.isSystem ? (
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRoleForm({
                              roleId: role.id,
                              code: role.code,
                              name: role.name,
                              permissions: role.permissions,
                            });
                            setRoleDialogOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive"
                          onClick={() => setDeleteRoleId(role.id)}
                        >
                          Hapus
                        </Button>
                      </div>
                    ) : null,
                },
              ]}
            />
          </TabsContent>
        )}
      </Tabs>

      <Dialog open={roleDialogOpen} onOpenChange={setRoleDialogOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {roleForm.roleId ? "Edit Role" : "Tambah Role"}
            </DialogTitle>
            <DialogDescription>
              Role kustom tersedia untuk plan Pro. Pilih permission yang
              diberikan.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (roleForm.roleId) {
                updateCustomRole.mutate({
                  merchantId,
                  roleId: roleForm.roleId,
                  name: roleForm.name,
                  permissions: roleForm.permissions,
                });
              } else {
                createRole.mutate({
                  merchantId,
                  code: roleForm.code,
                  name: roleForm.name,
                  permissions: roleForm.permissions,
                });
              }
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Nama role" htmlFor="role-name">
                <Input
                  id="role-name"
                  value={roleForm.name}
                  onChange={(event) =>
                    setRoleForm((f) => ({ ...f, name: event.target.value }))
                  }
                  required
                />
              </FormField>
              <FormField label="Kode role" htmlFor="role-code">
                <Input
                  id="role-code"
                  value={roleForm.code}
                  disabled={Boolean(roleForm.roleId)}
                  placeholder="SUPERVISOR"
                  onChange={(event) =>
                    setRoleForm((f) => ({
                      ...f,
                      code: event.target.value.toUpperCase(),
                    }))
                  }
                  required
                />
              </FormField>
            </div>
            <div className="space-y-3">
              <p className="text-sm font-medium">Permission</p>
              {Object.entries(groupedPermissions).map(([group, codes]) => (
                <div key={group} className="rounded-lg border p-3">
                  <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    {group}
                  </p>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {codes.map((code) => (
                      <label
                        key={code}
                        className="flex items-center gap-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={roleForm.permissions.includes(code)}
                          onChange={(event) =>
                            setRoleForm((f) => ({
                              ...f,
                              permissions: event.target.checked
                                ? [...f.permissions, code]
                                : f.permissions.filter((p) => p !== code),
                            }))
                          }
                        />
                        {code}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRoleDialogOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={
                  createRole.isPending ||
                  updateCustomRole.isPending ||
                  roleForm.permissions.length === 0
                }
              >
                Simpan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteRoleId)}
        onOpenChange={(open) => !open && setDeleteRoleId(null)}
        title="Hapus role?"
        description="Role yang masih dipakai member tidak dapat dihapus."
        confirmLabel="Hapus"
        onConfirm={() => {
          if (deleteRoleId) {
            deleteRole.mutate({ merchantId, roleId: deleteRoleId });
          }
        }}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Undang Staf</DialogTitle>
            <DialogDescription>
              Undangan berlaku 7 hari dan harus diterima dengan email yang sama.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              invite.mutate({
                merchantId,
                email,
                roleId,
                outletId: outletId || undefined,
              });
            }}
          >
            <FormField label="Email" htmlFor="invite-email">
              <Input
                id="invite-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Role" htmlFor="invite-role">
                <select
                  id="invite-role"
                  className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
                  value={roleId}
                  onChange={(event) => setRoleId(event.target.value)}
                  required
                >
                  <option value="">Pilih role</option>
                  {roles.data?.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name} ({role.code})
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Outlet (opsional)" htmlFor="invite-outlet">
                <select
                  id="invite-outlet"
                  className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
                  value={outletId}
                  onChange={(event) => setOutletId(event.target.value)}
                >
                  <option value="">Semua outlet</option>
                  {outlets.data?.map((outlet) => (
                    <option key={outlet.id} value={outlet.id}>
                      {outlet.name}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={invite.isPending || !roleId}>
                {invite.isPending ? "Mengirim..." : "Kirim Undangan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
