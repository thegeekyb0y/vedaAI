import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { organization } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { getEnv } from "@/lib/env";
import { getDb } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { provisionPersonalWorkspace } from "@/server/auth/provision";

const createAuth = () => {
  const env = getEnv();

  const trustedOrigins = [env.BETTER_AUTH_URL];
  if (env.TRUSTED_ORIGINS) {
    trustedOrigins.push(
      ...env.TRUSTED_ORIGINS.split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    );
  }
  if (process.env.VERCEL_URL) {
    trustedOrigins.push(`https://${process.env.VERCEL_URL}`);
  }

  return betterAuth({
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
        organization: schema.organizations,
        member: schema.memberships,
        invitation: schema.invitations,
      },
    }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins,
    session: {
      // Active workspace lives in the session row; disable cookie caching so a
      // switch is reflected on the very next request.
      cookieCache: { enabled: false },
    },
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    socialProviders:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
            },
          }
        : {},
    plugins: [
      organization({
        allowUserToCreateOrganization: true,
        organizationLimit: 5,
        membershipLimit: 100,
        creatorRole: "owner",
        invitationExpiresIn: 60 * 60 * 24 * 7,
      }),
      nextCookies(),
    ],
    advanced: {
      database: {
        generateId: "uuid",
      },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            try {
              await provisionPersonalWorkspace({
                id: user.id,
                name: user.name,
                email: user.email,
              });
            } catch (error) {
              // Idempotent fallback in requireAuth will retry on the first
              // authenticated request, so signup should not fail here.
              console.error("[auth] workspace provisioning failed", error);
            }
          },
        },
      },
    },
  });
};

type AuthInstance = ReturnType<typeof createAuth>;

let authInstance: AuthInstance | null = null;

export const getAuth = (): AuthInstance => {
  if (!authInstance) {
    authInstance = createAuth();
  }
  return authInstance;
};
