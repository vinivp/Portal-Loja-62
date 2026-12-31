import type { MonthlyBoard, VacationEntry } from "./portal.ts";

const storeCalendar = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
});

export function storeDate(now = new Date()) {
  const iso = storeCalendar.format(now);
  const [year, month, day] = iso.split("-").map(Number);
  return { iso, year, month: month - 1, day };
}

export function currentVacations(boards: MonthlyBoard<VacationEntry>[], iso: string) {
  // Um período pode começar no mês anterior ou mesmo em outro ano.
  return boards.flatMap(board => board.entries).filter(entry =>
    entry.status !== "Retornou" && entry.startDate <= iso && iso <= entry.endDate &&
    (!entry.returnDate || iso < entry.returnDate)
  );
}

function minutes(time: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, mins] = time.split(":").map(Number);
  return hours * 60 + mins;
}

function clock(total: number) {
  const hours = Math.floor((total % 1440) / 60);
  return {
    time: String(hours).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0"),
    days: Math.floor(total / 1440),
  };
}

export const shiftOptions = [
  { minutes: 440, label: "7h20m" },
  { minutes: 480, label: "8h" },
  { minutes: 504, label: "8h24m" },
  { minutes: 528, label: "8h48m" },
] as const;

export type ShiftMinutes = (typeof shiftOptions)[number]["minutes"];

export function calculateShift(entry: string, meal: string, pause: number, target: ShiftMinutes) {
  const start = minutes(entry);
  const out = minutes(meal);
  if (start === null || out === null) return null;
  const worked = (out - start + 1440) % 1440;
  if (worked < 120 || worked > 360) {
    return { kind: "error" as const, message: "Confira a saída para o intervalo. A calculadora considera de 2 a 6 horas de trabalho antes da pausa." };
  }
  if (![60, 70, 80, 90].includes(pause)) {
    return { kind: "error" as const, message: "Selecione a duração do intervalo." };
  }
  const end = start + pause + target;
  return {
    kind: "ok" as const,
    lunchReturn: clock(start + worked + pause),
    finalOut: clock(end),
    nextAllowed: clock(end + 660),
    worked: Math.floor(target / 60) + "h" + String(target % 60).padStart(2, "0") + "m",
  };
}
