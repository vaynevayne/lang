import { NextRequest } from "next/server"
import { getPhotoUrl } from "@services/unsplash"

export const runtime = "nodejs"

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const name = searchParams.get("name") || ""
  const city = searchParams.get("city") || ""
  const queryPrimary = [name, city, "landmark"].filter(Boolean).join(" ")
  const url = await getPhotoUrl(queryPrimary)
  const fallback = url || await getPhotoUrl(name)
  return new Response(JSON.stringify({ success: true, message: "获取图片成功", data: { name, photo_url: fallback } }), { headers: { "content-type": "application/json", "access-control-allow-origin": "*" } })
}

export async function OPTIONS() {
  return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" } })
}
