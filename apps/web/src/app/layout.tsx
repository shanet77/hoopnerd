import "./globals.css";
import type { Metadata } from "next";
import Script from "next/script";
import { Oswald } from "next/font/google";
import GoatCounterPageviewTracker from "./lib/GoatCounterPageviewTracker";
import UmamiPageviewTracker from "./lib/UmamiPageviewTracker";
import { isUmamiEnabled, umamiWebsiteId } from "./lib/analytics";
import { isGoatCounterEnabled } from "./lib/goatcounter";
import { ThemeProvider } from "./lib/theme";

const oswald = Oswald({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-oswald",
  display: "swap",
});

export const metadata: Metadata = {
  icons: {
    icon: "/basketball_favicon.png",
    shortcut: "/basketball_favicon.png",
    apple: "/basketball_favicon.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={oswald.variable}>
        <ThemeProvider>
          <a href="#main-content" className="skip-link">
            Skip to main content
          </a>
          {isUmamiEnabled ? (
            <>
              <Script
                defer
                src="https://cloud.umami.is/script.js"
                data-website-id={umamiWebsiteId}
                strategy="afterInteractive"
              />
              <UmamiPageviewTracker />
            </>
          ) : null}
          {isGoatCounterEnabled ? (
            <>
              <Script
                src="/_gc/count.js"
                data-goatcounter="/_gc/count"
                data-goatcounter-settings='{"no_onload":true}'
                strategy="afterInteractive"
              />
              <GoatCounterPageviewTracker />
            </>
          ) : null}
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
