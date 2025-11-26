/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: {
      allowedOrigins: ["*"]
    }
  },
  webpack(config, { dev }) {
    if (dev) {
      config.cache = false
    }
    return config
  }
}

export default nextConfig
