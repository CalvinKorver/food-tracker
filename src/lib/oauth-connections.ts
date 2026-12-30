import type { ConnectedOauthAppDto } from "@food-tracker/contracts";
import { IOS_OAUTH_CLIENT_ID } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function listConnectedApps(
  userId: string,
): Promise<ConnectedOauthAppDto[]> {
  const consents = await prisma.oauthConsent.findMany({
    where: {
      userId,
      clientId: { not: IOS_OAUTH_CLIENT_ID },
    },
    include: {
      oauthclient: {
        select: {
          name: true,
          uri: true,
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  const byClientId = new Map<string, ConnectedOauthAppDto>();
  for (const row of consents) {
    const existing = byClientId.get(row.clientId);
    if (existing) {
      const merged = new Set([...existing.scopes, ...row.scopes]);
      existing.scopes = [...merged];
      // Rows are newest-first; "Added" should show when the app first connected.
      const createdAt = row.createdAt.toISOString();
      if (createdAt < existing.createdAt) existing.createdAt = createdAt;
      continue;
    }
    byClientId.set(row.clientId, {
      clientId: row.clientId,
      name: row.oauthclient.name?.trim() || row.clientId,
      uri: row.oauthclient.uri ?? null,
      scopes: [...row.scopes],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    });
  }

  return [...byClientId.values()];
}

export async function revokeConnectedApp(
  userId: string,
  clientId: string,
): Promise<boolean> {
  const trimmed = clientId.trim();
  if (!trimmed || trimmed === IOS_OAUTH_CLIENT_ID) {
    return false;
  }

  const now = new Date();
  const [deletedConsent, revokedRefresh, revokedAccess] =
    await prisma.$transaction([
      prisma.oauthConsent.deleteMany({
        where: { userId, clientId: trimmed },
      }),
      prisma.oauthRefreshToken.updateMany({
        where: { userId, clientId: trimmed, revoked: null },
        data: { revoked: now },
      }),
      prisma.oauthAccessToken.updateMany({
        where: { userId, clientId: trimmed, revoked: null },
        data: { revoked: now },
      }),
    ]);

  return (
    deletedConsent.count > 0 ||
    revokedRefresh.count > 0 ||
    revokedAccess.count > 0
  );
}
