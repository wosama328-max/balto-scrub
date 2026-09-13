import { RouteLoadingBar } from "@/components/ui/route-loading";
import { ProductGridSkeleton, Skeleton } from "@/components/ui/skeleton";

export default function ProductsLoading() {
  return (
    <>
      <RouteLoadingBar />
      <div className="container-page py-10 sm:py-12">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="mt-2.5 h-4 w-28" />

        {/* Filter chips shell */}
        <div className="mb-8 mt-6 flex flex-wrap gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-24 rounded-lg" />
          ))}
        </div>

        <ProductGridSkeleton />
      </div>
    </>
  );
}
