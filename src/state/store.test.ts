import { expect, it } from "vitest";
import { initialState, reducer } from "./store";

const batch = reducer(initialState, { type: "bulkStarted", ids: ["A", "B", "C"] });
const failed = reducer(batch, {
  type: "saveFailed",
  id: "B",
  failure: { action: "approve", code: "NETWORK", retryable: true },
});

it("keeps an approval retry in the batch and clears its previous error", () => {
  const state = reducer(failed, { type: "saveStarted", action: "approve", ids: ["B"] });
  expect(state.bulkBatch).toEqual(["A", "B", "C"]);
  expect(state.failures.B).toBeUndefined();
  expect(state.saving.B).toBe("approve");
});

it.each(["edit", "reject"] as const)("excludes a subsequent %s from approval retries", (action) => {
  const state = reducer(failed, { type: "saveStarted", action, ids: ["B"] });
  expect(state.bulkBatch).toEqual(["A", "C"]);
});

it("does not count a dismissed error as an approval", () => {
  const state = reducer(failed, { type: "failureDismissed", id: "B" });
  expect(state.bulkBatch).toEqual(["A", "C"]);
});
