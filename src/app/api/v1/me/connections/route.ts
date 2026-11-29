import { withApiUser } from "@/lib/api/cors";
import { jsonErr, jsonOk } from "@/lib/api/http";
import {
  listConnectedApps,
  revokeConnectedApp,
} from "@/lib/oauth-connections";

export { OPTIONS } from "@/app/api/v1/_cors";

export async function GET(request: Request) {
  return withApiUser(request, async (user) => {
    const connections = await listConnectedApps(user.id);
    return jsonOk({ connections });
  });
}

export async function DELETE(request: Request) {
  return withApiUser(request, async (user) => {
    const clientId = new URL(request.url).searchParams.get("clientId")?.trim();
    if (!clientId) {
      return jsonErr("clientId is required", 400);
    }
    const revoked = await revokeConnectedApp(user.id, clientId);
    if (!revoked) {
      return jsonErr("Connection not found", 404);
    }
    return jsonOk({ revoked: true });
  });
}
