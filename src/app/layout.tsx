import type { Metadata, Viewport } from "next";
import ReactDOM from "react-dom";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import { ToastProvider } from "@/components/ui/toast";
import { getSiteUrl, getSupabasePublicConfig } from "@/lib/env";
import { SITE } from "@/lib/constants";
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

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: `${SITE.name} | ${SITE.tagline}`,
    template: `%s | ${SITE.name}`,
  },
  description: SITE.description,
  applicationName: SITE.name,
  keywords: [
    "Bitora",
    "متجر إلكتروني",
    "تسوق أونلاين",
    "منتجات مميزة",
    "إلكترونيات",
    "أدوات منزلية",
    "موضة",
    "جمال وعناية",
    "دفع عند الاستلام",
    "شحن لكل مصر",
  ],
  openGraph: {
    type: "website",
    locale: "ar_EG",
    siteName: SITE.name,
    title: `${SITE.name} | ${SITE.tagline}`,
    description: SITE.description,
    images: [{ url: "/bitora-mark-v2.png", width: 512, height: 512, alt: SITE.name }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE.name} | ${SITE.tagline}`,
    description: SITE.description,
    images: ["/bitora-mark-v2.png"],
  },
  icons: {
    icon: "/icon.png",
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
