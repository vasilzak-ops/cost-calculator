import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculate,
  calculateFromRaw,
  parseNumber,
  validateInputs,
  round,
} from '../public/js/calc.js';

const BASE = {
  materialsCost: 8097,
  laborCost: 9000,
  packagingCost: 3200,
  overheadPercent: 18,
  batchSize: 500,
  unitPrice: 89,
};

const closeTo = (actual, expected, epsilon = 1e-9) => {
  assert.ok(
    Math.abs(actual - expected) < epsilon,
    `expected ${actual} to be close to ${expected}`,
  );
};

test('основные формулы рассчитываются точно', () => {
  const r = calculate(BASE);

  closeTo(r.directCost, 20297);
  closeTo(r.overheadCost, 3653.46);
  closeTo(r.totalCost, 23950.46);
  closeTo(r.unitCost, 47.90092);
  closeTo(r.unitProfit, 41.09908);
  closeTo(r.batchProfit, 20549.54);
  closeTo(r.marginPercent, (41.09908 / 89) * 100);
});

test('себестоимость единицы = полная себестоимость / размер партии', () => {
  for (const batchSize of [1, 7, 100, 500, 9999]) {
    const r = calculate({ ...BASE, batchSize });
    closeTo(r.unitCost, r.totalCost / batchSize);
    closeTo(r.unitProfit, BASE.unitPrice - r.unitCost);
    closeTo(r.batchProfit, r.unitProfit * batchSize);
  }
});

test('минимальная цена безубыточности даёт нулевую прибыль', () => {
  const r = calculate(BASE);
  const breakEven = calculate({ ...BASE, unitPrice: r.breakEvenUnitPrice });

  closeTo(breakEven.unitProfit, 0, 1e-9);
  closeTo(breakEven.batchProfit, 0, 1e-6);
  closeTo(breakEven.marginPercent, 0, 1e-9);
  assert.equal(breakEven.isBreakEven, true);
  assert.equal(breakEven.isProfitable, false);
});

test('убыточная цена даёт отрицательную прибыль и маржу', () => {
  const r = calculate({ ...BASE, unitPrice: 40 });

  assert.ok(r.unitProfit < 0);
  assert.ok(r.batchProfit < 0);
  assert.ok(r.marginPercent < 0);
  assert.equal(r.isProfitable, false);
});

test('структура затрат в сумме даёт 100%', () => {
  const r = calculate(BASE);
  const sum = r.costStructure.reduce((acc, item) => acc + item.percent, 0);

  closeTo(sum, 100, 1e-9);
  assert.deepEqual(
    r.costStructure.map((item) => item.key),
    ['materials', 'labor', 'packaging', 'overhead'],
  );
  closeTo(r.costStructure[3].amount, r.overheadCost);
});

test('нулевые затраты не вызывают деления на ноль', () => {
  const r = calculate({
    materialsCost: 0,
    laborCost: 0,
    packagingCost: 0,
    overheadPercent: 0,
    batchSize: 10,
    unitPrice: 0,
  });

  assert.equal(r.totalCost, 0);
  assert.equal(r.unitCost, 0);
  assert.equal(r.marginPercent, null);
  assert.equal(Number.isNaN(r.marginPercent), false);
  assert.ok(r.costStructure.every((item) => item.percent === 0));
});

test('нулевая цена продажи не даёт NaN в марже', () => {
  const r = calculate({ ...BASE, unitPrice: 0 });

  assert.equal(r.marginPercent, null);
  assert.ok(Number.isFinite(r.unitProfit));
  assert.ok(Number.isFinite(r.batchProfit));
});

test('партия из одной единицы считается корректно', () => {
  const r = calculate({ ...BASE, batchSize: 1 });

  closeTo(r.unitCost, r.totalCost);
  closeTo(r.batchProfit, r.unitProfit);
});

test('размер партии 0 или отрицательный запрещён на уровне расчёта', () => {
  assert.throws(() => calculate({ ...BASE, batchSize: 0 }), /больше нуля/);
  assert.throws(() => calculate({ ...BASE, batchSize: -5 }), /больше нуля/);
  assert.throws(() => calculate({ ...BASE, batchSize: NaN }), /больше нуля/);
});

test('parseNumber понимает запятую, пробелы и пустые значения', () => {
  assert.equal(parseNumber('1 234,56'), 1234.56);
  assert.equal(parseNumber('89'), 89);
  assert.equal(parseNumber(' 0,5 '), 0.5);
  assert.ok(Number.isNaN(parseNumber('')));
  assert.ok(Number.isNaN(parseNumber('abc')));
  assert.ok(Number.isNaN(parseNumber(null)));
  assert.ok(Number.isNaN(parseNumber(Infinity)));
});

test('валидация отклоняет пустые и отрицательные значения', () => {
  const empty = validateInputs({});
  assert.equal(empty.valid, false);
  assert.equal(Object.keys(empty.errors).length, 6);
  assert.equal(empty.errors.batchSize, 'Введите число');

  const negative = validateInputs({ ...BASE, materialsCost: -1, laborCost: -0.01 });
  assert.equal(negative.valid, false);
  assert.match(negative.errors.materialsCost, /отрицательным/);
  assert.match(negative.errors.laborCost, /отрицательным/);
});

test('валидация требует целый размер партии больше нуля', () => {
  assert.equal(validateInputs({ ...BASE, batchSize: 0 }).valid, false);
  assert.match(
    validateInputs({ ...BASE, batchSize: 0 }).errors.batchSize,
    /не меньше 1/,
  );
  assert.match(
    validateInputs({ ...BASE, batchSize: 2.5 }).errors.batchSize,
    /целым/,
  );
  assert.equal(validateInputs({ ...BASE, batchSize: 1 }).valid, true);
});

test('валидация принимает строки с запятой', () => {
  const { valid, values } = validateInputs({
    materialsCost: '8 097',
    laborCost: '9000,50',
    packagingCost: '3200',
    overheadPercent: '18,5',
    batchSize: '500',
    unitPrice: '89',
  });

  assert.equal(valid, true);
  assert.equal(values.materialsCost, 8097);
  assert.equal(values.laborCost, 9000.5);
  assert.equal(values.overheadPercent, 18.5);
});

test('calculateFromRaw возвращает результат только для валидных данных', () => {
  const ok = calculateFromRaw(BASE);
  assert.equal(ok.valid, true);
  assert.ok(ok.result);

  const bad = calculateFromRaw({ ...BASE, batchSize: 0 });
  assert.equal(bad.valid, false);
  assert.equal(bad.result, null);
});

test('round корректно округляет деньги', () => {
  assert.equal(round(47.90092), 47.9);
  assert.equal(round(3653.456, 2), 3653.46);
  assert.equal(round(1.005, 2), 1.01);
  assert.equal(round(NaN), null);
});
