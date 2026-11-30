import crypto from "node:crypto";
import { cookies } from "next/headers";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { vehicleId?: string; favorite?: boolean };
  if (!body.vehicleId || !/^[0-9a-f-]{36}$/i.test(body.vehicleId)) return Response.json({ error: "Vehículo no válido" }, { status: 400 });
  const jar = await cookies();
  let clientId = jar.get("bx_client")?.value;
  if (!clientId || !/^[0-9a-f-]{36}$/i.test(clientId)) {
    clientId = crypto.randomUUID();
    jar.set("bx_client", clientId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 3600 * 24 * 365 });
  }
  if (body.favorite === false) await q("delete from favorites where client_id = $1 and vehicle_id = $2", [clientId, body.vehicleId]);
  else {
    const n = await q("select count(*)::int as n from favorites where client_id = $1", [clientId]);
    if ((n[0]?.n ?? 0) >= 200) return Response.json({ error: "Límite de favoritos alcanzado" }, { status: 400 });
    await q("insert into favorites (client_id, vehicle_id) select $1, id from vehicles where id = $2 on conflict do nothing", [clientId, body.vehicleId]);
  }
  return Response.json({ ok: true, favorite: body.favorite !== false });
}
