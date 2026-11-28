import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic, Noto_Naskh_Arabic } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";
import { RegisterSW } from "./SW";
import { ToastHost } from "./Toast";
import { Shell } from "./Shell";

// Theme: explicit choice in localStorage, otherwise follow the system. Runs
// before paint so there is no light/dark flash.
const themeInit = `(function(){try{var t=localStorage.getItem("theme");var d=t?t==="dark":matchMedia("(prefers-color-scheme:dark)").matches;if(d)document.documentElement.setAttribute("data-theme","dark");if(!t){matchMedia("(prefers-color-scheme:dark)").addEventListener("change",function(e){if(!localStorage.getItem("theme")){if(e.matches)document.documentElement.setAttribute("data-theme","dark");else document.documentElement.removeAttribute("data-theme");}});}}catch(e){}})();`;
const isVercel = process.env.VERCEL === "1";

const ui = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-ui",
});
const display = Noto_Naskh_Arabic({
  subsets: ["arabic"],
  weight: ["600", "700"],
  display: "swap",
  variable: "--font-display",
});

const TITLE = "كتاب وصفات أمير";
const DESC = "ماذا أطبخ اليوم؟ وصفاتي المحفوظة، خطة الأسبوع، وقائمة التسوق.";

export const metadata: Metadata = {
  metadataBase: new URL("https://recipes.amirshetaia.com"),
  title: { default: TITLE, template: `%s — ${TITLE}` },
  description: DESC,
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "وصفات أمير", statusBarStyle: "default" },
  openGraph: { title: TITLE, description: DESC, type: "website", locale: "ar_AR" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESC },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f1e9" },
    { media: "(prefers-color-scheme: dark)", color: "#13100d" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning className={`${ui.variable} ${display.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <Shell>{children}</Shell>
        <ToastHost />
        <RegisterSW />
        {isVercel && <Analytics />}
        {isVercel && <SpeedInsights />}
      </body>
    </html>
  );
}
