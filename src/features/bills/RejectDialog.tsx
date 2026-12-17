import { displayNumber, localize } from "../../i18n";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Bill } from "../../api/mock-api";
import { Modal } from "../../components/Modal";
import { SaveError } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { useStore } from "../../state/store";

export function RejectDialog({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  const { t } = useTranslation();
  const { money } = useFormat();
  const { state, rejectBill, dismissFailure } = useStore();
  const [reason, setReason] = useState("");
  const [showError, setShowError] = useState(false);

  const saving = state.saving[bill.id] === "reject";
  const failure =
    state.failures[bill.id]?.action === "reject" ? state.failures[bill.id] : undefined;
  const missing = reason.trim() === "";

  function close() {
    if (failure) dismissFailure(bill.id);
    onClose();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setShowError(true);
    if (missing || saving) return;
    const saved = await rejectBill(bill.id, reason.trim());
    if (saved) onClose();
  }

  return (
    <Modal title={t("reject.title", { id: displayNumber(bill.id) })} busy={saving} onClose={close}>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <p className="muted">
          {localize(bill.patient.name)} · {money(bill.total)}
        </p>
        <label className="field">
          <span className="field__label">{t("reject.reasonLabel")}</span>
          <textarea
            rows={3}
            value={reason}
            disabled={saving}
            aria-invalid={showError && missing}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {showError && missing && (
          <p className="field-errors" role="alert">
            {t("reject.required")}
          </p>
        )}

        {failure && <SaveError failure={failure} />}

        <div className="actions actions--end">
          <button type="button" className="btn" disabled={saving} onClick={close}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn btn--danger" disabled={saving}>
            {saving ? t("bill.rejecting") : failure?.retryable ? t("common.retry") : t("reject.confirm")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
