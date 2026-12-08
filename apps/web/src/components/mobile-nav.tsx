"use client";

import { ReactNode, useState } from "react";
import { MenuIcon } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { SidebarNav } from "@/components/sidebar-nav";
import { BrandMark } from "@/components/brand-mark";

/**
 * Menu button and slide-in navigation for screens narrower than the
 * desktop sidebar. `account` is the signed-in user's block with the sign-out
 * form, rendered by the server layout.
 */
export function MobileNav({ account }: { account: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label="Open navigation"
        className="-ml-2 inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-gray-300 dark:hover:bg-slate-800 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
      >
        <MenuIcon className="h-5 w-5" />
      </SheetTrigger>
      <SheetContent
        side="left"
        className="gap-0 border-slate-200 bg-white p-0 text-slate-900 dark:border-slate-800 dark:bg-[#0c1b33] dark:text-white data-[side=left]:w-72"
      >
        <SheetTitle className="sr-only">Navigation</SheetTitle>
        <div className="h-16 flex items-center px-5 border-b border-slate-200 dark:border-slate-800">
          <BrandMark />
        </div>
        <div className="flex-1 overflow-y-auto">
          <SidebarNav onNavigate={() => setOpen(false)} />
        </div>
        {account}
      </SheetContent>
    </Sheet>
  );
}
