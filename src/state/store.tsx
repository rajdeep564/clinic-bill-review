/**
 * One store for both screens.
 *
 * It holds the two lists, plus two small maps keyed by bill or rule id:
 *   saving[id]   - a save for this item is on its way
 *   failures[id] - the last save for this item failed, and whether a retry makes sense
 *
 * Nothing is updated optimistically. A bill only changes on screen after the
 * server has answered, so a failed save never has to be rolled back.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
  type ReactNode,
} from "react";
import * as api from "../api/mock-api";
import type { Bill, BillLine, LearnedRule, MockApiErrorCode } from "../api/mock-api";

export type Loadable<T> =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: T };

export type SaveAction = "approve" | "reject" | "edit" | "confirm" | "remove";
export type ErrorCode = MockApiErrorCode | "UNKNOWN";

export interface SaveFailure {
  action: SaveAction;
  code: ErrorCode;
  retryable: boolean;
}

interface State {
  bills: Loadable<Bill[]>;
  rules: Loadable<LearnedRule[]>;
  saving: Record<string, SaveAction>;
  failures: Record<string, SaveFailure>;
  /** Ids of the last "approve together" run, so its result stays visible. */
  bulkBatch: string[] | null;
}

type Action =
  | { type: "billsLoading" }
  | { type: "billsLoaded"; bills: Bill[] }
  | { type: "billsFailed" }
  | { type: "rulesLoading" }
  | { type: "rulesLoaded"; rules: LearnedRule[] }
  | { type: "rulesFailed" }
  | { type: "saveStarted"; ids: string[]; action: SaveAction }
  | { type: "saveFailed"; id: string; failure: SaveFailure }
  | { type: "billSaved"; bill: Bill }
  | { type: "ruleSaved"; rule: LearnedRule }
  | { type: "ruleRemoved"; id: string }
  | { type: "failureDismissed"; id: string }
  | { type: "bulkStarted"; ids: string[] }
  | { type: "bulkDismissed" };

export const initialState: State = {
  bills: { status: "loading" },
  rules: { status: "loading" },
  saving: {},
  failures: {},
  bulkBatch: null,
};

function without<T>(record: Record<string, T>, ids: string[]): Record<string, T> {
  const next = { ...record };
  for (const id of ids) delete next[id];
  return next;
}

// A new decision supersedes the earlier approval attempt for that bill.
function excludeFromBatch(batch: string[] | null, ids: string[]) {
  const remaining = batch?.filter((id) => !ids.includes(id));
  return remaining?.length ? remaining : null;
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "billsLoading":
      return { ...state, bills: { status: "loading" } };
    case "billsLoaded":
      return { ...state, bills: { status: "ready", data: action.bills } };
    case "billsFailed":
      return { ...state, bills: { status: "error" } };
    case "rulesLoading":
      return { ...state, rules: { status: "loading" } };
    case "rulesLoaded":
      return { ...state, rules: { status: "ready", data: action.rules } };
    case "rulesFailed":
      return { ...state, rules: { status: "error" } };

    case "saveStarted": {
      const saving = { ...state.saving };
      for (const id of action.ids) saving[id] = action.action;
      return {
        ...state,
        saving,
        failures: without(state.failures, action.ids),
        bulkBatch: action.action === "approve"
          ? state.bulkBatch
          : excludeFromBatch(state.bulkBatch, action.ids),
      };
    }
    case "saveFailed":
      return {
        ...state,
        saving: without(state.saving, [action.id]),
        failures: { ...state.failures, [action.id]: action.failure },
      };
    case "billSaved": {
      const id = action.bill.id;
      const bills =
        state.bills.status === "ready"
          ? {
              status: "ready" as const,
              data: state.bills.data.map((b) => (b.id === id ? action.bill : b)),
            }
          : state.bills;
      return {
        ...state,
        bills,
        saving: without(state.saving, [id]),
        failures: without(state.failures, [id]),
      };
    }
    case "ruleSaved": {
      const id = action.rule.id;
      const rules =
        state.rules.status === "ready"
          ? {
              status: "ready" as const,
              data: state.rules.data.map((r) => (r.id === id ? action.rule : r)),
            }
          : state.rules;
      return {
        ...state,
        rules,
        saving: without(state.saving, [id]),
        failures: without(state.failures, [id]),
      };
    }
    case "ruleRemoved": {
      const rules =
        state.rules.status === "ready"
          ? { status: "ready" as const, data: state.rules.data.filter((r) => r.id !== action.id) }
          : state.rules;
      return {
        ...state,
        rules,
        saving: without(state.saving, [action.id]),
        failures: without(state.failures, [action.id]),
      };
    }
    case "failureDismissed":
      return {
        ...state,
        failures: without(state.failures, [action.id]),
        bulkBatch: excludeFromBatch(state.bulkBatch, [action.id]),
      };
    case "bulkStarted":
      return { ...state, bulkBatch: action.ids };
    case "bulkDismissed":
      return { ...state, bulkBatch: null };
  }
}

function toFailure(action: SaveAction, error: unknown): SaveFailure {
  if (error instanceof api.MockApiError) {
    return { action, code: error.code, retryable: error.retryable };
  }
  return { action, code: "UNKNOWN", retryable: true };
}

export interface BillChanges {
  lines?: BillLine[];
  discount?: number;
}

interface Store {
  state: State;
  loadBills: () => void;
  loadRules: () => void;
  /** Each save resolves to true when it went through. */
  approveBill: (id: string) => Promise<boolean>;
  rejectBill: (id: string, reason: string) => Promise<boolean>;
  editBill: (id: string, changes: BillChanges) => Promise<boolean>;
  /** Starts a new "approve together" run. */
  approveBills: (ids: string[]) => Promise<void>;
  /** Sends again only the bills of the last run that failed and can be retried. */
  retryFailedInBatch: () => Promise<void>;
  dismissBatch: () => void;
  confirmRule: (id: string) => Promise<boolean>;
  removeRule: (id: string) => Promise<boolean>;
  dismissFailure: (id: string) => void;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  /**
   * Ids with a save on its way. This is a ref, not state, on purpose: a ref
   * changes immediately, so the second click of a double click is refused
   * even though React has not re-rendered the disabled button yet.
   */
  const locks = useRef(new Set<string>());
  const billsLoad = useRef<Promise<void> | null>(null);
  const rulesLoad = useRef<Promise<void> | null>(null);

  const loadBills = useCallback(() => {
    if (billsLoad.current) return; // already loading (also covers React's double mount in dev)
    dispatch({ type: "billsLoading" });
    billsLoad.current = api
      .getTodaysBills()
      .then(
        (bills) => dispatch({ type: "billsLoaded", bills }),
        () => dispatch({ type: "billsFailed" }),
      )
      .finally(() => {
        billsLoad.current = null;
      });
  }, []);

  const loadRules = useCallback(() => {
    if (rulesLoad.current) return;
    dispatch({ type: "rulesLoading" });
    rulesLoad.current = api
      .getLearnedRules()
      .then(
        (rules) => dispatch({ type: "rulesLoaded", rules }),
        () => dispatch({ type: "rulesFailed" }),
      )
      .finally(() => {
        rulesLoad.current = null;
      });
  }, []);

  useEffect(() => {
    loadBills();
    loadRules();
  }, [loadBills, loadRules]);

  /** Every single-item save goes through here. */
  async function runSave<T>(
    id: string,
    action: SaveAction,
    send: () => Promise<T>,
    onSaved: (result: T) => void,
  ): Promise<boolean> {
    if (locks.current.has(id)) return false;
    locks.current.add(id);
    dispatch({ type: "saveStarted", ids: [id], action });
    try {
      onSaved(await send());
      return true;
    } catch (error) {
      dispatch({ type: "saveFailed", id, failure: toFailure(action, error) });
      return false;
    } finally {
      locks.current.delete(id);
    }
  }

  async function sendBulk(ids: string[], startsNewBatch: boolean) {
    // Leave out any bill that is already being saved on its own.
    const free = [...new Set(ids)].filter((id) => !locks.current.has(id));
    if (free.length === 0) return;
    for (const id of free) locks.current.add(id);
    if (startsNewBatch) dispatch({ type: "bulkStarted", ids: free });
    dispatch({ type: "saveStarted", ids: free, action: "approve" });
    try {
      const results = await api.approveBills(free);
      for (const result of results) {
        if (result.ok) {
          dispatch({ type: "billSaved", bill: result.bill });
        } else {
          dispatch({
            type: "saveFailed",
            id: result.id,
            failure: toFailure("approve", result.error),
          });
        }
      }
    } catch (error) {
      for (const id of free) {
        dispatch({ type: "saveFailed", id, failure: toFailure("approve", error) });
      }
    } finally {
      for (const id of free) locks.current.delete(id);
    }
  }

  const store: Store = {
    state,
    loadBills,
    loadRules,
    approveBill: (id) =>
      runSave(
        id,
        "approve",
        () => api.approveBill(id),
        (bill) => dispatch({ type: "billSaved", bill }),
      ),
    rejectBill: (id, reason) =>
      runSave(
        id,
        "reject",
        () => api.rejectBill(id, reason),
        (bill) => dispatch({ type: "billSaved", bill }),
      ),
    editBill: (id, changes) =>
      runSave(
        id,
        "edit",
        () => api.editBill(id, changes),
        (bill) => dispatch({ type: "billSaved", bill }),
      ),
    approveBills: (ids) => sendBulk(ids, true),
    retryFailedInBatch: () => {
      const { bulkBatch, failures } = state;
      const failed = (bulkBatch ?? []).filter(
        (id) => failures[id]?.action === "approve" && failures[id].retryable,
      );
      return sendBulk(failed, false);
    },
    dismissBatch: () => dispatch({ type: "bulkDismissed" }),
    confirmRule: (id) =>
      runSave(
        id,
        "confirm",
        () => api.confirmRule(id),
        (rule) => dispatch({ type: "ruleSaved", rule }),
      ),
    removeRule: (id) =>
      runSave(
        id,
        "remove",
        () => api.removeRule(id),
        () => dispatch({ type: "ruleRemoved", id }),
      ),
    dismissFailure: (id) => dispatch({ type: "failureDismissed", id }),
  };

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside StoreProvider");
  return store;
}
