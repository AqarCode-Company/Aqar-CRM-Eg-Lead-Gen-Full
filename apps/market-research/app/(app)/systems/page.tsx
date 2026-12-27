import type { Metadata } from "next";
import { cookies } from "next/headers";
import { SystemsGate } from "./SystemsGate";

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  return store.get("locale")?.value === "en"
    ? {
        title: "Systems and pains · AqarCode Market Research",
        description:
          "What a market runs on, what it loses money on, and what we sell for it.",
      }
    : {
        title: "الأنظمة والمشاكل · AqarCode Market Research",
        description: "المجال شغال على إيه، وبيخسر فلوس في إيه، وبنبيعله إيه.",
      };
}

export default function SystemsPage() {
  return <SystemsGate />;
}
