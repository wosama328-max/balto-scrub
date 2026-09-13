import { RouteLoadingBar } from "@/components/ui/route-loading";
import { Skeleton } from "@/components/ui/skeleton";

export default function TrackOrderLoading() {
  return (
    <>
      <RouteLoadingBar />
      <div className="container-page py-10 sm:py-12">
        <div className="mx-auto max-w-xl space-y-8">
          <div className="text-center">
            <Skeleton className="mx-auto h-8 w-44" />
          </div>
          <div className="card-surface space-y-4 p-5 sm:p-6">
            <Skeleton className="h-11 rounded-lg" />
            <Skeleton className="h-11 rounded-lg" />
            <Skeleton className="h-12 rounded-lg" />
          </div>
        </div>
      </div>
    </>
  );
}
