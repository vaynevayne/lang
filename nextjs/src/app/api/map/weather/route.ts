import { NextRequest } from "next/server"
import { weather } from "@services/amap"

export const runtime = "nodejs"

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const city = searchParams.get("city") || ""
  const data = await weather(city)
  return new Response(JSON.stringify({ success: true, message: "天气查询成功", data }), { headers: { "content-type": "application/json", "access-control-allow-origin": "*" } })
}

export async function OPTIONS() {
  return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" } })
}
