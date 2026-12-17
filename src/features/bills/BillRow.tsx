import { displayNumber, localize } from "../../i18n";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { Bill } from "../../api/mock-api";
import { Icon } from "../../components/Icon";
import { useFormat } from "../../lib/format";
import { isUrgent, warnings } from "../../lib/risk";
import { useStore } from "../../state/store";

// Match the single-pane layout, including phones rotated to landscape.
export function usesPhoneLayout() {
  return window.matchMedia("(max-width: 820px), (max-width: 960px) and (max-height: 460px) and (pointer: coarse)").matches;
}

export function Flags({ bill }: { bill: Bill }) {
  const { t } = useTranslation();
  return warnings(bill).map((flag) => (
    <span key={flag} className={isUrgent(flag) ? "bill__warning bill__warning--urgent" : "bill__warning"}>
      <Icon name="warning" />{t(`flags.${flag}`)}
    </span>
  ));
}

interface BillRowProps {
  bill: Bill;
  current: boolean;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
}

export function BillRow({ bill, current, selected, onToggle, onOpen }: BillRowProps) {
  const { t } = useTranslation();
  const { money } = useFormat();
  const { state } = useStore();
  const saving = Boolean(state.saving[bill.id]);
  const pending = bill.status === "pending";

  // Keep the new current patient visible after the previous bill leaves the queue.
  useEffect(() => {
    if (current && !usesPhoneLayout()) {
      document.getElementById(bill.id)?.scrollIntoView({ block: "nearest" });
    }
  }, [current, bill.id]);

  return (
    <li className="bill" aria-busy={saving}>
      {pending && (
        <input
          type="checkbox"
          checked={selected}
          disabled={saving}
          onChange={onToggle}
          aria-label={t("bill.select", { id: displayNumber(bill.id), name: localize(bill.patient.name) })}
        />
      )}
      <button id={bill.id} className="patient" aria-current={current} onClick={onOpen}>
        <span className="chevron"><Icon name="chevron" /></span>
        <span className="pair"><b>{localize(bill.patient.name)}</b><b>{money(bill.total)}</b></span>
        <span className="muted">{displayNumber(bill.id)}<span className="visit-type"> · {t(`bill.visit.${bill.visitType}`)}</span></span>
        {saving && <span>{t("bill.saving")}</span>}
        {state.failures[bill.id] && <b className="save-error">{t("bills.failed")}</b>}
        {pending ? <Flags bill={bill} /> : (
          <span className={`bill__status--${bill.status}`}>{t(`bill.status.${bill.status}`)}</span>
        )}
      </button>
    </li>
  );
}
