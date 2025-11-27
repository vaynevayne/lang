import type { TripRequest, TripPlan, Attraction, WeatherInfo, Hotel } from "../types";
import { textSearch, weather as weatherApi } from "../services/amap";
import { fallbackPlan } from "./fallback";
import { ChatOpenAI } from "@langchain/openai";
import { config } from "../config";
import { PLANNER_PROMPT, ATTRACTION_PROMPT, WEATHER_PROMPT, HOTEL_PROMPT } from "./prompts";
import { StateGraph, Annotation, START, END } from "@langchain/langgraph";
import { createAgent, providerStrategy, toolStrategy } from "langchain";
import { z } from "zod";
import { styleText } from "node:util";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { ChatDeepSeek } from "@langchain/deepseek";

const __logFile = join(process.cwd(), "trip_planner.log");
function writeLocalLog(tag: string, payload: any) {
  const ts = new Date().toISOString();
  let body = "";
  try {
    body = typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
  } catch {
    body = String(payload);
  }
  const line = `[${ts}] ${tag}\n${body}\n`;
  try {
    appendFileSync(__logFile, line);
  } catch {}
}

function tryExtractPlan(result: any): TripPlan | null {
  try {
    const sr = (result && typeof result === "object" && !Array.isArray(result)) ? result.structuredResponse : undefined;
    if (sr && typeof sr === "object") return sr as TripPlan;

    const msgs = Array.isArray(result) ? result : result?.messages;
    const last = Array.isArray(msgs) ? msgs[msgs.length - 1] : null;
    let text = "";
    if (last) {
      const c = last.content;
      if (Array.isArray(c)) {
        text = c.map((p: any) => (typeof p === "string" ? p : p?.text || "")).join("");
      } else {
        text = typeof c === "string" ? c : "";
      }
    }
    const parsed = text ? JSON.parse(text) : null;
    return parsed as TripPlan;
  } catch {
    return null;
  }
}

function extractJsonFromText(text: string): any | null {
  let start = -1;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') {
      if (start === -1) start = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && start !== -1) {
        const slice = text.slice(start, i + 1);
        try {
          return JSON.parse(slice);
        } catch {}
      }
    }
  }
  return null;
}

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
  console.log('ensureBudget', plan);
  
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

// -------- LangGraph 状态定义 & 图结构（供 langgraph dev / LangSmith 复用） --------
const StateSchema = Annotation.Root({
  request: Annotation<TripRequest>({ value: (x, y) => y }),
  attractions: Annotation<Attraction[]>({ value: (x, y) => y, default: () => [] }),
  weather: Annotation<WeatherInfo[]>({ value: (x, y) => y, default: () => [] }),
  hotels: Annotation<Hotel[]>({ value: (x, y) => y, default: () => [] }),
  plan: Annotation<TripPlan | null>({ value: (x, y) => y, default: () => null })
});

function createPlannerAgent() {
  if (!config.openaiApiKey) {
    return async (state: any) => ({ plan: await fallbackPlan(state.request) });
  }
  
  const base = new ChatDeepSeek({
    apiKey: config.openaiApiKey,
    model: config.openaiModel,
    temperature: 0.2,
    timeout: 60000,
    maxTokens: 1000,
  });
  const agent = createAgent({
    model: base,
    tools: [],
    prompt: PLANNER_PROMPT,
    responseFormat: toolStrategy(TripPlanSchema),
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
    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const result = await agent.invoke({ messages: [{ role: "user", content: JSON.stringify(input) }] } as any);
        console.log(styleText(["green","bold"], 'createPlannerAgent invoke result'), result.structuredResponse);
        
        writeLocalLog('createPlannerAgent invoke result', result);
        let data = tryExtractPlan(result);
        if (!data && Array.isArray(result)) {
          const last = result[result.length - 1];
          const content = last?.content;
          const text = Array.isArray(content) ? content.map((p: any) => (typeof p === "string" ? p : p?.text || "")).join("") : (typeof content === "string" ? content : "");
          if (text) data = extractJsonFromText(text) as TripPlan | null;
        }
        if (data) return { plan: ensureBudget(data) };
        // 直接调用模型，解析文本
        const direct = await base.invoke([{ role: "user", content: `${PLANNER_PROMPT}\n${JSON.stringify(input)}` }] as any);
        writeLocalLog('createPlannerAgent direct invoke result', direct);
        let directText = (direct as any)?.content || "";
        if (Array.isArray(direct)) {
          const last = direct[direct.length - 1];
          const content = last?.content;
          directText = Array.isArray(content) ? content.map((p: any) => (typeof p === "string" ? p : p?.text || "")).join("") : (typeof content === "string" ? content : "");
        }
        const parsed = typeof directText === "string" ? extractJsonFromText(directText) : null;
        if (parsed) return { plan: ensureBudget(parsed as TripPlan) };
        throw new Error("no structured response");
      } catch (err: any) {
        console.error(styleText(["red","bold"], `createPlannerAgent invoke error [attempt ${attempt}]`), err?.message || err);
        writeLocalLog('createPlannerAgent invoke error', err?.message || String(err));
        if (attempt === maxAttempts) {
          return { plan: await fallbackPlan(state.request) };
        }
        await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
    return { plan: await fallbackPlan(state.request) };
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
    console.error(styleText(["red","bold"], "nodeAttractions error"), err?.message || err);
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
  } catch (err: any) {
    console.error(styleText(["red","bold"], "nodeWeather error"), err?.message || err);
  }
  return { ...state, weather };
}

async function nodeHotels(state: State) {
  let pois: Awaited<ReturnType<typeof textSearch>> = [];
  try {
    pois = await textSearch("酒店", state.request.city, true);
  } catch (err: any) {
    console.error(styleText(["red","bold"], "nodeHotels error"), err?.message || err);
  }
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
  } catch (err: any) {
    console.error(styleText(["red","bold"], "nodePlanner error"), err?.message || err);
    return { ...state, plan: await fallbackPlan(state.request) };
  }
}

const builder = new StateGraph(StateSchema)
  .addNode("attractions_node", nodeAttractions as any)
  .addNode("weather_node", nodeWeather as any)
  .addNode("hotels_node", nodeHotels as any)
  .addNode("planner_node", createPlannerAgent() as any)
  .addEdge(START, "attractions_node")
  .addEdge("attractions_node", "weather_node")
  .addEdge("weather_node", "hotels_node")
  .addEdge("hotels_node", "planner_node")
  .addEdge("planner_node", END)


// 导出供 langgraph dev / langgraph.config.mts 使用
export const tripPlannerApp = builder.compile();

export async function planTrip(request: TripRequest): Promise<TripPlan> {
  try {
    
    const finalState = await tripPlannerApp.invoke(
      { request } as any,
      {
        // 这些信息会在 LangSmith 的 run 详情里显示，方便排查每个 node 的输入输出
        configurable: {
          runName: "planTrip",
        },
        tags: ["planTrip", "trip-planner", "langgraph"],
      } as any
    );
    return finalState.plan || (await fallbackPlan(request));
  } catch (error: any) {
    console.error(styleText(["red","bold"], "planTrip error"), error?.message || error);
    return fallbackPlan(request);
  }
}
