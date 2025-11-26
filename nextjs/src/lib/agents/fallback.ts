import type { TripRequest, TripPlan, Attraction, WeatherInfo, DayPlan, Budget } from "../types"
import { textSearch, weather as weatherApi } from "../services/amap"

export async function fallbackPlan(request: TripRequest): Promise<TripPlan> {
  let pois: Awaited<ReturnType<typeof textSearch>> = []
  try {
    pois = await textSearch(request.city, request.city, true)
  } catch {}
  const attractions: Attraction[] = pois.slice(0, 5).map((p) => ({
    name: p.name,
    address: p.address,
    location: p.location,
    visit_duration: 2,
    description: "",
    category: p.type,
    poi_id: p.id,
    image_url: null,
  }))
  let weather: WeatherInfo[] = []
  try {
    weather = await weatherApi(request.city)
  } catch {}
  const day: DayPlan = {
    date: request.start_date,
    day_index: 1,
    description: `${request.city}行程`,
    transportation: request.transportation,
    accommodation: request.accommodation,
    attractions,
    meals: []
  }
  const budget: Budget = {
    total_attractions: attractions.length * 60,
    total_hotels: 0,
    total_meals: 0,
    total_transportation: 50,
    total: attractions.length * 60 + 50
  }
  return {
    city: request.city,
    start_date: request.start_date,
    end_date: request.end_date,
    days: [day],
    weather_info: weather,
    overall_suggestions: "请基于真实数据安排行程",
    budget
  }
}
