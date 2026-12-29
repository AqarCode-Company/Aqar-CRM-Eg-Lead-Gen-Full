"use client";
import { useState } from "react";
import { callApi } from "@aqar/api-client";
import { useI18n } from "@aqar/i18n";
import { formatAppError } from "@aqar/shared-utils";
import { formatNumber } from "@aqar/ui/formatting";
import { RecordItem, RecordList, SectionCard } from "@aqar/ui/workspace";
import { Button, Progress, StatusText } from "@aqar/ui/primitives";

type Area = "errors" | "design" | "sales";

interface SiteFinding {
  key: string;
  area: Area;
  ok: boolean | null;
  detail?: string;
}

export interface SiteCheck {
  url: string;
  finalUrl: string | null;
  checkedAt: string;
  reachable: boolean;
  status: number | null;
  loadMs: number | null;
  score: number;
  findings: SiteFinding[];
  fixes: string[];
  error?: string;
}

/** What each failed check means, and what we can do about it for the client. */
type Line = { problem: string; fix: string };

const COPY = {
  en: {
    title: "Website check",
    hint: "Opens the site on this record and reads its first page: safety, phones, booking and how dated it looks. Nothing is saved.",
    run: "Check the website",
    again: "Check again",
    running: "Checking…",
    score: (score: string) => `${score} of 100`,
    scoreLabel: "Design and safety score",
    load: (ms: string) => `First page in ${ms} ms`,
    areas: { errors: "Errors", design: "Design", sales: "Booking and contact" } as Record<Area, string>,
    allGood: "Nothing to fix on the first page.",
    fixTitle: "What we can fix for this client",
    notPublic: "This address is not a public website, so it was not opened.",
    noSite: "Add the website to the record first.",
    lines: {
      reachable: { problem: "The site does not open", fix: "A new site on a reliable host, with monitoring" },
      https: { problem: "No secure lock (https)", fix: "An SSL certificate and a redirect to https" },
      mixedContent: { problem: "Insecure files on a secure page", fix: "Serve every image and script over https" },
      speed: { problem: "Slow first page (over 3 seconds)", fix: "Compress images, cache, and a faster host" },
      title: { problem: "Missing or poor page title", fix: "Titles that name the place and the city, for Google" },
      description: { problem: "No search description", fix: "A short description for every page" },
      imageAlt: { problem: "Images without descriptions", fix: "Alt text on photos, for search and screen readers" },
      mobile: { problem: "Not built for phones", fix: "A responsive design that works on any phone" },
      fresh: { problem: "Not updated for years", fix: "A refresh: new photos, prices and offers" },
      modernCode: { problem: "Old technology on the page", fix: "Rebuild on a current framework" },
      arabic: { problem: "No Arabic content", fix: "An Arabic version for Egyptian and Gulf guests" },
      socialPreview: { problem: "No picture when shared on WhatsApp or Facebook", fix: "A share image and title for each page" },
      structuredData: { problem: "Google cannot read it as a hotel or venue", fix: "Hotel schema markup with prices and rating" },
      booking: { problem: "No direct booking on the site", fix: "A booking engine, so guests book without commission" },
      otaOnly: { problem: "Sends guests to Booking.com or Expedia", fix: "Direct booking that keeps the 15–25% commission" },
      whatsapp: { problem: "No WhatsApp button", fix: "A WhatsApp button with a ready first message" },
      phoneLink: { problem: "Phone number cannot be tapped", fix: "Tap-to-call links on every page" },
      map: { problem: "No map to the place", fix: "An embedded Google map and directions" },
    } as Record<string, Line>,
  },
  ar: {
    title: "فحص الموقع",
    hint: "بيفتح الموقع اللي في السجل ويقرا أول صفحة: الأمان، الموبايل، الحجز، وشكله قديم ولا لأ. مفيش حاجة بتتحفظ.",
    run: "افحص الموقع",
    again: "افحص تاني",
    running: "بفحص…",
    score: (score: string) => `${score} من 100`,
    scoreLabel: "درجة الشكل والأمان",
    load: (ms: string) => `أول صفحة فتحت في ${ms} ملي ثانية`,
    areas: { errors: "أخطاء", design: "الشكل", sales: "الحجز والتواصل" } as Record<Area, string>,
    allGood: "مفيش حاجة محتاجة تتصلح في أول صفحة.",
    fixTitle: "اللي نقدر نصلحه للعميل ده",
    notPublic: "العنوان ده مش موقع عام، فمااتفتحش.",
    noSite: "ضيف رابط الموقع في السجل الأول.",
    lines: {
      reachable: { problem: "الموقع مش بيفتح", fix: "موقع جديد على استضافة ثابتة ومراقبة" },
      https: { problem: "مفيش قفل أمان (https)", fix: "شهادة SSL وتحويل كل الزيارات لـ https" },
      mixedContent: { problem: "ملفات مش آمنة جوه صفحة آمنة", fix: "كل الصور والسكريبتات على https" },
      speed: { problem: "أول صفحة بطيئة (أكتر من 3 ثواني)", fix: "ضغط الصور وكاش واستضافة أسرع" },
      title: { problem: "عنوان الصفحة ناقص أو ضعيف", fix: "عناوين فيها اسم المكان والمدينة عشان جوجل" },
      description: { problem: "مفيش وصف للبحث", fix: "وصف قصير لكل صفحة" },
      imageAlt: { problem: "صور من غير وصف", fix: "وصف للصور عشان البحث وقارئ الشاشة" },
      mobile: { problem: "مش معمول للموبايل", fix: "تصميم متجاوب يشتغل على أي موبايل" },
      fresh: { problem: "مااتحدثش من سنين", fix: "تحديث: صور وأسعار وعروض جديدة" },
      modernCode: { problem: "تقنيات قديمة في الصفحة", fix: "نبنيه من جديد على تقنية حديثة" },
      arabic: { problem: "مفيش محتوى عربي", fix: "نسخة عربي للضيف المصري والخليجي" },
      socialPreview: { problem: "مفيش صورة لما يتبعت على واتساب أو فيسبوك", fix: "صورة وعنوان مشاركة لكل صفحة" },
      structuredData: { problem: "جوجل مش فاهمه إنه فندق أو قاعة", fix: "بيانات منظمة للفندق فيها الأسعار والتقييم" },
      booking: { problem: "مفيش حجز مباشر من الموقع", fix: "محرك حجز، فالضيف يحجز من غير عمولة" },
      otaOnly: { problem: "بيبعت الضيف لبوكينج أو إكسبيديا", fix: "حجز مباشر يوفّر عمولة 15 لـ 25%" },
      whatsapp: { problem: "مفيش زرار واتساب", fix: "زرار واتساب برسالة أولى جاهزة" },
      phoneLink: { problem: "رقم التليفون مش بيتضغط", fix: "لينك اتصال مباشر في كل صفحة" },
      map: { problem: "مفيش خريطة للمكان", fix: "خريطة جوجل جوه الموقع والاتجاهات" },
    } as Record<string, Line>,
  },
};

const AREAS: Area[] = ["errors", "design", "sales"];

/**
 * A quick reading of the client's own website (BR-75): a score for how safe and current it looks,
 * what is wrong by area, and what we can offer to fix, most important for a booking first.
 */
export function WebsiteCheckCard({ companyId, website }: { companyId: string; website: string | null }) {
  const { locale } = useI18n();
  const copy = COPY[locale === "ar" ? "ar" : "en"];
  const [result, setResult] = useState<SiteCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  if (!website?.trim()) {
    return (
      <SectionCard title={copy.title} description={copy.hint}>
        <p className="text-sm text-[var(--muted-foreground)]">{copy.noSite}</p>
      </SectionCard>
    );
  }

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      setResult(await callApi<SiteCheck>("website-check", { companyId }));
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setRunning(false);
    }
  };

  const failed = result?.findings.filter((finding) => finding.ok === false) ?? [];
  const tone = !result ? "accent" : result.score >= 75 ? "info" : result.score >= 50 ? "warning" : "error";

  return (
    <SectionCard
      title={copy.title}
      description={copy.hint}
      actions={
        <Button size="sm" variant="secondary" onClick={() => void run()} disabled={running} aria-busy={running}>
          {running ? copy.running : result ? copy.again : copy.run}
        </Button>
      }
    >
      {error && (
        <p role="alert" className="text-xs text-[var(--error-text)]">
          {error}
        </p>
      )}
      {result && (
        <div className="crm-stack" data-space="tight" aria-live="polite">
          {result.error === "not_public" ? (
            <p className="text-sm text-[var(--muted-foreground)]">{copy.notPublic}</p>
          ) : (
            <>
              <div className="text-sm font-medium tabular-nums">{copy.score(formatNumber(result.score))}</div>
              <Progress value={result.score} tone={tone} label={copy.scoreLabel} />
              {result.loadMs !== null && (
                <div className="text-xs text-[var(--muted-foreground)]">{copy.load(formatNumber(result.loadMs))}</div>
              )}
              {failed.length === 0 ? (
                <StatusText tone="success">{copy.allGood}</StatusText>
              ) : (
                AREAS.filter((area) => failed.some((finding) => finding.area === area)).map((area) => (
                  <RecordList key={area} label={copy.areas[area]}>
                    {failed
                      .filter((finding) => finding.area === area)
                      .map((finding) => (
                        <RecordItem
                          key={finding.key}
                          title={copy.lines[finding.key]?.problem ?? finding.key}
                          status={<StatusText tone={area === "design" ? "warning" : "error"}>{copy.areas[area]}</StatusText>}
                        />
                      ))}
                  </RecordList>
                ))
              )}
              {result.fixes.length > 0 && (
                <>
                  <div className="text-xs text-[var(--muted-foreground)]">{copy.fixTitle}</div>
                  <ol className="crm-stack text-sm" data-space="tight">
                    {result.fixes.map((key) => (
                      <li key={key}>{copy.lines[key]?.fix ?? key}</li>
                    ))}
                  </ol>
                </>
              )}
            </>
          )}
        </div>
      )}
    </SectionCard>
  );
}
