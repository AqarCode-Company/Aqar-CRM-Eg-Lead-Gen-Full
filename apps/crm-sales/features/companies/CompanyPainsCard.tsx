"use client";
import { useEffect, useState } from "react";
import { callApi } from "@aqar/api-client";
import { useI18n } from "@aqar/i18n";
import { formatAppError } from "@aqar/shared-utils";
import { formatNumber } from "@aqar/ui/formatting";
import { DEFAULT_APP_URLS } from "@aqar/ui/shell";
import { RecordItem, RecordList, SectionCard } from "@aqar/ui/workspace";
import { Button, LoadingState, Select, StatusText } from "@aqar/ui/primitives";

type PainState = "suspected" | "confirmed" | "denied";

interface CompanyPain {
  id: string;
  pain: string;
  size: number | null;
  answer: string | null;
  howToSpot: string | null;
  systemAr: string | null;
  systemEn: string | null;
  service: {
    nameAr: string;
    nameEn: string;
    priceEgp: number | null;
    unit: string | null;
  } | null;
  likely: boolean;
  state: PainState | null;
  note: string;
}

const COPY = {
  en: {
    title: "Likely pains",
    hint: "The pains of this client’s market, those its record points to first. Record what the client says.",
    none: "No pain is recorded for this client’s market.",
    failed: "The pains could not be loaded.",
    retry: "Try again",
    likely: "Its record shows it",
    answer: "What the client said",
    unanswered: "Not asked yet",
    states: {
      suspected: "Suspected",
      confirmed: "Confirmed",
      denied: "Denied",
    } as Record<PainState, string>,
    size: (size: string) => `Size ${size} of 25`,
    spot: "Ask",
    offer: "Offer",
    egp: "EGP",
    perMonth: "a month",
    more: (count: string) => `${count} more in the market map`,
    propose: "Make a proposal from the confirmed pains",
  },
  ar: {
    title: "المشاكل المحتملة",
    hint: "مشاكل مجال العميل، واللي سجله بيشاور عليها الأول. سجّل اللي العميل قاله.",
    none: "مفيش مشاكل متسجلة لمجال العميل ده.",
    failed: "المشاكل مااتحملتش.",
    retry: "جرّب تاني",
    likely: "ظاهرة في سجله",
    answer: "العميل قال إيه",
    unanswered: "لسه ماسألناش",
    states: { suspected: "محتملة", confirmed: "أكدها", denied: "نفاها" },
    size: (size: string) => `الحجم ${size} من 25`,
    spot: "اسأله",
    offer: "نعرض",
    egp: "جنيه",
    perMonth: "في الشهر",
    more: (count: string) => `${count} كمان في خريطة المجال`,
    propose: "اعمل عرض سعر من المشاكل المؤكدة",
  },
};

/** How many pains the card lists before it points to the market's own screen. */
const SHOWN = 5;

/**
 * The pains a client probably has, from its market and its record, and what it said about each.
 *
 * The pains and the services belong to Market Research. This card only records the client's answer,
 * and links to the full map there for everything else.
 */
export function CompanyPainsCard({
  companyId,
  sectorId,
}: {
  companyId: string;
  sectorId: string | null;
}) {
  const { locale } = useI18n();
  const copy = COPY[locale === "ar" ? "ar" : "en"];
  const [pains, setPains] = useState<CompanyPain[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setError(null);
    callApi<{ pains: CompanyPain[] }>("company-pains-get", { companyId }).then(
      (next) => current && setPains(next.pains),
      (err) => current && setError(formatAppError(err, locale)),
    );
    return () => {
      current = false;
    };
  }, [companyId, reload, locale]);

  const answer = async (pain: CompanyPain, state: string) => {
    setSaving(pain.id);
    setError(null);
    try {
      await callApi("company-pain-set", {
        companyId,
        painId: pain.id,
        state,
        note: pain.note,
      });
      setPains(
        (held) =>
          held?.map((row) =>
            row.id === pain.id
              ? { ...row, state: (state || null) as PainState | null }
              : row,
          ) ?? held,
      );
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setSaving(null);
    }
  };

  if (!pains && !error) {
    return (
      <SectionCard title={copy.title}>
        <LoadingState rows={2} />
      </SectionCard>
    );
  }
  if (!pains) {
    return (
      <SectionCard title={copy.title}>
        <p role="alert" className="text-sm text-[var(--error-text)]">
          {error ?? copy.failed}
        </p>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setReload((count) => count + 1)}
        >
          {copy.retry}
        </Button>
      </SectionCard>
    );
  }
  const name = (ar: string | null, en: string | null) =>
    (locale === "ar" ? ar : en) ?? "";
  // Commercial Hub reads the client and its confirmed pains itself; the link only names the client.
  const propose = `${DEFAULT_APP_URLS["commercial-hub"]}/proposals?company=${encodeURIComponent(companyId)}`;
  const confirmed = pains.some(
    (pain) => pain.state === "confirmed" && pain.service,
  );
  const map = `${DEFAULT_APP_URLS["market-research"]}/systems${sectorId ? `?market=${encodeURIComponent(sectorId)}` : ""}`;
  return (
    <SectionCard title={copy.title} description={copy.hint}>
      {error && (
        <p role="alert" className="text-xs text-[var(--error-text)]">
          {error}
        </p>
      )}
      {pains.length === 0 ? (
        <p className="text-sm text-[var(--muted-foreground)]">{copy.none}</p>
      ) : (
        <RecordList label={copy.title}>
          {pains.slice(0, SHOWN).map((pain) => (
            <RecordItem
              key={pain.id}
              title={<span dir="auto">{pain.pain}</span>}
              detail={
                <>
                  {pain.service && (
                    <p>
                      {copy.offer}:{" "}
                      {name(pain.service.nameAr, pain.service.nameEn)}
                      {pain.service.priceEgp != null &&
                        ` · ${formatNumber(pain.service.priceEgp)} ${copy.egp}${pain.service.unit === "month" ? ` ${copy.perMonth}` : ""}`}
                    </p>
                  )}
                  {pain.howToSpot && !pain.likely && (
                    <p>
                      {copy.spot}: <span dir="auto">{pain.howToSpot}</span>
                    </p>
                  )}
                </>
              }
              status={
                <>
                  {pain.likely && !pain.state && (
                    <StatusText tone="warning">{copy.likely}</StatusText>
                  )}
                  <Select
                    aria-label={`${copy.answer}: ${pain.pain}`}
                    value={pain.state ?? ""}
                    disabled={saving === pain.id}
                    onChange={(event) => void answer(pain, event.target.value)}
                  >
                    <option value="">{copy.unanswered}</option>
                    {(["suspected", "confirmed", "denied"] as const).map(
                      (state) => (
                        <option key={state} value={state}>
                          {copy.states[state]}
                        </option>
                      ),
                    )}
                  </Select>
                </>
              }
            />
          ))}
        </RecordList>
      )}
      {pains.length > SHOWN && (
        <a href={map} className="text-xs">
          {copy.more(formatNumber(pains.length - SHOWN))}
        </a>
      )}
      {pains.length > 0 && pains.length <= SHOWN && (
        <a href={map} className="text-xs">
          {copy.title}
        </a>
      )}
      {confirmed && (
        <a href={propose} className="text-xs font-medium">
          {copy.propose}
        </a>
      )}
    </SectionCard>
  );
}
