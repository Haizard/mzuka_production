import { redirect } from "next/navigation";
import type { getCurrentUser } from "@/lib/auth";

// ── Centralized role configuration ───────────────────────────────────────────
// Single source of truth for all role-related constants.
// Every file that previously hardcoded role lists should import from here.

/** Roles that see the /admin panel (not /staff) */
export const ADMIN_SIDE_ROLES = ["ADMIN", "PRODUCTION_MANAGER", "COORDINATOR", "HUMAN_RESOURCE"] as const;

/** Roles that see the /staff task portal */
export const STAFF_SIDE_ROLES = ["PHOTOGRAPHER", "VIDEO_EDITOR", "EDITOR", "DRIVER", "ASSISTANT"] as const;

/** Roles that can manage the employee roster (create/edit staff accounts) */
export const EMPLOYEE_MANAGER_ROLES = ["FOUNDER", "ADMIN"] as const;

/** Staff role values that require full admin access (can promote to ADMIN UserRole) */
export const ADMIN_ELEVATED_ROLES = ["ADMIN"] as const;

/** Check whether a staffRole is one that only the FOUNDER can assign */
export function isFounderOnlyRole(staffRole: string | null): boolean {
  return staffRole === "ADMIN";
}

export const ADMIN_NAV_ITEMS = [
  { href: "/admin",                     label: "Dashboard",    roles: ["ADMIN", "PRODUCTION_MANAGER", "COORDINATOR", "HUMAN_RESOURCE"] },
  { href: "/admin/approvals",           label: "Approvals",    roles: ["ADMIN", "COORDINATOR"] },
  { href: "/admin/bookings",            label: "Bookings",     roles: ["ADMIN", "PRODUCTION_MANAGER", "PHOTOGRAPHER", "COORDINATOR", "ASSISTANT"] },
  { href: "/admin/packages",            label: "Packages",     roles: ["ADMIN"] },
  { href: "/admin/galleries",           label: "Galleries",    roles: ["ADMIN", "PRODUCTION_MANAGER", "PHOTOGRAPHER", "VIDEO_EDITOR", "EDITOR"] },
  { href: "/admin/video-editor",        label: "AI Video Editor", roles: ["ADMIN", "PRODUCTION_MANAGER", "VIDEO_EDITOR"] },
  { href: "/admin/production",          label: "Production",   roles: ["ADMIN", "PRODUCTION_MANAGER", "PHOTOGRAPHER", "VIDEO_EDITOR", "EDITOR", "COORDINATOR"] },
  { href: "/admin/production/calendar", label: "Calendar",     roles: ["ADMIN", "PRODUCTION_MANAGER", "PHOTOGRAPHER", "COORDINATOR"] },
  { href: "/admin/production/delivery", label: "Delivery",     roles: ["ADMIN", "PRODUCTION_MANAGER", "COORDINATOR", "DRIVER"] },
  { href: "/admin/finance",             label: "Finance",      roles: ["ADMIN", "HUMAN_RESOURCE"] },
  { href: "/admin/finance/invoices",    label: "Invoices",     roles: ["ADMIN", "HUMAN_RESOURCE"] },
  { href: "/admin/finance/expenses",    label: "Expenses",     roles: ["ADMIN", "HUMAN_RESOURCE"] },
  { href: "/admin/finance/contracts",   label: "Contracts",    roles: ["ADMIN"] },
  { href: "/admin/payroll",             label: "Payroll",      roles: ["ADMIN", "HUMAN_RESOURCE"] },
  { href: "/admin/ai",                  label: "AI Assistant", roles: ["ADMIN", "PRODUCTION_MANAGER", "VIDEO_EDITOR"] },
  { href: "/admin/ai-image",            label: "AI Image Studio", roles: ["ADMIN", "PRODUCTION_MANAGER", "PHOTOGRAPHER", "VIDEO_EDITOR", "EDITOR"] },
  { href: "/admin/analytics",           label: "Analytics",    roles: ["ADMIN", "HUMAN_RESOURCE"] },
  { href: "/admin/media-library",       label: "Media Library",roles: ["ADMIN", "PHOTOGRAPHER", "VIDEO_EDITOR", "EDITOR"] },
  { href: "/admin/reports",             label: "Reports",      roles: ["ADMIN", "HUMAN_RESOURCE"] },
  { href: "/admin/academy",             label: "Academy",      roles: ["ADMIN", "PRODUCTION_MANAGER", "PHOTOGRAPHER", "VIDEO_EDITOR", "EDITOR", "COORDINATOR", "DRIVER", "ASSISTANT"] },
  { href: "/admin/employees",           label: "Employees",    roles: ["ADMIN", "HUMAN_RESOURCE"] },
  { href: "/admin/equipment",           label: "Equipment",    roles: ["ADMIN", "PRODUCTION_MANAGER", "COORDINATOR", "DRIVER"] },
  { href: "/admin/equipment/returns",   label: "Returns",      roles: ["ADMIN", "PRODUCTION_MANAGER", "COORDINATOR", "DRIVER"] },
  { href: "/admin/legal",               label: "Legal",        roles: ["ADMIN"] },
  { href: "/admin/security",            label: "Security",     roles: ["ADMIN"] },
  { href: "/admin/messages",            label: "Messages",     roles: ["ADMIN", "PRODUCTION_MANAGER", "COORDINATOR"] },
  { href: "/admin/meetings",            label: "Meetings",     roles: ["ADMIN", "PRODUCTION_MANAGER", "COORDINATOR"] },
  { href: "/admin/leave",               label: "Leave",        roles: ["ADMIN", "HUMAN_RESOURCE"] },
  { href: "/admin/onboarding",           label: "Onboarding",   roles: ["ADMIN", "HUMAN_RESOURCE"] },
  { href: "/admin/commissions",          label: "Commissions",  roles: ["ADMIN", "HUMAN_RESOURCE"] },
  { href: "/admin/client-memory",        label: "Client Memory", roles: ["ADMIN", "HUMAN_RESOURCE"] },
  { href: "/admin/emergency-reports",    label: "Emergency Reports", roles: ["ADMIN", "HUMAN_RESOURCE"] },
  { href: "/admin/ai-film",             label: "AI Film Studio", roles: ["ADMIN", "PRODUCTION_MANAGER", "VIDEO_EDITOR"] },
  { href: "/admin/creative-studio",     label: "Creative Studio", roles: ["ADMIN", "PRODUCTION_MANAGER", "VIDEO_EDITOR"] },
  { href: "/admin/social-publisher",    label: "Social Publisher", roles: ["ADMIN", "PRODUCTION_MANAGER", "VIDEO_EDITOR"] },
  { href: "/admin/settings",            label: "Settings", roles: ["ADMIN"] },
] as const;

type AdminUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export type AdminPath = (typeof ADMIN_NAV_ITEMS)[number]["href"];

export function adminAccessRole(user: Pick<AdminUser, "role" | "staffRole">) {
  if (user.role === "FOUNDER" || user.role === "ADMIN") return "ADMIN";
  return user.staffRole;
}

function pathMatches(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function canAccessAdminPath(
  user: Pick<AdminUser, "role" | "staffRole">,
  pathname: string
) {
  if (user.role === "FOUNDER") return true;

  const accessRole = adminAccessRole(user);
  const item = [...ADMIN_NAV_ITEMS]
    .sort((a, b) => b.href.length - a.href.length)
    .find((navItem) => pathMatches(pathname, navItem.href));

  if (!item) return false;
  if (item.roles === null) return true;
  if (accessRole === "ADMIN") return true;
  if (!accessRole) return false;

  return (item.roles as readonly string[]).includes(accessRole);
}

export async function requireAdminAccess(pathname: AdminPath | string) {
  const { requireAdmin } = await import("@/lib/auth");
  const user = await requireAdmin();

  if (!canAccessAdminPath(user, pathname)) {
    const dest = (user.role === "STAFF" && user.staffRole && (ADMIN_SIDE_ROLES as readonly string[]).includes(user.staffRole))
      ? "/admin"
      : user.role === "STAFF" ? "/staff" : "/admin";
    redirect(dest);
  }

  return user;
}

export async function requireAnyAdminAccess(pathnames: Array<AdminPath | string>) {
  const { requireAdmin } = await import("@/lib/auth");
  const user = await requireAdmin();

  if (!pathnames.some((pathname) => canAccessAdminPath(user, pathname))) {
    const dest = (user.role === "STAFF" && user.staffRole && (ADMIN_SIDE_ROLES as readonly string[]).includes(user.staffRole))
      ? "/admin"
      : user.role === "STAFF" ? "/staff" : "/admin";
    redirect(dest);
  }

  return user;
}

export function canManageEmployees(user: { role: string; staffRole: string | null }) {
  if (EMPLOYEE_MANAGER_ROLES.includes(user.role as any)) return true;
  // HR can view/manage the list but must NOT create ADMIN accounts (enforced server-side)
  if (user.staffRole === "HUMAN_RESOURCE") return true;
  return false;
}

// ── Action-level permissions ─────────────────────────────────────────────────
// These functions control what a user can DO within a shared page,
// not just whether they can SEE the page.

/** Full employee management: create, edit roles, suspend/activate */
export function canEditEmployees(user: { role: string; staffRole: string | null }) {
  return user.role === "FOUNDER" || user.role === "ADMIN";
}

/** HR can only VIEW the employee list — no create, edit roles, or suspend */
export function canViewEmployees(user: { role: string; staffRole: string | null }) {
  return canEditEmployees(user) || user.staffRole === "HUMAN_RESOURCE";
}

/** Full finance management: create/delete invoices, expenses, contracts */
export function canManageFinance(user: { role: string; staffRole: string | null }) {
  return user.role === "FOUNDER" || user.role === "ADMIN";
}

/** HR can view finance data and payroll but NOT create/delete invoices/expenses/contracts */
export function canViewFinance(user: { role: string; staffRole: string | null }) {
  return canManageFinance(user) || user.staffRole === "HUMAN_RESOURCE";
}

/** Create/edit/delete service packages */
export function canManagePackages(user: { role: string; staffRole: string | null }) {
  return user.role === "FOUNDER" || user.role === "ADMIN";
}

/** Create, release, delete galleries — admin and production manager */
export function canManageGalleries(user: { role: string; staffRole: string | null }) {
  if (user.role === "FOUNDER" || user.role === "ADMIN") return true;
  if (user.staffRole === "PRODUCTION_MANAGER") return true;
  return false;
}

/** Upload media to galleries — photographers, video editors, photo editors */
export function canUploadToGalleries(user: { role: string; staffRole: string | null }) {
  if (canManageGalleries(user)) return true;
  return ["PHOTOGRAPHER", "VIDEO_EDITOR", "EDITOR"].includes(user.staffRole ?? "");
}

/** Update booking pipeline status, confirm/cancel — admin, PM, coordinator */
export function canUpdateBookings(user: { role: string; staffRole: string | null }) {
  if (user.role === "FOUNDER" || user.role === "ADMIN") return true;
  return ["PRODUCTION_MANAGER", "COORDINATOR"].includes(user.staffRole ?? "");
}

/** Edit booking quotes/pricing — admin and founder only */
export function canEditBookingPricing(user: { role: string; staffRole: string | null }) {
  return user.role === "FOUNDER" || user.role === "ADMIN";
}

/** View bookings — everyone with bookings nav access */
export function canViewBookings(user: { role: string; staffRole: string | null }) {
  return canUpdateBookings(user) || ["PHOTOGRAPHER", "ASSISTANT"].includes(user.staffRole ?? "");
}

/** Create production projects — admin and production manager */
export function canCreateProduction(user: { role: string; staffRole: string | null }) {
  if (user.role === "FOUNDER" || user.role === "ADMIN") return true;
  return user.staffRole === "PRODUCTION_MANAGER";
}
