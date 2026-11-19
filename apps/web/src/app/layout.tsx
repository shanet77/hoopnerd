import "./globals.css";
import type { Metadata } from "next";
import Script from "next/script";
import { Barlow, Oswald } from "next/font/google";
import GoatCounterPageviewTracker from "./lib/GoatCounterPageviewTracker";
import UmamiPageviewTracker from "./lib/UmamiPageviewTracker";
import { isUmamiEnabled, umamiWebsiteId } from "./lib/analytics";
import { isGoatCounterEnabled } from "./lib/goatcounter";
import { ThemeProvider } from "./lib/theme";
import {
	HOME_TITLE,
	SITE_DESCRIPTION,
	SITE_KEYWORDS,
	SITE_NAME,
	SITE_URL,
} from "./lib/seo";

const oswald = Oswald({
	subsets: ["latin"],
	weight: ["400", "500", "600", "700"],
	variable: "--font-oswald",
	display: "swap",
});

const barlow = Barlow({
	subsets: ["latin"],
	weight: ["400", "500", "600", "700"],
	variable: "--font-barlow",
	display: "swap",
});

const apiHost = process.env.NEXT_PUBLIC_API_HOST;

export const metadata: Metadata = {
	metadataBase: new URL(SITE_URL),
	title: {
		default: HOME_TITLE,
		template: `%s | ${SITE_NAME}`,
	},
	description: SITE_DESCRIPTION,
	applicationName: SITE_NAME,
	keywords: SITE_KEYWORDS,
	openGraph: {
		type: "website",
		siteName: SITE_NAME,
		locale: "en_US",
		title: HOME_TITLE,
		description: SITE_DESCRIPTION,
	},
	twitter: {
		card: "summary_large_image",
		title: HOME_TITLE,
		description: SITE_DESCRIPTION,
	},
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
			<head>
				{apiHost ? (
					<link rel="preconnect" href={apiHost} crossOrigin="anonymous" />
				) : null}
			</head>
			<body className={`${oswald.variable} ${barlow.variable}`}>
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
