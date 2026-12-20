import { Coffee, Croissant, CupSoda, Leaf, Package, Sparkles, UtensilsCrossed } from "lucide-react";

interface CategoryVisual {
  gradient: string;
  iconBg: string;
  iconColor: string;
  badgeText: string;
  Icon: typeof Coffee;
}

export function getCategoryVisual(category: string): CategoryVisual {
  const norm = category.toLowerCase();
  if (norm.includes("grano")) {
    return {
      gradient: "from-amber-100 via-orange-50 to-stone-100",
      iconBg: "bg-amber-900/10",
      iconColor: "text-amber-900",
      badgeText: "text-amber-900",
      Icon: Coffee,
    };
  }
  if (norm.includes("cafeter")) {
    return {
      gradient: "from-stone-200 via-amber-50 to-orange-50",
      iconBg: "bg-stone-900/10",
      iconColor: "text-stone-800",
      badgeText: "text-stone-800",
      Icon: CupSoda,
    };
  }
  if (norm.includes("panad")) {
    return {
      gradient: "from-orange-100 via-amber-50 to-yellow-50",
      iconBg: "bg-orange-800/10",
      iconColor: "text-orange-800",
      badgeText: "text-orange-800",
      Icon: Croissant,
    };
  }
  if (norm.includes("té") || norm.includes("te ") || norm.includes("infus")) {
    return {
      gradient: "from-emerald-100 via-teal-50 to-lime-50",
      iconBg: "bg-emerald-900/10",
      iconColor: "text-emerald-800",
      badgeText: "text-emerald-800",
      Icon: Leaf,
    };
  }
  if (norm.includes("láct") || norm.includes("lact") || norm.includes("vegetal")) {
    return {
      gradient: "from-sky-100 via-cyan-50 to-slate-50",
      iconBg: "bg-sky-900/10",
      iconColor: "text-sky-800",
      badgeText: "text-sky-800",
      Icon: Sparkles,
    };
  }
  if (norm.includes("accesor")) {
    return {
      gradient: "from-rose-100 via-amber-50 to-stone-100",
      iconBg: "bg-rose-900/10",
      iconColor: "text-rose-800",
      badgeText: "text-rose-800",
      Icon: Package,
    };
  }
  return {
    gradient: "from-emerald-50 via-stone-100 to-amber-50",
    iconBg: "bg-emerald-900/10",
    iconColor: "text-emerald-900",
    badgeText: "text-emerald-900",
    Icon: UtensilsCrossed,
  };
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CL";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}
