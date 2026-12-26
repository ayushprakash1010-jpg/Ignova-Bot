"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ListChecks,
  BarChart2,
  Radio,
  Newspaper,
  FileText,
  GitFork,
  TrendingUp,
  CalendarDays,
  MessageSquare,
  Settings,
} from "lucide-react";

const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/today", label: "Today", icon: ListChecks },
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart2 },
  { href: "/dashboard/sources", label: "Sources", icon: Radio },
  { href: "/dashboard/articles", label: "Article Inbox", icon: Newspaper },
  { href: "/dashboard/content", label: "Content Review", icon: FileText },
  { href: "/dashboard/clusters", label: "Story Clusters", icon: GitFork },
  { href: "/dashboard/trends", label: "Macro Trends", icon: TrendingUp },
  { href: "/dashboard/calendar", label: "Calendar", icon: CalendarDays },
  {
    href: "/dashboard/settings/feedback",
    label: "AI Feedback",
    icon: MessageSquare,
  },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

/**
 * The nav item for the current page: the longest href that is the path or a
 * parent of it, so /dashboard/settings/feedback highlights only "AI Feedback".
 */
function activeHrefFor(pathname: string | null): string | undefined {
  if (!pathname) return undefined;
  return navItems
    .map((item) => item.href)
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const activeHref = activeHrefFor(usePathname());

  return (
    <nav className="flex-1 px-3 py-6 space-y-1">
      {navItems.map((item) => {
        const isActive = item.href === activeHref;
        const Icon = item.icon;

        return (
          <Link
            key={item.href}
            href={item.href}
            onNavigate={onNavigate}
            aria-current={isActive ? "page" : undefined}
            className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
              isActive
                ? "bg-orange-50 text-orange-700 font-semibold border border-orange-200 dark:bg-orange-500/10 dark:text-orange-400 dark:font-medium dark:border-orange-500/20"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
            }`}
          >
            <Icon className="w-4 h-4 flex-shrink-0" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
