import { Icon } from "../../components/Icon";
import { displayNumber, localize } from "../../i18n";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { LearnedRule, RuleStatus } from "../../api/mock-api";
import { Modal } from "../../components/Modal";
import { Loading, Message, SaveError } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { LOW_CONFIDENCE } from "../../lib/risk";
import { useStore } from "../../state/store";

type RuleTab = "all" | RuleStatus;
const TABS: RuleTab[] = ["all", "suggested", "confirmed"];

export function RulesPage() {
  const { t } = useTranslation();
  const { state, loadRules, removeRule } = useStore();
  const [tab, setTab] = useState<RuleTab | null>(null);
  const [toRemove, setToRemove] = useState<LearnedRule | null>(null);
  const [notice, setNotice] = useState("");
  const tabs = useRef<HTMLDivElement>(null);

  const heading = (
    <>
      <h1>{t("rules.title")}</h1>
      <p className="muted">{t("rules.intro")}</p>
    </>
  );

  if (state.rules.status === "loading") {
    return (
      <>
        {heading}
        <Loading rules label={t("rules.loading")} />
      </>
    );
  }

  if (state.rules.status === "error") {
    return (
      <>
        {heading}
        <Message isError title={t("rules.loadErrorTitle")} body={t("rules.loadErrorBody")}>
          <button type="button" className="btn btn--primary" onClick={loadRules}>
            <Icon name="retry" /> {t("common.retry")}
          </button>
        </Message>
      </>
    );
  }

  const rules = state.rules.data;
  const suggested = rules.filter((rule) => rule.status === "suggested");
  const confirmed = rules.filter((rule) => rule.status === "confirmed");
  const byTab: Record<RuleTab, LearnedRule[]> = {
    all: [...suggested, ...confirmed],
    suggested,
    confirmed,
  };
  // Open on "Needs review" when something is waiting. Decided once, so the tab
  // does not jump away when the last rule in it is confirmed.
  const initialTab: RuleTab = suggested.length > 0 ? "suggested" : "all";
  if (tab === null) setTab(initialTab);
  const current = tab ?? initialTab;
  const visible = byTab[current];
  const ruleText = (rule: LearnedRule) => t(`data.rules.${rule.id}`, { defaultValue: rule.text });

  // A confirmed rule leaves "Needs review", taking its focused button with it.
  function announceConfirmed(rule: LearnedRule) {
    setNotice(t("rules.confirmedNotice", { text: ruleText(rule) }));
    if (current === "suggested") {
      tabs.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    }
  }

  return (
    <>
      {heading}

      {rules.length === 0 ? (
        <Message title={t("rules.emptyTitle")} body={t("rules.emptyBody")} />
      ) : (
        <>
          <div className="rule-tabs" ref={tabs}>
            <div className="tabs" role="group" aria-label={t("rules.tabsLabel")}>
              {TABS.map((option) => (
                <button key={option} type="button" aria-pressed={current === option} onClick={() => setTab(option)}>
                  {t(`rules.tabs.${option}`)} <span>{displayNumber(byTab[option].length)}</span>
                </button>
              ))}
            </div>
          </div>

          {visible.length === 0 ? (
            <Message title={t(current === "confirmed" ? "rules.none.confirmed" : "rules.none.suggested")} />
          ) : (
            <table className="rules-table">
              <thead>
                <tr>
                  <th scope="col">{t("rules.colRule")}</th>
                  <th scope="col">{t("rules.colConfidence")}</th>
                  <th scope="col">{t("rules.colUsage")}</th>
                  <th scope="col"><span className="visually-hidden">{t("rules.colActions")}</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((rule) => (
                  <RuleRow
                    key={rule.id}
                    rule={rule}
                    text={ruleText(rule)}
                    onConfirmed={() => announceConfirmed(rule)}
                    onAskRemove={() => setToRemove(rule)}
                  />
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      <p className="visually-hidden" role="status">{notice}</p>

      {toRemove && (
        <Modal title={t("rules.removeTitle")} onClose={() => setToRemove(null)}>
          <p>{ruleText(toRemove)}</p>
          <p className="muted">{t("rules.removeBody")}</p>
          <div className="actions actions--end">
            <button type="button" className="btn" onClick={() => setToRemove(null)}>
              {t("common.cancel")}
            </button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                setToRemove(null);
                void removeRule(toRemove.id);
              }}
            >
              {t("rules.remove")}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

interface RuleRowProps {
  rule: LearnedRule;
  text: string;
  onConfirmed: () => void;
  onAskRemove: () => void;
}

function RuleRow({ rule, text, onConfirmed, onAskRemove }: RuleRowProps) {
  const { t } = useTranslation();
  const { date, percent } = useFormat();
  const { state, confirmRule, removeRule, dismissFailure } = useStore();
  const saving = state.saving[rule.id];
  const failure = state.failures[rule.id];
  const from = rule.learnedFrom;
  const removeLabel = saving === "remove" ? t("rules.removing") : t("rules.remove");

  async function confirm() {
    if (await confirmRule(rule.id)) onConfirmed();
  }

  return (
    <tr className="rule-row" aria-busy={Boolean(saving)}>
      <td className="rule-row__main">
        <h3 className="rule-row__title">{text}</h3>
        <p className="muted">
          {t("rules.learnedSummary", { count: from.correctionCount, who: localize(from.correctedBy) })}
        </p>
        <details className="evidence">
          <summary>{t("rules.evidence")}</summary>
          <dl>
            <div>
              <dt>{t("rules.sourceBills")}</dt>
              <dd>{from.exampleBillIds.map(displayNumber).join(", ")}</dd>
            </div>
            <div>
              <dt>{t("rules.period")}</dt>
              <dd>{t("rules.periodValue", { first: date(from.firstSeen), last: date(from.lastSeen) })}</dd>
            </div>
          </dl>
        </details>
        {failure && (
          <SaveError
            failure={failure}
            onRetry={() => void (failure.action === "remove" ? removeRule(rule.id) : confirm())}
            onDismiss={() => dismissFailure(rule.id)}
          />
        )}
      </td>
      <td data-label={t("rules.colConfidence")}>
        <span className={rule.confidence < LOW_CONFIDENCE ? "confidence-chip confidence-chip--low" : "confidence-chip"}>
          <span className="mini-meter" aria-hidden="true">
            <span style={{ width: `${Math.round(rule.confidence * 100)}%` }} />
          </span>
          {percent(rule.confidence)}
        </span>
      </td>
      <td data-label={t("rules.colUsage")}>{t("rules.bills", { count: rule.timesApplied })}</td>
      <td className="rule-row__actions">
        <div className="rule-actions">
          {rule.status === "suggested" ? (
            <button type="button" className="btn btn--primary btn--sm" disabled={Boolean(saving)} onClick={() => void confirm()}>
              <Icon name="check" /> {saving === "confirm" ? t("rules.confirming") : t("rules.confirm")}
            </button>
          ) : (
            <span className="confirmed-badge"><Icon name="check" /> {t("ruleStatus.confirmed")}</span>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label={`${removeLabel}: ${text}`}
            data-tooltip={removeLabel}
            disabled={Boolean(saving)}
            onClick={onAskRemove}
          >
            <Icon name="trash" />
          </button>
        </div>
      </td>
    </tr>
  );
}
