import { ReactNode } from "react";
import { auth, signOut } from "../../../auth";
import { redirect } from "next/navigation";
import { SidebarNav } from "@/components/sidebar-nav";
import { MobileNav } from "@/components/mobile-nav";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  // Shown at the bottom of the desktop sidebar and of the mobile menu.
  const account = (
    <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
      <div className="flex items-center space-x-3 mb-2">
        <div className="w-8 h-8 rounded-full bg-orange-600 text-white flex items-center justify-center text-sm font-bold flex-shrink-0">
          {session.user.name?.charAt(0) || session.user.email?.charAt(0) || "I"}
        </div>
        <div className="overflow-hidden">
          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
            {session.user.name || "Ignova Editor"}
          </p>
          <p className="text-xs text-slate-500 dark:text-gray-400 truncate">
            {session.user.email}
          </p>
        </div>
      </div>
      <ThemeToggle />
      <form
        action={async () => {
          "use server";
          await signOut({ redirectTo: "/login" });
        }}
      >
        <button className="w-full text-left px-3 py-2 text-sm text-rose-600 hover:bg-rose-50 dark:text-red-400 dark:hover:bg-slate-800 rounded-md transition-colors">
          Sign out
        </button>
      </form>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 dark:bg-[#061124] dark:text-white flex">
      <aside className="w-64 bg-white border-r border-slate-200 dark:bg-[#0c1b33] dark:border-slate-800 hidden md:flex flex-col">
        <div className="h-16 flex items-center px-4 border-b border-slate-200 dark:border-slate-800">
          <BrandMark />
        </div>

        <SidebarNav />

        {account}
      </aside>

      <main className="flex-1 flex flex-col h-screen overflow-hidden min-w-0">
        <header className="h-16 flex items-center gap-3 px-4 border-b border-slate-200 bg-white/90 dark:border-slate-800 dark:bg-[#0c1b33]/70 backdrop-blur-sm md:hidden">
          <MobileNav account={account} />
          <BrandMark />
        </header>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </main>
    </div>
  );
}
