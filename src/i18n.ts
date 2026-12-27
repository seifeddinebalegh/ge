import type { Lang } from './types';

export const COPY = {
  fr: {
    brandSubtitle: 'Mon Espace Mutuelle Web',
    portalTitle: 'Portail Services Salariés',
    portalDesc:
      'Consultez vos demandes et remboursements mutuelle ou accédez rapidement aux plateformes internes.',
    dataThrough: 'Données à jour au',
    sampleBadge: 'Jeu de démonstration',
    accessModes: 'Accès direct mutuelle',
    modeBadge: 'Mode badge',
    modeBadgeDesc: 'Passez votre carte professionnelle devant le lecteur RFID.',
    modeKiosk: 'Mode kiosque',
    modeKioskDesc: 'Saisie par matricule 4 chiffres avec fermeture automatique.',
    modeStandard: 'Accès standard',
    modeStandardDesc: 'Consultation personnelle par matricule sans minuterie.',
    adminBtn: 'Admin RH',
    progBtn: 'Programmateur',
    backPortal: 'Retour au portail',
    badgeTitle: 'Connexion par badge',
    badgeHint: 'Scannez votre carte professionnelle ou saisissez le code badge.',
    badgePlaceholder: 'Ex: 0004128956',
    matriculeTitle: 'Identification salarié',
    matriculeHint: 'Saisissez votre matricule à 4 chiffres.',
    matriculePlaceholder: 'Ex: 1001',
    connect: 'Consulter mon dossier',
    connecting: 'Vérification...',
    sampleHint: 'Matricules de test :',
    logout: 'Déconnexion',
    sessionEndsIn: 'Fermeture dans',
    totalDemandes: 'Total demandes',
    validees: 'Validées',
    enCours: 'En cours',
    rejetees: 'Rejetées',
    retournees: 'Retournées',
    montantDemande: 'Montant demandé',
    montantRembourse: 'Total remboursé',
    resteACharge: 'Reste à charge',
    tauxRemboursement: 'Taux de remboursement',
    chartStatus: 'Répartition par statut',
    chartAmounts: 'Comparatif financier (DT)',
    requestsTitle: 'Historique des demandes',
    searchPlaceholder: 'Rechercher par dossier, bénéficiaire, prestation...',
    allStatuses: 'Tous les statuts',
    exportCsv: 'Exporter CSV',
    print: 'Imprimer',
    noRequests: 'Aucune demande ne correspond à vos filtres.',
    colDossier: 'Dossier',
    colDateSoin: 'Date soin',
    colBenef: 'Bénéficiaire',
    colType: 'Prestation',
    colDemande: 'Demandé',
    colRemb: 'Remboursé',
    colStatut: 'Statut',
    colMotif: 'Motif',
  },
  ar: {
    brandSubtitle: 'فضائي للتعاضدية على الويب',
    portalTitle: 'بوابة خدمات الموظفين',
    portalDesc:
      'اطلع على مطالب وتعويضات التعاضدية أو ادخل بسرعة إلى المنصات الداخلية.',
    dataThrough: 'البيانات محيّنة إلى',
    sampleBadge: 'بيانات تجريبية',
    accessModes: 'الدخول المباشر للتعاضدية',
    modeBadge: 'وضع البطاقة',
    modeBadgeDesc: 'مرّر بطاقتك المهنية أمام القارئ.',
    modeKiosk: 'وضع الكشك',
    modeKioskDesc: 'إدخال رقم التسجيل من 4 أرقام مع إغلاق تلقائي.',
    modeStandard: 'دخول عادي',
    modeStandardDesc: 'اطلاع شخصي برقم التسجيل دون مؤقت.',
    adminBtn: 'إدارة الموارد البشرية',
    progBtn: 'المبرمج',
    backPortal: 'العودة إلى البوابة',
    badgeTitle: 'تسجيل الدخول بالبطاقة',
    badgeHint: 'امسح بطاقتك المهنية أو أدخل رمز البطاقة.',
    badgePlaceholder: 'مثال: 0004128956',
    matriculeTitle: 'تعريف الموظف',
    matriculeHint: 'أدخل رقم التسجيل المتكون من 4 أرقام.',
    matriculePlaceholder: 'مثال: 1001',
    connect: 'عرض ملفي',
    connecting: 'جاري التحقق...',
    sampleHint: 'أرقام تسجيل تجريبية:',
    logout: 'خروج',
    sessionEndsIn: 'يُغلق خلال',
    totalDemandes: 'مجموع المطالب',
    validees: 'مقبولة',
    enCours: 'قيد المعالجة',
    rejetees: 'مرفوضة',
    retournees: 'مُرجعة',
    montantDemande: 'المبلغ المطلوب',
    montantRembourse: 'المبلغ المسترجع',
    resteACharge: 'الباقي على العاتق',
    tauxRemboursement: 'نسبة الاسترجاع',
    chartStatus: 'التوزيع حسب الحالة',
    chartAmounts: 'المقارنة المالية (د.ت)',
    requestsTitle: 'سجل المطالب',
    searchPlaceholder: 'بحث بالملف أو المستفيد أو الخدمة...',
    allStatuses: 'كل الحالات',
    exportCsv: 'تصدير CSV',
    print: 'طباعة',
    noRequests: 'لا توجد مطالب مطابقة للبحث.',
    colDossier: 'الملف',
    colDateSoin: 'تاريخ العلاج',
    colBenef: 'المستفيد',
    colType: 'الخدمة',
    colDemande: 'المطلوب',
    colRemb: 'المسترجع',
    colStatut: 'الحالة',
    colMotif: 'الملاحظة',
  },
} as const;

export function formatMoney(value: number): string {
  return `${value.toLocaleString('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} DT`;
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function getEtatLabel(etat: string, lang: Lang): string {
  if (lang === 'fr') return etat;
  switch (etat) {
    case 'Validée':
      return 'مقبولة';
    case 'Rejetée':
      return 'مرفوضة';
    case 'Retournée':
      return 'مُرجعة';
    default:
      return 'قيد المعالجة';
  }
}
