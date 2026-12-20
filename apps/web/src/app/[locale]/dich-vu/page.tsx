import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Link } from "@/i18n/routing";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "services" });
  return {
    title: t("title"),
    description: t("lede"),
  };
}

const SERVICES = [
  {
    href: "/ban-phe-lieu",
    titleKey: "sellTitle",
    descKey: "sellDesc",
    noteKey: "sellNote",
  },
  {
    href: "/cho-online",
    titleKey: "marketplaceTitle",
    descKey: "marketplaceDesc",
    noteKey: "marketplaceNote",
  },
  {
    href: "/dong-gop",
    titleKey: "cleanupTitle",
    descKey: "cleanupDesc",
    noteKey: "cleanupNote",
  },
  {
    href: "/diem-thuong",
    titleKey: "rewardsTitle",
    descKey: "rewardsDesc",
    noteKey: "rewardsNote",
  },
] as const;

export default async function DichVuPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "services" });

  return (
    <div className="min-w-0 space-y-8">
      <PageHeader title={t("title")} description={<p>{t("lede")}</p>} />

      <ul data-testid="service-catalog" className="divide-y divide-rule border-y border-rule">
        {SERVICES.map((service, index) => {
          const title = t(service.titleKey);
          return (
            <li key={service.href}
              className="grid min-w-0 gap-3 py-6 sm:grid-cols-[14rem_1fr] sm:gap-6 lg:grid-cols-[18rem_1fr_1fr] lg:gap-10 lg:py-8">
              <h2 className="sm:row-span-2 lg:row-span-1">
                <Link href={service.href} aria-label={t("goTo", { name: title })}
                  className="group inline-flex min-h-11 items-baseline gap-3 font-display text-xl font-bold tracking-tight text-primary lg:text-2xl">
                  <span aria-hidden="true" className="text-sm font-medium tabular-nums text-muted">0{index + 1}</span>
                  <span className="underline-offset-4 group-hover:underline">{title} <span aria-hidden="true">↗</span></span>
                </Link>
              </h2>
              <p className="text-base leading-relaxed text-ink">{t(service.descKey)}</p>
              <p className="text-sm leading-relaxed text-muted sm:col-start-2 lg:col-start-auto">
                <span className="font-semibold text-ink">{t("limitLabel")}</span>{" "}
                {t(service.noteKey)}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
