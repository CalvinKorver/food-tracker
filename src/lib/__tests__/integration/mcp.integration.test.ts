import { beforeEach, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import {
  createMcpHandler,
  InMemoryTransport,
  McpServer,
  type AuthInfo,
  type JSONRPCMessage,
} from "@modelcontextprotocol/server";
import { createCustomFood } from "@/lib/custom-food";
import { toggleFavorite } from "@/lib/foods";
import { createRecipe } from "@/lib/recipes";
import { registerFoodTrackerTools } from "@/lib/mcp/register-tools";
import { IOS_OAUTH_CLIENT_ID, mcpResourceURL } from "@/lib/auth";
import { GET as getProtectedResource } from "@/app/.well-known/oauth-protected-resource/api/mcp/route";
import {
  DELETE as deleteMcp,
  OPTIONS as optionsMcp,
  POST as postMcp,
} from "@/app/api/mcp/route";
import {
  DELETE as deleteConnectionByQuery,
  GET as getConnections,
} from "@/app/api/v1/me/connections/route";
import { DELETE as deleteConnectionByParam } from "@/app/api/v1/me/connections/[clientId]/route";
import {
  apiRequest,
  createTestAccessToken,
  createTestUser,
  prisma,
  resetTestDb,
} from "../helpers/db";

vi.mock("@/lib/sources/usda-fdc", () => ({
  searchFdcFoods: vi.fn().mockResolvedValue([
    {
      fdcId: "171477",
      name: "Chicken, breast, raw",
      displayName: "Chicken breast, raw",
      brand: null,
      dataType: "Foundation",
      caloriesPer100g: 120,
      variants: [],
    },
  ]),
  fetchFdcFood: vi.fn().mockResolvedValue({
    source: "usda_fdc",
    externalId: "171477",
    barcode: null,
    name: "Chicken breast, raw",
    brand: null,
    servingQty: 100,
    servingUnit: "g",
    calories: 120,
    proteinG: 22.5,
    carbsG: 0,
    fatG: 2.6,
    fiberG: 0,
    sugarG: 0,
    sodiumMg: 45,
    nutrientsExtra: { portions: [{ label: "1 breast", grams: 174 }] },
    sourcePayload: { fdcId: "171477" },
  }),
}));

vi.mock("@/lib/sources/open-food-facts", () => ({
  searchOffProducts: vi.fn().mockResolvedValue([
    {
      barcode: "0012345678905",
      name: "Fairlife Core Power",
      brand: "Fairlife",
    },
  ]),
  openFoodFactsAdapter: {
    getByBarcode: vi.fn().mockImplementation(async (code: string) => {
      if (code !== "0012345678905") return null;
      return {
        source: "open_food_facts",
        externalId: "0012345678905",
        barcode: "0012345678905",
        name: "Fairlife Core Power",
        brand: "Fairlife",
        servingQty: 414,
        servingUnit: "ml",
        calories: 170,
        proteinG: 26,
        carbsG: 8,
        fatG: 4.5,
        fiberG: 1,
        sugarG: 5,
        sodiumMg: 260,
        nutrientsExtra: {},
        sourcePayload: { code: "0012345678905" },
      };
    }),
  },
}));

async function callInMemoryTool(
  userId: string,
  name: string,
  args: Record<string, unknown>,
) {
  const server = new McpServer({ name: "food-tracker-test", version: "0.1.0" });
  registerFoodTrackerTools(server, async () => userId);

  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await clientTransport.start();

  const responses = new Map<number, JSONRPCMessage>();
  clientTransport.onmessage = (msg) => {
    if ("id" in msg && typeof msg.id === "number") {
      responses.set(msg.id, msg);
    }
  };

  async function rpc(id: number, method: string, params: Record<string, unknown>) {
    await clientTransport.send({
      jsonrpc: "2.0",
      id,
      method,
      params,
    });
    for (let i = 0; i < 50 && !responses.has(id); i++) {
      await new Promise((r) => setTimeout(r, 5));
    }
    const res = responses.get(id);
    if (!res || !("result" in res)) {
      throw new Error(`Unexpected RPC response: ${JSON.stringify(res)}`);
    }
    return res.result as {
      isError?: boolean;
      content: Array<{ type: string; text: string }>;
    };
  }

  await rpc(1, "initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "vitest", version: "1.0.0" },
  });
  await clientTransport.send({
    jsonrpc: "2.0",
    method: "notifications/initialized",
  });

  const result = await rpc(2, "tools/call", { name, arguments: args });
  await clientTransport.close();
  await server.close();

  const rawText = result.content[0]?.text ?? "";
  return {
    isError: Boolean(result.isError),
    rawText,
    json: result.isError ? null : (JSON.parse(rawText) as Record<string, unknown>),
  };
}

describe("MCP tools, OAuth scopes, HTTP route, and connected app revocation", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  it("advertises mcp:read and mcp:tools in RFC 9728 protected resource metadata", async () => {
    const res = await getProtectedResource(
      new Request("http://localhost:3000/.well-known/oauth-protected-resource/api/mcp"),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      resource: string;
      scopes_supported?: string[];
    };
    expect(body.resource).toBe(mcpResourceURL());
    expect(body.scopes_supported).toEqual(
      expect.arrayContaining(["mcp:read", "mcp:tools"]),
    );
    expect(body.scopes_supported).not.toContain("api:write");
  });

  it("searches personal foods/recipes, USDA, and Open Food Facts, looks up barcodes, and edits/deletes entries", async () => {
    const user = await createTestUser();
    const oats = await createCustomFood(user.id, {
      name: "Rolled Oats",
      brand: "Bob's",
      servingQty: 40,
      servingUnit: "g",
      calories: 150,
      proteinG: 5,
      carbsG: 27,
      fatG: 3,
      fiberG: 4,
      sugarG: 1,
      sodiumMg: 0,
    });
    const smoothie = await createRecipe(user.id, {
      name: "Morning Oat Smoothie",
      servingsPerRecipe: 2,
      ingredients: [{ foodId: oats.id, quantity: 80, unitMode: "food", selectedUnit: "g" }],
    });
    await toggleFavorite(user.id, smoothie.id);

    const search = await callInMemoryTool(user.id, "search_foods", {
      query: "oat",
      source: "all",
    });
    expect(search.isError).toBe(false);
    const personal = search.json?.personalFoods as Array<{
      foodId: string;
      name: string;
      isFavorite: boolean;
      source: string;
    }>;
    expect(personal.map((p) => p.foodId)).toEqual([smoothie.id, oats.id]);
    expect(personal[0]?.isFavorite).toBe(true);
    expect(personal[0]?.source).toBe("recipe");
    expect((search.json?.foods as unknown[]).length).toBe(1);
    // USDA had results, so Open Food Facts is not needed.
    expect((search.json?.packagedFoods as unknown[]).length).toBe(0);

    const lookup = await callInMemoryTool(user.id, "lookup_barcode", {
      barcode: "0012345678905",
    });
    expect(lookup.isError).toBe(false);
    expect(lookup.json).toMatchObject({
      saved: false,
      food: { foodId: null, proteinG: 26 },
    });
    expect(
      await prisma.food.count({ where: { barcode: "0012345678905" } }),
    ).toBe(0);

    const scanPreview = await callInMemoryTool(user.id, "log_food_item", {
      barcode: "0012345678905",
      date: "2026-11-18",
      meal: "breakfast",
    });
    expect(scanPreview.json).toMatchObject({
      status: "needs_confirmation",
      food: { perServing: { calories: 170, proteinG: 26 } },
    });
    expect(await prisma.food.count({ where: { source: "barcode" } })).toBe(0);

    const logged = await callInMemoryTool(user.id, "log_food_item", {
      barcode: "0012345678905",
      date: "2026-11-18",
      meal: "breakfast",
      confirmed: true,
    });
    expect(logged.isError).toBe(false);
    const entry = logged.json?.entry as {
      id: string;
      calories: number;
      meal: string;
      quantityValue: number;
    };
    expect(entry.calories).toBe(170);
    expect(entry.meal).toBe("breakfast");
    // Confirming saves one copy as the user's own favorite.
    expect(
      await prisma.food.count({ where: { barcode: "0012345678905" } }),
    ).toBe(1);
    expect(await prisma.favorite.count({ where: { userId: user.id } })).toBe(2);

    const updated = await callInMemoryTool(user.id, "update_food_entry", {
      entryId: entry.id,
      quantity: 2,
      meal: "lunch",
    });
    expect(updated.isError).toBe(false);
    const updatedEntry = updated.json?.entry as {
      calories: number;
      meal: string;
      quantityValue: number;
    };
    expect(updatedEntry.calories).toBe(340);
    expect(updatedEntry.meal).toBe("lunch");

    const moved = await callInMemoryTool(user.id, "update_food_entry", {
      entryId: entry.id,
      meal: "dinner",
    });
    expect(moved.isError).toBe(false);
    const movedEntry = moved.json?.entry as {
      calories: number;
      meal: string;
      quantityValue: number;
    };
    expect(movedEntry.meal).toBe("dinner");
    expect(movedEntry.calories).toBe(340);
    expect(movedEntry.quantityValue).toBe(updatedEntry.quantityValue);

    const empty = await callInMemoryTool(user.id, "update_food_entry", {
      entryId: entry.id,
    });
    expect(empty.isError).toBe(true);

    const deleted = await callInMemoryTool(user.id, "delete_food_entry", {
      entryId: entry.id,
    });
    expect(deleted.isError).toBe(false);
    expect(deleted.json).toEqual({
      ok: true,
      deleted: true,
      entryId: entry.id,
    });

    const diary = await callInMemoryTool(user.id, "get_diary_day", {
      date: "2026-11-18",
    });
    expect((diary.json?.totals as { calories: number }).calories).toBe(0);
  });

  it("enforces per-tool mcp:read vs mcp:tools scope challenges on HTTP handler", async () => {
    const user = await createTestUser();
    const handler = createMcpHandler(
      (ctx) => {
        const server = new McpServer({ name: "scope-test", version: "0.1.0" });
        registerFoodTrackerTools(server, async () =>
          String(ctx.authInfo?.extra?.userId ?? ""),
        );
        return server;
      },
      { legacy: "stateless", responseMode: "json" },
    );

    const readOnlyAuth: AuthInfo = {
      token: "tok-read",
      clientId: "claude-client",
      scopes: ["mcp:read"],
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      resource: new URL(mcpResourceURL()),
      extra: { userId: user.id },
    };

    const makeToolCallReq = (toolName: string, args: Record<string, unknown>) =>
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "MCP-Protocol-Version": "2026-07-28",
          "Mcp-Method": "tools/call",
          "Mcp-Name": toolName,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: toolName,
            arguments: args,
            _meta: {
              "io.modelcontextprotocol/protocolVersion": "2026-07-28",
              "io.modelcontextprotocol/clientCapabilities": {},
              "io.modelcontextprotocol/clientInfo": {
                name: "vitest",
                version: "1.0.0",
              },
            },
          },
        }),
      });

    const readRes = await handler.fetch(
      makeToolCallReq("get_goals", {}),
      { authInfo: readOnlyAuth },
    );
    expect(readRes.status).toBe(200);

    const writeBlocked = await handler.fetch(
      makeToolCallReq("log_food_item", {
        food_name: "Toast",
        grams: 50,
        calories: 120,
      }),
      { authInfo: readOnlyAuth },
    );
    expect(writeBlocked.status).toBe(403);
    const challenge = writeBlocked.headers.get("WWW-Authenticate") ?? "";
    expect(challenge).toContain('error="insufficient_scope"');
    expect(challenge).toContain("mcp:tools");

    const writeAllowed = await handler.fetch(
      makeToolCallReq("log_food_item", {
        food_name: "Toast",
        grams: 50,
        calories: 120,
      }),
      {
        authInfo: {
          ...readOnlyAuth,
          scopes: ["mcp:read", "mcp:tools"],
        },
      },
    );
    expect(writeAllowed.status).toBe(200);
  });

  it("handles CORS preflight, challenges unauthenticated callers, lists connected apps, and immediately revokes MCP access", async () => {
    const preflight = optionsMcp();
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(preflight.headers.get("Access-Control-Expose-Headers")).toContain(
      "WWW-Authenticate",
    );

    const unauth = await postMcp(
      new Request("http://localhost:3000/api/mcp", { method: "POST" }),
    );
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(unauth.headers.get("WWW-Authenticate")).toContain("mcp:read");
    expect(unauth.headers.get("WWW-Authenticate")).toContain("mcp:tools");

    const user = await createTestUser();
    const apiToken = await createTestAccessToken(user.id);

    // Seed JWKS key so requireMcpAuth can verify a signed JWT locally via auth/jwks
    const { publicKey, privateKey } = await generateKeyPair("RS256", {
      extractable: true,
    });
    const kid = `test-kid-${crypto.randomUUID()}`;
    const pubJwk = await exportJWK(publicKey);
    const privJwk = await exportJWK(privateKey);
    await prisma.jwks.deleteMany();
    await prisma.jwks.create({
      data: {
        id: kid,
        publicKey: JSON.stringify({ ...pubJwk, kid, alg: "RS256", use: "sig" }),
        privateKey: JSON.stringify(privJwk),
        alg: "RS256",
        createdAt: new Date(),
      },
    });

    const mcpClientId = "https://claude.ai/oauth/client-metadata.json";
    await prisma.oauthClient.create({
      data: {
        id: crypto.randomUUID(),
        clientId: mcpClientId,
        name: "Claude",
        uri: "https://claude.ai",
        contacts: [],
        scopes: ["mcp:read", "mcp:tools"],
        redirectUris: ["https://claude.ai/callback"],
        postLogoutRedirectUris: [],
        grantTypes: ["authorization_code", "refresh_token"],
        responseTypes: ["code"],
      },
    });
    await prisma.oauthConsent.create({
      data: {
        id: crypto.randomUUID(),
        clientId: mcpClientId,
        userId: user.id,
        scopes: ["mcp:read", "mcp:tools"],
        resources: [mcpResourceURL()],
        requestedUserInfoClaims: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    // A second, older consent for the same client merges into one entry
    const firstConnectedAt = new Date("2026-01-04T18:00:00.000Z");
    await prisma.oauthConsent.create({
      data: {
        id: crypto.randomUUID(),
        clientId: mcpClientId,
        userId: user.id,
        scopes: ["mcp:read"],
        resources: [mcpResourceURL()],
        requestedUserInfoClaims: [],
        createdAt: firstConnectedAt,
        updatedAt: firstConnectedAt,
      },
    });

    // Also create a first-party iOS consent to ensure it is hidden from AI connections
    await prisma.oauthClient.upsert({
      where: { clientId: IOS_OAUTH_CLIENT_ID },
      update: {},
      create: {
        id: crypto.randomUUID(),
        clientId: IOS_OAUTH_CLIENT_ID,
        name: "Hungry iOS",
        contacts: [],
        scopes: ["api:read"],
        redirectUris: ["foodtracker://oauth/callback"],
        postLogoutRedirectUris: [],
        grantTypes: ["authorization_code"],
        responseTypes: ["code"],
      },
    });
    await prisma.oauthConsent.create({
      data: {
        id: crypto.randomUUID(),
        clientId: IOS_OAUTH_CLIENT_ID,
        userId: user.id,
        scopes: ["api:read"],
        resources: [],
        requestedUserInfoClaims: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    const listRes = await getConnections(
      apiRequest("/api/v1/me/connections", { token: apiToken }),
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      ok: true;
      data: { connections: Array<{ clientId: string; name: string; scopes: string[] }> };
    };
    expect(listBody.data.connections).toHaveLength(1);
    expect(listBody.data.connections[0]).toMatchObject({
      clientId: mcpClientId,
      name: "Claude",
      scopes: ["mcp:read", "mcp:tools"],
      createdAt: firstConnectedAt.toISOString(),
    });

    // Sign a JWT matching Better Auth's issuer & MCP audience and verify revocation blocks it.
    // baseURL is dynamic, so the issuer is resolved from the request host
    // (localhost:3000 below), not auth.$context.baseURL (always "").
    const baseURL = "http://localhost:3000/api/auth";
    const jwt = await new SignJWT({
      azp: mcpClientId,
      scope: "mcp:read mcp:tools",
    })
      .setProtectedHeader({ alg: "RS256", kid })
      .setSubject(user.id)
      .setIssuer(baseURL)
      .setAudience(mcpResourceURL())
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(privateKey);

    // Revoke via query param (supports URL-shaped CIMD clientId) and verify empty list
    const revokeRes = await deleteConnectionByQuery(
      apiRequest(
        `/api/v1/me/connections?${new URLSearchParams({ clientId: mcpClientId })}`,
        { method: "DELETE", token: apiToken },
      ),
    );
    expect(revokeRes.status).toBe(200);

    // Also verify param-based route returns 404 once already revoked
    const revokeAgain = await deleteConnectionByParam(
      apiRequest(`/api/v1/me/connections/${encodeURIComponent(mcpClientId)}`, {
        method: "DELETE",
        token: apiToken,
      }),
      { params: Promise.resolve({ clientId: mcpClientId }) },
    );
    expect(revokeAgain.status).toBe(404);

    // Stub fetch for local JWKS lookup during requireMcpAuth verification
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/jwks")) {
        return new Response(
          JSON.stringify({
            keys: [{ ...pubJwk, kid, alg: "RS256", use: "sig" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return realFetch(input, init);
    });

    try {
      const afterRevoke = await deleteMcp(
        new Request("http://localhost:3000/api/mcp", {
          method: "DELETE",
          headers: { Authorization: `Bearer ${jwt}` },
        }),
      );
      expect(afterRevoke.status).toBe(401);
      expect(afterRevoke.headers.get("WWW-Authenticate")).toContain(
        "Authorization revoked",
      );
    } finally {
      vi.restoreAllMocks();
    }
  });
});
