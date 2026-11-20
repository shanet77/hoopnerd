// Self-hosted GoatCounter (RackNerd). edge-caddy proxies /_gc/count and
// /_gc/count.js to it first-party, so no ID or env var is needed — it is on
// for production builds only. Every site shares one GoatCounter site, so
// paths are prefixed with the host (e.g. "hoopnerd.xyz/solo").

declare global {
  interface Window {
    goatcounter?: {
      count?: (vars: { path?: string; title?: string; event?: boolean }) => void;
    };
  }
}

export const isGoatCounterEnabled = process.env.NODE_ENV === "production";

// Room ids are per-game; collapse them so visits aggregate per page type.
export const goatcounterPath = (host: string, pathname: string) =>
  `${host}${pathname.replace(/^\/room\/[^/]+/, "/room/:id")}`;

const RETRY_MS = 100;
const MAX_TRIES = 50; // count.js loads async; give it ~5s.

const send = (vars: { path: string; event?: boolean }) => {
  if (!isGoatCounterEnabled || typeof window === "undefined") {
    return;
  }
  let tries = 0;
  const attempt = () => {
    const count = window.goatcounter?.count;
    if (typeof count === "function") {
      count(vars);
      return;
    }
    tries += 1;
    if (tries < MAX_TRIES) {
      setTimeout(attempt, RETRY_MS);
    }
  };
  attempt();
};

export const goatcounterEventPath = (host: string, eventName: string) =>
  `${host}/${eventName}`;

export const countPageview = (pathname: string) => {
  if (typeof window === "undefined") {
    return;
  }
  send({ path: goatcounterPath(window.location.host, pathname) });
};

export const countEvent = (eventName: string) => {
  if (typeof window === "undefined") {
    return;
  }
  send({
    path: goatcounterEventPath(window.location.host, eventName),
    event: true,
  });
};
