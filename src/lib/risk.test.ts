import { expect, it } from "vitest";
import type { Bill, RiskFlag } from "../api/mock-api";
import { chargesMatch, matchesRisk, sameDayBills, sortForReview, warnings } from "./risk";

function bill(id: string, riskFlags: RiskFlag[] = [], extra: Partial<Bill> = {}): Bill {
  return {
    id,
    clinic: "Test clinic",
    patient: { name: "Test", age: 40, phone: "1" },
    doctor: "Dr. Test",
    visitDate: "2026-12-16",
    visitType: "new",
    previousVisitDate: null,
    lines: [{ id: `${id}-L`, description: "Consultation", quantity: 1, unitPrice: 500 }],
    discount: 0,
    total: 500,
    paymentMode: "cash",
    status: "pending",
    rejectReason: null,
    ai: { confidence: 0.9, summary: "", appliedRuleIds: [], riskFlags },
    updatedAt: "2026-12-16T00:00:00.000Z",
    ...extra,
  };
}

it("lists urgent flags first and adds low confidence below 60%", () => {
  const b = bill("B-1", ["suggested_rule_used", "high_amount"], {
    ai: { confidence: 0.5, summary: "", appliedRuleIds: [], riskFlags: ["suggested_rule_used", "high_amount"] },
  });
  expect(warnings(b)).toEqual(["high_amount", "suggested_rule_used", "low_confidence"]);
});

it("sorts urgent bills, then other warnings, then the rest", () => {
  const ids = sortForReview([
    bill("B-1"),
    bill("B-2", ["missing_info"]),
    bill("B-3", ["possible_duplicate"]),
  ]).map((b) => b.id);
  expect(ids).toEqual(["B-3", "B-2", "B-1"]);
});

it("filters by warnings", () => {
  const flagged = bill("B-1", ["missing_info"]);
  const clean = bill("B-2");
  expect([flagged, clean].filter((b) => matchesRisk(b, "flagged"))).toEqual([flagged]);
  expect([flagged, clean].filter((b) => matchesRisk(b, "unflagged"))).toEqual([clean]);
  expect([flagged, clean].filter((b) => matchesRisk(b, "all"))).toHaveLength(2);
});

it("finds the same patient's other bills and spots identical charges", () => {
  const first = bill("B-1");
  const second = bill("B-2", ["possible_duplicate"]);
  const otherPatient = bill("B-3", [], { patient: { name: "Someone else", age: 30, phone: "2" } });
  expect(sameDayBills(second, [first, second, otherPatient])).toEqual([first]);
  expect(chargesMatch(first, second)).toBe(true);
  expect(chargesMatch(first, { ...second, total: 600 })).toBe(false);
});
