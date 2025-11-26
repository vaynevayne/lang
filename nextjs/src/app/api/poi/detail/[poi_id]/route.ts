import { NextRequest } from "next/server"
import { poiDetail } from "@services/amap"

export const runtime = "nodejs"

export async function GET(_req: NextRequest, { params }: { params: { poi_id: string } }) {
  const data = await poiDetail(params.poi_id)
  return new Response(JSON.stringify({ success: true, message: "获取POI详情成功", data }), { headers: { "content-type": "application/json", "access-control-allow-origin": "*" } })
}

export async function OPTIONS() {
  return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" } })
}
