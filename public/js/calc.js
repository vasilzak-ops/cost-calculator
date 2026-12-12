/**
 * Чистая расчётная логика калькулятора себестоимости.
 * Модуль не зависит от DOM и базы данных, поэтому используется
 * и в браузере, и в серверных тестах.
 */

export const LIMITS = {
  money: 1_000_000_000,
  overheadPercent: 1_000,
  batchSize: 1_000_000,
};

export const COST_STRUCTURE_META = [
  { key: 'materials', label: 'Сырьё и материалы', color: '#a78bfa' },
  { key: 'labor', label: 'Заработная плата', color: '#8b5cf6' },
  { key: 'packaging', label: 'Упаковка и логистика', color: '#c084fc' },
  { key: 'overhead', label: 'Косвенные расходы', color: '#6d5bd0' },
];

const NUMERIC_FIELDS = [
  { key: 'materialsCost', label: 'Сырьё и материалы', max: LIMITS.money },
  { key: 'laborCost', label: 'Заработная плата', max: LIMITS.money },
  { key: 'packagingCost', label: 'Упаковка и логистика', max: LIMITS.money },
  { key: 'overheadPercent', label: 'Косвенные расходы', max: LIMITS.overheadPercent },
  { key: 'batchSize', label: 'Размер партии', max: LIMITS.batchSize, integer: true, min: 1 },
  { key: 'unitPrice', label: 'Цена продажи', max: LIMITS.money },
];

/**
 * Принимает число или строку, в том числе с запятой и пробелами.
 * Возвращает NaN для пустого/некорректного значения.
 */
export function parseNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : NaN;
  }
  if (typeof value !== 'string') return NaN;

  const normalized = value
    .trim()
    .replace(/\s+/g, '')
    .replace(/,/g, '.');

  if (normalized === '') return NaN;

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : NaN;
}

/**
 * Проверяет входные данные.
 * @returns {{valid: boolean, errors: Record<string,string>, values: Record<string,number>}}
 */
export function validateInputs(raw = {}) {
  const errors = {};
  const values = {};

  for (const field of NUMERIC_FIELDS) {
    const value = parseNumber(raw[field.key]);

    if (!Number.isFinite(value)) {
      errors[field.key] = 'Введите число';
      continue;
    }

    const min = field.min ?? 0;
    if (value < min) {
      errors[field.key] =
        field.integer && min === 1
          ? 'Количество должно быть не меньше 1'
          : 'Значение не может быть отрицательным';
      continue;
    }

    if (value > field.max) {
      errors[field.key] = `Слишком большое значение (максимум ${formatLimit(field.max)})`;
      continue;
    }

    if (field.integer && !Number.isInteger(value)) {
      errors[field.key] = 'Количество должно быть целым числом';
      continue;
    }

    values[field.key] = value;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    values,
  };
}

function formatLimit(value) {
  return new Intl.NumberFormat('ru-RU').format(value);
}

/**
 * Основной расчёт. На вход — уже проверенные числовые значения.
 * Все формулы соответствуют техническому заданию.
 */
export function calculate(values) {
  const {
    materialsCost,
    laborCost,
    packagingCost,
    overheadPercent,
    batchSize,
    unitPrice,
  } = values;

  if (!Number.isFinite(batchSize) || batchSize <= 0) {
    throw new Error('Размер партии должен быть больше нуля');
  }

  const directCost = materialsCost + laborCost + packagingCost;
  const overheadCost = (directCost * overheadPercent) / 100;
  const totalCost = directCost + overheadCost;
  const unitCost = totalCost / batchSize;
  const unitProfit = unitPrice - unitCost;
  const batchProfit = unitProfit * batchSize;
  const marginPercent = unitPrice > 0 ? (unitProfit / unitPrice) * 100 : null;

  const structure = COST_STRUCTURE_META.map(({ key, label, color }) => {
    const amounts = {
      materials: materialsCost,
      labor: laborCost,
      packaging: packagingCost,
      overhead: overheadCost,
    };
    const amount = amounts[key];
    return {
      key,
      label,
      color,
      amount,
      percent: totalCost > 0 ? (amount / totalCost) * 100 : 0,
    };
  });

  return {
    directCost,
    overheadCost,
    totalCost,
    unitCost,
    unitProfit,
    batchProfit,
    marginPercent,
    breakEvenUnitPrice: unitCost,
    breakEvenBatchPrice: totalCost,
    isProfitable: unitProfit > 0,
    isBreakEven: Math.abs(unitProfit) < 0.005,
    priceDelta: unitProfit,
    costStructure: structure,
  };
}

/**
 * Удобная обёртка: проверка + расчёт.
 * @returns {{valid: boolean, errors: Record<string,string>, values: Record<string,number>, result: object|null}}
 */
export function calculateFromRaw(raw) {
  const { valid, errors, values } = validateInputs(raw);
  return {
    valid,
    errors,
    values,
    result: valid ? calculate(values) : null,
  };
}

/** Округление для отображения и хранения. */
export function round(value, digits = 2) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}
