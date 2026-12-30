import assert from "node:assert/strict";
import test from "node:test";
import { calculateShift, currentVacations, storeDate } from "../src/rotina.ts";

test("a data da loja muda à meia-noite de São Paulo mesmo em outro fuso", () => {
  assert.deepEqual(storeDate(new Date("2027-01-01T02:59:59Z")), { iso: "2026-12-31", year: 2026, month: 11, day: 31 });
  assert.deepEqual(storeDate(new Date("2027-01-01T03:00:00Z")), { iso: "2027-01-01", year: 2027, month: 0, day: 1 });
});

test("o resumo respeita o início e fim das férias, a virada do ano e o retorno antecipado", () => {
  const active = { startDate: "2026-12-31", endDate: "2027-01-02", returnDate: "2027-01-03", status: "Programado" };
  const boards = [{ entries: [active, { ...active, status: "Retornou" }] },
    { entries: [{ ...active, startDate: "2025-12-31", endDate: "2026-01-02", status: "Em férias" }] }];
  assert.deepEqual(currentVacations(boards, "2026-12-30"), []);
  assert.deepEqual(currentVacations(boards, "2026-12-31"), [active]);
  assert.deepEqual(currentVacations(boards, "2027-01-02"), [active]);
  assert.deepEqual(currentVacations(boards, "2027-01-03"), []);
  assert.deepEqual(currentVacations([{ entries: [{ ...active, returnDate: "2027-01-01" }] }], "2027-01-01"), []);
});

test("jornadas diurnas respeitam o intervalo e as 11 horas entre turnos", () => {
  const result = calculateShift("08:00", "12:00", 70, 528);
  assert.deepEqual(result, {
    kind: "ok", lunchReturn: { time: "13:10", days: 0 }, finalOut: { time: "17:58", days: 0 },
    nextAllowed: { time: "04:58", days: 1 }, worked: "8h48m",
  });
  assert.deepEqual(calculateShift("08:00", "12:00", 70, 440).finalOut, { time: "16:30", days: 0 });
});

test("turnos noturnos informam o dia do retorno, da saída e do próximo turno", () => {
  const result = calculateShift("22:00", "02:00", 60, 440);
  assert.deepEqual(result.lunchReturn, { time: "03:00", days: 1 });
  assert.deepEqual(result.finalOut, { time: "06:20", days: 1 });
  assert.deepEqual(result.nextAllowed, { time: "17:20", days: 1 });
  assert.deepEqual(calculateShift("19:00", "23:00", 60, 528).lunchReturn, { time: "00:00", days: 1 });
});

test("o intervalo aceita os limites de 2h e 6h e recusa horas inválidas", () => {
  for (const time of ["00:00", "04:00"]) assert.equal(calculateShift("22:00", time, 80, 528).kind, "ok");
  for (const time of ["21:59", "22:00", "23:59", "04:01"]) assert.equal(calculateShift("22:00", time, 60, 440).kind, "error");
  for (const time of ["", "24:00", "11:60"]) assert.equal(calculateShift("08:00", time, 60, 440), null);
  assert.equal(calculateShift("08:00", "12:00", 0, 528).kind, "error");
});
