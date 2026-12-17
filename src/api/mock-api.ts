/**
 * Frontend Developer take-home: mock-api.ts
 *
 * Put this file in your project and import from it. Please do not edit it.
 * The functions you need are at the bottom of the file:
 *   getTodaysBills, approveBill, rejectBill, editBill, approveBills,
 *   getLearnedRules, confirmRule, removeRule
 * Everything above them is types and sample data.
 *
 * It stands in for a small server, so you need no backend, login or API key:
 *   - Every call takes about 0.6 to 1.4 seconds.
 *   - Some saves fail on purpose, the same ones every time you reload.
 *     A failed save can be retried, and it goes through in the end.
 *   - Data lives in memory and resets when the page reloads.
 *   - Editing a bill, or confirming or removing a rule, does not change the
 *     AI's notes or warnings on today's bills.
 *   - All names, numbers and the clinic are made up.
 *   - Call these functions from the browser. If you use Next.js, call them
 *     from client components, not from server code.
 *
 * To check how your screens handle other situations, open your app with
 * one of these added to the address (they are read once, when the page loads):
 *   ?mock=empty       no bills to review today
 *   ?mock=load-error  loading each list fails at first, a retry works
 *   ?mock=slow        every call takes 3 to 5 seconds
 * You can combine them with commas, for example ?mock=slow,load-error
 *
 * Amounts are whole rupees. Dates are YYYY-MM-DD.
 */

// ---------- Types ----------

export type BillStatus = "pending" | "approved" | "rejected";

export type RiskFlag =
  | "high_amount" // total is unusually high for this kind of visit
  | "possible_duplicate" // looks like another bill for the same patient today
  | "low_confidence" // the AI was unsure about something on this bill
  | "suggested_rule_used" // the AI used a rule the manager has not confirmed yet
  | "missing_info"; // something needed for the bill is missing

export interface BillLine {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface Bill {
  id: string;
  clinic: string;
  patient: { name: string; age: number; phone: string | null };
  doctor: string;
  visitDate: string;
  visitType: "new" | "follow_up";
  previousVisitDate: string | null;
  lines: BillLine[];
  discount: number;
  total: number;
  paymentMode: "cash" | "upi" | "card";
  status: BillStatus;
  rejectReason: string | null;
  ai: {
    /** 0 to 1. How sure the AI is that the bill is correct. */
    confidence: number;
    /** What the AI did, in plain words. */
    summary: string;
    /** Ids of learned rules the AI used on this bill. */
    appliedRuleIds: string[];
    riskFlags: RiskFlag[];
  };
  updatedAt: string;
}

export type RuleStatus = "suggested" | "confirmed";

export interface LearnedRule {
  id: string;
  text: string;
  status: RuleStatus;
  /** 0 to 1. How sure the AI is that the rule is right. */
  confidence: number;
  learnedFrom: {
    correctionCount: number;
    /** Past bills the rule was learned from. They are not in today's list. */
    exampleBillIds: string[];
    correctedBy: string;
    firstSeen: string;
    lastSeen: string;
  };
  timesApplied: number;
}

export type MockApiErrorCode =
  | "NETWORK" // the save did not reach the server; retrying is fine
  | "DUPLICATE" // a save for this item was already in progress
  | "ALREADY_DECIDED" // the bill was already approved or rejected
  | "NOT_FOUND"
  | "INVALID"; // the change you sent is not valid

export class MockApiError extends Error {
  readonly code: MockApiErrorCode;
  readonly retryable: boolean;
  constructor(code: MockApiErrorCode, message: string, retryable: boolean) {
    super(message);
    this.name = "MockApiError";
    this.code = code;
    this.retryable = retryable;
  }
}

export type BulkResult =
  | { id: string; ok: true; bill: Bill }
  | { id: string; ok: false; error: MockApiError };

// ---------- Settings ----------

const CLINIC = "Sabarmati Family Clinic, Ahmedabad";

/** Saves for these bills and rules fail this many times, then go through. */
const FAILS_BEFORE_SUCCESS: Record<string, number> = {
  "B-1004": 1,
  "B-1009": 1,
  "B-1013": 1,
  "B-1017": 3,
  "R-04": 1,
};

// ---------- Helpers ----------

function readModes(): Set<string> {
  try {
    const params = new URLSearchParams(globalThis.location?.search ?? "");
    return new Set((params.get("mock") ?? "").split(",").map((m) => m.trim()));
  } catch {
    return new Set();
  }
}

/** Read once when the page loads, so changing pages inside the app keeps them. */
const MODES = readModes();

const review = { saves: 0, plannedFailures: 0, sentTwice: 0 };

/** For reviewers only: ?mock=review shows how many saves were sent twice. */
function showReview(): void {
  if (!MODES.has("review") || typeof document === "undefined") return;
  let box = document.getElementById("mock-api-review");
  if (!box) {
    box = document.createElement("div");
    box.id = "mock-api-review";
    box.setAttribute(
      "style",
      "position:fixed;right:8px;bottom:8px;z-index:2147483647;padding:8px 10px;" +
        "font:12px/1.4 monospace;background:#111;color:#fff;border-radius:6px;opacity:.9",
    );
    document.body.appendChild(box);
  }
  box.textContent =
    `mock-api review: ${review.saves} saves sent, ` +
    `${review.plannedFailures} failed on purpose, ${review.sentTwice} sent twice`;
}

function wait(): Promise<void> {
  const slow = MODES.has("slow");
  const min = slow ? 3000 : 600;
  const max = slow ? 5000 : 1400;
  const ms = min + Math.random() * (max - min);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isoDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function now(): string {
  return new Date().toISOString();
}

function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function subtotal(lines: BillLine[]): number {
  return lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
}

let lineCounter = 0;
function line(description: string, unitPrice: number, quantity = 1): BillLine {
  lineCounter += 1;
  return { id: `L-${lineCounter}`, description, quantity, unitPrice };
}

interface BillSeed {
  id: string;
  patient: Bill["patient"];
  doctor: string;
  visitType: Bill["visitType"];
  previousVisitDaysAgo?: number;
  lines: BillLine[];
  discount?: number;
  paymentMode: Bill["paymentMode"];
  status?: BillStatus;
  ai: Bill["ai"];
}

function bill(seed: BillSeed): Bill {
  const discount = seed.discount ?? 0;
  return {
    id: seed.id,
    clinic: CLINIC,
    patient: seed.patient,
    doctor: seed.doctor,
    visitDate: isoDate(0),
    visitType: seed.visitType,
    previousVisitDate:
      seed.previousVisitDaysAgo === undefined ? null : isoDate(seed.previousVisitDaysAgo),
    lines: seed.lines,
    discount,
    total: subtotal(seed.lines) - discount,
    paymentMode: seed.paymentMode,
    status: seed.status ?? "pending",
    rejectReason: null,
    ai: seed.ai,
    updatedAt: now(),
  };
}

const MEHTA = "Dr. Nisha Mehta (General Physician)";
const SHAH = "Dr. Arvind Shah (Orthopaedics)";
const DESAI = "Dr. Kavita Desai (Paediatrics)";

// ---------- Data ----------

function seedRules(): LearnedRule[] {
  return [
    {
      id: "R-01",
      text: "Follow-up visits within 7 days of the last visit are free.",
      status: "confirmed",
      confidence: 0.96,
      learnedFrom: {
        correctionCount: 9,
        exampleBillIds: ["B-0912", "B-0931", "B-0957"],
        correctedBy: "Clinic manager",
        firstSeen: isoDate(41),
        lastSeen: isoDate(3),
      },
      timesApplied: 37,
    },
    {
      id: "R-02",
      text: "Patients aged 60 and above get 10% off the consultation fee.",
      status: "confirmed",
      confidence: 0.93,
      learnedFrom: {
        correctionCount: 6,
        exampleBillIds: ["B-0874", "B-0899"],
        correctedBy: "Clinic manager",
        firstSeen: isoDate(55),
        lastSeen: isoDate(9),
      },
      timesApplied: 52,
    },
    {
      id: "R-03",
      text: "Dr. Arvind Shah's consultation fee is ₹800, not ₹600.",
      status: "suggested",
      confidence: 0.74,
      learnedFrom: {
        correctionCount: 3,
        exampleBillIds: ["B-0968", "B-0981", "B-0990"],
        correctedBy: "Clinic manager",
        firstSeen: isoDate(6),
        lastSeen: isoDate(1),
      },
      timesApplied: 4,
    },
    {
      id: "R-04",
      text: "Dressing is charged once per visit, even when more than one wound is dressed.",
      status: "suggested",
      confidence: 0.62,
      learnedFrom: {
        correctionCount: 2,
        exampleBillIds: ["B-0975", "B-0988"],
        correctedBy: "Front desk",
        firstSeen: isoDate(5),
        lastSeen: isoDate(2),
      },
      timesApplied: 2,
    },
    {
      id: "R-05",
      text: "Fasting blood sugar test costs ₹150 when done on the same day as a consultation.",
      status: "suggested",
      confidence: 0.48,
      learnedFrom: {
        correctionCount: 2,
        exampleBillIds: ["B-0979", "B-0992"],
        correctedBy: "Front desk",
        firstSeen: isoDate(4),
        lastSeen: isoDate(1),
      },
      timesApplied: 1,
    },
  ];
}

function seedBills(): Bill[] {
  lineCounter = 0;
  return [
    bill({
      id: "B-1001",
      patient: { name: "Hetal Joshi", age: 34, phone: "90000 10001" },
      doctor: MEHTA,
      visitType: "new",
      lines: [line("Consultation", 500), line("Medicines dispensed", 240)],
      paymentMode: "upi",
      status: "approved",
      ai: {
        confidence: 0.97,
        summary: "Added the consultation fee and the medicines given at the counter.",
        appliedRuleIds: [],
        riskFlags: [],
      },
    }),
    bill({
      id: "B-1002",
      patient: { name: "Ramesh Gohil", age: 67, phone: "90000 10002" },
      doctor: MEHTA,
      visitType: "new",
      lines: [line("Consultation", 500), line("ECG", 400)],
      discount: 50,
      paymentMode: "cash",
      status: "approved",
      ai: {
        confidence: 0.95,
        summary: "Added consultation and ECG. Gave 10% off the consultation because the patient is 67.",
        appliedRuleIds: ["R-02"],
        riskFlags: [],
      },
    }),
    bill({
      id: "B-1003",
      patient: { name: "Kiran Solanki", age: 29, phone: "90000 10003" },
      doctor: MEHTA,
      visitType: "follow_up",
      previousVisitDaysAgo: 4,
      lines: [line("Follow-up consultation", 0)],
      paymentMode: "cash",
      ai: {
        confidence: 0.94,
        summary: "Follow-up 4 days after the last visit, so the consultation is free.",
        appliedRuleIds: ["R-01"],
        riskFlags: [],
      },
    }),
    bill({
      id: "B-1004",
      patient: { name: "Meena Sheth", age: 45, phone: "90000 10004" },
      doctor: SHAH,
      visitType: "new",
      lines: [line("Consultation", 800), line("X-ray, knee (per view)", 600, 2)],
      paymentMode: "card",
      ai: {
        confidence: 0.71,
        summary:
          "Added the consultation and two knee X-ray views. Charged ₹800 for Dr. Shah's consultation using a rule that is not confirmed yet. The price list still says ₹600.",
        appliedRuleIds: ["R-03"],
        riskFlags: ["suggested_rule_used"],
      },
    }),
    bill({
      id: "B-1005",
      patient: { name: "Jayesh Rana", age: 52, phone: "90000 10005" },
      doctor: SHAH,
      visitType: "new",
      lines: [
        line("Consultation", 800),
        line("X-ray, wrist (per view)", 600),
        line("Plaster cast, below elbow", 1800),
        line("Medicines dispensed", 650),
        line("Arm sling", 350),
      ],
      paymentMode: "upi",
      ai: {
        confidence: 0.68,
        summary:
          "Fracture visit: consultation, X-ray, plaster, sling and medicines. Used the unconfirmed ₹800 fee for Dr. Shah. Total is much higher than a usual visit.",
        appliedRuleIds: ["R-03"],
        riskFlags: ["high_amount", "suggested_rule_used"],
      },
    }),
    bill({
      id: "B-1006",
      patient: { name: "Pooja Dave", age: 6, phone: "90000 10006" },
      doctor: DESAI,
      visitType: "new",
      lines: [line("Consultation", 500), line("Nebulisation", 250)],
      paymentMode: "cash",
      ai: {
        confidence: 0.92,
        summary: "Added consultation and one nebulisation.",
        appliedRuleIds: [],
        riskFlags: [],
      },
    }),
    bill({
      id: "B-1007",
      patient: { name: "Bhavesh Chokshi", age: 38, phone: "90000 10007" },
      doctor: MEHTA,
      visitType: "follow_up",
      previousVisitDaysAgo: 8,
      lines: [line("Follow-up consultation", 0)],
      paymentMode: "cash",
      ai: {
        confidence: 0.41,
        summary:
          "Made the follow-up free, but the last visit was 8 days ago and the rule says within 7 days. Please check.",
        appliedRuleIds: ["R-01"],
        riskFlags: ["low_confidence"],
      },
    }),
    bill({
      id: "B-1008",
      patient: { name: "Anjali Kapadia", age: 31, phone: "90000 10008" },
      doctor: MEHTA,
      visitType: "new",
      lines: [
        line("Consultation", 500),
        line("Blood test, CBC", 350),
        line("Blood sugar, fasting", 150),
      ],
      paymentMode: "upi",
      ai: {
        confidence: 0.58,
        summary:
          "Charged ₹150 for the fasting sugar test using a rule that is not confirmed yet. The price list says ₹200.",
        appliedRuleIds: ["R-05"],
        riskFlags: ["suggested_rule_used"],
      },
    }),
    bill({
      id: "B-1009",
      patient: { name: "Mohammed Saiyed", age: 71, phone: "90000 10009" },
      doctor: MEHTA,
      visitType: "new",
      lines: [line("Consultation", 500), line("Injection", 150)],
      discount: 50,
      paymentMode: "cash",
      ai: {
        confidence: 0.93,
        summary: "Added consultation and one injection. Gave 10% off the consultation because the patient is 71.",
        appliedRuleIds: ["R-02"],
        riskFlags: [],
      },
    }),
    bill({
      id: "B-1010",
      patient: { name: "Farida Kadri", age: 26, phone: null },
      doctor: MEHTA,
      visitType: "new",
      lines: [line("Consultation", 500)],
      paymentMode: "cash",
      ai: {
        confidence: 0.8,
        summary: "Added the consultation. No phone number was recorded for this patient.",
        appliedRuleIds: [],
        riskFlags: ["missing_info"],
      },
    }),
    bill({
      id: "B-1011",
      patient: { name: "Dinesh Rathod", age: 49, phone: "90000 10011" },
      doctor: MEHTA,
      visitType: "new",
      lines: [line("Consultation", 500), line("Dressing", 200)],
      paymentMode: "cash",
      ai: {
        confidence: 0.88,
        summary: "Added consultation and dressing.",
        appliedRuleIds: [],
        riskFlags: [],
      },
    }),
    bill({
      id: "B-1012",
      patient: { name: "Dinesh Rathod", age: 49, phone: "90000 10011" },
      doctor: MEHTA,
      visitType: "new",
      lines: [line("Consultation", 500), line("Dressing", 200)],
      paymentMode: "cash",
      ai: {
        confidence: 0.35,
        summary:
          "Same patient, doctor and items as bill B-1011 from earlier today. This may be a duplicate.",
        appliedRuleIds: [],
        riskFlags: ["possible_duplicate", "low_confidence"],
      },
    }),
    bill({
      id: "B-1013",
      patient: { name: "Nirali Vyas", age: 3, phone: "90000 10013" },
      doctor: DESAI,
      visitType: "follow_up",
      previousVisitDaysAgo: 2,
      lines: [line("Follow-up consultation", 0), line("Nebulisation", 250, 2)],
      paymentMode: "upi",
      ai: {
        confidence: 0.9,
        summary: "Free follow-up 2 days after the last visit. Added two nebulisations.",
        appliedRuleIds: ["R-01"],
        riskFlags: [],
      },
    }),
    bill({
      id: "B-1014",
      patient: { name: "Suresh Chauhan", age: 58, phone: "90000 10014" },
      doctor: SHAH,
      visitType: "new",
      lines: [line("Consultation", 800), line("Dressing", 200)],
      paymentMode: "cash",
      ai: {
        confidence: 0.64,
        summary:
          "Two wounds were dressed but charged once, using a rule that is not confirmed yet. Also used the unconfirmed ₹800 fee for Dr. Shah.",
        appliedRuleIds: ["R-03", "R-04"],
        riskFlags: ["suggested_rule_used"],
      },
    }),
    bill({
      id: "B-1015",
      patient: { name: "Sonal Bhavsar", age: 41, phone: "90000 10015" },
      doctor: MEHTA,
      visitType: "new",
      lines: [line("Consultation", 500), line("Urine test, routine", 200)],
      paymentMode: "upi",
      status: "approved",
      ai: {
        confidence: 0.96,
        summary: "Added consultation and urine test.",
        appliedRuleIds: [],
        riskFlags: [],
      },
    }),
    bill({
      id: "B-1016",
      patient: { name: "Vikram Jadeja", age: 63, phone: "90000 10016" },
      doctor: MEHTA,
      visitType: "new",
      lines: [
        line("Consultation", 500),
        line("ECG", 400),
        line("Blood test, CBC", 350),
        line("Blood sugar, fasting", 200),
        line("Medicines dispensed", 1260),
      ],
      discount: 50,
      paymentMode: "card",
      ai: {
        confidence: 0.83,
        summary:
          "Added consultation, ECG, two blood tests and medicines. Gave 10% off the consultation because the patient is 63. Kept the sugar test at ₹200 because the ₹150 rule is not confirmed.",
        appliedRuleIds: ["R-02"],
        riskFlags: ["high_amount"],
      },
    }),
    bill({
      id: "B-1017",
      patient: { name: "Lata Panchal", age: 44, phone: "90000 10017" },
      doctor: MEHTA,
      visitType: "follow_up",
      previousVisitDaysAgo: 6,
      lines: [line("Follow-up consultation", 0), line("Injection", 150)],
      paymentMode: "cash",
      ai: {
        confidence: 0.91,
        summary: "Free follow-up 6 days after the last visit. Added one injection.",
        appliedRuleIds: ["R-01"],
        riskFlags: [],
      },
    }),
    bill({
      id: "B-1018",
      patient: { name: "Harsh Thakkar", age: 22, phone: "90000 10018" },
      doctor: SHAH,
      visitType: "new",
      lines: [line("Consultation", 800), line("Crepe bandage", 180)],
      paymentMode: "upi",
      ai: {
        confidence: 0.73,
        summary: "Added consultation and a crepe bandage. Used the unconfirmed ₹800 fee for Dr. Shah.",
        appliedRuleIds: ["R-03"],
        riskFlags: ["suggested_rule_used"],
      },
    }),
    bill({
      id: "B-1019",
      patient: { name: "Aarav Prajapati", age: 7, phone: "90000 10019" },
      doctor: DESAI,
      visitType: "new",
      lines: [line("Consultation", 500), line("Medicines dispensed", 320)],
      paymentMode: "cash",
      ai: {
        confidence: 0.89,
        summary: "Added consultation and medicines.",
        appliedRuleIds: [],
        riskFlags: [],
      },
    }),
    bill({
      id: "B-1020",
      patient: { name: "Imran Mansuri", age: 55, phone: "90000 10020" },
      doctor: MEHTA,
      visitType: "new",
      lines: [line("Consultation", 500), line("Injection", 150), line("Dressing", 200)],
      paymentMode: "cash",
      ai: {
        confidence: 0.87,
        summary: "Added consultation, one injection and dressing.",
        appliedRuleIds: [],
        riskFlags: [],
      },
    }),
  ];
}

// ---------- In-memory state ----------

let bills: Bill[] = MODES.has("empty") ? [] : seedBills();
let rules: LearnedRule[] = seedRules();
const failuresSoFar: Record<string, number> = {};
const inFlight = new Set<string>();
/**
 * In load-error mode, every load that starts within half a second of the
 * first one fails. This covers React's development mode, which loads twice.
 * A retry by the user comes later and works.
 */
const firstLoadAt: { bills: number | null; rules: number | null } = { bills: null, rules: null };

function loadShouldFail(list: "bills" | "rules"): boolean {
  if (!MODES.has("load-error")) return false;
  const t = Date.now();
  const first = firstLoadAt[list];
  if (first === null) {
    firstLoadAt[list] = t;
    return true;
  }
  return t - first < 500;
}

function findBill(id: string): Bill {
  const found = bills.find((b) => b.id === id);
  if (!found) throw new MockApiError("NOT_FOUND", `Bill ${id} was not found.`, false);
  return found;
}

function findRule(id: string): LearnedRule {
  const found = rules.find((r) => r.id === id);
  if (!found) throw new MockApiError("NOT_FOUND", `Rule ${id} was not found.`, false);
  return found;
}

/** Runs one save for one item, with the delay, duplicate check and planned failures. */
async function save<T>(key: string, apply: () => T): Promise<T> {
  review.saves += 1;
  if (inFlight.has(key)) {
    review.sentTwice += 1;
    showReview();
    console.warn(`[mock-api] A second save for ${key} was sent while the first was still saving.`);
    await wait();
    throw new MockApiError(
      "DUPLICATE",
      `A save for ${key} is already in progress.`,
      false,
    );
  }
  inFlight.add(key);
  showReview();
  try {
    await wait();
    const planned = FAILS_BEFORE_SUCCESS[key] ?? 0;
    const done = failuresSoFar[key] ?? 0;
    if (done < planned) {
      failuresSoFar[key] = done + 1;
      review.plannedFailures += 1;
      showReview();
      throw new MockApiError("NETWORK", `Could not save ${key}. Please try again.`, true);
    }
    return apply();
  } finally {
    inFlight.delete(key);
  }
}

function assertPending(b: Bill): void {
  if (b.status !== "pending") {
    throw new MockApiError(
      "ALREADY_DECIDED",
      `Bill ${b.id} is already ${b.status}.`,
      false,
    );
  }
}

// ---------- Bills ----------

/** All of today's bills, including ones already approved or rejected. */
export async function getTodaysBills(): Promise<Bill[]> {
  const fail = loadShouldFail("bills");
  showReview();
  await wait();
  if (fail) throw new MockApiError("NETWORK", "Could not load today's bills.", true);
  return copy(bills);
}

export async function approveBill(id: string): Promise<Bill> {
  return save(id, () => {
    const b = findBill(id);
    assertPending(b);
    b.status = "approved";
    b.updatedAt = now();
    return copy(b);
  });
}

export async function rejectBill(id: string, reason: string): Promise<Bill> {
  return save(id, () => {
    const b = findBill(id);
    assertPending(b);
    if (!reason.trim()) {
      throw new MockApiError("INVALID", "Please give a reason for rejecting.", false);
    }
    b.status = "rejected";
    b.rejectReason = reason.trim();
    b.updatedAt = now();
    return copy(b);
  });
}

/**
 * Change the lines or discount of a pending bill. The total is worked out for you.
 * Editing does not approve the bill.
 */
export async function editBill(
  id: string,
  changes: { lines?: BillLine[]; discount?: number },
): Promise<Bill> {
  return save(id, () => {
    const b = findBill(id);
    assertPending(b);
    const lines = changes.lines ?? b.lines;
    const discount = changes.discount ?? b.discount;
    if (lines.length === 0) {
      throw new MockApiError("INVALID", "A bill needs at least one line.", false);
    }
    for (const l of lines) {
      if (!l.description.trim()) {
        throw new MockApiError("INVALID", "Every line needs a description.", false);
      }
      if (!Number.isInteger(l.quantity) || l.quantity < 1) {
        throw new MockApiError("INVALID", "Quantity must be a whole number of 1 or more.", false);
      }
      if (!Number.isInteger(l.unitPrice) || l.unitPrice < 0) {
        throw new MockApiError("INVALID", "Price must be a whole number of rupees, 0 or more.", false);
      }
    }
    const sub = subtotal(lines);
    if (!Number.isInteger(discount) || discount < 0 || discount > sub) {
      throw new MockApiError("INVALID", "Discount must be between 0 and the bill amount.", false);
    }
    b.lines = copy(lines);
    b.discount = discount;
    b.total = sub - discount;
    b.updatedAt = now();
    return copy(b);
  });
}

/**
 * Approve several bills at once. Each bill is saved on its own, so some can
 * succeed while others fail. You get one result per id, in the same order.
 */
export async function approveBills(ids: string[]): Promise<BulkResult[]> {
  return Promise.all(
    ids.map((id) =>
      approveBill(id).then(
        (bill): BulkResult => ({ id, ok: true, bill }),
        (reason: unknown): BulkResult => ({
          id,
          ok: false,
          error:
            reason instanceof MockApiError
              ? reason
              : new MockApiError("NETWORK", String(reason), true),
        }),
      ),
    ),
  );
}

// ---------- Learned rules ----------

export async function getLearnedRules(): Promise<LearnedRule[]> {
  const fail = loadShouldFail("rules");
  showReview();
  await wait();
  if (fail) throw new MockApiError("NETWORK", "Could not load the learned rules.", true);
  return copy(rules);
}

export async function confirmRule(id: string): Promise<LearnedRule> {
  return save(id, () => {
    const r = findRule(id);
    r.status = "confirmed";
    return copy(r);
  });
}

/** Removes the rule. Bills already made with it are not changed. */
export async function removeRule(id: string): Promise<void> {
  return save(id, () => {
    findRule(id);
    rules = rules.filter((r) => r.id !== id);
  });
}
