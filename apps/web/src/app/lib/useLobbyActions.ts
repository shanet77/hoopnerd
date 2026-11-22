"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  createRoom,
  joinMatchmaking,
  createCpuGame,
  useSocket,
} from "./socket";
import { useAvailableSeasons } from "./useAvailableSeasons";
import type { SoloMode } from "@repo/types";
import { trackEvent } from "./analytics";
import { soloHref } from "./soloRoute";
import {
  getPlayerName,
  setPlayerName as persistPlayerName,
  setPlayerSession,
} from "./playerSession";

export function useLobbyActions(initialSeasons: number[] | null = null) {
  const { connect } = useSocket();
  const router = useRouter();
  // Start empty so the server-rendered HTML matches the first client render;
  // the saved name is loaded from localStorage after mount.
  const [playerName, setPlayerNameState] = useState<string>("");
  const [nameLoaded, setNameLoaded] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string>("");
  const [isMatchmaking, setIsMatchmaking] = useState(false);
  const [isCpuQueuing, setIsCpuQueuing] = useState(false);
  const { minYear, maxYear, loading: seasonsLoading } = useAvailableSeasons(initialSeasons);
  const [seasonYearMin, setSeasonYearMin] = useState<number | undefined>(
    undefined,
  );
  const [seasonYearMax, setSeasonYearMax] = useState<number | undefined>(
    undefined,
  );

  useEffect(() => {
    setPlayerNameState(getPlayerName());
    setNameLoaded(true);
  }, []);

  useEffect(() => {
    if (!nameLoaded) return;
    persistPlayerName(playerName);
  }, [playerName, nameLoaded]);

  const handleNameChange = (value: string) => {
    setPlayerNameState(value);
    if (feedbackMessage.includes("name")) {
      setFeedbackMessage("");
    }
  };

  const handleSeasonChange = (
    min: number | undefined,
    max: number | undefined,
  ) => {
    setSeasonYearMin(min);
    setSeasonYearMax(max);
  };

  const requireName = () => {
    if (!playerName) {
      setFeedbackMessage("Please enter your name first.");
      return false;
    }
    return true;
  };

  const obtainSocket = async () => {
    try {
      return await connect();
    } catch (error) {
      console.error("Error connecting to game server:", error);
      setFeedbackMessage("Could not reach the game server. Please try again.");
      return null;
    }
  };

  const handleCreateRoom = async (friendsOnly: boolean) => {
    if (!requireName()) return;
    const socket = await obtainSocket();
    if (!socket) return;

    try {
      const response = await createRoom(socket, friendsOnly);
      if (response.success) {
        trackEvent("room_created", {
          mode: friendsOnly ? "friends_only" : "public",
        });
        const query = friendsOnly ? `&friendsOnly=true` : "";
        router.push(
          `/room/${response.roomId}?playerName=${playerName}${query}`,
        );
      } else {
        setFeedbackMessage(`Failed to create room: ${response.message}`);
        trackEvent("room_create_failed", {
          mode: friendsOnly ? "friends_only" : "public",
        });
      }
    } catch (error) {
      console.error("Error creating room:", error);
      setFeedbackMessage("An error occurred while creating the room.");
      trackEvent("room_create_error", {
        mode: friendsOnly ? "friends_only" : "public",
      });
    }
  };

  const handleJoinMatchmaking = async () => {
    if (!requireName()) return;

    setIsMatchmaking(true);
    setFeedbackMessage("Searching for a game...");
    const socket = await obtainSocket();
    if (!socket) {
      setIsMatchmaking(false);
      return;
    }
    trackEvent("matchmaking_started");

    try {
      const response = await joinMatchmaking(socket, {
        playerName,
        friendsOnly: false,
      });
      if (response.success) {
        trackEvent("matchmaking_joined_room", {
          joined_existing_room: response.joinedExisting,
        });
        if (
          response.roomId &&
          response.playerToken &&
          typeof response.playerId === "number"
        ) {
          setPlayerSession(response.roomId, playerName, {
            token: response.playerToken,
            playerId: response.playerId,
          });
        }
        router.push(`/room/${response.roomId}?playerName=${playerName}`);
      } else {
        setFeedbackMessage(`Matchmaking failed: ${response.message}`);
        trackEvent("matchmaking_failed");
      }
    } catch (error) {
      console.error("Error joining matchmaking:", error);
      setFeedbackMessage("An error occurred during matchmaking.");
      trackEvent("matchmaking_error");
    } finally {
      setIsMatchmaking(false);
    }
  };

  const handleCpuGame = async () => {
    if (!requireName()) return;

    setIsCpuQueuing(true);
    setFeedbackMessage("Starting CPU game...");
    const socket = await obtainSocket();
    if (!socket) {
      setIsCpuQueuing(false);
      return;
    }
    const trackProps: Record<string, string | number> = { difficulty: "easy" };
    if (seasonYearMin !== undefined) {
      trackProps.seasonYearMin = seasonYearMin;
    }
    if (seasonYearMax !== undefined) {
      trackProps.seasonYearMax = seasonYearMax;
    }
    trackEvent("cpu_game_started", trackProps);

    try {
      const response = await createCpuGame(socket, {
        playerName,
        difficulty: "easy",
        seasonYearMin,
        seasonYearMax,
      });
      if (response.success && response.roomId) {
        if (seasonYearMin !== undefined && seasonYearMax !== undefined) {
          trackEvent("cpu_game_created", {
            difficulty: "easy",
            seasonYearMin,
            seasonYearMax,
          });
        } else {
          trackEvent("cpu_game_created", { difficulty: "easy" });
        }
        if (response.playerToken && typeof response.playerId === "number") {
          setPlayerSession(response.roomId, playerName, {
            token: response.playerToken,
            playerId: response.playerId,
          });
        }
        const seasonParam =
          seasonYearMin !== undefined && seasonYearMax !== undefined
            ? `&seasonYearMin=${seasonYearMin}&seasonYearMax=${seasonYearMax}`
            : "";
        router.push(
          `/room/${response.roomId}?playerName=${playerName}&cpuMode=true&cpuDifficulty=easy${seasonParam}`,
        );
      } else {
        setFeedbackMessage(`Failed to start CPU game: ${response.message}`);
        if (seasonYearMin !== undefined && seasonYearMax !== undefined) {
          trackEvent("cpu_game_failed", {
            difficulty: "easy",
            seasonYearMin,
            seasonYearMax,
          });
        } else {
          trackEvent("cpu_game_failed", { difficulty: "easy" });
        }
      }
    } catch (error) {
      console.error("Error starting CPU game:", error);
      setFeedbackMessage("An error occurred while starting CPU game.");
      if (seasonYearMin !== undefined && seasonYearMax !== undefined) {
        trackEvent("cpu_game_error", {
          difficulty: "easy",
          seasonYearMin,
          seasonYearMax,
        });
      } else {
        trackEvent("cpu_game_error", { difficulty: "easy" });
      }
    } finally {
      setIsCpuQueuing(false);
    }
  };

  const handleSoloMode = (mode: SoloMode, maxMoves?: number) => {
    if (!requireName()) return;
    trackEvent("solo_mode_selected", {
      mode,
      ...(mode === "puzzle" && maxMoves ? { max_moves: maxMoves } : {}),
    });
    router.push(soloHref(mode, maxMoves));
  };

  const handleJoinRoom = (roomId: string) => {
    if (!roomId || !playerName) {
      setFeedbackMessage("Please enter both a room ID and your name.");
      return;
    }

    trackEvent("room_code_join_submitted");
    router.push(`/room/${roomId}?playerName=${playerName}`);
  };

  const actionsDisabled = !playerName;

  return {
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
  };
}
