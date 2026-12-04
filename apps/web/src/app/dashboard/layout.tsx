import { ReactNode } from "react";
import { auth, signOut } from "../../../auth";
import { redirect } from "next/navigation";
import { SidebarNav } from "@/components/sidebar-nav";
import { IGNOVA_BRAND } from "@ignova/shared-types";

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return (
    <div className="min-h-screen bg-[#061124] text-white flex">
      <aside className="w-64 bg-[#0c1b33] border-r border-slate-800 flex flex-col hidden md:flex">
        <div className="h-16 flex items-center px-5 border-b border-slate-800 gap-3">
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

        <SidebarNav />

        <div className="p-4 border-t border-slate-800">
          <div className="flex items-center space-x-3 mb-3">
            <div className="w-8 h-8 rounded-full bg-orange-600 flex items-center justify-center text-sm font-bold flex-shrink-0">
              {session.user.name?.charAt(0) ||
                session.user.email?.charAt(0) ||
                "I"}
            </div>
            <div className="overflow-hidden">
              <p className="text-sm font-medium truncate">
                {session.user.name || "Ignova Editor"}
              </p>
              <p className="text-xs text-gray-400 truncate">
                {session.user.email}
              </p>
            </div>
          </div>
          <form
            action={async () => {
              "use server";
              await signOut();
            }}
          >
            <button className="w-full text-left px-3 py-2 text-sm text-red-400 hover:bg-slate-800 rounded-md transition-colors">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <main className="flex-1 flex flex-col h-screen overflow-hidden">
        <header className="h-16 flex items-center justify-between px-6 border-b border-slate-800 bg-[#0c1b33]/70 backdrop-blur-sm md:hidden">
          <div className="flex items-center gap-2">
            <div className="px-2 py-0.5 rounded bg-white flex items-baseline">
              <span className="font-black text-sm text-[#0c1b33]">ignov</span>
              <span className="font-black text-sm text-[#ea580c]">a</span>
            </div>
            <span className="font-bold text-sm">{IGNOVA_BRAND.name}</span>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </main>
    </div>
  );
}
