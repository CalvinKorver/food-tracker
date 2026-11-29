import { requireMcpAuth } from "@better-auth/mcp";
import {
  createMcpHandler,
  getOAuthProtectedResourceMetadataUrl,
  McpServer,
  type AuthInfo,
} from "@modelcontextprotocol/server";
import { resolveBaseURL } from "better-auth";
import { auth, mcpResourceURL } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { registerFoodTrackerTools } from "@/lib/mcp/register-tools";

const resource = mcpResourceURL();

const MCP_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Last-Event-ID, DPoP",
  "Access-Control-Expose-Headers":
    "WWW-Authenticate, Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

function withMcpCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(MCP_CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function invalidTokenResponse(description: string): Response {
  const metadataUrl = getOAuthProtectedResourceMetadataUrl(new URL(resource));
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32000, message: description },
      id: null,
    }),
    {
      status: 401,
      headers: {
        "Content-Type": "application/json",
        "WWW-Authenticate": `Bearer error="invalid_token", error_description="${description}", resource_metadata="${metadataUrl}"`,
      },
    },
  );
}

function extractRawToken(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^(?:Bearer|DPoP)\s+(.+)$/i);
  return match?.[1]?.trim() ?? "";
}

const mcpServerHandler = createMcpHandler(
  (ctx) => {
    const server = new McpServer({
      name: "food-tracker",
      version: "0.1.0",
    });
    registerFoodTrackerTools(server, async () => {
      const userId = ctx.authInfo?.extra?.userId;
      if (typeof userId !== "string" || !userId) {
        throw new Error("Missing authenticated user");
      }
      return userId;
    });
    return server;
  },
  // Gemini (and many hosts) still speak 2025 Streamable HTTP; reject mode
  // returns HTTP 400 unsupported-protocol-version after a successful OAuth.
  {
    legacy: "stateless",
  },
);

type McpAuthHandler = Parameters<typeof requireMcpAuth>[1];
type McpAuthOptions = NonNullable<Parameters<typeof requireMcpAuth>[2]>;

const verifiedMcpHandler: McpAuthHandler = async (
  request,
  accessTokenClaims,
) => {
  const sub = accessTokenClaims.sub;
  const azp =
    typeof accessTokenClaims.azp === "string" ? accessTokenClaims.azp : "";
  if (typeof sub !== "string" || !sub || !azp) {
    return invalidTokenResponse("Invalid access token claims");
  }

  const consent = await prisma.oauthConsent.findFirst({
    where: { userId: sub, clientId: azp },
    select: { id: true },
  });
  if (!consent) {
    return invalidTokenResponse("Authorization revoked");
  }

  const scopes =
    typeof accessTokenClaims.scope === "string"
      ? accessTokenClaims.scope.split(/\s+/).filter(Boolean)
      : [];
  const authInfo: AuthInfo = {
    token: extractRawToken(request),
    clientId: azp,
    scopes,
    expiresAt:
      typeof accessTokenClaims.exp === "number"
        ? accessTokenClaims.exp
        : undefined,
    resource: new URL(resource),
    extra: { userId: sub },
  };

  return mcpServerHandler.fetch(request, { authInfo });
};

const mcpAuthOptions: McpAuthOptions = {
  resource,
  challengeScopes: ["mcp:read", "mcp:tools"],
  requiredScopes: ["mcp:read"],
  isScopeSatisfied: (requiredScope, grantedScopes) =>
    grantedScopes.has(requiredScope) ||
    (requiredScope === "mcp:read" && grantedScopes.has("mcp:tools")),
};

/**
 * auth.ts uses a dynamic `baseURL` (localhost + ngrok hosts), so
 * `auth.$context.baseURL` is always "" and `requireMcpAuth` would throw on
 * every request. Resolve the base URL for this request the same way Better
 * Auth does for its own endpoints, so the token issuer and JWKS URL match the
 * host that issued the token.
 */
async function authForRequest(request: Request): Promise<typeof auth> {
  const ctx = await auth.$context;
  const baseURL = resolveBaseURL(
    ctx.options.baseURL,
    (ctx.options as { basePath?: string }).basePath || "/api/auth",
    request,
    undefined,
    ctx.options.advanced?.trustedProxyHeaders ?? false,
  );
  if (!baseURL) {
    throw new Error("Could not resolve auth base URL for MCP request");
  }
  return {
    ...auth,
    $context: Promise.resolve({ ...ctx, baseURL }),
  } as typeof auth;
}

async function handleMcpRequest(request: Request): Promise<Response> {
  const requestAuth = await authForRequest(request);
  const handler = requireMcpAuth(
    requestAuth,
    verifiedMcpHandler,
    mcpAuthOptions,
  );
  return withMcpCors(await handler(request));
}

export const GET = handleMcpRequest;
export const POST = handleMcpRequest;
export const DELETE = handleMcpRequest;

export function OPTIONS(): Response {
  return withMcpCors(new Response(null, { status: 204 }));
}
