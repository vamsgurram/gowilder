import { addDays, daysBetween, longDate, todayISO } from "./format";

export interface WindowInfo {
  inWindow: boolean;
  opensOn: string;
  text: string;
}

/** Standard GoWild! booking window: day before departure (domestic), 10 days before (international). */
export function goWildWindow(date: string, international: boolean): WindowInfo {
  const lead = international ? 10 : 1;
  const opensOn = addDays(date, -lead);
  const daysOut = daysBetween(todayISO(), date);
  const inWindow = daysOut <= lead;
  const kind = international ? "international" : "domestic";
  return {
    inWindow,
    opensOn,
    text: inWindow
      ? `Inside the standard GoWild! window for ${kind} flights.`
      : `Outside the standard ${kind} window, which opens ${longDate(opensOn)}. GoWild! seats may not show yet, or may carry an early-booking charge.`,
  };
}
