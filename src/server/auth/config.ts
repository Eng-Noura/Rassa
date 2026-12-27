import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { prisma } from "@/server/db/client";
import { authConfig } from "./edge-config";

// Full auth config — safe to import from API routes and Node.js server
// code (Server Components, Server Actions, route handlers), but must
// NEVER be imported from src/proxy.ts (Next.js 16's replacement for
// middleware.ts). Even though Proxy now defaults to the Node.js runtime,
// keep Prisma/bcrypt-dependent config out of it to keep the network
// boundary lightweight. Proxy uses `./edge-config` instead.

// Optional: ALLOWED_EMAILS="a@gmail.com,b@company.com" limits who can sign in. Empty = any Google account.
const allowed = (process.env.ALLOWED_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  pages: { signIn: "/login", error: "/login" },
  providers: [Google],
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ profile }) {
      const email = profile?.email?.toLowerCase();
      if (!email || profile?.email_verified !== true) return false;
      if (allowed.length && !allowed.includes(email)) return false;

      // First visit creates the account. The password column is required, so it gets an unusable random one.
      const user = await prisma.user.upsert({
        where: { email },
        update: {},
        create: { email, name: profile.name ?? email, role: "MANAGER", password: await bcrypt.hash(randomUUID(), 10) },
      });
      if (!user.active) return false;
      await prisma.activityLog.create({ data: { userId: user.id, action: "LOGIN", entity: "USER", entityId: user.id } });
      return true;
    },
    async jwt(params) {
      // Google's own id is not ours: carry the database user in the token.
      if (params.account?.provider === "google") {
        const user = await prisma.user.findUniqueOrThrow({ where: { email: params.profile!.email!.toLowerCase() } });
        params.user = { id: user.id, name: user.name, email: user.email, role: user.role, department: user.department };
      }
      return authConfig.callbacks!.jwt!(params);
    },
  },
});
