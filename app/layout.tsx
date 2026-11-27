import type { Metadata } from "next"
import { Fredoka, Nunito, Geist_Mono } from "next/font/google"

import "stream-chat-react/css/index.css"
import "./globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { cn } from "@/lib/utils"

const nunito = Nunito({ subsets: ["latin"], variable: "--font-sans" })
const fredoka = Fredoka({ subsets: ["latin"], variable: "--font-display", weight: ["500", "600", "700"] })
const fontMono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" })

const description = "Family gift lists, a deal-hunting agent, and a chat for every gift. Built on Stream Feeds + Chat."

export const metadata: Metadata = {
  // Makes the link-preview image an absolute URL so iMessage, Slack, etc. can fetch it.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://sleighed.app"),
  title: "Sleighed — Christmas shopping, conquered.",
  description,
  applicationName: "Sleighed",
  appleWebApp: { title: "Sleighed", capable: true, statusBarStyle: "default" },
  openGraph: {
    type: "website",
    siteName: "Sleighed",
    title: "Sleighed — Christmas shopping, conquered.",
    description,
    url: "/",
  },
  twitter: { card: "summary_large_image", title: "Sleighed — Christmas shopping, conquered.", description },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("antialiased font-sans", nunito.variable, fredoka.variable, fontMono.variable)}
    >
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  )
}
