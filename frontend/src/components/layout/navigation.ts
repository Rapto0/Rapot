import { Activity, AlarmClock, BarChart3, Brain, CalendarDays, Compass, History, Home, Search, Settings } from "lucide-react"

export type NavGroup = "market" | "operations" | "system"

export const NAV_GROUP_LABELS: Record<NavGroup, string> = {
  market: "Piyasa ve Analiz",
  operations: "Otomasyon ve Kayıtlar",
  system: "Sistem",
}

export const navigation = [
  { name: "Ana Sayfa", shortName: "Ana", href: "/", icon: Home, group: "market" as NavGroup },
  { name: "Grafik", shortName: "Grafik", href: "/chart", icon: BarChart3, group: "market" as NavGroup },
  { name: "Alarmlar", shortName: "Alarmlar", href: "/alarms", icon: AlarmClock, group: "operations" as NavGroup },
  { name: "Takipçi", shortName: "Takipçi", href: "/scanner", icon: Search, group: "market" as NavGroup },
  { name: "Araştırma Merkezi", shortName: "Araştırma", href: "/research", icon: Compass, group: "operations" as NavGroup },
  { name: "İşlemler", shortName: "İşlemler", href: "/trades", icon: History, group: "operations" as NavGroup },
  { name: "Sistem Sağlığı", shortName: "Sağlık", href: "/health", icon: Activity, group: "system" as NavGroup },
  { name: "AI Analizi", shortName: "AI", href: "/ai", icon: Brain, group: "market" as NavGroup },
  { name: "Takvim", shortName: "Takvim", href: "/calendar", icon: CalendarDays, group: "operations" as NavGroup },
  { name: "Ayarlar", shortName: "Ayarlar", href: "/settings", icon: Settings, group: "system" as NavGroup },
]

export function isActiveRoute(pathname: string, href: string) {
  return pathname === href || (href !== "/" && pathname.startsWith(`${href}/`))
}

export function pageName(pathname: string) {
  if (pathname === "/alarms/legacy") return "Eski Sunucu Alarmları"
  if (pathname === "/alarms/local") return "Yerel Tarayıcı Alarmları"
  return navigation.find((item) => isActiveRoute(pathname, item.href))?.name
    ?? (pathname === "/login" ? "Giriş yap" : "Rapot")
}
