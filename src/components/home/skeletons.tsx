import { ProductGridSkeleton, Skeleton } from "@/components/ui/skeleton";

function HeadingSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-64 max-w-full" />
    </div>
  );
}

export function CategoriesSectionSkeleton() {
  return (
    <section aria-hidden>
      <div className="container-page py-12 sm:py-14">
        <HeadingSkeleton />
        <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[4/3] w-full rounded-2xl" />
          ))}
        </div>
      </div>
    </section>
  );
}

export function DealsSectionSkeleton() {
  return (
    <section
      className="border-y border-line bg-surface/70"
      aria-hidden
    >
      <div className="container-page py-14 sm:py-16">
        <HeadingSkeleton />
        <div className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,360px)_1fr]">
          <Skeleton className="min-h-[26rem] rounded-2xl bg-ink/10" />
          <ProductGridSkeleton count={6} />
        </div>
      </div>
    </section>
  );
}

export function ProductCollectionSkeleton({ count = 10 }: { count?: number }) {
  return (
    <section aria-hidden>
      <div className="container-page py-14 sm:py-16">
        <HeadingSkeleton />
        <div className="mt-8">
          <ProductGridSkeleton count={count} />
        </div>
      </div>
    </section>
  );
}

export function ShowcaseSectionSkeleton() {
  return (
    <section
      className="border-y border-line bg-surface/60"
      aria-hidden
    >
      <div className="container-page py-14 sm:py-16">
        <HeadingSkeleton />
        <div className="mt-8 flex gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-24 rounded-full" />
          ))}
        </div>
        <div className="mt-6">
          <ProductGridSkeleton count={5} />
        </div>
      </div>
    </section>
  );
}
