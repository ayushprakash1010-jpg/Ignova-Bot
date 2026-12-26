import Link from "next/link";
import {
  ArrowRight,
  Factory,
  Cpu,
  Wifi,
  Gauge,
  Award,
  Users,
  Send,
  Network,
  Zap,
} from "lucide-react";
import { IGNOVA_BRAND } from "@ignova/shared-types";
import { ThemeToggle } from "@/components/theme-toggle";

const TOPICS = [
  {
    label: "Manufacturing in India",
    desc: "PLI schemes, factory capex, EV & precision manufacturing corridors, and Make in India momentum.",
    icon: Factory,
    color: "text-orange-700 dark:text-orange-400",
    bg: "bg-orange-50 border-orange-200 dark:bg-orange-500/10 dark:border-orange-500/20",
  },
  {
    label: "Industry 4.0",
    desc: "Smart factories, digital twins, robotics, predictive maintenance, and Lighthouse operations.",
    icon: Cpu,
    color: "text-sky-700 dark:text-sky-400",
    bg: "bg-sky-50 border-sky-200 dark:bg-sky-500/10 dark:border-sky-500/20",
  },
  {
    label: "IoT Implementation",
    desc: "IIoT sensors, PLC/SCADA telemetry, real-time OEE monitoring, and scaling beyond pilot purgatory.",
    icon: Wifi,
    color: "text-cyan-700 dark:text-cyan-400",
    bg: "bg-cyan-50 border-cyan-200 dark:bg-cyan-500/10 dark:border-cyan-500/20",
  },
  {
    label: "Lean Manufacturing",
    desc: "Kaizen, SMED, Value Stream Mapping, TPM, 5S, Poka-Yoke, and eliminating shop-floor waste.",
    icon: Gauge,
    color: "text-emerald-700 dark:text-emerald-400",
    bg: "bg-emerald-50 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/20",
  },
  {
    label: "Six Sigma",
    desc: "DMAIC, COPQ, Gauge R&R, Cp/Cpk capability, SPC, and reducing defects & scrap at scale.",
    icon: Award,
    color: "text-violet-700 dark:text-violet-400",
    bg: "bg-violet-50 border-violet-200 dark:bg-violet-500/10 dark:border-violet-500/20",
  },
  {
    label: "Building Leaders for Tomorrow",
    desc: "Gemba leadership, frontline supervisor coaching, succession planning, and safety & execution culture.",
    icon: Users,
    color: "text-amber-700 dark:text-amber-400",
    bg: "bg-amber-50 border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/20",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 dark:bg-[#061124] dark:text-white font-sans selection:bg-orange-500/20">
      <nav className="flex items-center justify-between px-6 py-4 max-w-7xl mx-auto border-b border-slate-200 dark:border-slate-800/70">
        <div className="flex items-center space-x-3">
          <div className="px-2.5 py-1 rounded-md bg-slate-900 dark:bg-white flex items-baseline shadow-xs">
            <span className="font-black text-lg text-white dark:text-[#0c1b33] tracking-tight">
              ignov
            </span>
            <span className="font-black text-lg text-[#f97316] dark:text-[#ea580c] tracking-tight">
              a
            </span>
          </div>
          <span className="text-xs font-semibold uppercase tracking-widest text-slate-600 dark:text-slate-400 hidden sm:inline">
            {IGNOVA_BRAND.tagline}
          </span>
        </div>
        <div className="flex items-center space-x-4 sm:space-x-5">
          <ThemeToggle variant="compact" />
          <Link
            href="/login"
            className="py-1 whitespace-nowrap text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-gray-300 dark:hover:text-white transition-colors"
          >
            Sign In
          </Link>
          <Link
            href="/dashboard"
            className="px-4 py-2 text-sm font-semibold bg-orange-700 text-white rounded-full hover:bg-orange-800 transition-colors shadow-sm shadow-orange-600/20"
          >
            Dashboard
          </Link>
        </div>
      </nav>

      <main className="relative flex flex-col items-center justify-center px-6 pt-24 pb-20 text-center overflow-hidden">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[900px] h-[500px] bg-orange-500/8 dark:bg-orange-500/10 rounded-full blur-[140px] pointer-events-none" />

        <div className="inline-flex items-center space-x-2 px-3.5 py-1 rounded-full bg-orange-50 border border-orange-200 text-orange-700 dark:bg-orange-500/10 dark:border-orange-500/30 dark:text-orange-300 text-xs font-semibold mb-8">
          <Zap className="w-3.5 h-3.5" />
          <span>{IGNOVA_BRAND.subTagline}</span>
        </div>

        <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight mb-6 max-w-4xl text-slate-900 dark:text-white">
          Industrial Intelligence &amp;{" "}
          <span className="text-orange-700 dark:text-orange-500">
            LinkedIn Playbooks.
          </span>
        </h1>

        <p className="text-lg text-slate-600 dark:text-slate-300 max-w-2xl mb-10">
          Ignova Bot combines live Indian manufacturing, Industry 4.0 &amp; IIoT
          signals with structured Lean, Six Sigma &amp; leadership playbooks —
          scored, visualized, and ready for LinkedIn.
        </p>

        <div className="flex flex-wrap justify-center gap-2 mb-10 max-w-3xl">
          {TOPICS.map((t) => (
            <div
              key={t.label}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium ${t.bg} ${t.color}`}
            >
              <t.icon className="w-3.5 h-3.5" />
              {t.label}
            </div>
          ))}
        </div>

        <Link
          href="/dashboard"
          className="inline-flex items-center justify-center px-8 py-4 text-base font-semibold bg-orange-700 text-white rounded-full hover:bg-orange-800 transition-all shadow-lg shadow-orange-600/20 group z-10"
        >
          Launch Ignova Studio
          <ArrowRight className="w-4 h-4 ml-2 group-hover:translate-x-1 transition-transform" />
        </Link>
      </main>

      <section className="py-20 bg-white dark:bg-[#0c1b33]/50 border-y border-slate-200 dark:border-slate-800/80">
        <div className="max-w-7xl mx-auto px-6 grid md:grid-cols-3 gap-8">
          <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 dark:bg-slate-900/80 dark:border-slate-800">
            <Factory className="w-6 h-6 text-orange-700 dark:text-orange-400 mb-4" />
            <h3 className="text-lg font-bold mb-2">Hybrid News + Playbooks</h3>
            <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
              Full-article scraping for India factory capex &amp; IIoT combined
              with a 72-subtopic playbook rotation across all six pillars.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 dark:bg-slate-900/80 dark:border-slate-800">
            <Network className="w-6 h-6 text-sky-700 dark:text-sky-400 mb-4" />
            <h3 className="text-lg font-bold mb-2">
              Rotating Formats + AI Review
            </h3>
            <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
              Drafts in rotating formats, from Executive Brief to Myth vs
              Reality. Every number is checked against the source, and an AI
              reviewer gives a second opinion.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 dark:bg-slate-900/80 dark:border-slate-800">
            <Send className="w-6 h-6 text-emerald-700 dark:text-emerald-400 mb-4" />
            <h3 className="text-lg font-bold mb-2">
              Covers &amp; Infographics
            </h3>
            <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
              Branded Ignova covers for every post, infographics built from the
              source&apos;s own figures, and scheduled publishing to Personal
              &amp; Company pages.
            </p>
          </div>
        </div>
      </section>

      <section className="py-20 max-w-7xl mx-auto px-6">
        <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-6">
          {TOPICS.map((t) => (
            <div
              key={t.label}
              className={`p-6 rounded-2xl border ${t.bg} transition-transform hover:scale-[1.01]`}
            >
              <t.icon className={`w-6 h-6 mb-4 ${t.color}`} />
              <h3 className={`text-lg font-bold mb-1 ${t.color}`}>{t.label}</h3>
              <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
                {t.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      <footer className="py-8 text-center text-slate-600 dark:text-slate-400 text-sm border-t border-slate-200 dark:border-slate-800">
        <p>
          &copy; {new Date().getFullYear()} {IGNOVA_BRAND.name} (
          {IGNOVA_BRAND.domain}). {IGNOVA_BRAND.tagline}
        </p>
      </footer>
    </div>
  );
}
