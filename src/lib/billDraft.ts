/**
 * The edit form keeps numbers as text while the manager types. This file
 * turns that text into a bill change and checks it with the same rules the
 * server uses, so a bad value is caught before a save is sent.
 */
import type { Bill, BillLine } from "../api/mock-api";

export interface DraftLine {
  id: string;
  description: string;
  quantity: string;
  unitPrice: string;
}

export interface Draft {
  lines: DraftLine[];
  discount: string;
}

/** Values are translation keys under "edit.errors". */
export type FieldError = "description" | "quantity" | "unitPrice";

export interface DraftCheck {
  lineErrors: Record<string, FieldError[]>;
  noLines: boolean;
  /** At least one line and every line is valid, so the subtotal can be trusted. */
  linesValid: boolean;
  discountInvalid: boolean;
  subtotal: number;
  total: number;
  valid: boolean;
  /** Only set when valid. */
  lines: BillLine[];
  discount: number;
}

export function draftFromBill(bill: Bill): Draft {
  return {
    lines: bill.lines.map((l) => ({
      id: l.id,
      description: l.description,
      quantity: String(l.quantity),
      unitPrice: String(l.unitPrice),
    })),
    discount: String(bill.discount),
  };
}

let newLineCounter = 0;
export function emptyLine(): DraftLine {
  newLineCounter += 1;
  return { id: `new-${Date.now()}-${newLineCounter}`, description: "", quantity: "1", unitPrice: "" };
}

/** Whole number from text, or null. "1.5", "-2", "" and "abc" are all null. */
function wholeNumber(text: string): number | null {
  // Accept digits from either keyboard without changing the input while typing.
  const trimmed = text.trim().replace(/[૦-૯]/g, (digit) => String(digit.charCodeAt(0) - "૦".charCodeAt(0)));
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

export function checkDraft(draft: Draft): DraftCheck {
  const lineErrors: Record<string, FieldError[]> = {};
  const lines: BillLine[] = [];
  let subtotal = 0;

  for (const line of draft.lines) {
    const errors: FieldError[] = [];
    const quantity = wholeNumber(line.quantity);
    const unitPrice = wholeNumber(line.unitPrice);
    if (!line.description.trim()) errors.push("description");
    if (quantity === null || quantity < 1) errors.push("quantity");
    const amount = (quantity ?? 0) * (unitPrice ?? 0);
    if (unitPrice === null || !Number.isSafeInteger(subtotal + amount)) errors.push("unitPrice");
    if (errors.length > 0) lineErrors[line.id] = errors;
    if (quantity !== null && quantity >= 1 && unitPrice !== null && !errors.includes("unitPrice")) {
      subtotal += amount;
      lines.push({ id: line.id, description: line.description.trim(), quantity, unitPrice });
    }
  }

  const noLines = draft.lines.length === 0;
  const discount = wholeNumber(draft.discount);
  const linesValid = !noLines && Object.keys(lineErrors).length === 0;
  // The discount limit depends on the subtotal, so only judge it once the lines are fine.
  const discountInvalid = discount === null || (linesValid && discount > subtotal);
  const valid = linesValid && !discountInvalid;

  return {
    lineErrors,
    noLines,
    linesValid,
    discountInvalid,
    subtotal,
    total: subtotal - (discount ?? 0),
    valid,
    lines: valid ? lines : [],
    discount: valid && discount !== null ? discount : 0,
  };
}

export function isUnchanged(bill: Bill, check: DraftCheck): boolean {
  if (!check.valid) return false;
  if (check.discount !== bill.discount) return false;
  if (check.lines.length !== bill.lines.length) return false;
  return check.lines.every((line, i) => {
    const original = bill.lines[i];
    return (
      original.id === line.id &&
      original.description === line.description &&
      original.quantity === line.quantity &&
      original.unitPrice === line.unitPrice
    );
  });
}
