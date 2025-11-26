import { NextRequest } from "next/server"
import { geocode, directionByCoords } from "@services/amap"

export const runtime = "nodejs"

export async function POST(req: NextRequest) {
  const body = await req.json()
  const origin = await geocode(body.origin_address, body.origin_city)
  const dest = await geocode(body.destination_address, body.destination_city)
  if (!origin || !dest) return new Response(JSON.stringify({ success: false, message: "地址解析失败" }), { status: 400 })
  const info = await directionByCoords(origin, dest, body.route_type || "walking")
  return new Response(JSON.stringify({ success: true, message: "路线规划成功", data: info }), { headers: { "content-type": "application/json", "access-control-allow-origin": "*" } })
}

export async function OPTIONS() {
  return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" } })
}
