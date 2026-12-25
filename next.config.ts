import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  compress: true,
  experimental: {
    serverActions: {
      // Product image uploads go through server actions (admin dashboard).
      bodySizeLimit: "16mb",
    },
  },
  images: {
    // Vercel's built-in Image Optimization quota is exhausted
    // (OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED), so serve resized, long-cached
    // images through our own `/api/image` route instead. See src/lib/image-loader.ts.
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    remotePatterns: [
      { protocol: "https", hostname: "**.supabase.co" },
      { protocol: "https", hostname: "**.supabase.in" },
      { protocol: "https", hostname: "images.unsplash.com" },
      // Safka product images (productHook / import) are external CDN URLs.
      { protocol: "https", hostname: "safka-eg.com" },
      { protocol: "https", hostname: "**.safka-eg.com" },
      { protocol: "https", hostname: "safqa.com" },
      { protocol: "https", hostname: "**.safqa.com" },
      { protocol: "https", hostname: "**.safqa-eg.com" },
      // DigitalOcean Spaces CDN (Safka/صفقة product images)
      { protocol: "https", hostname: "**.digitaloceanspaces.com" },
      { protocol: "https", hostname: "safka.fra1.cdn.digitaloceanspaces.com" },
      { protocol: "http", hostname: "localhost" },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "X-DNS-Prefetch-Control", value: "on" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
