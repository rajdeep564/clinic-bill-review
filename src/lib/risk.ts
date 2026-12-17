import type { Bill, RiskFlag } from "../api/mock-api";

/** Below this the AI's own confidence counts as a warning, even with no flag. */
export const LOW_CONFIDENCE = 0.6;

/** Flags that point at money charged wrongly, so they are shown in red and sorted first. */
const URGENT: readonly RiskFlag[] = ["possible_duplicate", "high_amount"];

export type RiskFilter = "all" | "flagged" | "unflagged";

/** The reasons a bill needs a closer look, most urgent first. Empty means none. */
export function warnings(bill: Bill): RiskFlag[] {
  const flags = [...bill.ai.riskFlags];
  if (bill.ai.confidence < LOW_CONFIDENCE && !flags.includes("low_confidence")) {
    flags.push("low_confidence");
  }
  return flags.sort((a, b) => Number(isUrgent(b)) - Number(isUrgent(a)));
}

export function isUrgent(flag: RiskFlag): boolean {
  return URGENT.includes(flag);
}

export function hasWarning(bill: Bill): boolean {
  return warnings(bill).length > 0;
}

export function matchesRisk(bill: Bill, filter: RiskFilter): boolean {
  if (filter === "all") return true;
  return hasWarning(bill) === (filter === "flagged");
}

/** 2 for an urgent flag, 1 for any other warning, 0 for none. */
function riskLevel(bill: Bill): number {
  const flags = warnings(bill);
  return flags.some(isUrgent) ? 2 : flags.length > 0 ? 1 : 0;
}

/** Urgent bills first, then other warnings, then the rest, each by bill number. */
export function sortForReview(bills: Bill[]): Bill[] {
  return [...bills].sort((a, b) => riskLevel(b) - riskLevel(a) || a.id.localeCompare(b.id));
}

/** Other bills today for the same patient, matched on name and phone. */
export function sameDayBills(bill: Bill, bills: Bill[]): Bill[] {
  return bills.filter(
    (other) =>
      other.id !== bill.id &&
      other.patient.name === bill.patient.name &&
      other.patient.phone === bill.patient.phone,
  );
}

/** True when two bills charge the same things: same doctor, lines and total. */
export function chargesMatch(a: Bill, b: Bill): boolean {
  const lines = (bill: Bill) =>
    bill.lines.map((l) => `${l.description}|${l.quantity}|${l.unitPrice}`).join("\n");
  return a.doctor === b.doctor && a.total === b.total && lines(a) === lines(b);
}
