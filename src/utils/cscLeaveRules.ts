import {
  CivilStatus,
  Department,
  Gender,
  PersonnelCategory,
} from '../types/dtr';

export interface CscLeaveDefinition {
  id: string;
  label: string;
  shortCode: string;
  remarkValue: string;
  /** Personnel allowed under CSC / DepEd rules */
  personnel: 'both' | 'teaching' | 'non_teaching';
  /** Gender restriction */
  gender: 'all' | 'female' | 'male';
  /** Marital / solo parent restriction */
  civilStatus: 'all' | 'married' | 'solo_parent';
  /** True = with pay / charged to credits (0 DTR salary deduction); False = unpaid / deductible absence */
  withPay: boolean;
  /** Concise legal / day-limit reference */
  ruleHint: string;
  /** Uppercase matching terms for imported PDF remarks */
  keywords: string[];
}

export const CSC_ANNUAL_ENTITLEMENTS = {
  wellness: 5,          // CSC MC 01 s. 2026 / DepEd DO 002 s. 2026 (All personnel, max 3 consecutive)
  spl: 3,               // CSC Rule XVI Sec. 21 (Non-Teaching only, non-cumulative)
  soloParent: 7,        // RA 8972 / RA 11861 (Solo Parent ID holders only, non-cumulative)
  forcedLeaveMinVl: 10, // CSC Rule XVI Sec. 25 (Mandatory 5-day FL if ≥10 VL credits)
} as const;

export const CSC_LEAVE_TYPES: CscLeaveDefinition[] = [
  {
    id: 'sl_paid',
    label: 'Sick Leave With Pay',
    shortCode: 'SL-WP',
    remarkValue: 'Sick Leave With Pay',
    personnel: 'both',
    gender: 'all',
    civilStatus: 'all',
    withPay: true,
    ruleHint: 'Paid — charged to SL credits (Non-Teaching) or VSC (Teaching)',
    keywords: [
      'SICK LEAVE WITH PAY',
      'SICK LEAVE (WITH PAY)',
      'SICK LEAVE W/ PAY',
      'SICK LEAVE - WITH PAY',
      'SL-WP',
      'SLWP',
      'SL-VSC',
      'SL VSC',
    ],
  },
  {
    id: 'sl_unpaid',
    label: 'Sick Leave Without Pay',
    shortCode: 'SL-WOP',
    remarkValue: 'Sick Leave Without Pay',
    personnel: 'both',
    gender: 'all',
    civilStatus: 'all',
    withPay: false,
    ruleHint: 'Unpaid / charged as absence when no leave/service credits remain',
    keywords: [
      'SICK LEAVE WITHOUT PAY',
      'SICK LEAVE (WITHOUT PAY)',
      'SICK LEAVE W/O PAY',
      'SICK LEAVE - WITHOUT PAY',
      'SL-WOP',
      'SLWOP',
      'SICK LEAVE',
    ],
  },
  {
    id: 'vl_paid',
    label: 'Vacation Leave With Pay',
    shortCode: 'VL-WP',
    remarkValue: 'Vacation Leave With Pay',
    personnel: 'non_teaching',
    gender: 'all',
    civilStatus: 'all',
    withPay: true,
    ruleHint: '15 days/yr (1.25/mo) — Non-Teaching only; teachers use PVP/VSC',
    keywords: [
      'VACATION LEAVE WITH PAY',
      'VACATION LEAVE (WITH PAY)',
      'VACATION LEAVE W/ PAY',
      'VL-WP',
      'VLWP',
    ],
  },
  {
    id: 'vl_unpaid',
    label: 'Vacation Leave Without Pay',
    shortCode: 'VL-WOP',
    remarkValue: 'Vacation Leave Without Pay',
    personnel: 'non_teaching',
    gender: 'all',
    civilStatus: 'all',
    withPay: false,
    ruleHint: 'Unpaid / deducted when no VL credits remain — Non-Teaching only',
    keywords: [
      'VACATION LEAVE WITHOUT PAY',
      'VACATION LEAVE (WITHOUT PAY)',
      'VACATION LEAVE W/O PAY',
      'VL-WOP',
      'VLWOP',
      'VACATION LEAVE',
    ],
  },
  {
    id: 'spl',
    label: 'Special Privilege Leave',
    shortCode: 'SPL',
    remarkValue: 'Special Privilege Leave',
    personnel: 'non_teaching',
    gender: 'all',
    civilStatus: 'all',
    withPay: true,
    ruleHint: '3 days/yr non-cumulative, non-monetizable, separate from VL/SL — Non-Teaching only (CSC Rule XVI Sec. 21)',
    keywords: ['SPECIAL PRIVILEGE LEAVE', 'SPL'],
  },
  {
    id: 'fl',
    label: 'Forced Leave',
    shortCode: 'FL',
    remarkValue: 'Forced Leave',
    personnel: 'non_teaching',
    gender: 'all',
    civilStatus: 'all',
    withPay: true,
    ruleHint: '5 days/yr mandatory if ≥10 VL credits; deducted from VL credits — Non-Teaching only (CSC Rule XVI Sec. 25)',
    keywords: ['FORCED LEAVE', 'MANDATORY LEAVE'],
  },
  {
    id: 'maternity',
    label: 'Maternity Leave',
    shortCode: 'ML',
    remarkValue: 'Maternity Leave',
    personnel: 'both',
    gender: 'female',
    civilStatus: 'all',
    withPay: true,
    ruleHint: 'Female only — 105 days RA 11210 (+15d solo parent; 60d miscarriage)',
    keywords: ['MATERNITY LEAVE', 'MATERNITY'],
  },
  {
    id: 'paternity',
    label: 'Paternity Leave',
    shortCode: 'PL',
    remarkValue: 'Paternity Leave',
    personnel: 'both',
    gender: 'male',
    civilStatus: 'married',
    withPay: true,
    ruleHint: 'Married male only — 7 days RA 8187',
    keywords: ['PATERNITY LEAVE', 'PATERNITY'],
  },
  {
    id: 'mcl',
    label: 'Magna Carta Leave for Women',
    shortCode: 'MCL',
    remarkValue: 'Magna Carta Leave for Women',
    personnel: 'both',
    gender: 'female',
    civilStatus: 'all',
    withPay: true,
    ruleHint: 'Female only — up to 2 months RA 9710 (gynecological surgery)',
    keywords: [
      'MAGNA CARTA LEAVE FOR WOMEN',
      'MAGNA CARTA',
      'SPECIAL LEAVE FOR WOMEN',
      'SPECIAL LEAVE BENEFITS FOR WOMEN',
      'SLBW',
      'GYNECOLOGICAL',
    ],
  },
  {
    id: 'wellness',
    label: 'Wellness Leave',
    shortCode: 'WL',
    remarkValue: 'Wellness Leave',
    personnel: 'both',
    gender: 'all',
    civilStatus: 'all',
    withPay: true,
    ruleHint: '5 days/yr non-cumulative, non-monetizable, max 3 consecutive days — All personnel (CSC MC 01 s. 2026 / DO 002 s. 2026)',
    keywords: ['WELLNESS LEAVE', 'WELLNESS'],
  },
  {
    id: 'calamity',
    label: 'Calamity Leave',
    shortCode: 'CL',
    remarkValue: 'Calamity Leave',
    personnel: 'both',
    gender: 'all',
    civilStatus: 'all',
    withPay: true,
    ruleHint: 'Up to 5 days/yr special emergency (CSC MC 02 s. 2012)',
    keywords: ['CALAMITY LEAVE', 'SPECIAL EMERGENCY LEAVE', 'EMERGENCY LEAVE', 'SCL'],
  },
  {
    id: 'adoption',
    label: 'Adoption Leave',
    shortCode: 'AL',
    remarkValue: 'Adoption Leave',
    personnel: 'both',
    gender: 'all',
    civilStatus: 'all',
    withPay: true,
    ruleHint: '60 days with pay (RA 8552 / RA 11642)',
    keywords: ['ADOPTION LEAVE', 'ADOPTION'],
  },
  {
    id: 'study_teaching',
    label: 'Study Leave(Teaching)',
    shortCode: 'STL-T',
    remarkValue: 'Study Leave(Teaching)',
    personnel: 'teaching',
    gender: 'all',
    civilStatus: 'all',
    withPay: true,
    ruleHint: 'Teaching only — RA 4670 Magna Carta for Public School Teachers',
    keywords: ['STUDY LEAVE(TEACHING)', 'STUDY LEAVE (TEACHING)', 'STL-T', 'STLT'],
  },
  {
    id: 'study_non_teaching',
    label: 'Study Leave(Non-Teaching)',
    shortCode: 'STL-NT',
    remarkValue: 'Study Leave(Non-Teaching)',
    personnel: 'non_teaching',
    gender: 'all',
    civilStatus: 'all',
    withPay: true,
    ruleHint: 'Non-Teaching only — up to 6 mos review/thesis (CSC MC 14 s. 1999)',
    keywords: ['STUDY LEAVE(NON-TEACHING)', 'STUDY LEAVE (NON-TEACHING)', 'STL-NT', 'STLNT'],
  },
  {
    id: 'vawc',
    label: 'Violence Against Women Leave',
    shortCode: 'VAWC',
    remarkValue: 'Violence Against Women Leave',
    personnel: 'both',
    gender: 'female',
    civilStatus: 'all',
    withPay: true,
    ruleHint: 'Female only — up to 10 days with pay (RA 9262)',
    keywords: ['VIOLENCE AGAINST WOMEN LEAVE', 'VAWC LEAVE', 'VAWC'],
  },
  {
    id: 'rehab',
    label: 'Rehabilitation Leave',
    shortCode: 'RL',
    remarkValue: 'Rehabilitation Leave',
    personnel: 'both',
    gender: 'all',
    civilStatus: 'all',
    withPay: true,
    ruleHint: 'Up to 6 mos for job-related injury (CSC/DBM JC 01 s. 2006)',
    keywords: ['REHABILITATION LEAVE', 'REHAB LEAVE'],
  },
  {
    id: 'solo_parent',
    label: 'Solo Parent Leave',
    shortCode: 'SOLO',
    remarkValue: 'Solo Parent Leave',
    personnel: 'both',
    gender: 'all',
    civilStatus: 'solo_parent',
    withPay: true,
    ruleHint: 'Solo Parent ID required — 7 working days/yr non-cumulative, non-monetizable (RA 8972 / RA 11861)',
    keywords: ['SOLO PARENT LEAVE', 'PARENTAL LEAVE', 'SOLO PARENT', 'SPPL'],
  },
  {
    id: 'lwop',
    label: 'Leave Without Pay',
    shortCode: 'LWOP',
    remarkValue: 'Leave Without Pay',
    personnel: 'both',
    gender: 'all',
    civilStatus: 'all',
    withPay: false,
    ruleHint: 'Unpaid absence — deducted on Form 7 / MPWRS',
    keywords: ['LEAVE WITHOUT PAY', 'WITHOUT PAY', 'LWOP'],
  },
];

export function resolvePersonnelCategory(employee: {
  department: Department;
  positionTitle: string;
  personnelCategory?: PersonnelCategory;
}): PersonnelCategory {
  if (
    employee.personnelCategory === 'teaching' ||
    employee.personnelCategory === 'non_teaching'
  ) {
    return employee.personnelCategory;
  }
  if (employee.department === 'NTP') return 'non_teaching';
  const pos = (employee.positionTitle || '').toUpperCase();
  if (
    /\b(PRINCIPAL|ADMIN|ADAS|ADOF|CLERK|REGISTRAR|BOOKKEEPER|ACCOUNTANT|CASHIER|UTILITY|SECURITY|DRIVER|WATCHMAN|NURSE|LIBRARIAN)\b/.test(
      pos
    )
  ) {
    return 'non_teaching';
  }
  return 'teaching';
}

export function getEligibleLeavesForEmployee(employee: {
  department: Department;
  positionTitle: string;
  personnelCategory?: PersonnelCategory;
  gender?: Gender;
  civilStatus?: CivilStatus;
  isSoloParent?: boolean;
}): {
  leave: CscLeaveDefinition;
  eligibilityTag?: string;
}[] {
  const category = resolvePersonnelCategory(employee);
  const gender = employee.gender || 'unspecified';
  const civilStatus = employee.civilStatus || 'unspecified';
  const isSoloParent = employee.isSoloParent;

  const result: { leave: CscLeaveDefinition; eligibilityTag?: string }[] = [];

  for (const leave of CSC_LEAVE_TYPES) {
    // 1. Teaching vs Non-Teaching is strictly enforced (Teachers do not earn VL/FL/SPL; STL-T vs STL-NT)
    if (leave.personnel === 'non_teaching' && category !== 'non_teaching') {
      continue;
    }
    if (leave.personnel === 'teaching' && category !== 'teaching') {
      continue;
    }

    // 2. Gender check (if explicitly set on employee profile, filter out ineligible ones)
    if (leave.gender === 'female' && gender === 'male') continue;
    if (leave.gender === 'male' && gender === 'female') continue;

    // 3. Civil status check (if explicitly set, filter out ineligible ones)
    if (
      leave.civilStatus === 'married' &&
      civilStatus !== 'unspecified' &&
      civilStatus !== 'married'
    ) {
      continue;
    }
    if (leave.civilStatus === 'solo_parent' && isSoloParent === false) {
      continue;
    }

    // Add helpful restriction hint only when the profile attribute is still unset
    const tags: string[] = [];
    if (leave.gender === 'female' && gender === 'unspecified') tags.push('Female');
    if (leave.gender === 'male' && gender === 'unspecified') tags.push('Male');
    if (leave.civilStatus === 'married' && civilStatus === 'unspecified') {
      tags.push('Married');
    }
    if (leave.civilStatus === 'solo_parent' && isSoloParent === undefined) {
      tags.push('Solo Parent');
    }

    result.push({
      leave,
      eligibilityTag: tags.length > 0 ? tags.join(' · ') : undefined,
    });
  }

  return result;
}

export function formatLeaveEligibilitySummary(employee: {
  department: Department;
  positionTitle: string;
  personnelCategory?: PersonnelCategory;
  gender?: Gender;
  civilStatus?: CivilStatus;
  isSoloParent?: boolean;
}): string {
  const parts: string[] = [
    resolvePersonnelCategory(employee) === 'non_teaching'
      ? 'Non-Teaching'
      : 'Teaching',
  ];
  if (employee.gender && employee.gender !== 'unspecified') {
    parts.push(employee.gender === 'female' ? 'Female' : 'Male');
  }
  if (employee.civilStatus && employee.civilStatus !== 'unspecified') {
    parts.push(
      employee.civilStatus.charAt(0).toUpperCase() + employee.civilStatus.slice(1)
    );
  }
  if (employee.isSoloParent) {
    parts.push('Solo Parent');
  }
  return parts.join(' · ');
}

export function matchCscLeaveByRemark(remark: string): CscLeaveDefinition | null {
  const upper = (remark || '').trim().toUpperCase();
  if (!upper) return null;

  for (const leave of CSC_LEAVE_TYPES) {
    for (const kw of leave.keywords) {
      if (upper.includes(kw)) return leave;
    }
    // Check standalone short code match (e.g. "WL", "SL", "VL", "ML", "PL")
    const codeRegex = new RegExp(`\\b${leave.shortCode.replace('-', '[-\\s]?')}\\b`);
    if (codeRegex.test(upper)) return leave;
  }
  return null;
}

/**
 * Validate Wellness Leave days inside a month against CSC MC 01 s. 2026 / DO 002 s. 2026:
 * - Max 5 days per calendar year
 * - Max 3 consecutive days at a time
 */
export function getWellnessLeaveWarnings(
  wellnessDaysSorted: number[]
): Map<number, string> {
  const warnings = new Map<number, string>();
  if (wellnessDaysSorted.length === 0) return warnings;

  // Check total > 5 days in month (minimum lower bound on yearly cap)
  if (wellnessDaysSorted.length > 5) {
    wellnessDaysSorted.forEach((d, idx) => {
      if (idx >= 5) {
        warnings.set(d, 'Exceeds 5 days/yr Wellness Leave cap (DO 002 s. 2026)');
      }
    });
  }

  // Check consecutive run > 3 days (counting calendar weekdays Mon-Fri or consecutive dates)
  let run: number[] = [wellnessDaysSorted[0]];
  const flushRun = () => {
    if (run.length > 3) {
      run.slice(3).forEach((d) => {
        warnings.set(
          d,
          warnings.get(d) || 'Exceeds 3 consecutive days max (DO 002 s. 2026)'
        );
      });
    }
  };
  for (let i = 1; i < wellnessDaysSorted.length; i++) {
    if (wellnessDaysSorted[i] === wellnessDaysSorted[i - 1] + 1) {
      run.push(wellnessDaysSorted[i]);
    } else {
      flushRun();
      run = [wellnessDaysSorted[i]];
    }
  }
  flushRun();

  return warnings;
}
