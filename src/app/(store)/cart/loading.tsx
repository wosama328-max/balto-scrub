import { RouteLoadingBar } from "@/components/ui/route-loading";
import { Skeleton } from "@/components/ui/skeleton";

export default function CartLoading() {
  return (
    <>
      <RouteLoadingBar />
      <div className="container-page py-10 sm:py-12">
        <Skeleton className="h-8 w-40" />
        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1fr_360px]">
          {/* Lines shell */}
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-4 rounded-xl border border-line bg-white p-4"
              >
                <Skeleton className="size-20 rounded-lg" />
                <div className="flex-1 space-y-2.5">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-8 w-32 rounded-lg" />
                </div>
                <Skeleton className="h-5 w-20" />
              </div>
            ))}
          </div>

          {/* Summary shell */}
          <div className="card-surface space-y-4 p-5">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-12 w-full rounded-lg" />
          </div>
        </div>
      </div>
    </>
  );
}
