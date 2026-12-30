"use client";
import {
  DataCard,
  FilterCard,
  RecordItem,
  RecordList,
  SectionCard,
  SummaryCard,
  SummaryGrid,
} from "@aqar/ui/workspace";
import { useEffect, useMemo, useState } from "react";
import { Boxes } from "lucide-react";
import { useI18n } from "@aqar/i18n";
import { createRequestSequenceGuard } from "@aqar/shared-utils";
import { formatNumber } from "@aqar/ui/formatting";
import { PageHeader } from "@aqar/ui/page-header";
import { useScope } from "@aqar/ui/shell/scope";
import { DEFAULT_APP_URLS } from "@aqar/ui/shell";
import { Button, EmptyState, Select, StatusText } from "@aqar/ui/primitives";
import { formatDay, researchError } from "../research/researchCopy";
import { systemsCopy } from "./systemsCopy";
import { HospitalityCandidates } from './HospitalityCandidates';
import {
  getSystemsMap,
  getWhereToStart,
  makePainIdea,
  type StartPart,
  type MarketSystem,
  type OurService,
  type SystemCategory,
  type SystemPain,
  type SystemStance,
  type SystemsMap,
} from "./systemsService";

const STANCES: SystemStance[] = ["build", "connect", "later"];
const tone = (stance: SystemStance) =>
  stance === "build" ? "success" : stance === "connect" ? "info" : "neutral";

/**
 * One market's systems, each with the pains it answers, the competitors that offer it and the service
 * of ours that delivers it, for the market and place chosen in the header.
 */
export function SystemsMapView() {
  const { locale } = useI18n();
  const copy = systemsCopy(locale);
  const scope = useScope();
  const [data, setData] = useState<SystemsMap | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const [category, setCategory] = useState("");
  const [stance, setStance] = useState("");
  const [making, setMaking] = useState<string | null>(null);
  const [start, setStart] = useState<StartPart[] | null>(null);
  const [startFailed, setStartFailed] = useState(false);
  const startGuard = useMemo(() => createRequestSequenceGuard(), []);
  const [ideaFailed, setIdeaFailed] = useState<string | null>(null);
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  useEffect(() => {
    if (!scope.market) return;
    const request = guard.begin();
    setError(null);
    setData(null);
    getSystemsMap({ market: scope.market, place: scope.place })
      .then((next) => {
        if (guard.isCurrent(request)) setData(next);
      })
      .catch((err) => {
        if (guard.isCurrent(request)) setError(err);
      });
  }, [scope.market, scope.place, reload, guard]);

  useEffect(() => {
    if (!scope.market) return;
    const request = startGuard.begin();
    setStart(null);
    setStartFailed(false);
    getWhereToStart({ market: scope.market, place: scope.place })
      .then((next) => {
        if (startGuard.isCurrent(request)) setStart(next.parts);
      })
      .catch(() => {
        if (startGuard.isCurrent(request)) setStartFailed(true);
      });
  }, [scope.market, scope.place, reload, startGuard]);

  const header = <PageHeader title={copy.title} subtitle={copy.subtitle} />;
  if (!scope.market) {
    return (
      <div className="crm-page-stack">
        {header}
        <EmptyState
          headingLevel={2}
          icon={Boxes}
          title={copy.chooseMarket}
          description={copy.chooseMarketBody}
        />
      </div>
    );
  }

  const name = (row: { nameAr: string; nameEn: string }) =>
    locale === "ar" ? row.nameAr : row.nameEn;
  const categories = [
    ...new Set((data?.systems ?? []).map((system) => system.category)),
  ];
  const shown = (data?.systems ?? []).filter(
    (system) =>
      (!category || system.category === category) &&
      (!stance || system.stance === stance),
  );
  const biggest = data?.pains[0];
  const unfiledPains = (data?.pains ?? []).filter((pain) => !pain.systemId);
  // The three best parts that can still be opened and have someone to call; the API already put them in order.
  const startParts = (start ?? [])
    .filter(
      (part) => part.place && part.ready > 0 && part.contacted * 2 < part.total,
    )
    .slice(0, 3);
  const unfiledNeeds = (data?.needs ?? []).filter((need) => !need.systemId);
  const query = new URLSearchParams(
    Object.entries(scope).filter(([, value]) => value),
  ).toString();

  const price = (service: OurService) =>
    service.priceEgp == null
      ? name(service)
      : `${name(service)} · ${formatNumber(service.priceEgp)} ${copy.egp}${service.unit === "month" ? ` ${copy.perMonth}` : ""}`;

  const unsold = new Set(
    (data?.systems ?? [])
      .filter((system) => !system.service)
      .map((system) => system.id),
  );
  // A pain nothing of ours answers yet is a product to think about, so it can become an idea.
  const canBecomeIdea = (pain: SystemPain) =>
    !pain.systemId || unsold.has(pain.systemId);

  const makeIdea = async (pain: SystemPain) => {
    setMaking(pain.id);
    setIdeaFailed(null);
    try {
      const { ideaId } = await makePainIdea(pain.id);
      setData(
        (current) =>
          current && {
            ...current,
            pains: current.pains.map((row) =>
              row.id === pain.id ? { ...row, ideaId } : row,
            ),
          },
      );
    } catch {
      setIdeaFailed(pain.id);
    } finally {
      setMaking(null);
    }
  };

  const painItem = (pain: SystemPain) => (
    <RecordItem
      key={pain.id}
      title={<span dir="auto">{pain.pain}</span>}
      detail={
        <>
          {pain.answer && <p dir="auto">{pain.answer}</p>}
          {pain.howToSpot && (
            <p>
              {copy.spot}: <span dir="auto">{pain.howToSpot}</span>
            </p>
          )}
          {pain.confirmed + pain.denied > 0 && (
            <p>
              {copy.heard(
                formatNumber(pain.confirmed),
                formatNumber(pain.denied),
              )}
            </p>
          )}
          {ideaFailed === pain.id && (
            <p role="alert" className="text-xs text-[var(--error-text)]">
              {copy.ideaFailed}
            </p>
          )}
        </>
      }
      status={
        <>
          {pain.size != null && (
            <span title={copy.sizeHint}>
              <StatusText
                tone={
                  pain.size >= 15
                    ? "error"
                    : pain.size >= 9
                      ? "warning"
                      : "neutral"
                }
              >
                {copy.size(formatNumber(pain.size))}
              </StatusText>
            </span>
          )}
          {pain.answeredSize != null && (
            <span title={copy.saidSizeHint}>
              <StatusText tone="info">
                {copy.saidSize(formatNumber(pain.answeredSize))}
              </StatusText>
            </span>
          )}
          {pain.clients != null && (
            <a
              href={`${DEFAULT_APP_URLS["crm-sales"]}/prospects${query ? `?${query}` : ""}`}
              className="text-xs"
            >
              {copy.clients(formatNumber(pain.clients))}
            </a>
          )}
          {pain.ideaId ? (
            <a
              href={`${DEFAULT_APP_URLS["venture-studio"]}/ideas/${encodeURIComponent(pain.ideaId)}`}
              className="text-xs"
            >
              {copy.openIdea}
            </a>
          ) : (
            canBecomeIdea(pain) && (
              <Button
                size="sm"
                variant="secondary"
                loading={making === pain.id}
                disabled={making !== null}
                onClick={() => void makeIdea(pain)}
              >
                {copy.makeIdea}
              </Button>
            )
          )}
        </>
      }
    />
  );

  const systemCard = (system: MarketSystem) => {
    const pains = (data?.pains ?? []).filter(
      (pain) => pain.systemId === system.id,
    );
    const needs = (data?.needs ?? []).filter(
      (need) => need.systemId === system.id,
    );
    const updates = (data?.updates ?? []).filter(
      (update) => update.systemId === system.id,
    );
    return (
      <SectionCard
        key={system.id}
        title={name(system)}
        description={system.summary}
        actions={
          <StatusText tone={tone(system.stance)}>
            {copy.stances[system.stance]}
          </StatusText>
        }
      >
        <p className="text-xs text-[var(--muted-foreground)]">
          {copy.categories[system.category]} · {copy.service}:{" "}
          {system.service ? price(system.service) : copy.noService}
          {" · "}
          {system.competitors == null
            ? copy.competitorsUnknown
            : copy.competitors(
                formatNumber(system.competitors),
                formatNumber(data?.competitorsReviewed ?? 0),
              )}
          {system.solutions ? (
            <>
              {" · "}
              <a href={`${DEFAULT_APP_URLS["solution-studio"]}/solutions`}>
                {copy.solutions(formatNumber(system.solutions))}
              </a>
            </>
          ) : null}
        </p>
        {pains.length ? (
          <RecordList label={`${copy.pains}: ${name(system)}`}>
            {pains.map(painItem)}
          </RecordList>
        ) : (
          <p className="text-xs text-[var(--muted-foreground)]">
            {copy.noPains}
          </p>
        )}
        {needs.length > 0 && (
          <p className="text-xs">
            {copy.needs}:{" "}
            <span dir="auto">{needs.map((need) => need.need).join(" · ")}</span>
          </p>
        )}
        {updates.length > 0 && (
          <p className="text-xs">
            {copy.updates}:{" "}
            <span dir="auto">
              {updates.map((update) => update.title).join(" · ")}
            </span>
          </p>
        )}
      </SectionCard>
    );
  };

  return (
    <div className="crm-page-stack">
      {header}
      {data && (
        <SummaryGrid label={copy.figures}>
          <SummaryCard
            label={copy.systems}
            value={formatNumber(data.systems.length)}
          />
          <SummaryCard
            label={copy.build}
            value={formatNumber(
              data.systems.filter((system) => system.stance === "build").length,
            )}
          />
          <SummaryCard
            label={copy.biggestPain}
            value={biggest?.size != null ? formatNumber(biggest.size) : "—"}
          />
          <SummaryCard
            label={copy.clientsWithPain}
            value={
              biggest?.clients != null ? formatNumber(biggest.clients) : "—"
            }
          />
        </SummaryGrid>
      )}
      {data && <HospitalityCandidates key={scope.market} market={scope.market} locale={locale}
        systems={data.systems} onAdded={() => setReload((count) => count + 1)} />}
      {data && data.systems.length > 0 && (
        <FilterCard>
          <Select
            aria-label={copy.filterLabel}
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">{copy.allCategories}</option>
            {categories.map((value: SystemCategory) => (
              <option key={value} value={value}>
                {copy.categories[value]}
              </option>
            ))}
          </Select>
          <Select
            aria-label={copy.stanceLabel}
            value={stance}
            onChange={(event) => setStance(event.target.value)}
          >
            <option value="">{copy.allStances}</option>
            {STANCES.map((value) => (
              <option key={value} value={value}>
                {copy.stances[value]}
              </option>
            ))}
          </Select>
        </FilterCard>
      )}
      <DataCard
        title={copy.map}
        loading={!data && !error}
        loadingRows={6}
        error={error ? researchError(error, locale) : null}
        onRetry={() => setReload((count) => count + 1)}
        empty={
          data && data.systems.length === 0 ? (
            <EmptyState
              headingLevel={2}
              icon={Boxes}
              title={copy.emptyTitle}
              description={copy.emptyBody}
            />
          ) : null
        }
        flush
      >
        <div className="crm-stack">{shown.map(systemCard)}</div>
      </DataCard>
      {data && (unfiledPains.length > 0 || unfiledNeeds.length > 0) && (
        <SectionCard title={copy.unfiled}>
          <RecordList label={copy.unfiled}>
            {unfiledPains.map(painItem)}
            {unfiledNeeds.map((need) => (
              <RecordItem
                key={need.id}
                title={<span dir="auto">{need.need}</span>}
                detail={need.gap && <span dir="auto">{need.gap}</span>}
              />
            ))}
          </RecordList>
        </SectionCard>
      )}
      {data && (
        <SectionCard title={copy.start} description={copy.startBody}>
          {startFailed ? (
            <p role="alert" className="text-xs text-[var(--error-text)]">
              {copy.startFailed}
            </p>
          ) : !start ? null : startParts.length ? (
            <RecordList label={copy.start}>
              {startParts.map((part) => (
                <RecordItem
                  key={part.place}
                  title={
                    <span dir="auto">
                      {(locale === "ar" ? part.nameAr : part.nameEn) ??
                        part.nameAr ??
                        part.nameEn}
                    </span>
                  }
                  detail={copy.startLine(
                    formatNumber(part.score),
                    formatNumber(part.ready),
                    part.competitors == null
                      ? null
                      : formatNumber(part.competitors),
                  )}
                  status={
                    <a
                      href={`${DEFAULT_APP_URLS["crm-sales"]}/prospects?${new URLSearchParams({ market: scope.market, place: part.place ?? "" })}`}
                      className="text-xs"
                    >
                      {copy.startOpen}
                    </a>
                  }
                />
              ))}
            </RecordList>
          ) : (
            <p className="text-xs text-[var(--muted-foreground)]">
              {copy.startNone}
            </p>
          )}
        </SectionCard>
      )}
      {data && (
        <SectionCard title={copy.updates}>
          {data.updates.length ? (
            <RecordList label={copy.updates}>
              {data.updates.map((update) => (
                <RecordItem
                  key={update.id}
                  title={<span dir="auto">{update.title}</span>}
                  detail={
                    <>
                      {update.effect && <p dir="auto">{update.effect}</p>}
                      {update.sourceUrl && (
                        <p>
                          {copy.source}:{" "}
                          <a
                            href={update.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {update.sourceName ?? update.sourceUrl}
                          </a>
                        </p>
                      )}
                    </>
                  }
                  status={
                    <>
                      <StatusText>{copy.kinds[update.kind]}</StatusText>
                      {update.deadlineOn && (
                        <StatusText tone="warning">
                          {copy.deadline}:{" "}
                          {formatDay(update.deadlineOn, locale)}
                        </StatusText>
                      )}
                      {!update.deadlineOn && update.effectiveOn && (
                        <span className="text-xs">
                          {copy.effective}:{" "}
                          {formatDay(update.effectiveOn, locale)}
                        </span>
                      )}
                    </>
                  }
                />
              ))}
            </RecordList>
          ) : (
            <p className="text-sm text-[var(--muted-foreground)]">
              {copy.noUpdates}
            </p>
          )}
        </SectionCard>
      )}
    </div>
  );
}
