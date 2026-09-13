import { RouteLoadingBar } from "@/components/ui/route-loading";
import { Skeleton } from "@/components/ui/skeleton";

export default function OrderSuccessLoading() {
  return (
    <>
      <RouteLoadingBar />
      <div className="container-page flex min-h-[60dvh] flex-col items-center justify-center py-16">
        <Skeleton className="size-16 rounded-full" />
        <Skeleton className="mt-6 h-8 w-56" />
        <Skeleton className="mt-3 h-4 w-72" />
      </div>
    </>
  );
}
