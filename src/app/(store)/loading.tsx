import { RouteLoadingBar } from "@/components/ui/route-loading";
import { ProductGridSkeleton, Skeleton } from "@/components/ui/skeleton";

export default function StoreLoading() {
  return (
    <>
      <RouteLoadingBar />
      <div className="container-page space-y-10 py-12 sm:py-16">
        {/* Hero-ish shell */}
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <div className="space-y-4">
            <Skeleton className="h-10 w-52 sm:h-12" />
            <Skeleton className="h-4 w-full max-w-md" />
            <Skeleton className="h-4 w-2/3 max-w-md" />
            <div className="flex gap-3 pt-4">
              <Skeleton className="h-12 w-36 rounded-lg" />
              <Skeleton className="h-12 w-36 rounded-lg" />
            </div>
          </div>
          <Skeleton className="aspect-[4/5] w-full max-w-md rounded-2xl lg:max-w-none" />
        </div>

        {/* Categories + products shell */}
        <ProductGridSkeleton count={8} />
      </div>
    </>
  );
}
