import { afterAll, expect, it, vi } from "vitest";

// The i18n module updates document.lang and the title on a language change.
// Tests run without a browser, so give it just enough of a document.
vi.hoisted(() => {
  globalThis.document = { documentElement: {}, title: "" } as unknown as Document;
});

import { renderToStaticMarkup } from "react-dom/server";
import type { Bill } from "../../api/mock-api";
import i18n from "../../i18n";
import { StoreProvider } from "../../state/store";
import { EditBillDialog } from "./EditBillDialog";

const bill: Bill = {
  id: "B-1",
  clinic: "Test clinic",
  patient: { name: "Test", age: 40, phone: null },
  doctor: "Dr. Test",
  visitDate: "2026-12-16",
  visitType: "new",
  previousVisitDate: null,
  lines: [{ id: "L-1", description: "Consultation", quantity: 2, unitPrice: 800 }],
  discount: 50,
  total: 1550,
  paymentMode: "cash",
  status: "pending",
  rejectReason: null,
  ai: { confidence: 0.9, summary: "", appliedRuleIds: [], riskFlags: [] },
  updatedAt: "2026-12-16T00:00:00.000Z",
};

function render(b: Bill): string {
  return renderToStaticMarkup(
    <StoreProvider>
      <EditBillDialog bill={b} onClose={() => {}} />
    </StoreProvider>,
  );
}

function inputValues(): string[] {
  return [...render(bill).matchAll(/<input[^>]*\svalue="([^"]*)"/g)].map((m) => m[1]);
}

/** The amounts after "Subtotal" and "Total", in that order. */
function sums(b: Bill): string[] {
  return [...render(b).matchAll(/<dd>([^<]*)<\/dd>/g)].map((m) => m[1]);
}

afterAll(() => i18n.changeLanguage("en"));

it("keeps the stored values in the edit fields in both languages", async () => {
  const original = structuredClone(bill);

  await i18n.changeLanguage("en");
  const english = inputValues();
  await i18n.changeLanguage("gu");
  const gujarati = inputValues();

  // Description, quantity, unit price, discount: never translated or converted.
  expect(english).toEqual(["Consultation", "2", "800", "50"]);
  expect(gujarati).toEqual(english);
  expect(bill).toEqual(original);
});

it("shows a dash, never a negative amount, for totals of an invalid draft", async () => {
  await i18n.changeLanguage("en");
  // Discount above the subtotal: the subtotal is right, the total is not.
  expect(sums({ ...bill, discount: 2000 })).toEqual(["₹1,600", "—"]);
  // An invalid line leaves its amount out, so neither sum is right. This used to show −₹400.
  const badLine = { id: "L-2", description: "X-ray", quantity: 0, unitPrice: 600 };
  expect(sums({ ...bill, lines: [bill.lines[0], badLine], discount: 2000 })).toEqual(["—", "—"]);
});

it("shows ₹0 for a valid free bill", async () => {
  await i18n.changeLanguage("en");
  const free = { ...bill.lines[0], unitPrice: 0 };
  expect(sums({ ...bill, lines: [free], discount: 0 })).toEqual(["₹0", "₹0"]);
});
