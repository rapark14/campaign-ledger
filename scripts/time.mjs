/**
 * In-game date helpers. The ledger uses Foundry's core world time and calendar; it only stores the
 * world time at which the campaign's Day 1 started.
 */
import * as L from "./logic.mjs";
import { S } from "./store.mjs";

export function dayParts() {
  const d = game.time.calendar?.days ?? {};
  const hours = Number(d.hoursPerDay) || 24;
  const minutes = Number(d.minutesPerHour) || 60;
  const seconds = Number(d.secondsPerMinute) || 60;
  return { hours, minutes, seconds, perDay: hours * minutes * seconds };
}

export function campaignStart() {
  const s = S("calendar")?.start;
  return (s === null || s === undefined || !Number.isFinite(Number(s))) ? null : Number(s);
}

/** The calendar's own date text, with a plain fallback. */
export function dateLabel() {
  const cal = game.time.calendar;
  const c = game.time.components ?? {};
  try {
    if ( typeof cal?.constructor?.formatMonthDayYear === "function" ) return cal.format(c, "formatMonthDayYear");
  } catch(err) { /* fall through to the plain label */ }
  try {
    const month = cal?.months?.values?.[c.month];
    const name = month?.name ? game.i18n.localize(month.name) : null;
    const year = (c.year ?? 0) + (cal?.years?.yearZero ?? 0);
    if ( name ) return `${name} ${(c.dayOfMonth ?? 0) + 1}, ${year}`;
  } catch(err) { /* fall through */ }
  return `World day ${Math.floor(game.time.worldTime / dayParts().perDay) + 1}`;
}

export function timeLabel() {
  const c = game.time.components ?? {};
  return `${String(c.hour ?? 0).padStart(2, "0")}:${String(c.minute ?? 0).padStart(2, "0")}`;
}

/** { time, day, date, clock, text } for right now. day is null until the GM sets Day 1. */
export function today() {
  const time = game.time.worldTime;
  const start = campaignStart();
  const day = start === null ? null : L.dayNumber(time, start, dayParts().perDay);
  const date = dateLabel();
  return { time, day, date, clock: timeLabel(), text: day === null ? date : `Day ${day} (${date})` };
}

/** Seconds from now until the next dawn. */
export function secondsUntilDawn() {
  const p = dayParts();
  const c = game.time.components ?? {};
  const now = ((c.hour ?? 0) * p.minutes * p.seconds) + ((c.minute ?? 0) * p.seconds) + (c.second ?? 0);
  const hour = Math.min(Math.max(0, Number(S("dawnHour")) || 0), p.hours - 1);
  return L.secondsToNextDawn(now, hour * p.minutes * p.seconds, p.perDay);
}
