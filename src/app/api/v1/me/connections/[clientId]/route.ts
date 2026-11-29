import { withApiUser } from "@/lib/api/cors";
import { jsonErr, jsonOk } from "@/lib/api/http";
import { revokeConnectedApp } from "@/lib/oauth-connections";

export { OPTIONS } from "@/app/api/v1/_cors";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ clientId: string }> },
) {
  return withApiUser(request, async (user) => {
    // Next has already percent-decoded dynamic params; decoding again would
    // break ids that contain "%".
    const { clientId } = await params;
    const revoked = await revokeConnectedApp(user.id, clientId);
    if (!revoked) {
      return jsonErr("Connection not found", 404);
    }
    return jsonOk({ revoked: true });
  });
}
