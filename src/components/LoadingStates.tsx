import React from 'react';

export const WorkspaceSplashLoader: React.FC<{ label?: string }> = ({
  label = 'Loading ABSTracker...',
}) => (
  <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F6FA] px-4 dark:bg-slate-950">
    <div className="relative flex items-center justify-center">
      <div className="animate-orbit-pulse absolute -inset-4 rounded-[32px] bg-gradient-to-tr from-rose-500/20 via-sky-500/15 to-amber-500/20 blur-lg" />
      <div className="relative flex h-24 w-24 items-center justify-center rounded-3xl border border-slate-200/90 bg-white p-2.5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <img
          src="/abstracker-logo.png"
          alt="ABSTracker"
          className="h-full w-full rounded-2xl object-contain"
        />
      </div>
    </div>

    <div className="mt-6 text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
      ABSTracker
    </div>

    <div className="mt-3 h-1.5 w-44 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
      <div className="animate-bar-slide h-full w-16 rounded-full bg-gradient-to-r from-rose-600 via-sky-500 to-rose-600" />
    </div>
    <p className="mt-2.5 text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400">
      {label}
    </p>
  </div>
);

export const DashboardSkeletonLoader: React.FC = () => (
  <div className="space-y-4">
    {/* Sync status banner */}
    <div className="flex items-center justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-3">
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-sky-500" />
        </span>
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Syncing live devices, dealers &amp; notifications...
        </span>
      </div>
      <div className="h-1.5 w-24 sm:w-28 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className="animate-bar-slide h-full w-10 rounded-full bg-gradient-to-r from-sky-500 to-rose-500" />
      </div>
    </div>

    {/* Filter bar shimmer */}
    <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-200/90 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
      <div className="skeleton-shimmer h-9 min-w-[200px] flex-1 rounded-xl" />
      <div className="skeleton-shimmer hidden h-9 w-36 rounded-xl sm:block" />
      <div className="skeleton-shimmer hidden h-9 w-32 rounded-xl md:block" />
      <div className="skeleton-shimmer h-9 w-28 rounded-xl" />
    </div>

    {/* Mobile Card Shimmer */}
    <div className="space-y-2.5 md:hidden">
      {Array.from({ length: 5 }).map((_, idx) => (
        <div
          key={idx}
          className="space-y-2.5 rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <div className="skeleton-shimmer h-4 w-36 rounded" />
            <div className="skeleton-shimmer h-5 w-16 rounded-full" />
          </div>
          <div className="skeleton-shimmer h-3 w-48 rounded" />
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div className="skeleton-shimmer h-7 rounded-lg" />
            <div className="skeleton-shimmer h-7 rounded-lg" />
          </div>
        </div>
      ))}
    </div>

    {/* Desktop Data Table Shimmer Rows */}
    <div className="hidden overflow-hidden rounded-2xl border border-slate-200/90 bg-white md:block dark:border-slate-800 dark:bg-slate-900">
      <div className="grid grid-cols-7 gap-4 border-b border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/50">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="skeleton-shimmer h-3 rounded" />
        ))}
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="grid grid-cols-7 items-center gap-4 px-4 py-3.5">
            <div className="space-y-1.5">
              <div className="skeleton-shimmer h-3.5 w-3/4 rounded" />
              <div className="skeleton-shimmer h-2.5 w-1/2 rounded" />
            </div>
            <div className="space-y-1.5">
              <div className="skeleton-shimmer h-3.5 w-2/3 rounded" />
              <div className="skeleton-shimmer h-2.5 w-1/3 rounded" />
            </div>
            <div className="space-y-1.5">
              <div className="skeleton-shimmer h-3.5 w-5/6 rounded" />
              <div className="skeleton-shimmer h-2.5 w-2/3 rounded" />
            </div>
            <div className="skeleton-shimmer h-6 w-24 rounded-lg" />
            <div className="skeleton-shimmer h-6 w-20 rounded-full" />
            <div className="space-y-1.5">
              <div className="skeleton-shimmer h-3 w-4/5 rounded" />
              <div className="skeleton-shimmer h-2.5 w-1/2 rounded" />
            </div>
            <div className="flex justify-end gap-1.5">
              <div className="skeleton-shimmer h-7 w-7 rounded-lg" />
              <div className="skeleton-shimmer h-7 w-7 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  </div>
);
