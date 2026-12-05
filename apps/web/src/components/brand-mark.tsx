/** The "ignova" wordmark with the app name, used in the sidebar and mobile menu. */
export function BrandMark() {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <div className="px-2 py-0.5 rounded bg-white flex items-baseline shadow-sm flex-shrink-0">
        <span className="font-black text-base text-[#0c1b33] tracking-tight">
          ignov
        </span>
        <span className="font-black text-base text-[#ea580c] tracking-tight">
          a
        </span>
      </div>
      <div className="min-w-0">
        <span className="font-bold text-sm tracking-tight block truncate">
          Ignova Bot
        </span>
        <span className="text-[10px] text-orange-400 uppercase tracking-wider block truncate">
          Shop Floor → Boardroom
        </span>
      </div>
    </div>
  );
}
