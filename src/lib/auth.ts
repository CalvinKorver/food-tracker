import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { jwt } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { z } from "zod";
import { CLIENT_IP_HEADER } from "@/lib/api/rate-limit";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";

function authBaseURL() {
  const url = process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (!url) {
    throw new Error("BETTER_AUTH_URL is not set");
  }
  return url.replace(/\/$/, "");
}

export function mcpResourceURL() {
  return `${authBaseURL()}/api/mcp`;
}

export function apiV1ResourceURL() {
  return `${authBaseURL()}/api/v1`;
}

/** Fixed public OAuth client for the Capacitor iOS app (PKCE). */
export const IOS_OAUTH_CLIENT_ID = "foodtracker-ios";

export const IOS_OAUTH_REDIRECT_URI = "foodtracker://oauth/callback";

export const API_V1_SCOPES = [
  "openid",
  "profile",
  "offline_access",
  "api:read",
  "api:write",
] as const;

export const MCP_SCOPES = [
  "openid",
  "profile",
  "offline_access",
  "mcp:read",
  "mcp:tools",
] as const;

export const OAUTH_PROVIDER_SCOPES = [
  "openid",
  "profile",
  "email",
  "offline_access",
  "mcp:read",
  "mcp:tools",
  "api:read",
  "api:write",
] as const;

/** Tunnels for testing a dev server on a phone. Anyone can open one, so never in production. */
const DEV_TUNNEL_HOSTS =
  process.env.NODE_ENV === "production"
    ? []
    : ["*.ngrok-free.app", "*.ngrok.app", "*.ngrok-free.dev"];

const timezoneSchema = z.string().refine((timeZone) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}, "Unknown time zone");

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  // Object form so localhost + ngrok hosts both resolve (tunnel Origin ≠ BETTER_AUTH_URL).
  baseURL: {
    allowedHosts: [
      "localhost:*",
      ...DEV_TUNNEL_HOSTS,
      new URL(authBaseURL()).host,
    ],
    protocol: "auto",
    fallback: authBaseURL(),
  },
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: [
    authBaseURL(),
    "http://localhost:*",
    ...DEV_TUNNEL_HOSTS.map((host) => `https://${host}`),
    "capacitor://localhost",
    "ionic://localhost",
    "http://localhost",
    ...(process.env.CAPACITOR_ORIGINS ?? "")
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean),
  ],
  disabledPaths: ["/token"],
  emailAndPassword: {
    enabled: true,
    revokeSessionsOnPasswordReset: true,
    async sendResetPassword({ user, token }) {
      await sendEmail({
        to: user.email,
        subject: "Reset your Hungry password",
        text: [
          "Choose a new password for Hungry:",
          `${authBaseURL()}/reset-password?token=${encodeURIComponent(token)}`,
          "The link works once and expires in an hour. If you didn't ask for this, you can ignore this email.",
        ].join("\n\n"),
      });
    },
    async onPasswordReset({ user }) {
      // The iPhone app signs in with its own tokens, which outlive the session.
      const where = {
        userId: user.id,
        clientId: IOS_OAUTH_CLIENT_ID,
        revoked: null,
      };
      const data = { revoked: new Date() };
      await prisma.oauthRefreshToken.updateMany({ where, data });
      await prisma.oauthAccessToken.updateMany({ where, data });
    },
  },
  user: {
    modelName: "user",
    fields: {
      name: "displayName",
    },
    additionalFields: {
      timezone: {
        type: "string",
        required: false,
        defaultValue: "America/Los_Angeles",
        input: true,
        validator: { input: timezoneSchema },
      },
      calorieGoal: {
        type: "number",
        required: false,
        input: true,
      },
      proteinGoalG: {
        type: "number",
        required: false,
        input: true,
      },
      carbsGoalG: {
        type: "number",
        required: false,
        input: true,
      },
      fatGoalG: {
        type: "number",
        required: false,
        input: true,
      },
    },
  },
  rateLimit: {
    customRules: {
      // Slows down making many accounts to get around the label scan limit.
      "/sign-up/email": { window: 60 * 60, max: 20 },
    },
  },
  advanced: {
    // Railway's edge puts the client address here.
    ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    trustedProxyHeaders: true,
    database: {
      generateId: () => crypto.randomUUID(),
    },
  },
  plugins: [
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      loginPage: "/sign-in",
      consentPage: "/consent",
      resource: mcpResourceURL(),
      scopes: [...OAUTH_PROVIDER_SCOPES],
      advertisedMetadata: {
        scopes_supported: [...MCP_SCOPES],
      },
      resources: [
        {
          identifier: mcpResourceURL(),
          name: "Hungry MCP",
          allowedScopes: [...MCP_SCOPES],
        },
        {
          identifier: apiV1ResourceURL(),
          name: "Hungry API",
          allowedScopes: [...API_V1_SCOPES],
        },
      ],
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationDefaultApplicationType: "infer",
      clientRegistrationDefaultScopes: [...MCP_SCOPES],
      clientRegistrationAllowedScopes: [...MCP_SCOPES],
    }),
    cimd({
      fetchClientMetadataResource,
      metadataProfile: "mcp-2026-07-28",
    }),
    nextCookies(),
  ],
});

export type AuthSession = typeof auth.$Infer.Session;
