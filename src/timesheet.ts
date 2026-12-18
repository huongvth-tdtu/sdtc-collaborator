import { buildXlsx, ref, type Cell, type Sheet } from './xlsx';

export type TimesheetDay = {
  date: string; // YYYY-MM-DD
  inT: string; // HH:MM
  outT: string; // HH:MM
  min: number;
  bonus: boolean; // ngày này có giờ bù
};

export type TimesheetPerson = {
  name: string;
  code: string;
  days: TimesheetDay[];
};

function hhmm(min: number) {
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
}

function dm(d: string) {
  const [, m, day] = d.split('-');
  return `${day}/${m}`;
}

export function buildTimesheet(month: string, people: TimesheetPerson[]): Blob {
  const perRow = 10;
  const maxDays = Math.max(0, ...people.map((p) => p.days.length));
  const dayCols = Math.max(perRow, maxDays);
  const lastCol = dayCols + 2; // A=STT, B=Tên, C..=ngày, cuối=Ký tên
  const signCol = lastCol;

  const rows: Cell[][] = [];
  const merges: string[] = [];
  const blank = (): Cell[] => Array.from({ length: lastCol + 1 }, () => ({ style: 1 }));

  const [y, m] = month.split('-');

  const r0 = blank();
  r0[0] = { text: `TRỰC THÁNG ${m}/${y}`, style: 2 };
  rows.push(r0);
  merges.push(`A1:${ref(0, lastCol)}`);

  const r1 = blank();
  r1[0] = { text: 'STT', style: 2 };
  r1[1] = { text: 'HỌ VÀ TÊN', style: 2 };
  r1[2] = { text: 'THỜI GIAN TRỰC', style: 2 };
  r1[signCol] = { text: 'KÝ TÊN', style: 2 };
  rows.push(r1);
  merges.push(`C2:${ref(1, signCol - 1)}`);

  people.forEach((p, i) => {
    const top = rows.length;
    const days = p.days.slice().sort((a, b) => a.date.localeCompare(b.date));
    const total = days.reduce((n, d) => n + d.min, 0);

    const rDate = blank();
    const rIn = blank();
    const rOut = blank();
    const rTot = blank();

    rDate[0] = { text: String(i + 1), style: 2 };
    rDate[1] = {
      text: p.code ? `${p.name}\nMSSV: ${p.code}` : p.name,
      style: 2,
    };
    rTot[1] = {
      text: `Tổng thời gian\n${Math.floor(total / 60)} giờ ${String(total % 60).padStart(2, '0')} phút`,
      style: 4,
    };

    for (let c = 0; c < dayCols; c++) {
      rDate[2 + c] = { style: 3 };
      const d = days[c];
      if (!d) continue;
      rDate[2 + c] = { text: dm(d.date) + (d.bonus ? ' (bù)' : ''), style: 3 };
      rIn[2 + c] = { text: d.inT, style: 1 };
      rOut[2 + c] = { text: d.outT, style: 1 };
      rTot[2 + c] = { text: hhmm(d.min), style: 2 };
    }

    rDate[signCol] = { style: 1 };
    rows.push(rDate, rIn, rOut, rTot);

    merges.push(`A${top + 1}:A${top + 4}`);
    merges.push(`B${top + 1}:B${top + 3}`);
    merges.push(`${ref(top, signCol)}:${ref(top + 3, signCol)}`);
  });

  const sheet: Sheet = {
    name: `Trực ${m}-${y}`,
    widths: [6, 30, ...Array.from({ length: dayCols }, () => 11), 18],
    rows,
    merges,
  };
  return buildXlsx(sheet);
}
