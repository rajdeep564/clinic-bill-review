import { displayNumber, localize } from "../../i18n";
import { Icon } from "../../components/Icon";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Bill } from "../../api/mock-api";
import { Modal } from "../../components/Modal";
import { SaveError } from "../../components/ui";
import {
  checkDraft,
  draftFromBill,
  emptyLine,
  isUnchanged,
  type Draft,
  type DraftLine,
  type FieldError,
} from "../../lib/billDraft";
import { useFormat } from "../../lib/format";
import { useStore } from "../../state/store";

export function EditBillDialog({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  const { t } = useTranslation();
  const { money } = useFormat();
  const { state, editBill, dismissFailure } = useStore();
  const [draft, setDraft] = useState<Draft>(() => draftFromBill(bill));
  // A field's error appears once the field is left or a save is tried, not while it is
  // still being typed. It is worked out from the draft, so it clears as soon as it is fixed.
  const [showErrors, setShowErrors] = useState(false);
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const errorId = useId();
  const shows = (field: string) => showErrors || left.has(field);
  const leave = (field: string) => setLeft((s) => (s.has(field) ? s : new Set(s).add(field)));

  const saving = state.saving[bill.id] === "edit";
  const failure = state.failures[bill.id]?.action === "edit" ? state.failures[bill.id] : undefined;
  const check = checkDraft(draft);
  const unchanged = isUnchanged(bill, check);
  const discountError = shows("discount") && check.discountInvalid;

  function close() {
    if (failure) dismissFailure(bill.id);
    onClose();
  }

  function updateLine(id: string, patch: Partial<DraftLine>) {
    setDraft((d) => ({ ...d, lines: d.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    if (!check.valid || unchanged || saving) return;
    const saved = await editBill(bill.id, { lines: check.lines, discount: check.discount });
    if (saved) onClose();
  }

  return (
    <Modal title={t("edit.title", { id: displayNumber(bill.id) })} busy={saving} onClose={close}>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <p className="muted">
          {localize(bill.patient.name)} · {t("edit.note")}
        </p>

        <div className="edit-lines">
          {draft.lines.map((line, index) => {
            const errors = (check.lineErrors[line.id] ?? []).filter((field) =>
              shows(`${line.id}.${field}`),
            );
            const n = index + 1;
            const idOf = (field: FieldError) => `${errorId}-${line.id}-${field}`;
            const a11y = (field: FieldError) => ({
              "aria-invalid": errors.includes(field),
              "aria-describedby": errors.includes(field) ? idOf(field) : undefined,
              onBlur: () => leave(`${line.id}.${field}`),
            });
            return (
              <fieldset key={line.id} className="edit-line" disabled={saving}>
                <legend className="visually-hidden">{t("edit.lineLabel", { n })}</legend>
                <label className="field edit-line__desc">
                  <span className="field__label">{t("bill.description")}</span>
                  <input
                    type="text"
                    value={line.description}
                    {...a11y("description")}
                    onChange={(e) => updateLine(line.id, { description: e.target.value })}
                  />
                </label>
                <label className="field edit-line__qty">
                  <span className="field__label">{t("bill.quantity")}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={line.quantity}
                    {...a11y("quantity")}
                    onChange={(e) => updateLine(line.id, { quantity: e.target.value })}
                  />
                </label>
                <label className="field edit-line__price">
                  <span className="field__label">{t("bill.unitPrice")} (₹)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={line.unitPrice}
                    {...a11y("unitPrice")}
                    onChange={(e) => updateLine(line.id, { unitPrice: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  className="link edit-line__remove"
                  aria-label={t("edit.removeLine", { n })}
                  onClick={() =>
                    setDraft((d) => ({ ...d, lines: d.lines.filter((l) => l.id !== line.id) }))
                  }
                >
                  <Icon name="trash" />
                </button>
                {errors.length > 0 && (
                  <ul className="field-errors" role="alert">
                    {errors.map((error) => (
                      <li key={error} id={idOf(error)}>{t(`edit.errors.${error}`)}</li>
                    ))}
                  </ul>
                )}
              </fieldset>
            );
          })}
        </div>

        {showErrors && check.noLines && (
          <p className="field-errors" role="alert">
            {t("edit.errors.noLines")}
          </p>
        )}

        <button
          type="button"
          className="link"
          disabled={saving}
          onClick={() => setDraft((d) => ({ ...d, lines: [...d.lines, emptyLine()] }))}
        >
          <Icon name="plus" /> {t("edit.addLine")}
        </button>

        <div className="edit-totals">
          <label className="field edit-totals__discount">
            <span className="field__label">{t("bill.discount")} (₹)</span>
            <input
              type="text"
              inputMode="numeric"
              value={draft.discount}
              disabled={saving}
              aria-invalid={discountError}
              aria-describedby={discountError ? `${errorId}-discount` : undefined}
              onBlur={() => leave("discount")}
              onChange={(e) => setDraft((d) => ({ ...d, discount: e.target.value }))}
            />
          </label>
          {/* An invalid line leaves out its amount, so a sum shown then would be wrong. */}
          <dl className="edit-totals__sums">
            <div>
              <dt>{t("bill.subtotal")}</dt>
              <dd>{check.linesValid ? money(check.subtotal) : "—"}</dd>
            </div>
            <div className="edit-totals__total">
              <dt>{t("bill.total")}</dt>
              <dd>{check.valid ? money(check.total) : "—"}</dd>
            </div>
          </dl>
        </div>
        {discountError && (
          <p id={`${errorId}-discount`} className="field-errors" role="alert">
            {check.linesValid
              ? t("edit.errors.discount", { max: money(check.subtotal) })
              : t("edit.errors.discountWhole")}
          </p>
        )}

        {failure && <SaveError failure={failure} />}

        <div className="actions actions--end">
          <button type="button" className="btn" disabled={saving} onClick={close}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving || unchanged}>
            {saving ? t("bill.saving") : failure?.retryable ? t("common.retry") : t("edit.save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
