import { RouteLoadingBar } from "@/components/ui/route-loading";
import { Skeleton } from "@/components/ui/skeleton";

export default function CheckoutLoading() {
  return (
    <>
      <RouteLoadingBar />
      <div className="container-page py-10 sm:py-12">
        <Skeleton className="h-8 w-44" />
        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1fr_360px]">
          {/* Form shell */}
          <div className="card-surface space-y-5 p-5 sm:p-6">
            <Skeleton className="h-5 w-36" />
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-11 rounded-lg" />
              ))}
            </div>
            <Skeleton className="h-12 w-full rounded-lg" />
          </div>

          {/* Summary shell */}
          <div className="card-surface space-y-4 p-5">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-12 w-full rounded-lg" />
          </div>
        </div>
      </div>
    </>
  );
}
