export type Location = { longitude: number; latitude: number }

export type Attraction = {
  name: string
  address: string
  location: Location
  visit_duration: number
  description: string
  category?: string
  rating?: number
  photos?: string[]
  poi_id?: string
  image_url?: string | null
  ticket_price?: number
}

export type Meal = {
  type: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  name: string
  address?: string
  location?: Location | null
  description?: string
  estimated_cost?: number
}

export type Hotel = {
  name: string
  address: string
  location?: Location | null
  price_range?: string
  rating?: string
  distance?: string
  type?: string
  estimated_cost?: number
}

export type DayPlan = {
  date: string
  day_index: number
  description: string
  transportation: string
  accommodation: string
  hotel?: Hotel | null
  attractions: Attraction[]
  meals: Meal[]
}

export type WeatherInfo = {
  date: string
  day_weather: string
  night_weather: string
  day_temp: number
  night_temp: number
  wind_direction: string
  wind_power: string
}

export type Budget = {
  total_attractions: number
  total_hotels: number
  total_meals: number
  total_transportation: number
  total: number
}

export type TripPlan = {
  city: string
  start_date: string
  end_date: string
  days: DayPlan[]
  weather_info: WeatherInfo[]
  overall_suggestions: string
  budget?: Budget | null
}

export type TripRequest = {
  city: string
  start_date: string
  end_date: string
  travel_days: number
  transportation: string
  accommodation: string
  preferences: string[]
  free_text_input?: string
}

export type POIInfo = {
  id: string
  name: string
  type: string
  address: string
  location: Location
  tel?: string | null
}

export type RouteInfo = {
  distance: number
  duration: number
  route_type: string
  description: string
}
