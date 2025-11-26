import { config } from "@lib/config"

export async function searchPhotos(query: string, perPage = 1) {
  try {
    const u = new URL("https://api.unsplash.com/search/photos")
    u.searchParams.set("query", query)
    u.searchParams.set("per_page", String(perPage))
    u.searchParams.set("client_id", config.unsplashAccessKey)
    const res = await fetch(u.toString(), { cache: "no-store" })
    if (!res.ok) return []
    const data = await res.json()
    const results = data.results || []
    return results.map((p: any) => ({ id: p.id, url: p.urls?.regular, thumb: p.urls?.thumb, description: p.description || p.alt_description, photographer: p.user?.name }))
  } catch {
    return []
  }
}

export async function getPhotoUrl(query: string) {
  const photos = await searchPhotos(query, 1)
  return photos[0]?.url || null
}
