import { config } from "@lib/config"
import { Location, POIInfo, WeatherInfo, RouteInfo } from "@lib/types"

const base = "https://restapi.amap.com"

async function getJson(url: string, params: Record<string, string | number>) {
  const u = new URL(url)
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, String(v)))
  const res = await fetch(u.toString(), { cache: "no-store" })
  if (!res.ok) throw new Error(String(res.status))
  return res.json()
}

export async function textSearch(keywords: string, city: string, citylimit = true): Promise<POIInfo[]> {
  const data = await getJson(`${base}/v3/place/text`, {
    key: config.amapApiKey,
    keywords,
    city,
    citylimit: citylimit ? "true" : "false",
    offset: 10
  })
  const pois = (data.pois || []) as any[]
  return pois.map((p) => ({
    id: p.id,
    name: p.name,
    type: p.type || "",
    address: p.address || "",
    location: { longitude: Number(p.location?.split(",")[0] || 0), latitude: Number(p.location?.split(",")[1] || 0) },
    tel: p.tel || null
  }))
}

export async function weather(city: string): Promise<WeatherInfo[]> {
  const data = await getJson(`${base}/v3/weather/weatherInfo`, {
    key: config.amapApiKey,
    city,
    extensions: "all"
  })
  const casts = ((data.forecasts?.[0]?.casts) || []) as any[]
  return casts.map((c) => ({
    date: c.date,
    day_weather: c.dayweather,
    night_weather: c.nightweather,
    day_temp: Number(c.daytemp || 0),
    night_temp: Number(c.nighttemp || 0),
    wind_direction: c.daywind || "",
    wind_power: c.daypower || ""
  }))
}

export async function geocode(address: string, city?: string): Promise<Location | null> {
  const data = await getJson(`${base}/v3/geocode/geo`, {
    key: config.amapApiKey,
    address,
    city: city || ""
  })
  const loc = data.geocodes?.[0]?.location
  if (!loc) return null
  const [lng, lat] = String(loc).split(",").map((x) => Number(x))
  return { longitude: lng, latitude: lat }
}

export async function directionByCoords(origin: Location, destination: Location, routeType: string): Promise<RouteInfo> {
  const originStr = `${origin.longitude},${origin.latitude}`
  const destStr = `${destination.longitude},${destination.latitude}`
  const map: Record<string, string> = {
    walking: "walking",
    driving: "driving",
    transit: "transit"
  }
  const type = map[routeType] || "walking"
  const path = type === "walking" ? "/v3/direction/walking" : type === "driving" ? "/v3/direction/driving" : "/v3/direction/transit/integrated"
  const data = await getJson(`${base}${path}`, {
    key: config.amapApiKey,
    origin: originStr,
    destination: destStr,
    city: type === "transit" ? "" : ""
  })
  if (type === "walking") {
    const route = data.route
    const path0 = route.paths?.[0]
    return { distance: Number(path0?.distance || 0), duration: Number(path0?.duration || 0), route_type: "walking", description: "walking" }
  }
  if (type === "driving") {
    const route = data.route
    const path0 = route.paths?.[0]
    return { distance: Number(path0?.distance || 0), duration: Number(path0?.duration || 0), route_type: "driving", description: "driving" }
  }
  const route = data.route
  const trans0 = route.transits?.[0]
  return { distance: Number(trans0?.distance || 0), duration: Number(trans0?.duration || 0), route_type: "transit", description: "transit" }
}

export async function poiDetail(id: string) {
  const data = await getJson(`${base}/v3/place/detail`, { key: config.amapApiKey, id })
  return data
}
