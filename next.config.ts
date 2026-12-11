import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  images: {
    remotePatterns: [{ protocol: "https", hostname: "**.supabase.co" }],
  },
  poweredByHeader: false,
  experimental: {
    agentUpgrade: "security",
  },
};

export default nextConfig;
