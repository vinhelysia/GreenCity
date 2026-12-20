import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { APP_NAME } from "@greencity/shared";
import { IconArrowRight } from "@/components/eco-icons";
import { HomeHero } from "@/components/home-hero";
import { GreenTools } from "@/components/green-tools";
import { HomeHighlights, HomeImpact } from "@/components/home-highlights";
import { HomeLoop } from "@/components/home-loop";
import { Link } from "@/i18n/routing";
import { getHomePageUrl } from "@/lib/site-url";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "metadata" });
  const homeUrl = getHomePageUrl(locale);
  const isEn = locale === "en";

  return {
    alternates: {
      canonical: homeUrl,
      languages: {
        "vi-VN": getHomePageUrl("vi"),
        "en-US": getHomePageUrl("en"),
      },
    },
    openGraph: {
      title: t("title"),
      description: t("description"),
      siteName: APP_NAME,
      locale: isEn ? "en_US" : "vi_VN",
      type: "website",
      url: homeUrl,
    },
  };
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");

  return (
    <div className="min-w-0">
      <HomeHero />

      <HomeHighlights>
        <GreenTools en={locale === "en"} />
      </HomeHighlights>

      <section aria-labelledby="journey-heading" className="grid gap-8 border-t border-rule py-10 lg:grid-cols-[1.3fr_1fr] lg:gap-16 lg:py-14">
        <div id="vong-lap">
          <h2 id="journey-heading" className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            {t("processTitle")}
          </h2>
          <HomeLoop />
          <Link href="/ban-phe-lieu" className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary underline-offset-4 hover:underline">
            {t("sellerLink")} <IconArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div id="cach-tinh-diem" className="border-t border-rule pt-8 lg:border-l lg:border-t-0 lg:pl-12 lg:pt-0">
          <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{t("pointsCalcTitle")}</h2>
          <dl className="my-5 space-y-4">
            <div>
              <dt className="font-display text-xl font-bold text-primary">{t("pointRateTitle")}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-muted">{t("pointRateDesc")}</dd>
            </div>
            <div>
              <dt className="font-display text-xl font-bold text-primary">{t("cleanupRewardTitle")}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-muted">{t("cleanupRewardDesc")}</dd>
            </div>
          </dl>
          <p className="text-sm leading-relaxed text-muted">{t("pointsNotice2")} {t("pointsNotice1")}</p>
          <Link href="/diem-thuong" className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary underline-offset-4 hover:underline">
            {t("viewPointsLedger")} <IconArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <HomeImpact />
    </div>
  );
}
