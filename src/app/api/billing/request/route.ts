import { put } from "@vercel/blob";
import { BillingError, billingRoute, requestSubscription } from "@/server/billing/service";

const TYPES = ["image/png", "image/jpeg", "image/webp"];

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const text = (k: string, max: number) => String(form?.get(k) ?? "").trim().slice(0, max);
  const code = text("code", 60);
  const reference = text("reference", 100);
  const file = form?.get("receipt");
  return billingRoute(async (userId) => {
    let proof;
    if (file instanceof File && file.size) {
      if (!TYPES.includes(file.type) || file.size > 4_000_000) throw new BillingError("The receipt must be a picture (PNG, JPG or WEBP) under 4 MB.");
      const blob = await put(`receipts/${userId}/${file.name.replace(/[^\w.-]+/g, "-")}`, file, { access: "public", addRandomSuffix: true });
      proof = { method: text("method", 30), receiptUrl: blob.url, text: text("ocr", 5000) };
    }
    return requestSubscription(userId, code || undefined, reference, proof);
  });
}
