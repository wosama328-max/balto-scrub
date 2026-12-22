import type { Metadata, Viewport } from "next";
import ReactDOM from "react-dom";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import { ToastProvider } from "@/components/ui/toast";
import { getSiteUrl, getSupabasePublicConfig } from "@/lib/env";
import { SITE } from "@/lib/constants";
import {
  SITE_KEYWORDS,
  buildOpenGraph,
  buildRobots,
  buildTwitter,
  buildVerification,
} from "@/lib/seo";
import "./globals.css";

const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-plex-arabic",
});

// Images load straight from Supabase Storage / Unsplash (no image
// optimizer) — preconnecting shaves DNS+TLS time off the first
// image fetch, which matters most on mobile networks.
let supabaseOrigin: string | null = null;
try {
  supabaseOrigin = new URL(getSupabasePublicConfig().supabaseUrl).origin;
} catch {
  supabaseOrigin = null;
}

const siteUrl = getSiteUrl();
const defaultTitle = `${SITE.name} | ${SITE.tagline}`;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: defaultTitle,
    template: `%s | ${SITE.name}`,
  },
  description: SITE.description,
  applicationName: SITE.name,
  keywords: SITE_KEYWORDS,
  authors: [{ name: SITE.name, url: siteUrl }],
  creator: SITE.name,
  publisher: SITE.name,
  category: "shopping",
  robots: buildRobots(),
  verification: buildVerification(),
  openGraph: buildOpenGraph({
    title: defaultTitle,
    description: SITE.description,
    url: "/",
  }),
  twitter: buildTwitter({
    title: defaultTitle,
    description: SITE.description,
  }),
  icons: {
    icon: [{ url: "/icon.png", type: "image/png", sizes: "512x512" }],
    shortcut: ["/bitora-mark-v2.png"],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  manifest: "/manifest.webmanifest",
  formatDetection: {
    telephone: false,
    address: false,
    email: false,
  },
  appleWebApp: {
    capable: true,
    title: SITE.name,
    statusBarStyle: "default",
  },
  other: {
    "msapplication-TileColor": "#c8f000",
  },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // Hints the browser to open connections to the image hosts early.
  if (supabaseOrigin) ReactDOM.preconnect(supabaseOrigin);
  ReactDOM.preconnect("https://images.unsplash.com");

  return (
    <html lang="ar" dir="rtl" className={plexArabic.variable}>
      <body className="font-sans">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
