import { describe, expect, it } from "vitest";
import demo from "../data/demo.json";
import { buildTickets } from "./slips";
import type { Prediction } from "./types";
import { kickoffTime } from "./format";

const predictions = (demo.predictions as unknown as Prediction[]).map((p) => ({
  ...p,
  time: kickoffTime(p.match_date),
}));

const eligible = predictions.filter(
  (p) =>
    p.data_factor >= 0.8 &&
    !p.flags.some((f) => f.toLowerCase().includes("limited")) &&
    p.agree !== "Split",
);

describe("buildTickets", () => {
  it("lands inside the requested odds band with one leg per match", () => {
    const tickets = buildTickets(eligible, [2, 5, 10], "auto");
    expect(tickets.map((t) => t.target)).toEqual([2, 5, 10]);
    for (const ticket of tickets) {
      expect(ticket.ok).toBe(true);
      expect(ticket.total_odds).toBeGreaterThanOrEqual(ticket.target * 0.92 - 0.011);
      expect(ticket.total_odds).toBeLessThanOrEqual(ticket.target * 1.3 + 0.011);
      expect(ticket.legs.length).toBeGreaterThanOrEqual(2);
      expect(new Set(ticket.legs.map((l) => l.match_uid)).size).toBe(ticket.legs.length);
      for (const leg of ticket.legs) {
        expect(leg.conf).toBeGreaterThanOrEqual(0.4);
        expect(leg.odds).toBeGreaterThan(1);
      }
      const joint = ticket.legs.reduce((acc, leg) => acc * leg.prob, 1);
      expect(ticket.joint_prob).toBeCloseTo(joint, 4);
    }
  });

  it("respects locks and bans when rebuilding", () => {
    const base = buildTickets(eligible, [5], "auto")[0];
    const locked = base.legs[0];
    const key = `${locked.match_uid}|${locked.label}`;

    const withLock = buildTickets(eligible, [5], "auto", { 5: new Set([key]) }, {})[0];
    expect(withLock.legs.some((l) => `${l.match_uid}|${l.label}` === key)).toBe(true);

    const banned = new Set([`${base.legs[1]?.match_uid}|${base.legs[1]?.label}`]);
    const withBan = buildTickets(eligible, [5], "auto", {}, { 5: banned })[0];
    expect(
      withBan.legs.some((l) => `${l.match_uid}|${l.label}` === [...banned][0]),
    ).toBe(false);
  });
});
