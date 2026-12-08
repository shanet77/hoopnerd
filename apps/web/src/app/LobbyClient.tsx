"use client";

import Link from "next/link";
import { LoaderCircle, Zap, Bot, User, Search } from "lucide-react";
import { Button } from "@repo/ui/button";
import { FeedbackBanner } from "@repo/ui/feedback-banner";
import { SocketProvider } from "./lib/socket";
import { useLobbyActions } from "./lib/useLobbyActions";
import { useLobbyStats } from "./lib/useLobbyStats";
import { useSoloLeaderboard } from "./lib/useSoloLeaderboard";
import { useLocalSoloStatus } from "./lib/useLocalSoloStatus";
import { ThemeToggle } from "../components/ThemeToggle";
import { InlineNamePrompt } from "../components/lobby/InlineNamePrompt";
import { CpuSeasonPicker } from "../components/lobby/CpuSeasonPicker";
import { SecondaryActions } from "../components/lobby/SecondaryActions";
import { LeaderboardPanel } from "../components/lobby/LeaderboardPanel";
import { DailyPuzzleCard } from "../components/lobby/DailyPuzzleCard";
import { SoloModeTiles } from "../components/lobby/SoloModeTiles";
import type { ReactNode } from "react";
import { EMPTY_LOBBY_DATA, type LobbyData } from "./lib/lobbyData";

const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "unknown";

interface LobbyProps {
	about?: ReactNode;
	initialData?: LobbyData;
}

export default function LobbyClient({
	about,
	initialData = EMPTY_LOBBY_DATA,
}: LobbyProps) {
	return (
		<SocketProvider lazy>
			<LobbyPage about={about} initialData={initialData} />
		</SocketProvider>
	);
}

function LobbyPage({
	about,
	initialData,
}: LobbyProps & { initialData: LobbyData }) {
	const { stats, error: statsError } = useLobbyStats(initialData.stats);
	const { entries: soloEntries, error: soloError } = useSoloLeaderboard(
		initialData.soloLeaderboard,
	);
	const { puzzleDate, dailyResult, personalBest } = useLocalSoloStatus();
	const {
		playerName,
		feedbackMessage,
		isMatchmaking,
		isCpuQueuing,
		minYear,
		maxYear,
		seasonsLoading,
		seasonYearMin,
		seasonYearMax,
		actionsDisabled,
		handleNameChange,
		handleSeasonChange,
		handleCreateRoom,
		handleJoinMatchmaking,
		handleCpuGame,
		handleSoloMode,
		handleJoinRoom,
	} = useLobbyActions(initialData.seasons);

	return (
		<main
			id="main-content"
			className="min-h-screen bg-gray-50 dark:bg-gray-900 py-10 px-4"
		>
			<div className="max-w-md mx-auto">
				<div className="flex items-center justify-center gap-4">
					<h1 className="font-title text-4xl font-bold text-gray-800 dark:text-gray-100 tracking-tight uppercase">
						HoopNerd
					</h1>
					<ThemeToggle />
				</div>
				<p className="mt-2 mb-8 text-center text-sm font-medium text-gray-600 dark:text-gray-400">
					The NBA trivia game where you connect teammates
				</p>

				{feedbackMessage && (
					<FeedbackBanner variant="warning">
						{feedbackMessage}
					</FeedbackBanner>
				)}

				<div className="divide-y divide-gray-200 dark:divide-gray-700">
					<section className="py-5">
						<InlineNamePrompt
							value={playerName}
							onChange={handleNameChange}
						/>
					</section>

					<section className="py-5 space-y-3" aria-label="Solo games">
						<DailyPuzzleCard
							puzzleDate={puzzleDate}
							result={dailyResult}
							disabled={actionsDisabled}
							onPlay={() => handleSoloMode("daily")}
						/>

						<div className="flex items-center gap-2 pt-2">
							<User className="h-4 w-4 text-basketball" aria-hidden="true" />
							<h2 className="text-[11px] font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400">
								Solo
							</h2>
						</div>
						<SoloModeTiles
							personalBest={personalBest}
							disabled={actionsDisabled}
							onStreak={() => handleSoloMode("streak")}
							onPuzzle={(maxMoves) => handleSoloMode("puzzle", maxMoves)}
						/>
					</section>

					<section className="py-5 space-y-3">
						<div className="flex items-center gap-2">
							<Zap className="h-4 w-4 text-basketball" aria-hidden="true" />
							<h2 className="text-[11px] font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400">
								Play Online
							</h2>
						</div>
						<Button
							onClick={handleJoinMatchmaking}
							disabled={actionsDisabled || isMatchmaking}
							variant="primary"
							size="lg"
							className="w-full"
						>
							{isMatchmaking ? (
								<span className="inline-flex items-center justify-center gap-2">
									<LoaderCircle className="h-5 w-5 animate-spin" />
									Searching...
								</span>
							) : (
								<span className="inline-flex items-center justify-center gap-2">
									<Zap className="h-5 w-5" />
									Quick Play
								</span>
							)}
						</Button>
					</section>

					<section className="py-5 space-y-4">
						<div className="flex items-center gap-2">
							<Bot className="h-4 w-4 text-basketball" aria-hidden="true" />
							<h2 className="text-[11px] font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400">
								Play vs CPU
							</h2>
						</div>
						<CpuSeasonPicker
							minYear={minYear}
							maxYear={maxYear}
							loading={seasonsLoading}
							seasonYearMin={seasonYearMin}
							seasonYearMax={seasonYearMax}
							onChange={handleSeasonChange}
						/>

						<Button
							onClick={handleCpuGame}
							disabled={actionsDisabled || isCpuQueuing}
							variant="basketball"
							size="lg"
							className="w-full"
						>
							{isCpuQueuing ? (
								"Starting..."
							) : (
								<span className="inline-flex items-center justify-center gap-2">
									<Bot className="h-5 w-5" />
									Play vs CPU
								</span>
							)}
						</Button>
					</section>

					<section className="py-5">
						<SecondaryActions
							disabled={actionsDisabled}
							onCreateRoom={() => handleCreateRoom(true)}
							onJoinRoom={handleJoinRoom}
						/>
					</section>

					<section className="py-5 space-y-3">
						<div className="flex items-center gap-2">
							<Search className="h-4 w-4 text-basketball" aria-hidden="true" />
							<h2 className="text-[11px] font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400">
								Teammate Lookup
							</h2>
						</div>
						<Link
							href="/played-together"
							className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-gray-300 bg-gray-100 px-6 py-3 font-bold text-gray-700 transition-all duration-150 hover:border-gray-400 hover:bg-white active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 dark:hover:border-gray-500 dark:hover:bg-gray-600"
						>
							<Search className="h-5 w-5" aria-hidden="true" />
							Did They Play Together?
						</Link>
					</section>

					<section className="py-5">
						<LeaderboardPanel
							stats={stats}
							statsError={statsError}
							solo={soloEntries}
							soloError={soloError}
						/>
					</section>

					{about}

					<section className="pt-5">
						<p className="text-center text-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-400">
							v{APP_VERSION}
						</p>
					</section>
				</div>
			</div>
		</main>
	);
}
