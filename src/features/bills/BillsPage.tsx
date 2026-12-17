import { displayNumber, localize } from "../../i18n";
import { Icon } from "../../components/Icon";
import { BillDetail } from "./BillDetail";
import { useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import type { Bill } from "../../api/mock-api";
import { Modal } from "../../components/Modal";
import { Loading, Message } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { hasWarning, matchesRisk, sortForReview, type RiskFilter } from "../../lib/risk";
import { useStore } from "../../state/store";
import { BillRow, Flags, usesPhoneLayout } from "./BillRow";
import { EditBillDialog } from "./EditBillDialog";
import { RejectDialog } from "./RejectDialog";

type Tab = "pending" | "decided";
type OpenDialog = "edit" | "reject" | "bulk" | null;
const RISK_FILTERS: RiskFilter[] = ["all", "flagged", "unflagged"];

/** What the queue shows. Kept by App so it survives a visit to the Rules screen. */
export interface BillsView {
  tab: Tab;
  query: string;
  risk: RiskFilter;
  selected: ReadonlySet<string>;
  /** The bill open beside the queue on a laptop. Empty means the first match. */
  desktopId: string;
}

export const initialBillsView: BillsView = {
  tab: "pending",
  query: "",
  risk: "all",
  selected: new Set(),
  desktopId: "",
};

interface BillsPageProps {
  view: BillsView;
  onViewChange: Dispatch<SetStateAction<BillsView>>;
}

export function BillsPage({ view, onViewChange }: BillsPageProps) {
  const { t } = useTranslation();
  const { today } = useFormat();
  const { state, loadBills, loadRules, approveBills } = useStore();
  const { tab, query, risk, selected, desktopId } = view;
  const update = (patch: Partial<BillsView>) => onViewChange((v) => ({ ...v, ...patch }));
  const location = useLocation();
  const navigate = useNavigate();
  const mobileId: string | undefined = location.state?.mobileBill;
  const activeId = mobileId ?? desktopId;
  const queue = useRef<HTMLDivElement>(null);
  const returnTo = useRef<{ id: string; top: number } | null>(null);
  const [dialog, setDialog] = useState<OpenDialog>(null);

  const rulesById = useMemo(
    () =>
      state.rules.status === "ready" ? new Map(state.rules.data.map((r) => [r.id, r])) : null,
    [state.rules],
  );

  // Mobile Back (including the browser gesture) returns to the same row and offset.
  useLayoutEffect(() => {
    if (state.bills.status !== "ready" || !queue.current) return;
    if (mobileId) {
      const bill = state.bills.data.find((item) => item.id === mobileId);
      if (!bill || (tab === "pending" && bill.status !== "pending")) {
        navigate(-1);
        return;
      }
      document.getElementById("back-to-bills")?.focus({ preventScroll: true });
    } else if (returnTo.current) {
      setDialog(null);
      const { id, top } = returnTo.current;
      queue.current.scrollTop = top;
      if (usesPhoneLayout()) document.getElementById(id)?.focus({ preventScroll: true });
      returnTo.current = null;
    }
  }, [mobileId, state.bills, tab, navigate]);

  const title = <h1>{t("bills.title")}</h1>;

  if (state.bills.status === "loading") {
    return (
      <>
        {title}
        <Loading label={t("bills.loading")} />
      </>
    );
  }

  if (state.bills.status === "error") {
    return (
      <>
        {title}
        <Message isError title={t("bills.loadErrorTitle")} body={t("bills.loadErrorBody")}>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              loadBills();
              if (state.rules.status === "error") loadRules();
            }}
          >
            <Icon name="retry" /> {t("common.retry")}
          </button>
        </Message>
      </>
    );
  }

  const bills = state.bills.data;
  if (bills.length === 0) {
    return (
      <>
        {title}
        <Message title={t("bills.emptyTitle")} body={t("bills.emptyBody")} />
      </>
    );
  }

  const pending = sortForReview(bills.filter((b) => b.status === "pending"));
  const decided = bills.filter((b) => b.status !== "pending");
  const list = tab === "pending" ? pending : decided;
  const search = query.trim().toLowerCase();
  const matching = list.filter((bill) =>
    [bill.patient.name, localize(bill.patient.name), bill.id, displayNumber(bill.id)]
      .some((value) => value.toLowerCase().includes(search)),
  );
  const flaggedCount = matching.filter(hasWarning).length;
  const riskCounts: Record<RiskFilter, number> = {
    all: matching.length,
    flagged: flaggedCount,
    unflagged: matching.length - flaggedCount,
  };
  const visible = matching.filter((bill) => matchesRisk(bill, risk));
  // When a decision removes the current bill, move to the first remaining match.
  const active = visible.find((bill) => bill.id === activeId);
  const current = active ?? visible[0];
  const available = visible.filter((bill) => bill.status === "pending" && !state.saving[bill.id]);
  const selectedBills = pending.filter((bill) => selected.has(bill.id) && !state.saving[bill.id]);
  const hidden = selectedBills.filter((bill) => !visible.includes(bill)).length;
  const safeIds = available.filter((bill) => !hasWarning(bill)).map((bill) => bill.id);

  function closeMobileBill() {
    if (mobileId) navigate(location.pathname + location.search, { replace: true });
  }

  function showTab(next: Tab) {
    closeMobileBill();
    if (next !== tab) update({ tab: next, query: "", selected: new Set(), desktopId: "" });
  }

  // Searching and filtering keep the open bill. If it no longer matches, the first match shows.
  function searchFor(text: string) {
    closeMobileBill();
    update({ query: text });
  }

  function showRisk(next: RiskFilter) {
    closeMobileBill();
    update({ risk: next });
  }

  function openPatient(id: string) {
    if (usesPhoneLayout()) {
      // Remember the queue position only when leaving the queue, not when going from bill to bill.
      if (!mobileId) returnTo.current = { id, top: queue.current?.scrollTop ?? 0 };
      navigate(location.pathname + location.search, { state: { mobileBill: id } });
    } else {
      closeMobileBill();
      update({ desktopId: id });
    }
  }

  /** Opens another bill from the comparison, showing its tab if the current list hides it. */
  function openOtherBill(id: string) {
    const other = bills.find((bill) => bill.id === id);
    if (!other) return;
    const otherTab: Tab = other.status === "pending" ? "pending" : "decided";
    if (!visible.includes(other)) {
      update({ tab: otherTab, query: "", risk: "all", ...(otherTab !== tab && { selected: new Set<string>() }) });
    }
    openPatient(id);
  }

  function toggle(id: string) {
    onViewChange((v) => {
      const next = new Set(v.selected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { ...v, selected: next };
    });
  }

  return (
    <>
      <div className="queue-scroll" ref={queue}>
        <div className="page-title">
          <div>
            {title}
            <p className="muted">{localize(bills[0].clinic)} · {today()}</p>
          </div>
          <label className="progress">
            {t("bills.progress", { done: decided.length, total: bills.length })}
            <progress value={decided.length} max={bills.length} />
          </label>
        </div>
        <BulkResult />
        <div className={active ? "workspace show-detail" : "workspace"}>
          <section className="queue">
            <div className="filters">
              <div className="tabs" role="group" aria-label={t("bills.tabs")}>
                <button aria-pressed={tab === "pending"} onClick={() => showTab("pending")}>
                  {t("bills.pending")} <span>{displayNumber(pending.length)}</span>
                </button>
                <button aria-pressed={tab === "decided"} onClick={() => showTab("decided")}>
                  {t("bills.decided")} <span>{displayNumber(decided.length)}</span>
                </button>
              </div>
              <label className="search">
                <Icon name="search" />
                <input type="search" value={query} placeholder={t("bills.search")}
                  aria-label={t("bills.search")} onChange={(event) => searchFor(event.target.value)} />
              </label>
              <div className="filter-row">
                <div className="segmented" role="group" aria-label={t("filter.label")}>
                  {RISK_FILTERS.map((option) => (
                    <button key={option} type="button" aria-pressed={risk === option}
                      onClick={() => showRisk(option)}>
                      {t(`filter.${option}`)} <span>{displayNumber(riskCounts[option])}</span>
                    </button>
                  ))}
                </div>
                {safeIds.length > 0 && (
                  <button className="link select-safe" onClick={() => update({ selected: new Set([...selected, ...safeIds]) })}>
                    {t("bulk.selectSafe", { count: safeIds.length })}
                  </button>
                )}
              </div>
            </div>
            {current ? (
              <ul className="patients">
                {visible.map((bill) => (
                  <BillRow
                    key={bill.id}
                    bill={bill}
                    current={current.id === bill.id}
                    selected={selected.has(bill.id)}
                    onToggle={() => toggle(bill.id)}
                    onOpen={() => openPatient(bill.id)}
                  />
                ))}
              </ul>
            ) : list.length ? (
              <Message title={t("bills.noResults")} />
            ) : tab === "pending" ? (
              <Message title={t("bills.allDoneTitle")} body={t("bills.allDoneBody")} />
            ) : (
              <Message title={t("bills.noneReviewed")} />
            )}
            {selectedBills.length > 0 && (
              <div className="bulk-bar">
                <div role="status">
                  <b>{t("bulk.selected", { count: selectedBills.length })}</b>
                  {hidden > 0 && <p className="muted">{t("bulk.hidden", { count: hidden })}</p>}
                </div>
                <button className="link" onClick={() => update({ selected: new Set() })}>
                  {t("bulk.clear")}
                </button>
                <button
                  className="btn btn--primary"
                  disabled={state.bulkBatch?.some((id) => state.saving[id])}
                  onClick={() => setDialog("bulk")}
                >
                  {t("bulk.approveSelected")}
                </button>
              </div>
            )}
          </section>
          {current && (
            <BillDetail
              key={current.id}
              bill={current}
              rulesById={rulesById}
              onBack={() => mobileId ? navigate(-1) : update({ desktopId: "" })}
              onOpenBill={openOtherBill}
              onEdit={() => setDialog("edit")}
              onReject={() => setDialog("reject")}
            />
          )}
        </div>
      </div>

      {dialog === "edit" && current && (
        <EditBillDialog bill={current} onClose={() => setDialog(null)} />
      )}
      {dialog === "reject" && current && (
        <RejectDialog bill={current} onClose={() => setDialog(null)} />
      )}
      {dialog === "bulk" && selectedBills.length > 0 && (
        <BulkConfirmDialog
          bills={selectedBills}
          onCancel={() => setDialog(null)}
          onConfirm={() => {
            setDialog(null);
            update({ selected: new Set() });
            void approveBills(selectedBills.map((b) => b.id));
            // A phone user may have started the batch far down the queue.
            requestAnimationFrame(() => document.querySelector(".banner")?.scrollIntoView({ block: "nearest" }));
          }}
        />
      )}
    </>
  );
}

function BulkConfirmDialog({
  bills,
  onCancel,
  onConfirm,
}: {
  bills: Bill[];
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const { money } = useFormat();
  const count = bills.length;
  const total = bills.reduce((sum, b) => sum + b.total, 0);

  return (
    <Modal title={t("bulk.confirmTitle", { count })} onClose={onCancel}>
      <p className="muted">{t("bulk.confirmBody", { total: money(total) })}</p>
      <ul className="bill__lines">
        {bills.map((bill) => (
          <li key={bill.id}>
            <div>
              <b>{localize(bill.patient.name)}</b> <span className="muted">{displayNumber(bill.id)}</span>
              <div><Flags bill={bill} /></div>
            </div>
            <strong>{money(bill.total)}</strong>
          </li>
        ))}
      </ul>
      <div className="actions actions--end">
        <button type="button" className="btn" onClick={onCancel}>
          {t("common.cancel")}
        </button>
        <button type="button" className="btn btn--primary" onClick={onConfirm}>
          {t("bulk.confirmButton", { count })}
        </button>
      </div>
    </Modal>
  );
}

/** Result of the last "approve selected" run. Worked out from the store, so it follows every retry. */
function BulkResult() {
  const { t } = useTranslation();
  const { state, retryFailedInBatch, dismissBatch } = useStore();
  const batch = state.bulkBatch;
  if (!batch) return null;

  const inProgress = batch.filter((id) => state.saving[id]);
  const failed = batch.filter((id) => state.failures[id]);

  if (inProgress.length > 0) {
    return (
      <p className="banner" role="status">
        {t("bulk.progress", { count: inProgress.length })}
      </p>
    );
  }

  if (failed.length > 0) {
    return (
      <p className="banner banner--error" role="alert">
        <span>
          {t("bulk.partial", {
            approved: batch.length - failed.length,
            total: batch.length,
            failed: failed.length,
            ids: failed.map(displayNumber).join(", "),
          })}
        </span>
        {failed.some((id) => state.failures[id].retryable) && (
          <button type="button" className="btn btn--primary" onClick={() => void retryFailedInBatch()}>
            <Icon name="retry" /> {t("bulk.retry")}
          </button>
        )}
        <button type="button" className="link" onClick={dismissBatch}>
          {t("common.dismiss")}
        </button>
      </p>
    );
  }

  return (
    <p className="banner" role="status">
      <span><Icon name="check" /> {t("bulk.allOk", { count: batch.length })}</span>
      <button type="button" className="link" onClick={dismissBatch}>
        {t("common.dismiss")}
      </button>
    </p>
  );
}
