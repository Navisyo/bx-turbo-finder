import { cookies } from "next/headers";
import { getPublicData } from "@/lib/public";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const clientId = (await cookies()).get("bx_client")?.value ?? null;
    return Response.json(await getPublicData(clientId), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 503 });
  }
}
