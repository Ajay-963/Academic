import { Card } from "./Card";
import PageContainer from "./PageContainer";

type SkeletonProps = {
  className?: string;
};

export function Skeleton({ className = "" }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-slate-200/80 dark:bg-slate-800 ${className}`}
    />
  );
}

function HeaderSkeleton() {
  return (
    <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="mt-2.5 h-8 w-44" />
        <Skeleton className="mt-2 h-4 w-72 max-w-full" />
      </div>
      <Skeleton className="h-10 w-36 rounded-xl" />
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <PageContainer aria-busy="true" aria-label="Loading dashboard">
      <HeaderSkeleton />

      <Card>
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-9 w-36 rounded-xl" />
        </div>
        <div className="mt-5 space-y-3">
          {Array.from({ length: 2 }, (_, index) => (
            <Skeleton key={index} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      </Card>

      <Card className="mt-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <Skeleton className="h-5 w-40" />
            <Skeleton className="mt-2 h-3.5 w-52" />
          </div>
          <Skeleton className="h-8 w-8 rounded-lg" />
        </div>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <Card>
          <Skeleton className="h-5 w-36" />
          <div className="mt-4 space-y-3">
            <Skeleton className="h-20 w-full rounded-xl" />
            <div className="grid gap-3 sm:grid-cols-3">
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
          </div>
        </Card>

        <Card>
          <Skeleton className="h-5 w-44" />
          <div className="mt-4 space-y-3">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        </Card>
      </div>
    </PageContainer>
  );
}

export function CoursesSkeleton() {
  return (
    <PageContainer aria-busy="true" aria-label="Loading courses">
      <HeaderSkeleton />

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <Card>
          <Skeleton className="h-6 w-32" />
          <div className="mt-5 space-y-4">
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
          </div>
        </Card>

        <div className="space-y-4">
          {Array.from({ length: 3 }, (_, index) => (
            <Card key={index}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="mt-2 h-4 w-28" />
                </div>
                <Skeleton className="h-6 w-20 rounded-full" />
              </div>
              <Skeleton className="mt-4 h-2.5 w-full rounded-full" />
            </Card>
          ))}
        </div>
      </div>
    </PageContainer>
  );
}

export function AbsencesSkeleton() {
  return (
    <PageContainer aria-busy="true" aria-label="Loading absences">
      <HeaderSkeleton />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Card key={index}>
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="mt-3 h-8 w-14" />
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <Card>
          <Skeleton className="h-6 w-36" />
          <div className="mt-5 space-y-4">
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
          </div>
        </Card>

        <Card>
          <Skeleton className="h-6 w-36" />
          <div className="mt-5 space-y-3">
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-24 w-full rounded-xl" />
            ))}
          </div>
        </Card>
      </div>
    </PageContainer>
  );
}

export function SemesterSkeleton() {
  return (
    <PageContainer aria-busy="true" aria-label="Loading semester">
      <HeaderSkeleton />

      <Card>
        <div className="flex items-start justify-between gap-4">
          <div>
            <Skeleton className="h-4 w-28" />
            <Skeleton className="mt-2 h-7 w-48" />
          </div>
          <Skeleton className="h-6 w-16 rounded-full" />
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
        <Skeleton className="mt-6 h-72 w-full rounded-xl" />
      </Card>
    </PageContainer>
  );
}

export function ProfileSkeleton() {
  return (
    <PageContainer aria-busy="true" aria-label="Loading profile">
      <HeaderSkeleton />

      <Card>
        <div className="flex items-center gap-4">
          <Skeleton className="h-16 w-16 rounded-2xl" />
          <div>
            <Skeleton className="h-6 w-44" />
            <Skeleton className="mt-2 h-4 w-56" />
          </div>
        </div>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <Skeleton className="h-6 w-36" />
          <div className="mt-5 space-y-4">
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
          </div>
        </Card>

        <Card>
          <Skeleton className="h-6 w-40" />
          <div className="mt-5 space-y-3">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        </Card>
      </div>
    </PageContainer>
  );
}

export function SettingsSkeleton() {
  return (
    <PageContainer aria-busy="true" aria-label="Loading settings">
      <HeaderSkeleton />

      <div className="space-y-6">
        <Card>
          <Skeleton className="h-6 w-40" />
          <div className="mt-4 space-y-3">
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        </Card>
        <Card>
          <Skeleton className="h-6 w-40" />
          <div className="mt-4 space-y-3">
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        </Card>
      </div>
    </PageContainer>
  );
}

export function AnalyticsSkeleton() {
  return (
    <PageContainer aria-busy="true" aria-label="Loading analytics">
      <HeaderSkeleton />

      <Card variant="muted">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <Skeleton className="h-4 w-28" />
            <Skeleton className="mt-2 h-11 w-full rounded-xl" />
          </div>
          <div>
            <Skeleton className="h-4 w-28" />
            <Skeleton className="mt-2 h-11 w-full rounded-xl" />
          </div>
        </div>
      </Card>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Card key={index} padding="md">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="mt-3 h-7 w-20" />
            <Skeleton className="mt-2 h-3.5 w-32" />
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="mt-4 h-48 w-full rounded-xl" />
        </Card>
        <Card>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="mt-4 h-48 w-full rounded-xl" />
        </Card>
      </div>
    </PageContainer>
  );
}
