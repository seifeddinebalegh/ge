import {
  Briefcase,
  Building2,
  Calendar,
  ClipboardList,
  CreditCard,
  Database,
  FileText,
  Globe,
  HeartPulse,
  Laptop,
  Mail,
  Phone,
  Printer,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import type { PortalShortcutColor, PortalShortcutIcon } from '../types';

export const SHORTCUT_COLORS: Record<
  PortalShortcutColor,
  { badge: string; border: string; hover: string; text: string }
> = {
  blue: {
    badge: 'bg-[#004E9A]/10 text-[#004E9A]',
    border: 'border-[#004E9A]/20',
    hover: 'hover:border-[#004E9A]/50',
    text: 'text-[#004E9A]',
  },
  orange: {
    badge: 'bg-orange-500/10 text-orange-700',
    border: 'border-orange-200',
    hover: 'hover:border-orange-400',
    text: 'text-orange-700',
  },
  gold: {
    badge: 'bg-amber-500/15 text-amber-800',
    border: 'border-amber-200',
    hover: 'hover:border-amber-400',
    text: 'text-amber-800',
  },
  emerald: {
    badge: 'bg-emerald-500/10 text-emerald-700',
    border: 'border-emerald-200',
    hover: 'hover:border-emerald-400',
    text: 'text-emerald-700',
  },
  slate: {
    badge: 'bg-slate-200/80 text-slate-700',
    border: 'border-slate-200',
    hover: 'hover:border-slate-400',
    text: 'text-slate-700',
  },
};

export function ShortcutIcon({
  icon,
  className = 'w-6 h-6',
}: {
  icon: PortalShortcutIcon;
  className?: string;
}) {
  switch (icon) {
    case 'credit-card':
      return <CreditCard className={className} />;
    case 'users':
      return <Users className={className} />;
    case 'file-text':
      return <FileText className={className} />;
    case 'calendar':
      return <Calendar className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'building':
      return <Building2 className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'laptop':
      return <Laptop className={className} />;
    case 'database':
      return <Database className={className} />;
    case 'mail':
      return <Mail className={className} />;
    case 'phone':
      return <Phone className={className} />;
    case 'heart-pulse':
      return <HeartPulse className={className} />;
    case 'clipboard':
      return <ClipboardList className={className} />;
    case 'printer':
      return <Printer className={className} />;
    case 'settings':
      return <Settings className={className} />;
    default:
      return <Globe className={className} />;
  }
}
