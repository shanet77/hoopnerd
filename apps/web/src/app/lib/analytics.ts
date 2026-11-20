import { countEvent } from "./goatcounter";

type EventValue = string | number | boolean;

export const trackEvent = (
  eventName: string,
  _props?: Record<string, EventValue>,
) => {
  countEvent(eventName);
};
