import {
  CRMDatabase,
  CRMSettings,
  Customer,
  FileRecord,
  FollowUp,
  Lead,
  LeadSource,
  LeadStage,
  MilestoneFlag,
  NotificationItem,
  PaymentEntry,
  PendingCall,
  Project,
  Quotation,
  Role,
  SessionRecord,
  SiteVisit,
  TimelineEvent,
  User,
} from '../types/domain';
import { buildISTDate, getISTParts } from '../utils/format';

// Local generated asset paths (zero external URLs)
export const SEED_ASSETS = {
  livingPhoto: '/src/assets/images/site_photo_living_1797938289524.jpg',
  kitchenPhoto: '/src/assets/images/site_photo_kitchen_1797938290864.jpg',
  villaRender: '/src/assets/images/design_render_villa_1797938291690.jpg',
  floorPlan3bhk: '/src/assets/images/house_plan_3bhk_1797938291657.jpg',
};

// Local architectural floor plan SVG data URI for extra variety
function makeFloorPlanSvgDataUrl(label: string, dims: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
    <rect width="800" height="600" fill="#f8fafc"/>
    <rect x="60" y="60" width="680" height="480" fill="#ffffff" stroke="#1e293b" stroke-width="6"/>
    <line x1="340" y1="60" x2="340" y2="360" stroke="#1e293b" stroke-width="4"/>
    <line x1="60" y1="360" x2="740" y2="360" stroke="#1e293b" stroke-width="4"/>
    <line x1="540" y1="60" x2="540" y2="540" stroke="#1e293b" stroke-width="4"/>
    <line x1="280" y1="360" x2="280" y2="540" stroke="#1e293b" stroke-width="4"/>
    <rect x="90" y="90" width="120" height="80" fill="none" stroke="#64748b" stroke-dasharray="6,4" stroke-width="2"/>
    <rect x="370" y="100" width="140" height="100" fill="none" stroke="#64748b" stroke-dasharray="6,4" stroke-width="2"/>
    <rect x="570" y="90" width="140" height="110" fill="none" stroke="#64748b" stroke-dasharray="6,4" stroke-width="2"/>
    <text x="200" y="210" font-family="sans-serif" font-size="18" font-weight="600" fill="#0f172a" text-anchor="middle">LIVING &amp; DINING</text>
    <text x="440" y="240" font-family="sans-serif" font-size="16" font-weight="600" fill="#0f172a" text-anchor="middle">MODULAR KITCHEN</text>
    <text x="640" y="240" font-family="sans-serif" font-size="16" font-weight="600" fill="#0f172a" text-anchor="middle">MASTER BED</text>
    <text x="170" y="455" font-family="sans-serif" font-size="16" font-weight="600" fill="#0f172a" text-anchor="middle">BEDROOM 2</text>
    <text x="410" y="455" font-family="sans-serif" font-size="16" font-weight="600" fill="#0f172a" text-anchor="middle">FOYER / UTILITY</text>
    <text x="640" y="455" font-family="sans-serif" font-size="16" font-weight="600" fill="#0f172a" text-anchor="middle">BEDROOM 3</text>
    <text x="400" y="575" font-family="monospace" font-size="14" fill="#475569" text-anchor="middle">${label} · ${dims} · Metal &amp; More Reference</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const DEFAULT_PROJECT_STAGES = [
  'Won',
  'Booking and advance',
  'Design assigned',
  'Design in progress',
  'Design approved by customer',
  'Production',
  'Delivery and installation',
  'Handover',
  'Warranty',
];

export const DEFAULT_SETTINGS: CRMSettings = {
  pendingCallAlertMinutes: 30,
  untouchedNewLeadMinutes: 15,
  quoteFollowUpDefaultDays: 2,
  advanceGatePercent: 20,
  noAnswerRetryHoursFirst: 2,
  noAnswerRetryHourMorning: 10,
  noAnswerRetryMinMorning: 30,
  noAnswerWorkdayStartHour: 10,
  noAnswerWorkdayEndHour: 19,
  noAnswerMaxBeforeManagerFlag: 3,
  quietHoursStart: '21:00',
  quietHoursEnd: '08:00',
  dailyNotificationCap: 25,
  projectStages: DEFAULT_PROJECT_STAGES,
  theme: 'light',
  firstAdminSetupDone: true,
};

function minsAgo(now: Date, mins: number): string {
  return new Date(now.getTime() - mins * 60000).toISOString();
}

function hoursAgo(now: Date, h: number): string {
  return new Date(now.getTime() - h * 3600000).toISOString();
}

function daysAgo(now: Date, d: number): string {
  return new Date(now.getTime() - d * 86400000).toISOString();
}

function minsFromNow(now: Date, mins: number): string {
  return new Date(now.getTime() + mins * 60000).toISOString();
}

function hoursFromNow(now: Date, h: number): string {
  return new Date(now.getTime() + h * 3600000).toISOString();
}

function daysFromNow(now: Date, d: number, hour = 11): string {
  const p = getISTParts(now);
  return buildISTDate(p.year, p.month, p.day + d, hour, 0).toISOString();
}

export function createSeedDatabase(now: Date = new Date()): CRMDatabase {
  const users: User[] = [
    {
      id: 'u_admin',
      fullName: 'Karthik Rao',
      phone: '+91 98480 11001',
      email: 'karthik.rao@metalandmore.in',
      role: Role.Administrator,
      team: 'Leadership',
      status: 'active',
      avatarColor: '#312e81',
      notificationPermission: 'granted',
      createdAt: daysAgo(now, 180),
    },
    {
      id: 'u_ceo',
      fullName: 'Vikram Reddy',
      phone: '+91 98490 22002',
      email: 'vikram@metalandmore.in',
      role: Role.CEO,
      team: 'Leadership',
      status: 'active',
      avatarColor: '#1e3a8a',
      notificationPermission: 'granted',
      createdAt: daysAgo(now, 180),
    },
    {
      id: 'u_mgr',
      fullName: 'Priya Nair',
      phone: '+91 97010 33003',
      email: 'priya.nair@metalandmore.in',
      role: Role.Manager,
      team: 'Sales',
      status: 'active',
      avatarColor: '#0f766e',
      notificationPermission: 'granted',
      createdAt: daysAgo(now, 160),
    },
    {
      id: 'u_hr',
      fullName: 'Ananya Deshmukh',
      phone: '+91 98660 44004',
      email: 'ananya.hr@metalandmore.in',
      role: Role.HR,
      team: 'People',
      status: 'active',
      avatarColor: '#7c2d12',
      notificationPermission: 'denied',
      createdAt: daysAgo(now, 140),
    },
    {
      id: 'u_s1',
      fullName: 'Rohan Sharma',
      phone: '+91 99490 55005',
      email: 'rohan@metalandmore.in',
      role: Role.Salesperson,
      team: 'West Hyd',
      status: 'active',
      avatarColor: '#4338ca',
      notificationPermission: 'granted',
      createdAt: daysAgo(now, 120),
    },
    {
      id: 'u_s2',
      fullName: 'Sneha Kulkarni',
      phone: '+91 95500 66006',
      email: 'sneha@metalandmore.in',
      role: Role.Salesperson,
      team: 'Central Hyd',
      status: 'active',
      avatarColor: '#0369a1',
      notificationPermission: 'default',
      createdAt: daysAgo(now, 110),
    },
    {
      id: 'u_s3',
      fullName: 'Arjun Verma',
      phone: '+91 94400 77007',
      email: 'arjun@metalandmore.in',
      role: Role.Salesperson,
      team: 'West Hyd',
      status: 'active',
      avatarColor: '#b45309',
      notificationPermission: 'denied',
      createdAt: daysAgo(now, 95),
    },
    {
      id: 'u_d1',
      fullName: 'Meera Iyer',
      phone: '+91 90001 88008',
      email: 'meera@metalandmore.in',
      role: Role.Designer,
      team: 'Design Studio',
      status: 'active',
      avatarColor: '#15803d',
      notificationPermission: 'granted',
      createdAt: daysAgo(now, 100),
    },
    {
      id: 'u_d2',
      fullName: 'Siddharth Menon',
      phone: '+91 91770 99009',
      email: 'siddharth@metalandmore.in',
      role: Role.Designer,
      team: 'Design Studio',
      status: 'active',
      avatarColor: '#475569',
      notificationPermission: 'default',
      createdAt: daysAgo(now, 80),
    },
    {
      id: 'u_acc',
      fullName: 'Lakshmi Prasad',
      phone: '+91 96180 10010',
      email: 'accounts@metalandmore.in',
      role: Role.Accounts,
      team: 'Finance',
      status: 'active',
      avatarColor: '#334155',
      notificationPermission: 'granted',
      createdAt: daysAgo(now, 150),
    },
    {
      id: 'u_pending',
      fullName: 'Devika Chawla',
      phone: '+91 98485 12345',
      email: 'devika@metalandmore.in',
      role: Role.Salesperson,
      team: 'East Hyd',
      status: 'pending',
      avatarColor: '#6366f1',
      notificationPermission: 'default',
      inviteToken: 'mm-invite-devika-2026',
      inviteExpiresAt: hoursFromNow(now, 24),
      inviteUsed: false,
      createdAt: hoursAgo(now, 2),
    },
  ];

  const sessions: SessionRecord[] = [
    {
      id: 'sess_1',
      userId: 'u_mgr',
      device: 'MacBook Air · Desktop',
      browser: 'Chrome 131',
      createdAt: hoursAgo(now, 6),
      lastActiveAt: minsAgo(now, 2),
      active: true,
    },
    {
      id: 'sess_2',
      userId: 'u_s1',
      device: 'iPhone 15 · Mobile',
      browser: 'Safari Mobile',
      createdAt: hoursAgo(now, 12),
      lastActiveAt: minsAgo(now, 8),
      active: true,
    },
    {
      id: 'sess_3',
      userId: 'u_ceo',
      device: 'Dell XPS · Desktop',
      browser: 'Edge',
      createdAt: daysAgo(now, 1),
      lastActiveAt: minsAgo(now, 41),
      active: true,
    },
  ];

  const rawCustomers: Array<[string, string, string, string, string]> = [
    ['Srinivas Goud', '98480 31001', 'Jubilee Hills', '4BHK Villa', 'Full villa turnkey interiors + metal stair screen'],
    ['Kavitha Reddy', '98490 31002', 'Banjara Hills', '3BHK Flat', 'Modular kitchen, wardrobes & fluted TV unit'],
    ['Rajeshwar Rao', '97010 31003', 'Gachibowli', '3BHK Flat', 'Complete 3BHK wood & brass metal interiors'],
    ['Deepika Joshi', '98660 31004', 'Kokapet', '4BHK Villa', 'Luxury villa dining partition & ceiling lighting'],
    ['Mahesh Babu K', '99490 31005', 'Kondapur', '2BHK Flat', 'Kitchen renovation + master bedroom wardrobe'],
    ['Swathi Chowdary', '95500 31006', 'Madhapur', '3BHK Flat', 'Contemporary apartment turnkey fit-out'],
    ['Prakash Naidu', '94400 31007', 'Tellapur', '3BHK Flat', 'Full flat interiors at My Home Tridasa'],
    ['Harika Varma', '90001 31008', 'Manikonda', '3BHK Flat', 'Acrylic kitchen + pooja unit with brass inlay'],
    ['Naveen Kumar', '91770 31009', 'Begumpet', 'Office', '2,400 sft boutique studio & metal shelving'],
    ['Padma Latha', '96180 31010', 'Kompally', '4BHK Villa', 'Complete villa woodwork & foyer design'],
    ['Venkat Chary', '98481 31011', 'Financial District', '3BHK Flat', 'Turnkey interiors at Jayabheri Summit'],
    ['Shruthi Menon', '98491 31012', 'Narsingi', '3BHK Flat', 'Minimalist oak + matte black metal package'],
    ['Ramesh Shetty', '97011 31013', 'Miyapur', '2BHK Flat', 'Budget modular kitchen and 2 wardrobes'],
    ['Bhavana Gupta', '98661 31014', 'Hitech City', '3BHK Flat', 'Full home interiors with crockery metal unit'],
    ['Suresh Agarwal', '99491 31015', 'Jubilee Hills', 'Penthouse', 'Double-height living room paneling & bar'],
    ['Neha Kapoor', '95501 31016', 'Banjara Hills', '3BHK Flat', 'Kitchen upgrade + kids bedroom study'],
    ['Ashok Reddy', '94401 31017', 'Kokapet', '4BHK Villa', 'Whole-house turnkey package at Lansum'],
    ['Divya Pillai', '90002 31018', 'Gachibowli', '3BHK Flat', 'Living room paneling, curtains & wardrobes'],
    ['Gopal Krishna', '91771 31019', 'Kondapur', '3BHK Flat', 'Modular kitchen + false ceiling & painting'],
    ['Sunitha Rao', '96181 31020', 'Tellapur', '3BHK Flat', 'Aparna Zenon 3BHK turnkey package'],
    ['Kiran Kumar', '98482 31021', 'Madhapur', '2BHK Flat', 'Compact rental-ready kitchen & wardrobes'],
    ['Anusha Reddy', '98492 31022', 'Manikonda', '3BHK Flat', 'Fluted glass sliding wardrobe & TV unit'],
    ['Vijay Bhaskar', '97012 31023', 'Begumpet', 'Clinic', 'Dental clinic reception & metal partitions'],
    ['Latha Sri', '98662 31024', 'Kompally', '4BHK Villa', 'Villa kitchen, utility & master suite'],
    ['Harshvardhan N', '99492 31025', 'Financial District', '3BHK Flat', 'My Home Bhooja full home interiors'],
    ['Meghana Rao', '95502 31026', 'Narsingi', '3BHK Flat', 'Vastu-compliant pooja room + kitchen'],
    ['Chaitanya P', '94402 31027', 'Miyapur', '2BHK Flat', 'Starter kitchen & bedroom package'],
    ['Rekha Devi', '90003 31028', 'Hitech City', '3BHK Flat', 'Full apartment interiors with study'],
    ['Tarun Teja', '91772 31029', 'Gachibowli', '3BHK Flat', 'Turnkey package at Prestige High Fields'],
    ['Sowmya Nair', '96182 31030', 'Kondapur', '2BHK Flat', 'Kitchen + foyer shoe rack + lighting'],
    ['Manoj Varma', '98483 31031', 'Kokapet', '4BHK Villa', 'Bespoke metal staircase + living room'],
    ['Archana Reddy', '98493 31032', 'Tellapur', '3BHK Flat', 'Contemporary 3BHK wood & quartz kitchen'],
    ['Phani Kumar', '97013 31033', 'Banjara Hills', 'Office', 'CA office cabins & acoustic panels'],
    ['Vaishnavi S', '98663 31034', 'Jubilee Hills', '3BHK Flat', 'Heritage apartment brass & teak restoration'],
    ['Raghavendra M', '99493 31035', 'Madhapur', '3BHK Flat', 'Full turnkey fit-out, fast-track delivery'],
    ['Geetha Rani', '95503 31036', 'Manikonda', '2BHK Flat', 'Modular kitchen and loft shutters'],
    ['Nikhil Reddy', '94403 31037', 'Narsingi', '4BHK Villa', 'Villa interiors with outdoor pergola'],
    ['Pooja Sharma', '90004 31038', 'Financial District', '3BHK Flat', 'Modern neutral apartment package'],
    ['Satish Babu', '91773 31039', 'Kompally', '3BHK Flat', 'Independent house first floor interiors'],
    ['Keerthi Rao', '96183 31040', 'Hitech City', '2BHK Flat', 'Acrylic kitchen & sliding wardrobes'],
  ];

  const sources: LeadSource[] = [
    'Website popup',
    'Estimator',
    'Ninja Form',
    'Instagram',
    'Referral',
    'Walk-in',
  ];

  const customers: Customer[] = [];
  const leads: Lead[] = [];
  const followUps: FollowUp[] = [];
  const timeline: TimelineEvent[] = [];
  const quotations: Quotation[] = [];
  const files: FileRecord[] = [];
  const siteVisits: SiteVisit[] = [];
  const pendingCalls: PendingCall[] = [];
  const projects: Project[] = [];
  const payments: PaymentEntry[] = [];
  const notifications: NotificationItem[] = [];

  const salesOwnerIds = ['u_s1', 'u_s2', 'u_s3', 'u_mgr'];

  // Stage distribution for 40 leads
  const stagePlan = (idx: number): LeadStage => {
    if (idx < 5) return 'Won'; // 0..4 => 5 projects
    if (idx >= 5 && idx < 11) return 'Negotiation'; // 6 leads
    if (idx >= 11 && idx < 20) return 'Quote or Visit in progress'; // 9 leads
    if (idx >= 20 && idx < 29) return 'Contacted'; // 9 leads
    if (idx >= 29 && idx < 35) return 'New'; // 6 leads in shared New pool
    if (idx >= 35 && idx < 39) return 'Lost'; // 4 lost
    return 'Archived'; // 1 archived
  };

  const budgetPaiseByType = (prop: string, idx: number): number => {
    const base = prop.includes('Villa') || prop.includes('Penthouse')
      ? 280000000
      : prop.includes('Office') || prop.includes('Clinic')
        ? 185000000
        : prop.includes('3BHK')
          ? 125000000
          : 68000000;
    return base + ((idx % 5) * 14500000);
  };

  rawCustomers.forEach(([name, rawPhone, locality, propType, req], idx) => {
    const cid = `c_${idx + 1}`;
    const lid = `l_${idx + 1}`;
    const phone = `+91 ${rawPhone}`;
    const stage = stagePlan(idx);
    const source = sources[idx % sources.length];
    const ownerId = stage === 'New' ? null : salesOwnerIds[idx % salesOwnerIds.length];
    const createdAt = stage === 'New'
      ? minsAgo(now, idx === 29 ? 28 : idx === 30 ? 19 : 6 + idx) // 2 untouched New > 15 min
      : daysAgo(now, Math.max(1, 35 - idx));
    const budget = budgetPaiseByType(propType, idx);

    customers.push({
      id: cid,
      name,
      phones: idx === 1 ? [phone, '+91 90009 88112'] : [phone],
      email: `${name.toLowerCase().replace(/[^a-z]/g, '.').replace(/\.+/g, '.')}@example.in`,
      locality,
      createdAt,
    });

    const milestones: MilestoneFlag[] = [];
    if (idx < 20) milestones.push('House plan received', 'Quote asked');
    if (idx < 12) milestones.push('Plan-based quote sent');
    if (idx < 10) milestones.push('Site visit asked', 'Site visit scheduled', 'Site visit done');
    if (idx < 7) milestones.push('Final quote sent');

    const lastNote =
      idx === 5
        ? 'Liked matte walnut TV unit; asked to revisit hardware quote before signing.'
        : idx === 6
          ? 'Site measurements complete. Preparing final site-based quote Q-0124.'
          : idx === 21
            ? 'Spoke briefly; customer requested callback.'
            : idx === 22
              ? 'Customer asked about brushed brass finishes and warranty terms.'
              : stage === 'New'
                ? 'Incoming enquiry from ' + source + '.'
                : stage === 'Lost'
                  ? 'Selected local carpenter due to budget gap.'
                  : 'Discussed scope, timeline, and material palette preferences.';

    const lead: Lead = {
      id: lid,
      code: `MM-${1001 + idx}`,
      customerId: cid,
      customerName: name,
      phone,
      altPhone: idx === 1 ? '+91 90009 88112' : undefined,
      email: `${name.toLowerCase().replace(/[^a-z]/g, '.').replace(/\.+/g, '.')}@example.in`,
      locality,
      propertyType: propType,
      requirement: req,
      estimatedBudgetPaise: budget,
      stage,
      source,
      ownerId,
      milestones,
      lastNote,
      lastNoteAt: stage === 'New' ? undefined : hoursAgo(now, Math.max(1, (idx % 12) + 1)),
      lostReason: stage === 'Lost' ? (idx === 35 ? 'Price' : idx === 36 ? 'Went elsewhere' : idx === 37 ? 'Postponed' : 'Not serviceable') : undefined,
      lostNote: stage === 'Lost' ? 'Logged after final follow-up call.' : undefined,
      archivedReason: stage === 'Archived' ? 'Duplicate historical inquiry closed' : undefined,
      noAnswerCount: idx === 24 ? 2 : idx === 25 ? 1 : 0,
      version: 1,
      createdAt,
      updatedAt: hoursAgo(now, idx % 10),
      firstCalledAt: stage === 'New' ? undefined : new Date(new Date(createdAt).getTime() + 22 * 60000).toISOString(),
    };
    leads.push(lead);

    // Lead creation event
    timeline.push({
      id: `ev_create_${idx}`,
      leadId: lid,
      actorId: 'system',
      actorName: 'System',
      actorRole: 'System',
      category: 'System',
      type: 'lead_created',
      summary: `Lead created from ${source}`,
      detail: `${propType} in ${locality} — ${req}`,
      source: 'system',
      createdAt,
    });

    if (stage !== 'New') {
      const owner = users.find((u) => u.id === ownerId) || users[2];
      timeline.push({
        id: `ev_assign_${idx}`,
        leadId: lid,
        actorId: 'u_mgr',
        actorName: 'Priya Nair',
        actorRole: Role.Manager,
        category: 'Assignments',
        type: 'lead_assigned',
        summary: `Assigned to ${owner.fullName}`,
        source: 'web',
        createdAt: new Date(new Date(createdAt).getTime() + 8 * 60000).toISOString(),
      });
      timeline.push({
        id: `ev_call_${idx}`,
        leadId: lid,
        actorId: owner.id,
        actorName: owner.fullName,
        actorRole: owner.role,
        category: 'Calls',
        type: 'outcome_saved',
        summary: `Call outcome: Spoke`,
        detail: lastNote,
        source: idx % 2 === 0 ? 'mobile' : 'web',
        createdAt: hoursAgo(now, Math.max(2, idx % 24)),
      });
    }

    // Rule-breaking leads intentionally seeded (NO open follow-up on open leads!)
    // l_23 (idx 22) and l_24 (idx 23) have NO open follow-up -> appear in "Needs next step"
    const isDeliberatelyMissingNextStep = idx === 22 || idx === 23;

    if (
      stage !== 'Won' &&
      stage !== 'Lost' &&
      stage !== 'Archived' &&
      stage !== 'New' &&
      !isDeliberatelyMissingNextStep
    ) {
      let dueAt: string;
      if (idx === 5 || idx === 6 || idx === 11) {
        dueAt = hoursAgo(now, idx === 5 ? 5 : 2); // overdue
      } else if (idx === 7 || idx === 8 || idx === 12 || idx === 13 || idx === 20) {
        dueAt = minsFromNow(now, (idx - 6) * 45); // today
      } else {
        dueAt = daysFromNow(now, (idx % 4) + 1, 10); // upcoming
      }
      followUps.push({
        id: `fu_${idx}`,
        leadId: lid,
        ownerId,
        dueAt,
        reason:
          idx === 5
            ? 'Close final revision on Q-0123 v3'
            : idx === 11
              ? 'Follow up after house plan review'
              : 'Check decision timeline & material shortlist',
        status: 'open',
        createdAt: hoursAgo(now, 14),
      });
    }
  });

  // Deliberate pending call outcomes:
  // 1. CEO (Vikram Reddy) has a pending call from 48 minutes ago -> shows on Manager alerts & CEO dashboard!
  const ceoPendingLead = leads[20];
  pendingCalls.push({
    id: 'pc_ceo_1',
    leadId: ceoPendingLead.id,
    userId: 'u_ceo',
    userRole: Role.CEO,
    startedAt: minsAgo(now, 48),
    device: 'desktop',
    source: 'crm_tap',
    resolved: false,
  });
  timeline.push({
    id: 'ev_pc_ceo',
    leadId: ceoPendingLead.id,
    actorId: 'u_ceo',
    actorName: 'Vikram Reddy',
    actorRole: Role.CEO,
    category: 'Calls',
    type: 'call_clicked',
    summary: 'Call clicked (outcome pending)',
    detail: 'Dialed from CRM web desktop. Awaiting outcome.',
    source: 'web',
    createdAt: minsAgo(now, 48),
  });

  // 2. Salesperson Rohan Sharma has a pending call from 37 minutes ago -> alertable!
  const s1PendingLead = leads[21];
  pendingCalls.push({
    id: 'pc_s1_1',
    leadId: s1PendingLead.id,
    userId: 'u_s1',
    userRole: Role.Salesperson,
    startedAt: minsAgo(now, 37),
    device: 'mobile',
    source: 'crm_tap',
    resolved: false,
  });
  timeline.push({
    id: 'ev_pc_s1',
    leadId: s1PendingLead.id,
    actorId: 'u_s1',
    actorName: 'Rohan Sharma',
    actorRole: Role.Salesperson,
    category: 'Calls',
    type: 'call_clicked',
    summary: 'Call clicked (outcome pending)',
    detail: 'Dialed from mobile tel: link. Awaiting outcome.',
    source: 'mobile',
    createdAt: minsAgo(now, 37),
  });

  // 12 leads with quotations (leads[0..11]); several with 3 versions!
  const quoteSpecs: Array<{
    leadIdx: number;
    num: string;
    versions: Array<{ amt: number; type: 'Plan-based estimate' | 'Site-based quote'; status: Quotation['status']; note?: string }>;
  }> = [
    {
      leadIdx: 0,
      num: 'Q-0101',
      versions: [
        { amt: 295000000, type: 'Plan-based estimate', status: 'Revised' },
        { amt: 318000000, type: 'Site-based quote', status: 'Accepted', note: 'Added brass stair balustrade & foyer console' },
      ],
    },
    {
      leadIdx: 1,
      num: 'Q-0104',
      versions: [
        { amt: 142000000, type: 'Plan-based estimate', status: 'Revised' },
        { amt: 158000000, type: 'Site-based quote', status: 'Accepted', note: 'Upgraded kitchen countertop to quartz' },
      ],
    },
    {
      leadIdx: 2,
      num: 'Q-0108',
      versions: [
        { amt: 118000000, type: 'Plan-based estimate', status: 'Accepted' },
      ],
    },
    {
      leadIdx: 3,
      num: 'Q-0112',
      versions: [
        { amt: 265000000, type: 'Plan-based estimate', status: 'Revised' },
        { amt: 288000000, type: 'Site-based quote', status: 'Revised', note: 'Expanded fluted walnut dining partition' },
        { amt: 274000000, type: 'Site-based quote', status: 'Accepted', note: 'Value-engineered guest bedroom wardrobe laminate' },
      ],
    },
    {
      leadIdx: 4,
      num: 'Q-0116',
      versions: [
        { amt: 74000000, type: 'Site-based quote', status: 'Accepted' },
      ],
    },
    {
      leadIdx: 5,
      num: 'Q-0123',
      versions: [
        { amt: 124500000, type: 'Plan-based estimate', status: 'Revised' },
        { amt: 139000000, type: 'Plan-based estimate', status: 'Revised', note: 'Added pooja room CNC brass panel' },
        { amt: 132000000, type: 'Site-based quote', status: 'Sent', note: 'Site laser measurement reduced loft linear footage' },
      ],
    },
    {
      leadIdx: 6,
      num: 'Q-0124',
      versions: [
        { amt: 115000000, type: 'Plan-based estimate', status: 'Revised' },
        { amt: 128500000, type: 'Site-based quote', status: 'Sent', note: 'Customer added study desk + balcony deck' },
      ],
    },
    {
      leadIdx: 7,
      num: 'Q-0127',
      versions: [
        { amt: 109000000, type: 'Plan-based estimate', status: 'Sent' },
      ],
    },
    {
      leadIdx: 8,
      num: 'Q-0129',
      versions: [
        { amt: 185000000, type: 'Site-based quote', status: 'Sent' },
      ],
    },
    {
      leadIdx: 9,
      num: 'Q-0131',
      versions: [
        { amt: 290000000, type: 'Plan-based estimate', status: 'Revised' },
        { amt: 304000000, type: 'Site-based quote', status: 'Sent', note: 'Added outdoor courtyard metal pergola' },
      ],
    },
    {
      leadIdx: 10,
      num: 'Q-0134',
      versions: [
        { amt: 134000000, type: 'Plan-based estimate', status: 'Draft' },
      ],
    },
    {
      leadIdx: 11,
      num: 'Q-0137',
      versions: [
        { amt: 121000000, type: 'Plan-based estimate', status: 'Sent' },
      ],
    },
  ];

  quoteSpecs.forEach((spec) => {
    const lead = leads[spec.leadIdx];
    spec.versions.forEach((v, vi) => {
      const qid = `q_${spec.num}_v${vi + 1}`;
      const isCurrent = vi === spec.versions.length - 1;
      const uploadedAt = daysAgo(now, 14 - spec.leadIdx * 0.5 - vi * 2);
      const q: Quotation = {
        id: qid,
        leadId: lead.id,
        customerId: lead.customerId,
        quotationNumber: spec.num,
        version: vi + 1,
        amountPaise: v.amt,
        type: v.type,
        status: v.status,
        revisionNote: v.note,
        fileName: `${spec.num}_v${vi + 1}_${lead.customerName.split(' ')[0]}.pdf`,
        uploadedById: lead.ownerId || 'u_mgr',
        uploadedAt,
        isCurrent,
        supersededById: !isCurrent ? `q_${spec.num}_v${vi + 2}` : undefined,
      };
      quotations.push(q);
      if (v.status === 'Accepted') {
        lead.acceptedQuotationId = qid;
      }
      timeline.push({
        id: `ev_q_${qid}`,
        leadId: lead.id,
        actorId: lead.ownerId || 'u_mgr',
        actorName: users.find((u) => u.id === (lead.ownerId || 'u_mgr'))?.fullName || 'Priya Nair',
        actorRole: users.find((u) => u.id === (lead.ownerId || 'u_mgr'))?.role || Role.Manager,
        category: 'Quotes',
        type: vi === 0 ? 'quotation_uploaded' : 'quotation_revised',
        summary: `Quotation ${spec.num} v${vi + 1} (${v.type}) uploaded`,
        detail: v.note || `Status: ${v.status}`,
        source: 'web',
        createdAt: uploadedAt,
      });
    });
  });

  // 6 leads with house plans, site photos, and design renders attached under their quotations
  const mediaLeadIndices = [0, 1, 3, 5, 6, 9];
  mediaLeadIndices.forEach((leadIdx, mi) => {
    const lead = leads[leadIdx];
    const leadQuotes = quotations.filter((q) => q.leadId === lead.id);
    const currentQ = leadQuotes[leadQuotes.length - 1];
    const planFileId = `f_plan_${leadIdx}`;
    files.push({
      id: planFileId,
      leadId: lead.id,
      customerId: lead.customerId,
      quotationId: leadQuotes[0]?.id,
      type: 'House plan / floor plan',
      name: `${lead.code}_Floor_Plan.jpg`,
      mimeType: 'image/jpeg',
      originalSizeBytes: 3840000,
      storedSizeBytes: 412000,
      width: 1600,
      height: 1200,
      hash: `seed_hash_plan_${leadIdx}`,
      storageKind: mi % 2 === 0 ? 'asset' : 'svg_inline',
      assetUrl:
        mi % 2 === 0
          ? SEED_ASSETS.floorPlan3bhk
          : makeFloorPlanSvgDataUrl(lead.propertyType, lead.locality),
      thumbUrl:
        mi % 2 === 0
          ? SEED_ASSETS.floorPlan3bhk
          : makeFloorPlanSvgDataUrl(lead.propertyType, lead.locality),
      uploadedById: lead.ownerId || 'u_mgr',
      uploadedAt: daysAgo(now, 10 - mi),
    });
    // Also link 1–2 site visit photos
    files.push({
      id: `f_site1_${leadIdx}`,
      leadId: lead.id,
      customerId: lead.customerId,
      quotationId: currentQ?.id,
      type: 'Site visit photo',
      name: `${lead.code}_Living_Site.jpg`,
      mimeType: 'image/jpeg',
      originalSizeBytes: 4620000,
      storedSizeBytes: 584000,
      width: 1600,
      height: 1200,
      hash: `seed_hash_site1_${leadIdx}`,
      storageKind: 'asset',
      assetUrl: mi % 2 === 0 ? SEED_ASSETS.livingPhoto : SEED_ASSETS.kitchenPhoto,
      thumbUrl: mi % 2 === 0 ? SEED_ASSETS.livingPhoto : SEED_ASSETS.kitchenPhoto,
      uploadedById: lead.ownerId || 'u_mgr',
      uploadedAt: daysAgo(now, 6 - (mi % 4)),
    });
    if (mi < 4) {
      files.push({
        id: `f_site2_${leadIdx}`,
        leadId: lead.id,
        customerId: lead.customerId,
        quotationId: currentQ?.id,
        type: 'Site visit photo',
        name: `${lead.code}_Kitchen_Progress.jpg`,
        mimeType: 'image/jpeg',
        originalSizeBytes: 5140000,
        storedSizeBytes: 632000,
        width: 1600,
        height: 1200,
        hash: `seed_hash_site2_${leadIdx}`,
        storageKind: 'asset',
        assetUrl: mi % 2 === 0 ? SEED_ASSETS.kitchenPhoto : SEED_ASSETS.livingPhoto,
        thumbUrl: mi % 2 === 0 ? SEED_ASSETS.kitchenPhoto : SEED_ASSETS.livingPhoto,
        uploadedById: lead.ownerId || 'u_mgr',
        uploadedAt: daysAgo(now, 5 - (mi % 3)),
      });
    }
    if (mi < 3) {
      files.push({
        id: `f_render_${leadIdx}`,
        leadId: lead.id,
        customerId: lead.customerId,
        quotationId: currentQ?.id,
        type: 'Design render',
        name: `${lead.code}_Villa_Dining_Render.jpg`,
        mimeType: 'image/jpeg',
        originalSizeBytes: 6280000,
        storedSizeBytes: 790000,
        width: 1600,
        height: 1200,
        hash: `seed_hash_render_${leadIdx}`,
        storageKind: 'asset',
        assetUrl: SEED_ASSETS.villaRender,
        thumbUrl: SEED_ASSETS.villaRender,
        uploadedById: 'u_d1',
        uploadedAt: daysAgo(now, 3),
      });
    }
  });

  // Site visits (including one today for u_s1 to trigger 2h conflict detection demo)
  siteVisits.push(
    {
      id: 'sv_1',
      leadId: leads[5].id,
      assigneeId: 'u_s1',
      assignedById: 'u_mgr',
      scheduledAt: daysFromNow(now, 1, 11),
      status: 'scheduled',
      notes: 'Measure kitchen utility wall and balcony sliding clearance.',
      version: 1,
      createdAt: hoursAgo(now, 20),
      updatedAt: hoursAgo(now, 20),
    },
    {
      id: 'sv_2',
      leadId: leads[6].id,
      assigneeId: 'u_s2',
      assignedById: 'u_mgr',
      scheduledAt: hoursAgo(now, 4),
      status: 'done',
      notes: 'Laser measurements captured. Customer confirmed matte oak + brass.',
      version: 2,
      createdAt: daysAgo(now, 2),
      updatedAt: hoursAgo(now, 3),
    },
    {
      id: 'sv_3',
      leadId: leads[9].id,
      assigneeId: 'u_s3',
      assignedById: 'u_s3',
      scheduledAt: daysFromNow(now, 2, 15),
      status: 'scheduled',
      notes: 'Verify courtyard pergola anchoring points.',
      version: 1,
      createdAt: hoursAgo(now, 8),
      updatedAt: hoursAgo(now, 8),
    }
  );

  // 5 Projects (from Won leads 0..4)
  // 0: 12% (below 20% gate), 1: 19% (just below 20% gate), 2: 25% (Design assigned), 3: 45% (Production), 4: 100% (Handover)
  const projectDefs = [
    { leadIdx: 0, code: 'PRJ-201', stage: 'Booking and advance', paidPct: 0.12, designerId: 'u_d1', mode: 'NEFT / RTGS' as const },
    { leadIdx: 1, code: 'PRJ-202', stage: 'Design assigned', paidPct: 0.19, designerId: 'u_d2', mode: 'UPI' as const },
    { leadIdx: 2, code: 'PRJ-203', stage: 'Design in progress', paidPct: 0.25, designerId: 'u_d1', mode: 'RTGS' as const },
    { leadIdx: 3, code: 'PRJ-204', stage: 'Production', paidPct: 0.45, designerId: 'u_d1', mode: 'NEFT / RTGS' as const },
    { leadIdx: 4, code: 'PRJ-205', stage: 'Handover', paidPct: 1.0, designerId: 'u_d2', mode: 'IMPS' as const },
  ];

  projectDefs.forEach((pd, i) => {
    const lead = leads[pd.leadIdx];
    const accQ = quotations.find((q) => q.id === lead.acceptedQuotationId)!;
    const pid = `p_${i + 1}`;
    projects.push({
      id: pid,
      code: pd.code,
      leadId: lead.id,
      customerId: lead.customerId,
      customerName: lead.customerName,
      title: `${lead.customerName} · ${lead.propertyType}`,
      locality: lead.locality,
      acceptedQuotationId: accQ.id,
      acceptedQuotationLabel: `${accQ.quotationNumber} v${accQ.version}`,
      contractValuePaise: accQ.amountPaise,
      stage: pd.stage,
      salesOwnerId: lead.ownerId || 'u_s1',
      designerId: pd.designerId,
      version: 1,
      createdAt: daysAgo(now, 10 - i),
      updatedAt: daysAgo(now, 2),
    });

    const amountPaise = Math.round(accQ.amountPaise * pd.paidPct);
    payments.push({
      id: `pay_${i + 1}_1`,
      projectId: pid,
      amountPaise,
      date: daysAgo(now, 6 - i),
      mode: pd.mode === 'RTGS' ? 'NEFT / RTGS' : pd.mode,
      reference: `UTR2026${10980 + i * 117}`,
      recordedById: 'u_acc',
      recordedAt: daysAgo(now, 6 - i),
    });

    timeline.push({
      id: `ev_won_${i}`,
      leadId: lead.id,
      projectId: pid,
      actorId: 'u_mgr',
      actorName: 'Priya Nair',
      actorRole: Role.Manager,
      category: 'Payments',
      type: 'payment_recorded',
      summary: `Project ${pd.code} created & initial payment recorded`,
      detail: `Accepted quote ${accQ.quotationNumber} v${accQ.version}`,
      source: 'web',
      createdAt: daysAgo(now, 6 - i),
    });
  });

  // Seed Notifications
  notifications.push(
    {
      id: 'n_1',
      userId: 'u_mgr',
      leadId: leads[20].id,
      type: 'call_outcome_pending',
      priority: 'critical',
      title: 'Call outcome overdue (48m)',
      body: 'Vikram has a pending call outcome on Kiran.',
      dedupeKey: 'pc_ceo_1:mgr',
      read: false,
      createdAt: minsAgo(now, 18),
    },
    {
      id: 'n_2',
      userId: 'u_mgr',
      leadId: leads[29].id,
      type: 'lead_untouched',
      priority: 'high',
      title: 'New lead untouched (28m)',
      body: 'Sowmya in Kondapur has not been claimed yet.',
      dedupeKey: 'untouched_l_30',
      read: false,
      createdAt: minsAgo(now, 13),
    },
    {
      id: 'n_3',
      userId: 'u_ceo',
      leadId: leads[20].id,
      type: 'call_outcome_pending',
      priority: 'critical',
      title: 'Outcome required',
      body: 'Log what Kiran said to unlock your next call.',
      dedupeKey: 'pc_ceo_1:ceo',
      read: false,
      createdAt: minsAgo(now, 45),
    },
    {
      id: 'n_4',
      userId: 'u_s1',
      leadId: leads[5].id,
      type: 'followup_overdue',
      priority: 'high',
      title: 'Follow-up overdue',
      body: 'Swathi is waiting for final Q-0123 v3 confirmation.',
      dedupeKey: 'fu_5:overdue',
      read: false,
      createdAt: hoursAgo(now, 2),
    },
    {
      id: 'n_5',
      userId: 'u_acc',
      projectId: projects[1].id,
      leadId: leads[1].id,
      type: 'manager_alert',
      priority: 'high',
      title: 'Project at 19% advance',
      body: 'Kavitha project is 1% short of the 20% Design gate.',
      dedupeKey: 'gate_p2_19',
      read: false,
      createdAt: hoursAgo(now, 5),
    }
  );

  // One reassignment churn example on lead 6 (Swathi)
  const reassignmentLog = [
    { leadId: leads[5].id, at: hoursAgo(now, 18), fromId: null, toId: 'u_s2' },
    { leadId: leads[5].id, at: hoursAgo(now, 14), fromId: 'u_s2', toId: 'u_s3' },
    { leadId: leads[5].id, at: hoursAgo(now, 10), fromId: 'u_s3', toId: 'u_s1' },
    { leadId: leads[5].id, at: hoursAgo(now, 6), fromId: 'u_s1', toId: 'u_mgr' },
  ];

  return {
    schemaVersion: 1,
    users,
    sessions,
    customers,
    leads,
    followUps,
    pendingCalls,
    siteVisits,
    timeline,
    quotations,
    files,
    projects,
    payments,
    notifications,
    settings: DEFAULT_SETTINGS,
    savedViews: [
      { id: 'sv_all', name: 'All open leads', stageFilter: 'ALL', ownerFilter: 'ALL', sourceFilter: 'ALL' },
      { id: 'sv_neg', name: 'Hot negotiation', stageFilter: 'Negotiation', ownerFilter: 'ALL', sourceFilter: 'ALL' },
      { id: 'sv_new', name: 'Unclaimed New pool', stageFilter: 'New', ownerFilter: 'ALL', sourceFilter: 'ALL' },
    ],
    offlineQueue: [],
    otpAttemptsByPhone: {},
    idempotencyKeys: [],
    reassignmentLog,
  };
}
