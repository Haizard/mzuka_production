"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";

export default function AdminSidebarClient({
  sidebar,
  children,
}: {
  sidebar: React.ReactNode;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className={`system-shell min-h-dvh bg-[var(--background)] text-[var(--foreground)] ${collapsed ? "sidebar-collapsed" : ""}`}>
      {/* Desktop sidebar wrapper */}
      <div className={`hidden lg:fixed lg:inset-y-0 lg:flex ${collapsed ? "lg:w-0" : "lg:w-60"} lg:flex-col transition-all duration-200 overflow-hidden`}>
        <div className="relative h-full">
          {/* Toggle button inside sidebar */}
          <button
            onClick={() => setCollapsed(true)}
            className="absolute top-2 right-2 z-10 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
          {sidebar}
        </div>
      </div>

      {/* Floating reopen button when collapsed */}
      {collapsed && (
        <button
          onClick={() => setCollapsed(false)}
          className="fixed top-4 left-4 z-50 hidden lg:flex p-2 rounded-lg bg-[var(--surface)] border border-white/10 hover:bg-white/10 transition"
          aria-label="Open sidebar"
        >
          <Menu className="h-4 w-4" />
        </button>
      )}

      {/* Main content area */}
      <div className={`lg:transition-all ${collapsed ? "lg:pl-0" : "lg:pl-60"}`}>
        {children}
      </div>
    </div>
  );
}