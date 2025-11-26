import { NextRequest } from "next/server"
import { textSearch } from "@services/amap"

export const runtime = "nodejs"

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const keywords = searchParams.get("keywords") || ""
  const city = searchParams.get("city") || ""
  const citylimit = (searchParams.get("citylimit") || "true") === "true"
  const data = await textSearch(keywords, city, citylimit)
  return new Response(JSON.stringify({ success: true, message: "POI搜索成功", data }), { headers: { "content-type": "application/json", "access-control-allow-origin": "*" } })
}

export async function OPTIONS() {
  return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" } })
}
