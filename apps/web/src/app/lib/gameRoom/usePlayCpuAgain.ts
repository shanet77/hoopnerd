"use client";

import { useState } from "react";
import type { Socket } from "socket.io-client";
import { createCpuGame } from "../socket";
import { setPlayerSession } from "../playerSession";
import { trackEvent } from "../analytics";

export type PlayCpuAgainStatus = "idle" | "starting" | "failed";

type PlayCpuAgainOptions = {
	socket: Socket | null;
	playerName: string;
	seasonYearMin?: number;
	seasonYearMax?: number;
	leaveCurrentGame: () => void;
	openRoom: (roomId: string) => void;
};

export function usePlayCpuAgain({
	socket,
	playerName,
	seasonYearMin,
	seasonYearMax,
	leaveCurrentGame,
	openRoom,
}: PlayCpuAgainOptions) {
	const [status, setStatus] = useState<PlayCpuAgainStatus>("idle");

	const playCpuAgain = async () => {
		if (!socket || status === "starting") return;
		setStatus("starting");
		trackEvent("cpu_rematch_started", { difficulty: "easy" });

		try {
			const response = await createCpuGame(socket, {
				playerName,
				difficulty: "easy",
				seasonYearMin,
				seasonYearMax,
			});
			if (!response.success || !response.roomId) {
				setStatus("failed");
				trackEvent("cpu_rematch_failed", { difficulty: "easy" });
				return;
			}
			if (response.playerToken && typeof response.playerId === "number") {
				setPlayerSession(response.roomId, playerName, {
					token: response.playerToken,
					playerId: response.playerId,
				});
			}
			leaveCurrentGame();
			openRoom(response.roomId);
		} catch {
			setStatus("failed");
			trackEvent("cpu_rematch_failed", { difficulty: "easy" });
		}
	};

	return { status, playCpuAgain };
}
