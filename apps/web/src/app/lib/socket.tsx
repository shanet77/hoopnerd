"use client";

import type { Socket } from "socket.io-client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  WebSocketEvents,
  JoinRoomRequest,
  SubmitMoveRequest,
  JoinRoomResponse,
  SubmitMoveResponse,
  JoinMatchmakingRequest,
  JoinMatchmakingResponse,
  LeaveRoomRequest,
  RematchRequest,
  CreateCpuGameRequest,
  CreateCpuGameResponse,
  CreateSoloRunRequest,
  CreateSoloRunResponse,
  ResumeSoloRunRequest,
  ResumeSoloRunResponse,
  SubmitSoloMoveRequest,
  SubmitSoloMoveResponse,
  EndSoloRunRequest,
  EndSoloRunResponse,
} from "@repo/types";

export type GameSocket = Socket<WebSocketEvents, WebSocketEvents>;

export type SocketFactory = (url: string) => Promise<GameSocket>;

type SocketContextType = {
  socket: GameSocket | null;
  isConnected: boolean;
  connect: () => Promise<GameSocket>;
};

const SocketContext = createContext<SocketContextType | undefined>(undefined);

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (context === undefined) {
    throw new Error("useSocket must be used within a SocketProvider");
  }
  return context;
};

const SOCKET_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

export const CONNECT_TIMEOUT_MS = 10000;

const createSocketIoClient: SocketFactory = async (url) => {
  const { io } = await import("socket.io-client");
  return io(url, { transports: ["websocket"] });
};

export const waitForConnection = (
  socket: GameSocket,
  timeoutMs: number,
): Promise<GameSocket> => {
  if (socket.connected) return Promise.resolve(socket);
  return new Promise((resolve, reject) => {
    const onConnect = () => {
      clearTimeout(timeout);
      resolve(socket);
    };
    const timeout = setTimeout(() => {
      socket.off("connect", onConnect);
      reject(new Error("socket connection timed out"));
    }, timeoutMs);
    socket.once("connect", onConnect);
  });
};

type SocketProviderProps = {
  children: React.ReactNode;
  lazy?: boolean;
  createSocket?: SocketFactory;
};

export const SocketProvider = ({
  children,
  lazy = false,
  createSocket = createSocketIoClient,
}: SocketProviderProps) => {
  const [socket, setSocket] = useState<GameSocket | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const socketRef = useRef<GameSocket | null>(null);
  const pendingRef = useRef<Promise<GameSocket> | null>(null);
  const generationRef = useRef(0);

  const ensureSocket = useCallback(() => {
    if (pendingRef.current) return pendingRef.current;
    const generation = generationRef.current;
    const pending = createSocket(SOCKET_URL).then((newSocket) => {
      if (generation !== generationRef.current) {
        newSocket.disconnect();
        throw new Error("SocketProvider unmounted");
      }
      newSocket.on("connect", () => {
        console.log("Connected to server:", newSocket.id);
        setIsConnected(true);
      });
      newSocket.on("disconnect", () => {
        console.log("Disconnected from server");
        setIsConnected(false);
      });
      socketRef.current = newSocket;
      setSocket(newSocket);
      return newSocket;
    });
    pending.catch(() => {
      if (pendingRef.current === pending) pendingRef.current = null;
    });
    pendingRef.current = pending;
    return pending;
  }, [createSocket]);

  const connect = useCallback(
    () =>
      ensureSocket().then((activeSocket) =>
        waitForConnection(activeSocket, CONNECT_TIMEOUT_MS),
      ),
    [ensureSocket],
  );

  useEffect(() => {
    if (!lazy) {
      ensureSocket().catch(() => undefined);
    }
    return () => {
      generationRef.current += 1;
      socketRef.current?.disconnect();
      socketRef.current = null;
      pendingRef.current = null;
      setSocket(null);
      setIsConnected(false);
    };
  }, [lazy, ensureSocket]);

  const value = useMemo(
    () => ({ socket, isConnected, connect }),
    [socket, isConnected, connect],
  );

  return (
    <SocketContext.Provider value={value}>{children}</SocketContext.Provider>
  );
};

export const joinRoom = (
  socket: Socket<WebSocketEvents, WebSocketEvents>,
  data: JoinRoomRequest,
) => {
  return new Promise<JoinRoomResponse>((resolve, reject) => {
    const onJoined = (response: JoinRoomResponse) => {
      clearTimeout(timeout);
      resolve(response);
    };

    const timeout = setTimeout(() => {
      socket.off("room_joined", onJoined);
      reject(new Error("join_room timed out"));
    }, 8000);

    socket.once("room_joined", onJoined);
    socket.emit("join_room", data);
  });
};

export const submitMove = (
  socket: Socket<WebSocketEvents, WebSocketEvents>,
  data: SubmitMoveRequest,
) => {
  return new Promise<SubmitMoveResponse>((resolve) => {
    socket.emit("submit_move", data);
    socket.once("move_submitted", (response: SubmitMoveResponse) => {
      resolve(response);
    });
  });
};

export const createRoom = (
  socket: Socket<WebSocketEvents, WebSocketEvents>,
  friendsOnly: boolean = false,
) => {
  return new Promise<{ success: boolean; message: string; roomId: string }>(
    (resolve) => {
      socket.emit("create_room", friendsOnly);
      socket.once("room_created", (response) => {
        resolve(response);
      });
    },
  );
};

export const joinMatchmaking = (
  socket: Socket<WebSocketEvents, WebSocketEvents>,
  data: JoinMatchmakingRequest,
) => {
  return new Promise<JoinMatchmakingResponse>((resolve) => {
    socket.emit("join_matchmaking", data);
    socket.once("matchmaking_result", (response: JoinMatchmakingResponse) => {
      resolve(response);
    });
  });
};

export const leaveRoom = (
  socket: Socket<WebSocketEvents, WebSocketEvents>,
  data: LeaveRoomRequest,
) => {
  socket.emit("leave_room", data);
};

export const requestRematch = (
  socket: Socket<WebSocketEvents, WebSocketEvents>,
  data: RematchRequest,
) => {
  socket.emit("request_rematch", data);
};

export const createCpuGame = (
  socket: Socket<WebSocketEvents, WebSocketEvents>,
  data: CreateCpuGameRequest,
) => {
  return new Promise<CreateCpuGameResponse>((resolve, reject) => {
    const onCreated = (response: CreateCpuGameResponse) => {
      clearTimeout(timeout);
      resolve(response);
    };

    const timeout = setTimeout(() => {
      socket.off("cpu_game_created", onCreated);
      reject(new Error("create_cpu_game timed out"));
    }, 15000);

    socket.once("cpu_game_created", onCreated);
    socket.emit("create_cpu_game", data);
  });
};

export const createSoloRun = (
  socket: Socket<WebSocketEvents, WebSocketEvents>,
  data: CreateSoloRunRequest,
) => {
  return new Promise<CreateSoloRunResponse>((resolve, reject) => {
    const onCreated = (response: CreateSoloRunResponse) => {
      clearTimeout(timeout);
      resolve(response);
    };

    const timeout = setTimeout(() => {
      socket.off("solo_run_created", onCreated);
      reject(new Error("create_solo_run timed out"));
    }, 15000);

    socket.once("solo_run_created", onCreated);
    socket.emit("create_solo_run", data);
  });
};

export const resumeSoloRun = (
  socket: Socket<WebSocketEvents, WebSocketEvents>,
  data: ResumeSoloRunRequest,
) => {
  return new Promise<ResumeSoloRunResponse>((resolve, reject) => {
    const onResumed = (response: ResumeSoloRunResponse) => {
      clearTimeout(timeout);
      resolve(response);
    };

    const timeout = setTimeout(() => {
      socket.off("solo_run_resumed", onResumed);
      reject(new Error("resume_solo_run timed out"));
    }, 10000);

    socket.once("solo_run_resumed", onResumed);
    socket.emit("resume_solo_run", data);
  });
};

export const submitSoloMove = (
  socket: Socket<WebSocketEvents, WebSocketEvents>,
  data: SubmitSoloMoveRequest,
) => {
  return new Promise<SubmitSoloMoveResponse>((resolve) => {
    socket.emit("submit_solo_move", data);
    socket.once("solo_move_result", (response: SubmitSoloMoveResponse) => {
      resolve(response);
    });
  });
};

export const endSoloRun = (
  socket: Socket<WebSocketEvents, WebSocketEvents>,
  data: EndSoloRunRequest,
) => {
  return new Promise<EndSoloRunResponse>((resolve, reject) => {
    const onEnded = (response: EndSoloRunResponse) => {
      clearTimeout(timeout);
      resolve(response);
    };

    const timeout = setTimeout(() => {
      socket.off("solo_run_ended", onEnded);
      reject(new Error("end_solo_run timed out"));
    }, 10000);

    socket.once("solo_run_ended", onEnded);
    socket.emit("end_solo_run", data);
  });
};
