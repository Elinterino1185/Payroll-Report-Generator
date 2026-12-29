export type DtrAppSection =
  | 'dashboard'
  | 'import-dtr'
  | 'worksheets'
  | 'dataset'
  | 'jhs-form7'
  | 'shs-form7'
  | 'jhs-mpwrs'
  | 'shs-mpwrs'
  | 'jhs-transmittal'
  | 'shs-transmittal'
  | 'history'
  | 'settings'
  | 'manual';

export type Department = 'JHS' | 'SHS' | 'NTP';

export type PayrollGroup = 'JHS' | 'SHS';

export type ScheduleType = 'fixed' | 'flextime';

export type PersonnelCategory = 'teaching' | 'non_teaching';

export type Gender = 'male' | 'female' | 'unspecified';

export type CivilStatus = 'single' | 'married' | 'widowed' | 'separated' | 'unspecified';

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri';

export interface DailySchedule {
  amIn: string;  // "HH:MM" 24h
  amOut: string; // "HH:MM" 24h
  pmIn: string;  // "HH:MM" 24h
  pmOut: string; // "HH:MM" 24h
}

export type WeeklySchedule = Record<WeekdayKey, DailySchedule>;

export interface SchoolEmployee {
  id: string;
  sheetTabName: string; // Surname-based worksheet tab e.g. "ABELLON"
  name: string;         // "LAST, FIRST M."
  empNo: string;
  positionTitle: string;
  department: Department;
  payrollGroup?: PayrollGroup; // Which Form 7 / MPWRS sheet ("JHS" or "SHS")
  personnelCategory?: PersonnelCategory; // Teaching (PVP/VSC) vs Non-Teaching (VL/SL/SPL/FL)
  gender?: Gender;             // Filters Maternity / Women's / VAWC / Paternity leaves
  civilStatus?: CivilStatus;   // Filters Paternity Leave (married males)
  isSoloParent?: boolean;      // Enables Solo Parent Leave (RA 8972 / RA 11861)
  status: string;       // e.g. "P"
  basicMonthlySalary: number;
  peraAca: number;
  dob: string;
  email: string;
  scheduleType?: ScheduleType; // 'fixed' (default) or 'flextime' (7-9 AM in / 4-6 PM out)
  flexStart?: string;          // Earliest flex arrival, e.g. "07:00"
  flexEnd?: string;            // Latest flex arrival, e.g. "09:00"
  flexOutStart?: string;       // Earliest flex departure, e.g. "16:00"
  flexOutEnd?: string;         // Latest flex departure, e.g. "18:00"
  photoDataUrl?: string;       // Optional compact JPEG/PNG/WebP employee portrait
  // Leave / Service Credits (Beginning / Available balance in days)
  vscCredits?: number;         // Teachers: Vacation Service Credits (deducted by Sick Leave With Pay)
  vlCredits?: number;          // Non-Teaching: Vacation Leave credits (deducted by VL-WP & Forced Leave)
  slCredits?: number;          // Non-Teaching: Sick Leave credits (deducted by Sick Leave With Pay)
  wellnessCredits?: number;    // All personnel: Wellness Leave (default 5 days/yr; CSC MC 01 s. 2026 / DO 002 s. 2026)
  splCredits?: number;         // Non-Teaching only: Special Privilege Leave (default 3 days/yr; CSC Rule XVI Sec. 21)
  soloParentCredits?: number;  // Entitled Solo Parents only: Solo Parent Leave (default 7 days/yr; RA 8972 / RA 11861)
  schedule: WeeklySchedule;
}

export interface DailyAttendanceEntry {
  day: number; // 1..31
  amIn: string;  // "HH:MM" or ""
  amOut: string; // "HH:MM" or ""
  pmIn: string;  // "HH:MM" or ""
  pmOut: string; // "HH:MM" or ""
  rawRemark: string;
  excuseType?: 'none' | 'ob' | 'leave' | 'holiday' | 'cto' | 'custom';
}

export type PersonnelStatusAction =
  | 'none'
  | 'transferred'
  | 'deployed_out'
  | 'deployed_in'
  | 'promoted'
  | 'reassigned'
  | 'resigned'
  | 'retired'
  | 'deceased'
  | 'custom';

export interface PersonnelStatusNote {
  type: PersonnelStatusAction;
  detail?: string; // Destination school/office, new position, etc.
  effectiveDate?: string; // Optional YYYY-MM-DD or display text
  text: string; // Final text shown inside the merged cell
  mergeSpan: 'div_ded' | 'cause_div_ded'; // Merge Division Action + Deductions, or Cause + Division Action + Deductions
  remarksOverride?: string; // Optional override for REMARKS column (defaults to normal remark / "With Full Pay")
}

export interface EmployeeMonthlySheet {
  employeeId: string;
  month: number; // 1..12
  year: number;
  entries: Record<number, DailyAttendanceEntry>; // keyed by day 1..31
  reasonOverride: string; // "NONE" by default -> "With Full Pay" on Form 7
  divisionAction: string;
  schoolAssignment?: string;
  statusNote?: PersonnelStatusNote;
  sourceFileName?: string;
  sourceFileDataUrl?: string;
  importedAt?: string;
}

export type HolidayTargetGroup = 'all' | 'teachers' | 'non_teaching' | 'jhs' | 'shs';

export interface HolidayEntry {
  day: number;
  label: string;
  appliesTo?: HolidayTargetGroup; // Defaults to 'all' for backwards compatibility
  appliedAt?: string; // ISO timestamp when last applied to Dashboard
  appliedGroup?: HolidayTargetGroup; // Group it was applied to
  appliedFilledCount?: number; // Blank DTR dates filled on last apply
  appliedPreservedCount?: number; // Existing punch/entry dates preserved on last apply
}

export type EventHistoryAction =
  | 'added'
  | 'updated'
  | 'removed'
  | 'auto_filled'
  | 'applied'
  | 'cleared';

export interface EventHistoryLogEntry {
  id: string;
  timestamp: string; // ISO string
  action: EventHistoryAction;
  periodMonth: number;
  periodYear: number;
  summary: string;
  details?: string;
  targetGroup?: HolidayTargetGroup;
  affectedEmployees?: number;
  affectedDays?: number;
}

export interface SchoolSettings {
  schoolName: string;
  regionDivision: string;
  stationCode: string;
  defaultPeraAca: number;
  workingDaysPerMonth: number; // DepEd standard: 22 days/month
  minutesPerDay: number;       // DepEd standard: 480 minutes (8 hrs) = 1 day
  graceMinutes: number;        // Optional late grace period (default 0)
  halfDayRule: 'scheduled' | 'fixed_240'; // Use exact scheduled session length or 4 hrs
  countWeekendsAsRest: boolean;
  preparedByName: string;
  preparedByTitle: string;
  certifiedByName: string;
  certifiedByTitle: string;
  approvedByName: string;
  approvedByTitle: string;
  hrmoName?: string;
  hrmoTitle?: string;
  districtName?: string;
  divisionHeaderLine?: string;
  transmittalSchoolLabel?: string;
  psdsName?: string;
  psdsTitle?: string;
  psdsDistrict?: string;
  schoolLogoDataUrl?: string;
  holidaysByMonth: Record<string, HolidayEntry[]>; // key: "YYYY-MM"
  eventHistoryLog?: EventHistoryLogEntry[];
}

export type DayAttendanceStatus =
  | 'weekend'
  | 'holiday'
  | 'excused'
  | 'blank_unimported'
  | 'full_present'
  | 'late_or_ut'
  | 'half_day_absent'
  | 'absent'
  | 'incomplete';

export interface ComputedDayResult {
  day: number;
  weekdayLabel: string;
  weekdayKey: WeekdayKey | null; // null for Sat/Sun
  schedule: DailySchedule | null;
  entry: DailyAttendanceEntry;
  status: DayAttendanceStatus;
  amLateMins: number;
  amUtMins: number;
  pmLateMins: number;
  pmUtMins: number;
  absentMins: number;
  totalDedMins: number;
  dedFormatted: string; // "D/HH/MM" or ""
  note: string;
  isIncompletePunch: boolean;
  effectiveRequiredOut?: string; // For flextime days: exact required PM departure ("HH:MM")
}

export interface ComputedEmployeeSummary {
  employee: SchoolEmployee;
  month: number;
  year: number;
  hasAnyDtrLog: boolean;
  days: ComputedDayResult[];
  absentDayDates: number[];
  leaveDayDates: number[]; // Paid CSC leave days shown under Form 7 "A"
  form7AbsenceDates: number[]; // Sorted unique union of absent + paid leave days
  tardinessDates: { day: number; mins: number; label: string }[];
  incompleteDates: number[];
  totalAbsentDaysCount: number;
  totalLateMins: number;
  totalUtMins: number;
  totalAbsentMins: number;
  totalDedMins: number;
  totalDedFormatted: string; // Deductible only "D/HH/MM" e.g. "0/00/00"
  form7TotalMins: number; // Leave days + absent days + T/U mins
  form7DyHrMi: string; // Form 7 "Dy/Hr/Mi" e.g. "1/00/35", "5/01/56"
  absenceDatesText: string;  // Day numbers only, comma-separated (no month)
  tardinessDatesText: string; // Day numbers only, comma-separated (no month, no mins)
  form7AbsenceDatesText: string; // Form 7 "A" sub-row (days only, no month)
  form7TardinessDatesText: string; // Form 7 "T/U" sub-row (days only, no month)
  inclusiveDatesText: string; // Combined summary string
  estimatedSalaryDeduction: number;
  reasonText: string; // CAUSE column ("NONE" if blank)
  divisionActionText: string; // DIVISION ACTION column ("NONE" if blank)
  form7DeductionsText: string; // "With Deduction" or "NONE"
  remarksText: string; // "With Full Pay" when no deduction, else DIVISION ACTION
  schoolAssignment?: string; // Transmittal School/Assignment column
  statusNote?: PersonnelStatusNote; // Optional merged movement/separation note for MPWRS & Form 7
  leaveCredits: EmployeeLeaveCreditsStatus;
  sourceFileName?: string;
  sourceFileDataUrl?: string;
  importedAt?: string;
}

export interface CreditBalanceSnapshot {
  baseBeginning?: number;    // Unadjusted starting balance from DataSet or statutory annual default
  priorDeducted?: number;    // Days already deducted in earlier months (cumulative all-time for VSC/VL/SL; same-year for WL/SPL/Solo Parent)
  beginning?: number;        // Effective beginning balance for this period after prior deductions (clamped >= 0)
  deducted: number;          // Days tagged this period
  remaining?: number;        // beginning - deducted (clamped >= 0)
  shortfall: number;         // > 0 if deducted exceeds effective beginning balance
  entitled?: boolean;        // False when employee is ineligible under CSC rules (e.g. Teaching SPL, non-Solo Parent)
  annualCap?: number;        // Statutory annual entitlement (WL: 5, SPL: 3, Solo Parent: 7)
  isNonCumulative?: boolean; // True for non-cumulative annual leaves (WL, SPL, Solo Parent)
  isDefaulted?: boolean;     // True when using statutory annual entitlement because no explicit balance was encoded
}

export interface EmployeeLeaveCreditsStatus {
  category: PersonnelCategory;
  isSoloParent: boolean;
  slWithPayDays: number;
  vlWithPayDays: number;
  forcedLeaveDays: number;
  wellnessDays: number;
  splDays: number;
  soloParentDays: number;
  vsc: CreditBalanceSnapshot;        // Teaching personnel (cumulative; deducted by SL-WP)
  vl: CreditBalanceSnapshot;         // Non-Teaching personnel (cumulative; deducted by VL-WP & FL)
  sl: CreditBalanceSnapshot;         // Non-Teaching personnel (cumulative; deducted by SL-WP)
  wellness: CreditBalanceSnapshot;   // All personnel (5 days/yr, non-cumulative, max 3 consecutive)
  spl: CreditBalanceSnapshot;        // Non-Teaching only (3 days/yr, non-cumulative, separate from VL/SL)
  soloParent: CreditBalanceSnapshot; // Entitled Solo Parents only (7 working days/yr, non-cumulative)
}

export interface ParsedDtrRecordFromApi {
  employeeName: string;
  empNo: string;
  month: number;
  year: number;
  note: string;
  sourceFileDataUrl?: string;
  entries: {
    day: number;
    amIn: string;
    amOut: string;
    pmIn: string;
    pmOut: string;
    rawRemark: string;
  }[];
}

export interface StagedDtrImportItem {
  id: string;
  fileName: string;
  record: ParsedDtrRecordFromApi;
  matchedEmployeeId: string | null; // null -> create new or skip
  matchConfidence: 'exact' | 'surname' | 'empno' | 'unmatched';
  applied: boolean;
}

export interface ReportHistoryStats {
  totalEmployees: number;
  recordedCount: number;
  jhsCount: number;
  shsCount: number;
  totalAbsentDays: number;
  totalDedFormatted: string;
  estimatedTotalDeduction: number;
}

export interface ReportHistorySnapshot {
  id: string;
  title: string;
  month: number;
  year: number;
  createdAt: string;
  updatedAt: string;
  note?: string;
  autoSaved?: boolean;
  employees: SchoolEmployee[];
  monthSheets: Record<string, EmployeeMonthlySheet>;
  settingsSnapshot: SchoolSettings;
  dataSetStartRow: number;
  dataSetEndRow: number | null;
  stats: ReportHistoryStats;
}
