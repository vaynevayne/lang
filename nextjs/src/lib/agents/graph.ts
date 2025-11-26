import type { TripRequest, TripPlan, Attraction, WeatherInfo, Hotel } from "../types";
import { textSearch, weather as weatherApi } from "../services/amap";
import { fallbackPlan } from "./fallback";
import { ChatOpenAI } from "@langchain/openai";
import { config } from "../config";
import { PLANNER_PROMPT, ATTRACTION_PROMPT, WEATHER_PROMPT, HOTEL_PROMPT } from "./prompts";
import { StateGraph, Annotation, START, END } from "@langchain/langgraph";
import { createAgent, providerStrategy, toolStrategy } from "langchain";
import { z } from "zod";

// 定义State类型
interface State {
  request: TripRequest;
  attractions: Attraction[];
  weather: WeatherInfo[];
  hotels: Hotel[];
  plan: TripPlan | null;
}

function parsePriceRange(s?: string): number | null {
  if (!s) return null;
  const m = String(s).match(/(\d+)\s*-\s*(\d+)/);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (isNaN(a) || isNaN(b)) return null;
  return Math.round((a + b) / 2);
}

function ensureBudget(plan: TripPlan): TripPlan {
  let totalAttractions = 0;
  let totalHotels = 0;
  let totalMeals = 0;
  let totalTransportation = 0;

  const mealDefaults: Record<string, number> = {
    breakfast: 30,
    lunch: 50,
    dinner: 80,
    snack: 20
  };

  for (const day of plan.days) {
    for (const a of day.attractions) {
      totalAttractions += Number(a.ticket_price ?? 60);
    }
    if (day.hotel) {
      const est = day.hotel.estimated_cost ?? parsePriceRange(day.hotel.price_range) ?? 400;
      totalHotels += Number(est);
    }
    for (const m of day.meals) {
      const est = m.estimated_cost ?? mealDefaults[m.type] ?? 40;
      totalMeals += Number(est);
    }
    totalTransportation += 50;
  }

  const total = totalAttractions + totalHotels + totalMeals + totalTransportation;
  const budget = {
    total_attractions: totalAttractions,
    total_hotels: totalHotels,
    total_meals: totalMeals,
    total_transportation: totalTransportation,
    total
  };
  return { ...plan, budget };
}

const LocationSchema = z.object({ longitude: z.number(), latitude: z.number() });
const AttractionSchema = z.object({
  name: z.string(),
  address: z.string(),
  location: LocationSchema,
  visit_duration: z.number(),
  description: z.string(),
  category: z.string().optional(),
  ticket_price: z.number()
});
const MealSchema = z.object({
  type: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  name: z.string(),
  description: z.string().optional(),
  estimated_cost: z.number().optional()
});
const HotelSchema = z.object({
  name: z.string(),
  address: z.string(),
  location: LocationSchema.optional(),
  price_range: z.string(),
  rating: z.string(),
  distance: z.string(),
  type: z.string(),
  estimated_cost: z.number().optional()
});
const WeatherInfoSchema = z.object({
  date: z.string(),
  day_weather: z.string(),
  night_weather: z.string(),
  day_temp: z.number(),
  night_temp: z.number(),
  wind_direction: z.string(),
  wind_power: z.string()
});
const BudgetSchema = z.object({
  total_attractions: z.number(),
  total_hotels: z.number(),
  total_meals: z.number(),
  total_transportation: z.number(),
  total: z.number()
});
const TripPlanSchema = z.object({
  city: z.string(),
  start_date: z.string(),
  end_date: z.string(),
  days: z.array(z.object({
    date: z.string(),
    day_index: z.number(),
    description: z.string(),
    transportation: z.string(),
    accommodation: z.string(),
    hotel: HotelSchema.optional(),
    attractions: z.array(AttractionSchema),
    meals: z.array(MealSchema)
  })),
  weather_info: z.array(WeatherInfoSchema),
  overall_suggestions: z.string(),
  budget: BudgetSchema
});

 

function createPlannerAgent() {
  if (!config.openaiApiKey) {
    return async (state: any) => ({ plan: await fallbackPlan(state.request) });
  }
  const base = new ChatOpenAI({ apiKey: config.openaiApiKey, model: config.openaiModel, temperature: 0.2, timeout: 30000, maxTokens: 1000 });
  const agent = (createAgent as any)({
    llm: base,
    tools: [],
    prompt: PLANNER_PROMPT,
    responseFormat: providerStrategy(TripPlanSchema)
    // 如果后续需要通过工具强约束，可改为：responseFormat: toolStrategy(TripPlanSchema)
  });
  return async (state: any) => {
    const input = {
      city: state.request.city,
      start_date: state.request.start_date,
      end_date: state.request.end_date,
      travel_days: state.request.travel_days,
      transportation: state.request.transportation,
      accommodation: state.request.accommodation,
      preferences: state.request.preferences,
      attractions: state.attractions,
      weather_info: state.weather,
      hotels: state.hotels
    };
    try {
      const result = await agent.invoke({ messages: [{ role: "user", content: JSON.stringify(input) }] } as any);
      const data = (result as any)?.structuredResponse as TripPlan;
      return { plan: ensureBudget(data) };
    } catch {
      return { plan: await fallbackPlan(state.request) };
    }
  };
}

// 节点函数实现
async function nodeAttractions(state: State) {
  const pref = (state.request.preferences && state.request.preferences[0]) || "";
  const ft = state.request.free_text_input || "";
  const keywordMap: Record<string, string> = {
    "历史文化": "博物馆",
    "自然风光": "公园",
    "美食": "美食街",
    "购物": "购物中心",
    "艺术": "美术馆",
    "休闲": "步行街",
  };
  const base = keywordMap[pref] || (/博物馆|museum/i.test(ft) ? "博物馆" : /公园|park/i.test(ft) ? "公园" : /美术馆|art/i.test(ft) ? "美术馆" : "景点");
  const keywords = base;

  let pois: Awaited<ReturnType<typeof textSearch>> = [];
  try {
    pois = await textSearch(keywords, state.request.city, true);
  } catch (err: any) {
    console.log('nodeAttractions error', err?.message || err);
  }

  const attractions: Attraction[] = pois.slice(0, 6).map((p) => ({
    name: (p.name || "").trim(),
    address: p.address,
    location: p.location,
    visit_duration: 120,
    description: "",
    category: p.type,
    rating: undefined,
    poi_id: p.id,
    image_url: null,
    ticket_price: 60,
  }));

  return { ...state, attractions };
}

async function nodeWeather(state: State) {
  let weather: WeatherInfo[] = [];
  try {
    weather = await weatherApi(state.request.city);
  } catch {}
  return { ...state, weather };
}

async function nodeHotels(state: State) {
  console.log('nodeHotels city', state.request.city);
  let pois: Awaited<ReturnType<typeof textSearch>> = [];
  try {
    pois = await textSearch("酒店", state.request.city, true);
  } catch (err: any) {
    console.log('nodeHotels error', err?.message || err);
  }
  console.log('nodeHotels pois', Array.isArray(pois) ? pois.length : 0);
  const hotels: Hotel[] = pois.slice(0, 5).map((p) => ({
    name: (p.name || "").trim(),
    address: p.address,
    location: p.location,
    price_range: "300-500元",
    rating: "4.5",
    distance: "2km",
    type: p.type || "酒店",
    estimated_cost: 400
  }));
  return { ...state, hotels };
}

async function nodePlanner(state: State) {
  if (!config.openaiApiKey) {
    return { ...state, plan: await fallbackPlan(state.request) };
  }

  try {
    const agent = createPlannerAgent();
    const result = await agent(state as any);
    return { ...state, plan: result.plan };
  } catch {
    return { ...state, plan: await fallbackPlan(state.request) };
  }
}

export async function planTrip(request: TripRequest): Promise<TripPlan> {
  try {
    const StateSchema = Annotation.Root({
      request: Annotation<TripRequest>({ value: (x, y) => y }),
      attractions: Annotation<Attraction[]>({ value: (x, y) => y, default: () => [] }),
      weather: Annotation<WeatherInfo[]>({ value: (x, y) => y, default: () => [] }),
      hotels: Annotation<Hotel[]>({ value: (x, y) => y, default: () => [] }),
      plan: Annotation<TripPlan | null>({ value: (x, y) => y, default: () => null })
    });

    const builder = new StateGraph(StateSchema)
      .addNode("attractions_node", nodeAttractions as any)
      .addNode("weather_node", nodeWeather as any)
      .addNode("hotels_node", nodeHotels as any)
      .addNode("planner_node", createPlannerAgent() as any)
      .addEdge(START, "attractions_node")
      .addEdge("attractions_node", "weather_node")
      .addEdge("weather_node", "hotels_node")
      .addEdge("hotels_node", "planner_node")
      .addEdge("planner_node", END);

    const app = builder.compile();
    const finalState = await app.invoke({ request } as any);
    return finalState.plan || (await fallbackPlan(request));
  } catch (error: any) {
    console.error('planTrip error', error?.message || error);
    return fallbackPlan(request);
  }
}
