export const config = {
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  openaiBaseUrl: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
  amapApiKey: process.env.AMAP_API_KEY || '',
  unsplashAccessKey: process.env.UNSPLASH_ACCESS_KEY || ''
}
