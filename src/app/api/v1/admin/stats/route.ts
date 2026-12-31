import { getAdminStats } from "@/lib/admin-stats";
import { withApiUser } from "@/lib/api/cors";
import { jsonErr, jsonOk } from "@/lib/api/http";

export { OPTIONS } from "@/app/api/v1/_cors";

export async function GET(request: Request) {
  return withApiUser(request, async (user) => {
    if (!user.isSuperuser) return jsonErr("Not found", 404);
    return jsonOk(await getAdminStats(user.timezone));
  });
}
