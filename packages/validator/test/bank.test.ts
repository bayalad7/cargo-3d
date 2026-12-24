import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { checkBank } from "../bank/bank.ts";
import { sampleInput, samplePlan } from "./sample.ts";

const caseFile = "engine/fixtures/casos/cs-001/input.json";
const brFile = "engine/fixtures/br/br1.jsonl";
const randomFile = "build/bank/random.jsonl";
const plansFile = "build/bank/plans.jsonl";

let root: string;

// Cada prueba parte de un banco chico y correcto en una carpeta temporal: un caso, dos BR y una entrada al azar.
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "cargo-bank-"));
  write(caseFile, [sampleInput()]);
  write("engine/fixtures/casos/cs-001/input.expect.json", [{}]); // no es una entrada: se salta
  write(brFile, [sampleInput(), sampleInput()]);
  write(randomFile, [sampleInput()]);
  write(plansFile, goodPlans());
});

afterEach(() => rmSync(root, { recursive: true }));

test("un banco correcto pasa y dice cuánto revisó", () => {
  const { checked, problems } = checkBank(root);

  expect(problems).toEqual([]);
  expect(checked.map(({ count }) => count)).toEqual([1, 2, 1]);
});

test("un plan roto se reporta con su archivo, su línea y la regla", () => {
  const plans = goodPlans();
  plans[2]!.plan.containerId = "otro";
  write(plansFile, plans);

  expect(checkBank(root).problems).toEqual([expect.stringMatching(/br1\.jsonl:2: CONTAINER_MISMATCH en plan\/containerId/)]);
});

test("un plan que falta es un problema", () => {
  write(plansFile, goodPlans().slice(1));

  expect(checkBank(root).problems).toEqual([`${caseFile}:1: no tiene plan`]);
});

test("un plan sin entrada es un problema", () => {
  write(plansFile, [...goodPlans(), { file: brFile, line: 3, plan: samplePlan() }]);

  expect(checkBank(root).problems).toEqual([`${brFile}:3: hay un plan, pero no la entrada`]);
});

test("dos planes para la misma entrada son un problema", () => {
  write(plansFile, [...goodPlans(), { file: brFile, line: 1, plan: samplePlan() }]);

  expect(checkBank(root).problems).toEqual([`${brFile}:1: tiene dos planes`]);
});

test("un grupo sin entradas es un problema, aunque lo demás pase", () => {
  rmSync(join(root, "engine/fixtures/br"), { recursive: true });
  write(plansFile, goodPlans().filter(({ file }) => file !== brFile));

  expect(checkBank(root).problems).toEqual([expect.stringMatching(/^BR1 a BR15: no hay entradas/)]);
});

test("sin el archivo de planes, el banco falla", () => {
  rmSync(join(root, plansFile));

  expect(checkBank(root).problems).toEqual([expect.stringMatching(/^no existe build\/bank\/plans\.jsonl/)]);
});

/** Un plan correcto por cada entrada del banco chico. */
function goodPlans() {
  const places: [file: string, line: number][] = [[caseFile, 1], [brFile, 1], [brFile, 2], [randomFile, 1]];
  return places.map(([file, line]) => ({ file, line, plan: samplePlan() }));
}

/** Guarda los valores en un archivo del banco, uno por línea. */
function write(file: string, values: unknown[]): void {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, values.map((value) => `${JSON.stringify(value)}\n`).join(""));
}
