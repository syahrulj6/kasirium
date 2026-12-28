import { auth } from "~/server/auth/auth";
import {
  loadMembershipsForUser,
  type MembershipContext,
} from "~/server/auth/memberships";
import { db } from "~/server/db";

export type { MembershipContext };

export async function createTRPCContext(opts: { headers: Headers }) {
  const session = await auth.api.getSession({ headers: opts.headers });

  if (!session?.user) {
    return {
      db,
      headers: opts.headers,
      session: null,
      user: null,
      memberships: [] as MembershipContext[],
    };
  }

  const user = await db.user.findUnique({
    where: { id: session.user.id },
  });

  if (!user?.isActive) {
    return {
      db,
      headers: opts.headers,
      session: null,
      user: null,
      memberships: [] as MembershipContext[],
    };
  }

  const memberships = await loadMembershipsForUser(user.id);

  return { db, headers: opts.headers, session, user, memberships };
}

export type TRPCContext = Awaited<ReturnType<typeof createTRPCContext>>;
export type AuthenticatedTRPCContext = TRPCContext & {
  session: NonNullable<TRPCContext["session"]>;
  user: NonNullable<TRPCContext["user"]>;
};
