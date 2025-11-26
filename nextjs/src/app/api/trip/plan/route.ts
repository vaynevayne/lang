import { NextRequest, NextResponse } from "next/server"
import { planTrip } from "@agents/graph"

const DEFAULT_ALLOWED_ORIGIN = process.env.NEXT_PUBLIC_CORS_ORIGIN || "http://localhost:5173"
function getCorsHeaders(req: NextRequest) {
  const origin = req.headers.get("origin") || DEFAULT_ALLOWED_ORIGIN
  const reqHeaders = req.headers.get("access-control-request-headers") || "Content-Type, Authorization"
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": reqHeaders,
    "Access-Control-Allow-Credentials": "true",
    Vary: "Origin",
  }
}

export const runtime = "nodejs"

export async function POST(req: NextRequest) {
  console.log('++++');
  
  try {
    const body = await req.json()
    const plan = await planTrip(body)
    return new Response(
      JSON.stringify({ success: true, message: "旅行计划生成成功", data: plan }),
      { headers: { "content-type": "application/json", ...getCorsHeaders(req) } }
    )
  } catch (e: any) {
    return new Response(
      JSON.stringify({ success: false, message: String(e?.message || e) }),
      { status: 500, headers: { ...getCorsHeaders(req) } }
    )
  }
}
export async function OPTIONS(req: NextRequest) {
  console.log('处理OPTIONS预检请求')
  return new NextResponse(null, { status: 200, headers: getCorsHeaders(req) })
}
