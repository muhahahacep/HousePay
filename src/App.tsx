import { lazy, Suspense } from 'react';

const HousePay = lazy(() => import('./HousePay'));

export default function App() {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-screen place-items-center bg-[#f7f9fb]">
          <div className="flex items-center gap-3 text-sm font-semibold text-slate-700">
            <span className="size-5 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
            Loading HousePay
          </div>
        </div>
      }
    >
      <HousePay />
    </Suspense>
  );
}
