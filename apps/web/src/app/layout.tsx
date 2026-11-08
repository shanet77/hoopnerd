import "./globals.css";
import type { Metadata } from "next";
import Script from "next/script";
import { Barlow, Oswald } from "next/font/google";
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

const barlow = Barlow({
	subsets: ["latin"],
	weight: ["400", "500", "600", "700"],
	variable: "--font-barlow",
	display: "swap",
});

const apiHost = process.env.NEXT_PUBLIC_API_HOST;

export const metadata: Metadata = {
	title: "HoopNerd: An NBA Connection Game",
	description:
		"Connect NBA players who were teammates on the same team in the same season. Play solo streaks, challenge the CPU, or face friends.",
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
