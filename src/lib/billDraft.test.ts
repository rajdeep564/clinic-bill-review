import { describe, expect, it } from "vitest";
import type { Bill } from "../api/mock-api";
import { checkDraft, draftFromBill, isUnchanged } from "./billDraft";

const bill: Bill = {
  id: "B-1",
  clinic: "Test clinic",
  patient: { name: "Test", age: 40, phone: null },
  doctor: "Dr. Test",
  visitDate: "2026-12-16",
  visitType: "new",
  previousVisitDate: null,
  lines: [
    { id: "L-1", description: "Consultation", quantity: 1, unitPrice: 500 },
    { id: "L-2", description: "X-ray", quantity: 2, unitPrice: 600 },
  ],
  discount: 50,
  total: 1650,
  paymentMode: "cash",
  status: "pending",
  rejectReason: null,
  ai: { confidence: 0.9, summary: "", appliedRuleIds: [], riskFlags: [] },
  updatedAt: "2026-12-16T00:00:00.000Z",
};

describe("checkDraft", () => {
  it("accepts an untouched bill and reports it as unchanged", () => {
    const check = checkDraft(draftFromBill(bill));
    expect(check.valid).toBe(true);
    expect(check.subtotal).toBe(1700);
    expect(check.total).toBe(1650);
    expect(isUnchanged(bill, check)).toBe(true);
  });

  it("sees a changed price", () => {
    const draft = draftFromBill(bill);
    draft.lines[0].unitPrice = "600";
    const check = checkDraft(draft);
    expect(check.valid).toBe(true);
    expect(check.total).toBe(1750);
    expect(isUnchanged(bill, check)).toBe(false);
  });

  it("rejects fractions, negatives, text and a zero quantity", () => {
    for (const quantity of ["1.5", "-1", "two", "", "0"]) {
      const draft = draftFromBill(bill);
      draft.lines[0].quantity = quantity;
      const check = checkDraft(draft);
      expect(check.valid).toBe(false);
      expect(check.lineErrors["L-1"]).toContain("quantity");
    }
  });

  it("allows a price of 0 but not an empty price", () => {
    const free = draftFromBill(bill);
    free.lines[0].unitPrice = "0";
    expect(checkDraft(free).lineErrors["L-1"]).toBeUndefined();

    const empty = draftFromBill(bill);
    empty.lines[0].unitPrice = "";
    expect(checkDraft(empty).lineErrors["L-1"]).toContain("unitPrice");
  });

  it("rejects an empty description", () => {
    const draft = draftFromBill(bill);
    draft.lines[1].description = "   ";
    expect(checkDraft(draft).lineErrors["L-2"]).toEqual(["description"]);
  });

  it("rejects a discount above the subtotal", () => {
    const draft = draftFromBill(bill);
    draft.discount = "1701";
    const check = checkDraft(draft);
    expect(check.discountInvalid).toBe(true);
    expect(check.valid).toBe(false);
  });

  it("allows a discount equal to the subtotal", () => {
    const draft = draftFromBill(bill);
    draft.discount = "1700";
    const check = checkDraft(draft);
    expect(check.valid).toBe(true);
    expect(check.total).toBe(0);
  });

  it("accepts Gujarati digits in quantities, prices and discounts", () => {
    const draft = draftFromBill(bill);
    draft.lines[0].quantity = "૨";
    draft.lines[0].unitPrice = "૪૦૦";
    draft.discount = "૫૦";
    expect(checkDraft(draft)).toMatchObject({ valid: true, total: 1950 });
  });

  it("rejects a subtotal that would lose rupee precision", () => {
    const draft = draftFromBill(bill);
    draft.lines[1].unitPrice = String(Number.MAX_SAFE_INTEGER);
    expect(checkDraft(draft).lineErrors["L-2"]).toEqual(["unitPrice"]);
  });

  it("rejects a negative or empty discount", () => {
    for (const discount of ["-50", ""]) {
      const draft = draftFromBill(bill);
      draft.discount = discount;
      expect(checkDraft(draft)).toMatchObject({ discountInvalid: true, valid: false });
    }
  });

  it("keeps a free bill valid", () => {
    const check = checkDraft({
      lines: [{ id: "L-1", description: "Follow-up consultation", quantity: "1", unitPrice: "0" }],
      discount: "0",
    });
    expect(check).toMatchObject({ valid: true, linesValid: true, subtotal: 0, total: 0 });
  });

  it("does not trust the subtotal while a line is invalid", () => {
    const draft = draftFromBill(bill);
    draft.lines[1].unitPrice = "";
    expect(checkDraft(draft)).toMatchObject({ linesValid: false, valid: false });
  });

  it("rejects a bill with no lines", () => {
    const check = checkDraft({ lines: [], discount: "0" });
    expect(check.noLines).toBe(true);
    expect(check.valid).toBe(false);
  });
});
