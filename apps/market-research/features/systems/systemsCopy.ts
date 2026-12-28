import type { Locale } from "@aqar/i18n";
import type {
  SystemCategory,
  SystemStance,
  UpdateKind,
} from "./systemsService";

/** Every word of the systems screen, in both languages. */
const en = {
  title: "Systems and pains",
  subtitle:
    "What the market runs on, what costs it money, and which of our services answers it.",
  chooseMarket: "Choose a market in the header to see its systems.",
  chooseMarketBody:
    "A type such as hotels shows its own systems. A niche or a business shows every type under it.",
  emptyTitle: "No system recorded for this market",
  emptyBody:
    "Its pains and needs are still listed below, until its systems are added.",
  figures: "Where the market stands",
  systems: "Systems",
  build: "We build",
  biggestPain: "Largest pain",
  clientsWithPain: "Clients it shows on",
  filterLabel: "Group",
  allCategories: "All groups",
  stanceLabel: "Our decision",
  allStances: "Every decision",
  map: "The systems",
  service: "Our service",
  noService: "Not sold yet",
  competitors: (count: string, of: string) =>
    `Offered by ${count} of ${of} competitors reviewed`,
  competitorsUnknown: "No competitor capability matches it",
  solutions: (count: string) => `${count} solution${count === "1" ? "" : "s"} building it`,
  pains: "Pains it answers",
  needs: "Needs",
  noPains: "No pain filed under this system.",
  size: (size: string) => `Size ${size} of 25`,
  sizeHint:
    "impact times spread, each out of 5; an estimate until clients confirm it",
  clients: (count: string) => `${count} clients show it`,
  spot: "How to spot it",
  saidSize: (size: string) => `Clients say ${size} of 25`,
  saidSizeHint:
    "impact times the share of asked clients who confirmed it, once three or more answered",
  start: "Where to start",
  startBody:
    "The parts of this place with the most clients waiting, before half of them were reached",
  startNone: "No client here can be phoned about this yet.",
  startFailed: "The places could not be read.",
  startLine: (score: string, ready: string, competitors: string | null) =>
    `Score ${score} of 100 · ${ready} ready to call${competitors == null ? "" : ` · ${competitors} competitors`}`,
  startOpen: "Open in CRM",
  makeIdea: "Turn into an idea",
  openIdea: "Open its idea",
  ideaFailed: "The idea was not made. Try again.",
  heard: (confirmed: string, denied: string) =>
    `Confirmed by ${confirmed}, denied by ${denied}`,
  unfiled: "Pains and needs with no system",
  updates: "Changes that matter",
  noUpdates: "No dated change recorded for this market.",
  effective: "From",
  deadline: "Deadline",
  source: "Source",
  perMonth: "a month",
  egp: "EGP",
  retry: "Try again",
  failed: "The systems could not be loaded.",
  stances: {
    build: "We build",
    connect: "We connect",
    later: "Later",
  } as Record<SystemStance, string>,
  categories: {
    direct_sales: "Direct sales",
    messaging: "Messaging",
    channels: "Channels",
    operations: "Operations",
    compliance: "Compliance",
    visibility: "Visibility",
    decisions: "Decisions",
  } as Record<SystemCategory, string>,
  kinds: {
    law: "Law",
    technology: "Technology",
    price: "Price",
    demand: "Demand",
  } as Record<UpdateKind, string>,
};

type SystemsCopy = typeof en;

const ar: SystemsCopy = {
  title: "الأنظمة والمشاكل",
  subtitle:
    "السوق شغال على إيه، وإيه اللي بيخسّره فلوس، وأنهي خدمة عندنا بتحلها.",
  chooseMarket: "اختار مجال من فوق عشان تشوف أنظمته.",
  chooseMarketBody:
    "النوع زي الفنادق بيعرض أنظمته. والتخصص أو البيزنس بيعرض كل الأنواع اللي تحته.",
  emptyTitle: "مفيش أنظمة متسجلة للمجال ده",
  emptyBody: "مشاكله واحتياجاته ظاهرة تحت لحد ما أنظمته تتضاف.",
  figures: "المجال واقف فين",
  systems: "الأنظمة",
  build: "بنبنيها",
  biggestPain: "أكبر مشكلة",
  clientsWithPain: "عملاء ظاهرة عندهم",
  filterLabel: "المجموعة",
  allCategories: "كل المجموعات",
  stanceLabel: "قرارنا",
  allStances: "كل القرارات",
  map: "الأنظمة",
  service: "الخدمة عندنا",
  noService: "لسه مش بنبيعها",
  competitors: (count: string, of: string) =>
    `${count} منافس بيقدمه من ${of} اتراجعت مزاياهم`,
  competitorsUnknown: "مفيش ميزة منافسين بتقابله",
  solutions: (count: string) => `حلول بتبنيه: ${count}`,
  pains: "المشاكل اللي بيحلها",
  needs: "الاحتياجات",
  noPains: "مفيش مشكلة متسجلة تحت النظام ده.",
  size: (size: string) => `الحجم ${size} من 25`,
  sizeHint: "الأثر في الانتشار، كل واحد من 5، وتقدير لحد ما العملاء يأكدوه",
  clients: (count: string) => `ظاهرة عند ${count} عميل`,
  spot: "نعرفها إزاي",
  saidSize: (size: string) => `العملاء بيقولوا ${size} من 25`,
  saidSizeHint:
    "الأثر في نسبة العملاء اللي أكدوها من اللي اتسألوا، بعد ما يرد 3 أو أكتر",
  start: "تبدأ منين",
  startBody: "أجزاء المكان ده اللي فيها أكتر عملاء مستنيين، قبل ما نوصل لنصهم",
  startNone: "مفيش عميل هنا ينفع نكلمه في ده لسه.",
  startFailed: "الأماكن متقرتش.",
  startLine: (score: string, ready: string, competitors: string | null) =>
    `التقييم ${score} من 100 · ${ready} جاهز للمكالمة${competitors == null ? "" : ` · ${competitors} منافس`}`,
  startOpen: "افتحها في الـ CRM",
  makeIdea: "حوّلها لفكرة",
  openIdea: "افتح الفكرة",
  ideaFailed: "الفكرة متعملتش. جرّب تاني.",
  heard: (confirmed: string, denied: string) =>
    `أكدها ${confirmed}، ونفاها ${denied}`,
  unfiled: "مشاكل واحتياجات من غير نظام",
  updates: "التحديثات اللي بتفرق",
  noUpdates: "مفيش تحديث متسجل بتاريخ للمجال ده.",
  effective: "من",
  deadline: "آخر ميعاد",
  source: "المصدر",
  perMonth: "في الشهر",
  egp: "جنيه",
  retry: "جرّب تاني",
  failed: "الأنظمة مااتحملتش.",
  stances: { build: "بنبنيه", connect: "بنربطه", later: "بعدين" },
  categories: {
    direct_sales: "البيع المباشر",
    messaging: "التواصل",
    channels: "القنوات",
    operations: "التشغيل",
    compliance: "الالتزام",
    visibility: "الظهور",
    decisions: "القرار",
  },
  kinds: { law: "قانون", technology: "تقنية", price: "سعر", demand: "طلب" },
};

export function systemsCopy(locale: Locale): SystemsCopy {
  return locale === "ar" ? ar : en;
}
