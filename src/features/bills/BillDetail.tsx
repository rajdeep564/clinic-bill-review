import { Icon } from "../../components/Icon";
import { displayNumber, localize } from "../../i18n";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import type { Bill, LearnedRule, RiskFlag } from "../../api/mock-api";
import { SaveError } from "../../components/ui";
import { daysBetween, useFormat } from "../../lib/format";
import { chargesMatch, isUrgent, LOW_CONFIDENCE, sameDayBills, warnings } from "../../lib/risk";
import { useStore } from "../../state/store";

interface DetailProps {
  bill: Bill;
  rulesById: Map<string, LearnedRule> | null;
  onEdit: () => void;
  onReject: () => void;
  onBack: () => void;
  onOpenBill: (id: string) => void;
}

export function BillDetail({ bill, rulesById, onEdit, onReject, onBack, onOpenBill }: DetailProps) {
  const { t } = useTranslation();
  const { money, percent } = useFormat();
  const { state, approveBill, dismissFailure } = useStore();
  const { search } = useLocation();
  const reviewId = useId();

  const saving = state.saving[bill.id];
  const failure = state.failures[bill.id];
  const pending = bill.status === "pending";
  const flags = warnings(bill);
  const others = state.bills.status === "ready" ? sameDayBills(bill, state.bills.data) : [];

  // The API keeps a bill's flags as the AI set them, but rules can be confirmed or
  // removed afterwards. Explain the flag against the rules as they are now.
  const rules = bill.ai.appliedRuleIds.map((id) => ({ id, rule: rulesById?.get(id) }));
  const ruleRemoved = rulesById !== null && rules.some(({ rule }) => !rule);
  const ruleUnconfirmed = rules.some(({ rule }) => rule?.status === "suggested");

  function help(flag: RiskFlag) {
    if (flag === "suggested_rule_used" && rulesById) {
      if (ruleRemoved) return t("flagHelp.ruleRemoved");
      if (!ruleUnconfirmed) return t("flagHelp.ruleConfirmed");
    }
    return t(`flagHelp.${flag}`);
  }

  const visit = bill.previousVisitDate
    ? `${t(`bill.visit.${bill.visitType}`)}, ${t("bill.previousVisit", {
        count: daysBetween(bill.previousVisitDate, bill.visitDate),
      })}`
    : t(`bill.visit.${bill.visitType}`);

  const editButton = pending && (
    <button className="btn edit-bill" disabled={Boolean(saving)} onClick={onEdit} aria-label={t("bill.edit")}>
      <Icon name="edit" /> <span>{t("bill.edit")}</span>
    </button>
  );

  return (
    <article className="detail" aria-label={t("bill.details")} aria-busy={Boolean(saving)}>
      <div className="detail-toolbar">
        <button id="back-to-bills" className="link back" onClick={onBack}><Icon name="back" /> {t("bills.back")}</button>
        {editButton}
      </div>
      <div className="receipt">
        <div className="patient-heading">
          <h2>{localize(bill.patient.name)}</h2>
          <span className="id">{displayNumber(bill.id)}</span>
          {editButton}
        </div>
        <p className="visit">
          <span>{localize(bill.doctor)}</span>
          <span>{visit}</span>
          <span>{t(`bill.payment.${bill.paymentMode}`)}</span>
        </p>
        <p className="muted">
          {t("bill.age", { count: bill.patient.age })} ·{" "}
          {bill.patient.phone
            ? displayNumber(bill.patient.phone)
            : <span className="missing">{t("bill.noPhone")}</span>}
        </p>

        <table className="lines">
          <thead>
            <tr>
              <th>{t("bill.description")}</th>
              <th>{t("bill.quantity")}</th>
              <th>{t("bill.unitPrice")}</th>
              <th>{t("bill.amount")}</th>
            </tr>
          </thead>
          <tbody>
            {bill.lines.map((line) => (
              <tr key={line.id}>
                <td>
                  {localize(line.description)}
                  <span className="item-rate" data-quantity={line.quantity}>{displayNumber(line.quantity)} × {money(line.unitPrice)}</span>
                </td>
                <td>{displayNumber(line.quantity)}</td>
                <td>{money(line.unitPrice)}</td>
                <td>{money(line.quantity * line.unitPrice)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <section className={flags.length ? "insight insight--warn" : "insight"} aria-labelledby={reviewId}>
          <div className="insight__head">
            <h3 id={reviewId}><Icon name="ai" /> {t("bill.review")}</h3>
            <span className={bill.ai.confidence < LOW_CONFIDENCE ? "confidence confidence--low" : "confidence"}>
              {t("bill.aiSure", { percent: percent(bill.ai.confidence) })}
            </span>
          </div>
          {flags.length > 0 ? (
            <ul className="checks">
              {flags.map((flag) => (
                <li key={flag} className={isUrgent(flag) ? "check check--urgent" : "check"}>
                  <Icon name="warning" />
                  <div>
                    <b>{t(`flags.${flag}`)}</b>
                    <p>{help(flag)}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="insight__ok"><Icon name="check" /> {t("bill.noWarnings")}</p>
          )}
          <p className="ai-note">{t(`data.notes.${bill.id}`, { defaultValue: bill.ai.summary })}</p>
          {bill.ai.appliedRuleIds.length > 0 && state.rules.status === "loading" ? (
            <p className="muted" role="status">{t("rules.loading")}</p>
          ) : rules.map(({ id, rule }) => {
            // The rules loaded but this one is gone: it was removed after the bill was made.
            const status = rule ? rule.status : rulesById ? "removed" : null;
            return (
              <p key={id} className={`rule-source rule-source--${status ?? "unknown"}`}>
                <span>{t("bill.ruleUsed", { text: rule ? t(`data.rules.${rule.id}`, { defaultValue: rule.text }) : t("bill.ruleFallback", { id: displayNumber(id) }) })}</span>
                {status && <span className="rule-source__status">{t(`ruleStatus.${status}`)}</span>}
                {status === "suggested" && (
                  <Link className="link" to={{ pathname: "/rules", search }}>{t("bill.reviewRule")}</Link>
                )}
              </p>
            );
          })}
        </section>

        {others.length > 0 && <SameDayBills bill={bill} others={others} onOpenBill={onOpenBill} />}

        <div className="receipt__sum">
          {bill.discount > 0 && (
            <p className="pair muted">{t("bill.discount")} <span>−{money(bill.discount)}</span></p>
          )}
          <div className="pair total">{t("bill.total")} <strong>{money(bill.total)}</strong></div>

          {!pending && (
            <p className={`bill__status bill__status--${bill.status}`}>
              {t(`bill.status.${bill.status}`)}
              {bill.rejectReason && ` · ${t("bill.rejectReason", { reason: bill.rejectReason })}`}
            </p>
          )}
        </div>
      </div>

      {pending && (
        <footer>
          {failure?.action === "approve" && (
            <SaveError
              failure={failure}
              onRetry={() => void approveBill(bill.id)}
              onDismiss={() => dismissFailure(bill.id)}
            />
          )}
          <div className="actions">
            <button className="btn btn--danger" disabled={Boolean(saving)} onClick={onReject}>
              <Icon name="trash" /> {t("bill.reject")}
            </button>
            <button className="btn btn--primary" disabled={Boolean(saving)} onClick={() => void approveBill(bill.id)}>
              <Icon name="check" /> {saving ? t("bill.approving") : <>{t("bill.approve")} {money(bill.total)}</>}
            </button>
          </div>
        </footer>
      )}
    </article>
  );
}

/** The patient's other bills today side by side, so a possible duplicate is easy to check. */
function SameDayBills({ bill, others, onOpenBill }: { bill: Bill; others: Bill[]; onOpenBill: (id: string) => void }) {
  const { t } = useTranslation();
  const { money } = useFormat();
  const titleId = useId();
  const columns = [bill, ...others];
  const match = others.some((other) => chargesMatch(bill, other));

  return (
    <section className="compare" aria-labelledby={titleId}>
      <h3 id={titleId}>{t("compare.title", { count: others.length })}</h3>
      {match && <p className="compare__match"><Icon name="warning" /> {t("compare.match")}</p>}
      <div className="compare__scroll">
        <table className="compare__table">
          <thead>
            <tr>
              <td />
              {columns.map((b) => (
                <th key={b.id} scope="col">
                  {displayNumber(b.id)}
                  {b === bill && <span className="muted"> · {t("compare.thisBill")}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{t("compare.doctor")}</th>
              {columns.map((b) => <td key={b.id}>{localize(b.doctor)}</td>)}
            </tr>
            <tr>
              <th scope="row">{t("compare.items")}</th>
              {columns.map((b) => (
                <td key={b.id}>
                  <ul>
                    {b.lines.map((line) => (
                      <li key={line.id}>{localize(line.description)} × {displayNumber(line.quantity)}</li>
                    ))}
                  </ul>
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">{t("bill.total")}</th>
              {columns.map((b) => <td key={b.id}><b>{money(b.total)}</b></td>)}
            </tr>
            <tr>
              <th scope="row">{t("compare.status")}</th>
              {columns.map((b) => <td key={b.id}>{t(`bill.status.${b.status}`)}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
      {others.map((other) => (
        <button key={other.id} type="button" className="link" onClick={() => onOpenBill(other.id)}>
          {t("compare.open", { id: displayNumber(other.id) })} <Icon name="chevron" />
        </button>
      ))}
    </section>
  );
}
