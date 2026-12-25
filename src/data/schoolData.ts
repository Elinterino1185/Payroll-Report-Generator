import {
  DailyAttendanceEntry,
  EmployeeMonthlySheet,
  SchoolEmployee,
  SchoolSettings,
  WeeklySchedule,
} from '../types/dtr';

export function makeSchedule(
  amIn: string,
  amOut: string,
  pmIn: string,
  pmOut: string
): WeeklySchedule {
  const day = { amIn, amOut, pmIn, pmOut };
  return {
    mon: { ...day },
    tue: { ...day },
    wed: { ...day },
    thu: { ...day },
    fri: { ...day },
  };
}

export const DEFAULT_SCHOOL_SETTINGS: SchoolSettings = {
  schoolName: 'TINAWAGAN NATIONAL HIGH SCHOOL',
  regionDivision: 'REGION V - Division of Camarines Sur',
  stationCode: '646',
  defaultPeraAca: 2000,
  workingDaysPerMonth: 22,
  minutesPerDay: 480,
  graceMinutes: 0,
  halfDayRule: 'scheduled',
  countWeekendsAsRest: true,
  preparedByName: 'LINO D. INTERINO III',
  preparedByTitle: 'Administrative Assistant II',
  certifiedByName: 'NERWIN R. IBARRIENTOS',
  certifiedByTitle: 'Principal II',
  approvedByName: 'MARIA SHEILA V. LAGODA',
  approvedByTitle: 'Asst. Schools Division Superintendent',
  hrmoName: 'MARIA DIVINA H. CALLEJA',
  hrmoTitle: 'HRMO Officials',
  districtName: 'Tigaon',
  divisionHeaderLine: 'TANGGAPAN NG MGA PAARALANG PANGSANGAY NG CAMARINES SUR',
  transmittalSchoolLabel: 'Tinawagan NHS',
  psdsName: 'MINNIE E. TALAGUIT',
  psdsTitle: 'Public Schools District Supervisor',
  psdsDistrict: 'Tigaon District',
  holidaysByMonth: {
    '2026-12': [
      { day: 8, label: 'Feast of the Immaculate Conception' },
      { day: 25, label: 'Christmas Day' },
      { day: 30, label: 'Rizal Day' },
    ],
  },
};

// Sample roster modeled strictly on the workbook structure (replace anytime by uploading your real DataSet Excel file)
export const SAMPLE_EMPLOYEES: SchoolEmployee[] = [
  {
    id: 'emp_01',
    sheetTabName: 'SANTOS',
    name: 'SANTOS, RAMIL B.',
    empNo: '4820194',
    positionTitle: 'Teacher I',
    department: 'SHS',
    status: 'P',
    basicMonthlySalary: 31705,
    peraAca: 2000,
    dob: '1991-10-25',
    email: 'ramil.santos@school.example',
    schedule: makeSchedule('07:00', '11:15', '12:15', '16:15'),
  },
  {
    id: 'emp_02',
    sheetTabName: 'REYES',
    name: 'REYES, RENE II B.',
    empNo: '5193042',
    positionTitle: 'Teacher V',
    department: 'SHS',
    status: 'P',
    basicMonthlySalary: 42178,
    peraAca: 2000,
    dob: '1988-04-20',
    email: 'rene.reyes@school.example',
    schedule: {
      mon: { amIn: '07:00', amOut: '11:15', pmIn: '12:15', pmOut: '14:15' },
      tue: { amIn: '07:00', amOut: '11:15', pmIn: '12:15', pmOut: '14:15' },
      wed: { amIn: '07:00', amOut: '11:15', pmIn: '12:15', pmOut: '14:15' },
      thu: { amIn: '07:00', amOut: '11:15', pmIn: '12:15', pmOut: '14:15' },
      fri: { amIn: '07:00', amOut: '11:15', pmIn: '12:15', pmOut: '16:15' },
    },
  },
  {
    id: 'emp_03',
    sheetTabName: 'MENDOZA',
    name: 'MENDOZA, MANUEL JR. D.',
    empNo: '5412089',
    positionTitle: 'Teacher IV',
    department: 'JHS',
    status: 'P',
    basicMonthlySalary: 38764,
    peraAca: 2000,
    dob: '1993-09-20',
    email: 'manuel.mendoza@school.example',
    schedule: makeSchedule('09:15', '11:15', '12:15', '16:15'),
  },
  {
    id: 'emp_04',
    sheetTabName: 'GARCIA',
    name: 'GARCIA, LILIBETH R.',
    empNo: '5575915',
    positionTitle: 'Teacher II',
    department: 'JHS',
    status: 'P',
    basicMonthlySalary: 33947,
    peraAca: 2000,
    dob: '1987-02-17',
    email: 'lilibeth.garcia@school.example',
    schedule: makeSchedule('08:00', '11:15', '12:15', '15:15'),
  },
  {
    id: 'emp_05',
    sheetTabName: 'BAUTISTA',
    name: 'BAUTISTA, CARMELA M.',
    empNo: '5682110',
    positionTitle: 'Teacher VI',
    department: 'SHS',
    status: 'P',
    basicMonthlySalary: 45694,
    peraAca: 2000,
    dob: '1985-11-04',
    email: 'carmela.bautista@school.example',
    schedule: makeSchedule('09:15', '11:15', '12:15', '16:15'),
  },
  {
    id: 'emp_06',
    sheetTabName: 'IBARRIENTOS',
    name: 'IBARRIENTOS, NERWIN R.',
    empNo: '5813190',
    positionTitle: 'Principal II',
    department: 'NTP',
    payrollGroup: 'JHS',
    status: 'P',
    basicMonthlySalary: 66052,
    peraAca: 2000,
    dob: '1979-10-19',
    email: 'principal@school.example',
    schedule: makeSchedule('08:00', '12:00', '13:00', '17:00'),
  },
  {
    id: 'emp_07',
    sheetTabName: 'INTERINO',
    name: 'INTERINO, LINO III D.',
    empNo: '5814261',
    positionTitle: 'Admin. Assistant II',
    department: 'NTP',
    payrollGroup: 'SHS',
    status: 'P',
    basicMonthlySalary: 23038,
    peraAca: 2000,
    dob: '1985-05-11',
    email: 'admin.assistant@school.example',
    scheduleType: 'flextime',
    flexStart: '07:00',
    flexEnd: '09:00',
    flexOutStart: '16:00',
    flexOutEnd: '18:00',
    schedule: makeSchedule('08:00', '12:00', '13:00', '17:00'),
  },
];

export function createSampleSheets(
  month: number,
  year: number
): Record<string, EmployeeMonthlySheet> {
  const sheets: Record<string, EmployeeMonthlySheet> = {};

  // Populate realistic sample DTR logs for the first two teachers so dashboard metrics look alive immediately
  const daysInMonth = new Date(year, month, 0).getDate();
  const makeEntry = (
    day: number,
    amIn: string,
    amOut: string,
    pmIn: string,
    pmOut: string,
    rawRemark = '',
    excuseType: DailyAttendanceEntry['excuseType'] = 'none'
  ): DailyAttendanceEntry => ({ day, amIn, amOut, pmIn, pmOut, rawRemark, excuseType });

  const s1Entries: Record<number, DailyAttendanceEntry> = {};
  const s2Entries: Record<number, DailyAttendanceEntry> = {};
  const s3Entries: Record<number, DailyAttendanceEntry> = {};

  for (let d = 1; d <= Math.min(daysInMonth, 18); d++) {
    const dow = new Date(year, month - 1, d).getDay();
    if (dow === 0 || dow === 6) continue;
    if (d === 8 && month === 12) continue; // holiday

    // SANTOS: Full attendance with 2 small late arrivals
    if (d === 3) {
      s1Entries[d] = makeEntry(d, '07:12', '11:15', '12:15', '16:15');
    } else if (d === 10) {
      s1Entries[d] = makeEntry(d, '07:00', '11:00', '12:15', '16:15');
    } else {
      s1Entries[d] = makeEntry(d, '06:58', '11:15', '12:12', '16:18');
    }

    // REYES: 1 absent day (day 4), 1 late (day 9), rest match schedule
    if (d === 4) {
      s2Entries[d] = makeEntry(d, '', '', '', '', 'ABSENT');
    } else if (d === 9) {
      s2Entries[d] = makeEntry(d, '07:20', '11:15', '12:15', '14:15');
    } else {
      const pmOut = dow === 5 ? '16:16' : '14:17';
      s2Entries[d] = makeEntry(d, '06:56', '11:15', '12:10', pmOut);
    }

    // MENDOZA: Full Pay
    s3Entries[d] = makeEntry(d, '09:10', '11:16', '12:13', '16:17');
  }

  sheets['emp_01'] = {
    employeeId: 'emp_01',
    month,
    year,
    entries: s1Entries,
    reasonOverride: '',
    divisionAction: 'n/a',
    sourceFileName: 'Sample_DTR_SANTOS.pdf',
    importedAt: new Date().toISOString(),
  };

  sheets['emp_02'] = {
    employeeId: 'emp_02',
    month,
    year,
    entries: s2Entries,
    reasonOverride: 'Sick Leave',
    divisionAction: 'n/a',
    sourceFileName: 'Sample_DTR_REYES.pdf',
    importedAt: new Date().toISOString(),
  };

  sheets['emp_03'] = {
    employeeId: 'emp_03',
    month,
    year,
    entries: s3Entries,
    reasonOverride: 'NONE',
    divisionAction: 'n/a',
    sourceFileName: 'Sample_DTR_MENDOZA.pdf',
    importedAt: new Date().toISOString(),
  };

  return sheets;
}
