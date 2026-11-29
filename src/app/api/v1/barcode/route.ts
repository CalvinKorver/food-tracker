import { barcodeSchema } from "@food-tracker/contracts";
import { findOrCreateScannedFood } from "@/lib/foods";
import { withApiUser } from "@/lib/api/cors";
import { jsonErr, jsonOk, readJsonBody } from "@/lib/api/http";

export { OPTIONS } from "@/app/api/v1/_cors";

export async function POST(request: Request) {
  return withApiUser(request, async (user) => {
    const body = await readJsonBody(request, barcodeSchema);
    if (!body.ok) return body.response;

    try {
      const food = await findOrCreateScannedFood(user.id, body.data.code);
      if (!food) {
        return jsonErr("Product not found", 404);
      }
      return jsonOk({ food });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to look up barcode";
      return jsonErr(message);
    }
  });
}
