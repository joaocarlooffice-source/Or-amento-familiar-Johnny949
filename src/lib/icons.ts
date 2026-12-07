import {
  Wallet, PlusCircle, Home, Droplets, Zap, Phone, Wifi, Car, Fuel,
  ShieldCheck, FileText, GraduationCap, MoreHorizontal, CreditCard,
  Landmark, Plane, Receipt, AlertTriangle, Sparkles, Tag, type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  Wallet, PlusCircle, Home, Droplets, Zap, Phone, Wifi, Car, Fuel,
  ShieldCheck, FileText, GraduationCap, MoreHorizontal, CreditCard,
  Landmark, Plane, Receipt, AlertTriangle, Sparkles, Tag,
};

export function categoryIcon(name: string): LucideIcon {
  return ICONS[name] ?? Tag;
}

export const ICON_OPTIONS = Object.keys(ICONS);
