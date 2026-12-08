/** The "ignova" wordmark with the app name, used in the sidebar and mobile menu. */
export function BrandMark() {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="px-2 py-0.5 rounded bg-slate-900 dark:bg-white flex items-baseline shadow-xs flex-shrink-0">
        <span className="font-black text-base text-white dark:text-[#0c1b33] tracking-tight">
          ignov
        </span>
        <span className="font-black text-base text-[#f97316] dark:text-[#ea580c] tracking-tight">
          a
        </span>
      </div>
      <div className="min-w-0">
        <span className="font-bold text-sm tracking-tight text-slate-900 dark:text-white block truncate">
          Ignova Bot
        </span>
        <span className="text-[9.5px] font-semibold text-orange-600 dark:text-orange-400 uppercase tracking-wide block truncate">
          Shop Floor → Boardroom
        </span>
      </div>
    </div>
  );
}
