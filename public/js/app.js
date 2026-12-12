import { api } from './api.js';
import { calculate, round, validateInputs } from './calc.js';

const $ = (id) => document.getElementById(id);

const NUMERIC_KEYS = [
  'materialsCost',
  'laborCost',
  'packagingCost',
  'overheadPercent',
  'batchSize',
  'unitPrice',
];

const HISTORY_PAGE_SIZE = 20;

const els = {
  dbStatus: $('dbStatus'),
  demoBtn: $('demoBtn'),
  resetBtn: $('resetBtn'),
  saveBtn: $('saveBtn'),
  saveBtnLabel: $('saveBtnLabel'),

  calcForm: $('calcForm'),
  productSelect: $('productSelect'),
  productName: $('productName'),
  materialsCost: $('materialsCost'),
  materialsHint: $('materialsHint'),
  materialChips: $('materialChips'),
  openCatalogBtn: $('openCatalogBtn'),
  laborCost: $('laborCost'),
  packagingCost: $('packagingCost'),
  overheadPercent: $('overheadPercent'),
  batchSize: $('batchSize'),
  unitPrice: $('unitPrice'),
  note: $('note'),
  batchBadge: $('batchBadge'),
  breakEvenHint: $('breakEvenHint'),
  summaryDirect: $('summaryDirect'),
  summaryOverhead: $('summaryOverhead'),

  insight: $('insight'),
  insightLabel: $('insightLabel'),
  insightText: $('insightText'),
  insightPill: $('insightPill'),

  kpiUnitCost: $('kpiUnitCost'),
  kpiUnitCostSub: $('kpiUnitCostSub'),
  kpiTotalCost: $('kpiTotalCost'),
  kpiTotalCostSub: $('kpiTotalCostSub'),
  kpiUnitProfit: $('kpiUnitProfit'),
  kpiUnitProfitSub: $('kpiUnitProfitSub'),
  kpiBatchProfit: $('kpiBatchProfit'),
  kpiBatchProfitSub: $('kpiBatchProfitSub'),
  kpiMargin: $('kpiMargin'),
  kpiMarginSub: $('kpiMarginSub'),
  kpiBreakEven: $('kpiBreakEven'),
  marginMeter: $('marginMeter'),

  structureTotal: $('structureTotal'),
  stackedBar: $('stackedBar'),
  structDirect: $('structDirect'),
  structOverhead: $('structOverhead'),
  structUnit: $('structUnit'),

  extrasPill: $('extrasPill'),
  extraRevenue: $('extraRevenue'),
  extraMarkup: $('extraMarkup'),
  extraBreakEvenUnits: $('extraBreakEvenUnits'),
  extraNote: $('extraNote'),

  historyCount: $('historyCount'),
  historyBody: $('historyBody'),
  historyEmpty: $('historyEmpty'),
  historyEmptyTitle: $('historyEmptyTitle'),
  historyEmptyText: $('historyEmptyText'),
  historySearch: $('historySearch'),
  historyDateFrom: $('historyDateFrom'),
  historyDateTo: $('historyDateTo'),
  historyOnlyLoss: $('historyOnlyLoss'),
  historyResetBtn: $('historyResetBtn'),
  historyMore: $('historyMore'),
  historyMoreBtn: $('historyMoreBtn'),
  historyMoreHint: $('historyMoreHint'),
  clearHistoryBtn: $('clearHistoryBtn'),

  catalogDialog: $('catalogDialog'),
  closeCatalogBtn: $('closeCatalogBtn'),
  tabMaterialsBtn: $('tabMaterialsBtn'),
  tabProductsBtn: $('tabProductsBtn'),
  tabMaterials: $('tab-materials'),
  tabProducts: $('tab-products'),
  materialsTabCount: $('materialsTabCount'),
  productsTabCount: $('productsTabCount'),
  materialsSearch: $('materialsSearch'),
  materialsList: $('materialsList'),
  materialsTotal: $('materialsTotal'),
  clearSelectionBtn: $('clearSelectionBtn'),
  applyMaterialsBtn: $('applyMaterialsBtn'),
  addMaterialForm: $('addMaterialForm'),
  productsList: $('productsList'),
  addProductForm: $('addProductForm'),

  toastHost: $('toastHost'),
};

const fieldWrappers = Object.fromEntries(
  NUMERIC_KEYS.map((key) => [
    key,
    document.querySelector(`[data-field="${key}"]`),
  ]),
);

const errorEls = Object.fromEntries(
  NUMERIC_KEYS.map((key) => [key, $(`err-${key}`)]),
);

const costRows = new Map(
  [...document.querySelectorAll('.cost-row')].map((row) => [row.dataset.cost, row]),
);

const costSegments = new Map(
  [...document.querySelectorAll('.stacked [data-seg]')].map((segment) => [
    segment.dataset.seg,
    segment,
  ]),
);

const tabButtons = [...document.querySelectorAll('.tab[data-tab]')];
const historyTable = document.querySelector('.history-table');

const state = {
  products: [],
  materials: [],
  history: [],
  historyTotal: 0,
  historyHasMore: false,
  historyLoading: false,
  historyRequestId: 0,
  historySearchTimer: null,
  historyFilters: { q: '', dateFrom: '', dateTo: '', onlyLoss: false },
  selectedMaterials: [],
  dialogSelection: new Map(),
  touched: new Set(),
  validation: null,
  result: null,
  saving: false,
  activeTab: 'materials',
  catalogRequestId: 0,
  catalogRevision: 0,
  catalogLoading: false,
};

/* Форматирование --------------------------------------------------------- */

const moneyFormatter = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const intFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0,
});
const percentFormatter = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const qtyFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 3,
});
const dateFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function money(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return `${moneyFormatter.format(number)}\u00A0₽`;
}

function int(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return intFormatter.format(number);
}

function percent(value) {
  if (value === null || value === undefined) return '—';
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return `${percentFormatter.format(number)}\u00A0%`;
}

function formatQty(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '0';
  return qtyFormatter.format(number);
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(`${String(value).replace(' ', 'T')}Z`);
  if (Number.isNaN(date.getTime())) return '—';
  return dateFormatter.format(date);
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function toInputValue(value) {
  const number = Number(value);
  return Number.isFinite(number) ? String(number) : '';
}

/* Иконки для динамических элементов -------------------------------------- */

const ICONS = {
  check:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>',
  alert:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>',
  info:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  x:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  trash:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
  load:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>',
  edit:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
};

/* Тосты ------------------------------------------------------------------ */

function toast(message, type = 'info') {
  const element = document.createElement('div');
  element.className = `toast toast--${type}`;

  const icon = document.createElement('span');
  icon.className = 'toast__icon';
  icon.innerHTML =
    type === 'success' ? ICONS.check : type === 'error' ? ICONS.alert : ICONS.info;

  const text = document.createElement('span');
  text.textContent = message;

  element.append(icon, text);
  els.toastHost.append(element);

  window.setTimeout(() => {
    element.classList.add('is-out');
    window.setTimeout(() => element.remove(), 220);
  }, 3600);
}

/* Чтение и проверка формы ------------------------------------------------ */

function readForm() {
  return {
    productId: els.productSelect.value
      ? Number(els.productSelect.value)
      : null,
    productName: els.productName.value.trim(),
    materialsCost: els.materialsCost.value,
    laborCost: els.laborCost.value,
    packagingCost: els.packagingCost.value,
    overheadPercent: els.overheadPercent.value,
    batchSize: els.batchSize.value,
    unitPrice: els.unitPrice.value,
    note: els.note.value.trim(),
  };
}

function getUnitLabel() {
  const selected = state.products.find(
    (product) => String(product.id) === els.productSelect.value,
  );
  return selected?.unit || 'шт';
}

function updateMaterialsHint() {
  if (state.selectedMaterials.length > 0) {
    const sum = state.selectedMaterials.reduce(
      (total, material) => total + material.qty * material.price,
      0,
    );
    els.materialsHint.textContent = `${state.selectedMaterials.length} поз. · ${money(sum)}`;
    return;
  }

  const raw = els.materialsCost.value.trim();
  if (!raw) {
    els.materialsHint.textContent = 'не выбрано';
    return;
  }

  const parsed = Number(raw.replace(',', '.'));
  els.materialsHint.textContent =
    Number.isFinite(parsed) && parsed === 0 ? '0 ₽' : 'введено вручную';
}

function renderChips() {
  els.materialChips.replaceChildren();

  for (const material of state.selectedMaterials) {
    const chip = document.createElement('span');
    chip.className = 'chip';

    const name = document.createElement('span');
    name.className = 'chip__name';
    name.textContent = material.name;
    name.title = material.name;

    const qty = document.createElement('span');
    qty.className = 'chip__qty';
    qty.textContent = `${formatQty(material.qty)} ${material.unit}`;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'chip__remove';
    remove.dataset.id = String(material.id);
    remove.title = 'Убрать из состава';
    remove.setAttribute('aria-label', `Убрать ${material.name} из состава`);
    remove.innerHTML = ICONS.x;

    chip.append(name, qty, remove);
    els.materialChips.append(chip);
  }

  updateMaterialsHint();
}

function renderFieldErrors(errors, showAll) {
  for (const key of NUMERIC_KEYS) {
    const message = errors[key];
    const visible = Boolean(message) && (showAll || state.touched.has(key));
    const wrapper = fieldWrappers[key];
    const errorEl = errorEls[key];
    const input = els[key];

    wrapper.classList.toggle('is-invalid', visible);
    errorEl.textContent = visible ? message : '';

    if (visible) {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', `err-${key}`);
    } else {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    }
  }
}

/* Пересчёт --------------------------------------------------------------- */

function recalc({ showAll = false } = {}) {
  const raw = readForm();
  const validation = validateInputs(raw);
  state.validation = validation;

  renderFieldErrors(validation.errors, showAll);
  els.batchBadge.textContent = validation.valid
    ? `${int(validation.values.batchSize)} шт`
    : '— шт';

  if (validation.valid) {
    const result = calculate(validation.values);
    state.result = result;
    renderResults(result, validation.values);
  } else {
    state.result = null;
    renderResults(null);
  }

  updateMaterialsHint();
  els.saveBtn.disabled = state.saving || !validation.valid;
}

function setProfitTone(element, value) {
  element.classList.remove('is-positive', 'is-negative', 'is-neutral');
  if (value > 0.004) element.classList.add('is-positive');
  else if (value < -0.004) element.classList.add('is-negative');
  else element.classList.add('is-neutral');
}

function renderResults(result, values) {
  if (!result) {
    for (const id of [
      'kpiUnitCost',
      'kpiTotalCost',
      'kpiUnitProfit',
      'kpiBatchProfit',
      'kpiMargin',
      'kpiBreakEven',
    ]) {
      els[id].textContent = '—';
    }

    els.kpiUnitCostSub.textContent = 'на одну единицу';
    els.kpiTotalCostSub.textContent = 'полная себестоимость';
    els.kpiUnitProfitSub.textContent = 'цена минус себестоимость';
    els.kpiBatchProfitSub.textContent = 'прибыль со всей партии';
    els.kpiMarginSub.textContent = 'доля прибыли в цене';

    setProfitTone(els.kpiUnitProfit, 0);
    setProfitTone(els.kpiBatchProfit, 0);
    setProfitTone(els.kpiMargin, 0);

    els.marginMeter.style.width = '0%';
    els.marginMeter.classList.remove('is-negative');

    els.structureTotal.textContent = '—';
    for (const segment of costSegments.values()) segment.style.width = '0%';

    for (const row of costRows.values()) {
      row.querySelector('[data-amount]').textContent = '—';
      row.querySelector('[data-percent]').textContent = '—';
      row.querySelector('[data-fill]').style.width = '0%';
    }

    els.structDirect.textContent = '—';
    els.structOverhead.textContent = '—';
    els.structUnit.textContent = '—';
    els.summaryDirect.textContent = '—';
    els.summaryOverhead.textContent = '—';
    els.breakEvenHint.textContent = '—';

    renderExtras(null, null);
    renderInsight(null);
    return;
  }

  const unit = getUnitLabel();
  const margin = result.marginPercent;

  els.kpiUnitCost.textContent = money(result.unitCost);
  els.kpiUnitCostSub.textContent = `за 1 ${unit}`;

  els.kpiTotalCost.textContent = money(result.totalCost);
  els.kpiTotalCostSub.textContent = `партия ${int(values.batchSize)} шт`;

  els.kpiUnitProfit.textContent = money(result.unitProfit);
  setProfitTone(els.kpiUnitProfit, result.unitProfit);

  els.kpiBatchProfit.textContent = money(result.batchProfit);
  setProfitTone(els.kpiBatchProfit, result.batchProfit);

  els.kpiMargin.textContent = margin === null ? '—' : percent(margin);
  setProfitTone(els.kpiMargin, margin ?? 0);
  els.marginMeter.style.width = `${clamp(margin ?? 0, 0, 100)}%`;
  els.marginMeter.classList.toggle('is-negative', (margin ?? 0) < 0);
  els.kpiMarginSub.textContent =
    margin === null ? 'цена продажи равна нулю' : 'доля прибыли в цене';

  els.kpiBreakEven.textContent = money(result.breakEvenUnitPrice);

  els.structureTotal.textContent = money(result.totalCost);
  for (const item of result.costStructure) {
    const segment = costSegments.get(item.key);
    if (segment) segment.style.width = `${clamp(item.percent, 0, 100)}%`;

    const row = costRows.get(item.key);
    if (row) {
      row.querySelector('[data-amount]').textContent = money(item.amount);
      row.querySelector('[data-percent]').textContent = percent(item.percent);
      row.querySelector('[data-fill]').style.width = `${clamp(item.percent, 0, 100)}%`;
    }
  }

  els.structDirect.textContent = money(result.directCost);
  els.structOverhead.textContent = money(result.overheadCost);
  els.structUnit.textContent = money(result.unitCost);
  els.summaryDirect.textContent = money(result.directCost);
  els.summaryOverhead.textContent = money(result.overheadCost);
  els.breakEvenHint.textContent = money(result.unitCost);

  renderExtras(result, values);
  renderInsight(result, values);
}

function renderExtras(result, values) {
  if (!result) {
    els.extrasPill.textContent = '—';
    els.extrasPill.className = 'pill pill--neutral';
    els.extraRevenue.textContent = '—';
    els.extraMarkup.textContent = '—';
    els.extraBreakEvenUnits.textContent = '—';
    els.extraNote.textContent =
      'Заполните параметры, чтобы увидеть дополнительные показатели.';
    return;
  }

  const margin = result.marginPercent;
  const revenue = values.unitPrice * values.batchSize;
  const markup =
    result.unitCost > 0 ? (result.unitProfit / result.unitCost) * 100 : null;
  const breakEvenUnits =
    values.unitPrice > 0
      ? Math.ceil(result.totalCost / values.unitPrice)
      : null;

  els.extraRevenue.textContent = money(revenue);
  els.extraMarkup.textContent = markup === null ? '—' : percent(markup);
  els.extraBreakEvenUnits.textContent =
    breakEvenUnits === null ? '—' : `${int(breakEvenUnits)} шт`;

  let note;
  let pillText;
  let pillVariant;

  if (margin === null) {
    note =
      'Цена продажи равна нулю, поэтому точку окупаемости и наценку рассчитать нельзя.';
    pillText = 'Нет цены';
    pillVariant = 'warning';
  } else if (result.isBreakEven) {
    note = 'Цена равна себестоимости: партия окупается, но не приносит прибыли.';
    pillText = 'В ноль';
    pillVariant = 'warning';
  } else if (margin < 0) {
    note = `При текущей цене партия не окупается: чтобы покрыть затраты, нужно продать ${int(
      breakEvenUnits,
    )} шт.`;
    pillText = 'Убыток';
    pillVariant = 'negative';
  } else if (margin < 15) {
    note =
      'Маржа ниже 15%. Проверьте закупочные цены, упаковку и косвенные расходы.';
    pillText = 'Низкая маржа';
    pillVariant = 'warning';
  } else if (margin < 30) {
    note =
      'Маржа рабочая. Следите за стоимостью сырья и логистики при следующей закупке.';
    pillText = 'Рабочая маржа';
    pillVariant = 'positive';
  } else {
    note =
      'Маржа выше 30%. Проверьте, остаётся ли цена конкурентоспособной на рынке.';
    pillText = 'Высокая маржа';
    pillVariant = 'positive';
  }

  els.extrasPill.textContent = pillText;
  els.extrasPill.className = `pill pill--${pillVariant}`;
  els.extraNote.textContent = note;
}

function renderInsight(result, values) {
  if (!result) {
    els.insightLabel.textContent = 'Расчёт';
    els.insightText.textContent =
      'Заполните поля, чтобы увидеть экономику партии.';
    els.insightPill.textContent = 'Ожидание';
    els.insightPill.className = 'pill pill--neutral';
    return;
  }

  const margin = result.marginPercent;
  let label;
  let html;
  let pillText;
  let pillVariant;

  if (margin === null) {
    label = 'Нужна цена продажи';
    html =
      'Цена продажи равна нулю, поэтому маржинальность не определяется. Укажите цену, чтобы оценить прибыль.';
    pillText = 'Нет цены';
    pillVariant = 'warning';
  } else if (result.isBreakEven) {
    label = 'Точка безубыточности';
    html = `Цена <b>${money(values.unitPrice)}</b> равна себестоимости единицы. Партия сработает в ноль.`;
    pillText = 'В ноль';
    pillVariant = 'warning';
  } else if (result.isProfitable) {
    label = 'Экономика партии';
    html = `При цене <b>${money(values.unitPrice)}</b> прибыль с единицы — <b class="is-positive">${money(
      result.unitProfit,
    )}</b>, маржинальность <b>${percent(margin)}</b>.`;
    pillText = 'Прибыль';
    pillVariant = 'positive';
  } else {
    label = 'Цена ниже себестоимости';
    html = `Убыток с единицы — <b class="is-negative">${money(
      Math.abs(result.unitProfit),
    )}</b>, убыток партии — <b class="is-negative">${money(
      Math.abs(result.batchProfit),
    )}</b>. Поднимите цену минимум до ${money(result.breakEvenUnitPrice)}.`;
    pillText = 'Убыток';
    pillVariant = 'negative';
  }

  els.insightLabel.textContent = label;
  els.insightText.innerHTML = html;
  els.insightPill.textContent = pillText;
  els.insightPill.className = `pill pill--${pillVariant}`;
}

/* Заполнение формы ------------------------------------------------------- */

function applyValues(values) {
  els.productName.value = values.productName ?? '';
  els.materialsCost.value = toInputValue(values.materialsCost);
  els.laborCost.value = toInputValue(values.laborCost);
  els.packagingCost.value = toInputValue(values.packagingCost);
  els.overheadPercent.value = toInputValue(values.overheadPercent);
  els.batchSize.value = toInputValue(values.batchSize);
  els.unitPrice.value = toInputValue(values.unitPrice);
  els.note.value = values.note ?? '';
}

function applyDemo(demo, { silent = false } = {}) {
  const calculation = demo?.calculation ?? {};
  applyValues(calculation);

  const product =
    state.products.find((item) => item.sku === calculation.productSku) ||
    state.products.find((item) => item.name === calculation.productName);

  els.productSelect.value = product ? String(product.id) : '';

  state.selectedMaterials = Array.isArray(demo?.selectedMaterials)
    ? demo.selectedMaterials.map((material) => ({
        id: material.id,
        name: material.name,
        unit: material.unit,
        price: Number(material.price),
        qty: Number(material.qty),
      }))
    : [];

  state.touched.clear();
  renderChips();
  recalc();

  if (!silent) toast('Демо-данные загружены в форму', 'success');
}

function applyCalculation(calculation) {
  applyValues(calculation);

  const product =
    state.products.find((item) => item.id === calculation.productId) ||
    state.products.find((item) => item.name === calculation.productName);

  els.productSelect.value = product ? String(product.id) : '';

  const savedMaterials = Array.isArray(calculation.materials)
    ? calculation.materials
    : [];

  state.selectedMaterials = savedMaterials.map((material) => ({
    id: material.materialId ?? -material.id,
    materialId: material.materialId ?? null,
    name: material.name,
    unit: material.unit,
    price: Number(material.price),
    qty: Number(material.qty),
  }));

  state.touched.clear();
  renderChips();
  recalc();
}

function resetForm() {
  els.calcForm.reset();
  els.productSelect.value = '';
  els.productName.value = '';
  els.note.value = '';

  state.selectedMaterials = [];
  state.touched.clear();
  renderChips();
  recalc();

  toast('Форма очищена', 'info');
}

/* Сохранение ------------------------------------------------------------- */

async function handleSave(event) {
  event.preventDefault();
  if (state.saving) return;

  for (const key of NUMERIC_KEYS) state.touched.add(key);
  recalc({ showAll: true });

  if (!state.validation?.valid) {
    toast('Проверьте выделенные поля', 'error');
    const firstKey = NUMERIC_KEYS.find((key) => state.validation.errors[key]);
    if (firstKey) els[firstKey].focus();
    return;
  }

  state.saving = true;
  els.saveBtn.classList.add('is-loading');
  els.saveBtnLabel.textContent = 'Сохраняем…';
  recalc();

  try {
    const raw = readForm();
    const data = await api.saveCalculation({
      productId: raw.productId,
      productName: raw.productName,
      materialsCost: raw.materialsCost,
      laborCost: raw.laborCost,
      packagingCost: raw.packagingCost,
      overheadPercent: raw.overheadPercent,
      batchSize: raw.batchSize,
      unitPrice: raw.unitPrice,
      materials: state.selectedMaterials.map((material) => ({
        materialId:
          material.materialId ?? (material.id > 0 ? material.id : null),
        name: material.name,
        unit: material.unit,
        price: material.price,
        qty: material.qty,
      })),
      note: raw.note,
    });

    toast(`Расчёт «${data.item.productName}» сохранён`, 'success');

    try {
      await loadHistory();
    } catch {
      toast('Расчёт сохранён, но историю не удалось обновить', 'error');
    }
  } catch (error) {
    toast(error.message || 'Не удалось сохранить расчёт', 'error');
  } finally {
    state.saving = false;
    els.saveBtn.classList.remove('is-loading');
    els.saveBtnLabel.textContent = 'Сохранить расчёт';
    recalc();
  }
}

/* История ---------------------------------------------------------------- */

function hasActiveHistoryFilters() {
  const filters = state.historyFilters;
  return Boolean(
    filters.q || filters.dateFrom || filters.dateTo || filters.onlyLoss,
  );
}

function readHistoryFilters() {
  state.historyFilters = {
    q: els.historySearch.value.trim(),
    dateFrom: els.historyDateFrom.value,
    dateTo: els.historyDateTo.value,
    onlyLoss: els.historyOnlyLoss.checked,
  };
}

async function loadHistory({ append = false } = {}) {
  const requestId = ++state.historyRequestId;
  const filters = { ...state.historyFilters };
  const offset = append ? state.history.length : 0;

  state.historyLoading = true;
  els.historyBody.setAttribute('aria-busy', 'true');
  els.historyMoreBtn.disabled = true;

  try {
    const data = await api.getCalculations({
      limit: HISTORY_PAGE_SIZE,
      offset,
      q: filters.q,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      onlyLoss: filters.onlyLoss,
    });

    if (requestId !== state.historyRequestId) return;

    const existing = append ? state.history : [];
    const seen = new Set(existing.map((item) => item.id));
    const additions = data.items.filter((item) => !seen.has(item.id));
    const items = [...existing, ...additions];

    state.history = items;
    state.historyTotal = data.total;
    state.historyHasMore = data.hasMore;
    renderHistory(items, data.total);
  } finally {
    if (requestId === state.historyRequestId) {
      state.historyLoading = false;
      els.historyBody.setAttribute('aria-busy', 'false');
      els.historyMoreBtn.disabled = false;
    }
  }
}

async function refreshHistory(options = {}) {
  try {
    await loadHistory(options);
  } catch (error) {
    toast(error.message || 'Не удалось загрузить историю', 'error');
  }
}

function renderHistory(items, total) {
  const filtersActive = hasActiveHistoryFilters();

  els.historyBody.replaceChildren();
  els.historyCount.textContent = int(total);
  els.historyEmpty.hidden = items.length > 0;
  historyTable.hidden = items.length === 0;
  els.clearHistoryBtn.disabled = total === 0 && !filtersActive;

  els.historyMore.hidden = !state.historyHasMore;
  els.historyMoreBtn.disabled = state.historyLoading;
  els.historyMoreHint.textContent = state.historyHasMore
    ? `Показано ${int(items.length)} из ${int(total)}`
    : '';

  if (items.length === 0) {
    els.historyEmptyTitle.textContent = filtersActive
      ? 'Ничего не найдено'
      : 'Пока нет сохранённых расчётов';
    els.historyEmptyText.textContent = filtersActive
      ? 'Измените запрос или сбросьте фильтры.'
      : 'Заполните параметры партии и нажмите «Сохранить расчёт».';
  }

  for (const item of items) {
    const row = document.createElement('tr');

    const dateCell = document.createElement('td');
    dateCell.className = 'table-date';
    dateCell.dataset.label = 'Дата';
    dateCell.textContent = formatDate(item.createdAt);
    row.append(dateCell);

    const productCell = document.createElement('td');
    productCell.dataset.label = 'Товар';
    const productWrap = document.createElement('div');
    productWrap.className = 'history-product';
    const productName = document.createElement('strong');
    productName.textContent = item.productName;
    productName.title = item.productName;
    productWrap.append(productName);
    if (item.note) {
      const note = document.createElement('span');
      note.className = 'history-note';
      note.textContent = item.note;
      note.title = item.note;
      productWrap.append(note);
    }
    productCell.append(productWrap);
    row.append(productCell);

    const batchCell = document.createElement('td');
    batchCell.className = 'cell-mono';
    batchCell.dataset.label = 'Партия';
    batchCell.textContent = `${int(item.batchSize)} шт`;
    row.append(batchCell);

    const unitCostCell = document.createElement('td');
    unitCostCell.className = 'cell-mono';
    unitCostCell.dataset.label = 'Себестоимость ед.';
    unitCostCell.textContent = money(item.unitCost);
    row.append(unitCostCell);

    const priceCell = document.createElement('td');
    priceCell.className = 'cell-mono';
    priceCell.dataset.label = 'Цена';
    priceCell.textContent = money(item.unitPrice);
    row.append(priceCell);

    const profitCell = document.createElement('td');
    profitCell.className = 'profit-cell';
    profitCell.dataset.label = 'Прибыль партии';
    profitCell.textContent = money(item.batchProfit);
    if (item.batchProfit > 0.004) profitCell.classList.add('is-positive');
    else if (item.batchProfit < -0.004) profitCell.classList.add('is-negative');
    row.append(profitCell);

    const marginCell = document.createElement('td');
    marginCell.dataset.label = 'Маржа';
    const marginPill = document.createElement('span');
    const margin = item.marginPercent;
    marginPill.className = 'margin-pill';
    if (margin === null) {
      marginPill.classList.add('is-neutral');
      marginPill.textContent = '—';
    } else if (margin > 0.004) {
      marginPill.classList.add('is-positive');
      marginPill.textContent = percent(margin);
    } else if (margin < -0.004) {
      marginPill.classList.add('is-negative');
      marginPill.textContent = percent(margin);
    } else {
      marginPill.classList.add('is-neutral');
      marginPill.textContent = percent(margin);
    }
    marginCell.append(marginPill);
    row.append(marginCell);

    const actionsCell = document.createElement('td');
    actionsCell.className = 'row-actions-cell';
    actionsCell.dataset.label = 'Действия';
    const actions = document.createElement('div');
    actions.className = 'row-actions';

    const loadButton = document.createElement('button');
    loadButton.type = 'button';
    loadButton.className = 'icon-btn';
    loadButton.dataset.action = 'load';
    loadButton.dataset.id = String(item.id);
    loadButton.title = 'Загрузить расчёт в форму';
    loadButton.setAttribute('aria-label', `Загрузить расчёт «${item.productName}»`);
    loadButton.innerHTML = ICONS.load;

    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'icon-btn icon-btn--danger';
    deleteButton.dataset.action = 'delete';
    deleteButton.dataset.id = String(item.id);
    deleteButton.title = 'Удалить расчёт';
    deleteButton.setAttribute('aria-label', `Удалить расчёт «${item.productName}»`);
    deleteButton.innerHTML = ICONS.trash;

    actions.append(loadButton, deleteButton);
    actionsCell.append(actions);
    row.append(actionsCell);

    els.historyBody.append(row);
  }
}

/* Справочники ------------------------------------------------------------ */

async function fetchCatalogs() {
  const [materialsData, productsData] = await Promise.all([
    api.getMaterials(),
    api.getProducts(),
  ]);

  return {
    materials: materialsData.items,
    products: productsData.items,
  };
}

function applyCatalogs({ materials, products }) {
  state.materials = materials;
  state.products = products;

  els.materialsTabCount.textContent = String(materials.length);
  els.productsTabCount.textContent = String(products.length);
  renderProductOptions();
}

async function refreshCatalogs() {
  const data = await fetchCatalogs();
  applyCatalogs(data);
  return data;
}

function renderProductOptions() {
  const current = els.productSelect.value;
  const fragment = document.createDocumentFragment();

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Без привязки к товару';
  fragment.append(placeholder);

  for (const product of state.products) {
    const option = document.createElement('option');
    option.value = String(product.id);
    option.textContent = product.sku
      ? `${product.name} · ${product.sku}`
      : product.name;
    fragment.append(option);
  }

  els.productSelect.replaceChildren(fragment);

  if (current && state.products.some((p) => String(p.id) === current)) {
    els.productSelect.value = current;
  } else {
    els.productSelect.value = '';
  }
}

function mergeCatalogSelection() {
  for (const [id, entry] of state.dialogSelection) {
    const material = state.materials.find((item) => item.id === id);
    if (!material) continue;

    entry.name = material.name;
    entry.unit = material.unit;
    entry.price = material.price;
    entry.category = material.category;
  }
}

function setCatalogLoading(loading) {
  state.catalogLoading = loading;
  els.catalogDialog.classList.toggle('is-refreshing', loading);
  els.materialsList.setAttribute('aria-busy', String(loading));
  els.productsList.setAttribute('aria-busy', String(loading));
  els.applyMaterialsBtn.disabled = loading;
}

async function openCatalog() {
  state.dialogSelection = new Map(
    state.selectedMaterials.map((material) => [
      material.id,
      { ...material, qty: material.qty },
    ]),
  );

  els.materialsSearch.value = '';
  switchTab('materials');
  renderCatalogMaterials();
  renderCatalogProducts();

  if (!els.catalogDialog.open) {
    els.catalogDialog.showModal();
    document.body.classList.add('dialog-open');
    window.setTimeout(() => els.materialsSearch.focus(), 60);
  }

  const requestId = ++state.catalogRequestId;
  const revision = state.catalogRevision;
  setCatalogLoading(true);

  try {
    const data = await fetchCatalogs();

    if (requestId !== state.catalogRequestId) return;

    if (state.catalogRevision === revision) {
      applyCatalogs(data);
      mergeCatalogSelection();
    }
  } catch {
    if (requestId !== state.catalogRequestId) return;
    toast('Не удалось обновить справочник', 'error');
  } finally {
    if (requestId === state.catalogRequestId) {
      setCatalogLoading(false);
      renderCatalogMaterials();
      renderCatalogProducts();
    }
  }
}

function closeCatalog() {
  if (els.catalogDialog.open) els.catalogDialog.close();
  document.body.classList.remove('dialog-open');
}

function switchTab(name) {
  state.activeTab = name;

  for (const button of tabButtons) {
    const active = button.dataset.tab === name;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  }

  els.tabMaterials.hidden = name !== 'materials';
  els.tabProducts.hidden = name !== 'products';
}

function updateCatalogTotal() {
  let total = 0;

  for (const [id, entry] of state.dialogSelection) {
    const material = state.materials.find((item) => item.id === id);
    if (material && Number.isFinite(Number(entry.qty))) {
      total += Number(entry.qty) * material.price;
    }
  }

  els.materialsTotal.textContent = money(total);
}

function updateMaterialRow(row) {
  const id = Number(row.dataset.id);
  const entry = state.dialogSelection.get(id);
  const material = state.materials.find((item) => item.id === id);
  const selected = Boolean(entry);

  const check = row.querySelector('.mat-check');
  const qtyInput = row.querySelector('.mat-qty input');
  const sum = row.querySelector('.mat-sum');

  check.checked = selected;
  qtyInput.disabled = !selected;
  row.classList.toggle('is-selected', selected);
  sum.textContent =
    selected && material ? money(Number(entry.qty) * material.price) : '—';
}

function startPriceEdit(row, material) {
  if (!row || !material) return;

  const meta = row.querySelector('.mat-meta');
  if (!meta) return;

  row.classList.add('is-editing');

  const editor = document.createElement('span');
  editor.className = 'mat-price-edit';

  const input = document.createElement('input');
  input.type = 'number';
  input.className = 'mat-price-input';
  input.min = '0';
  input.step = '0.01';
  input.value = String(material.price);
  input.title = 'Enter — сохранить, Esc — отмена';
  input.setAttribute('aria-label', `Новая цена материала «${material.name}»`);

  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'icon-btn mat-price-save';
  save.dataset.action = 'save-price';
  save.dataset.id = String(material.id);
  save.title = 'Сохранить цену';
  save.setAttribute('aria-label', `Сохранить цену материала «${material.name}»`);
  save.innerHTML = ICONS.check;

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'icon-btn mat-price-cancel';
  cancel.dataset.action = 'cancel-price';
  cancel.dataset.id = String(material.id);
  cancel.title = 'Отменить изменение';
  cancel.setAttribute(
    'aria-label',
    `Отменить изменение цены материала «${material.name}»`,
  );
  cancel.innerHTML = ICONS.x;

  editor.append(input, save, cancel);
  meta.replaceChildren(editor);

  input.focus();
  input.select();
}

async function savePriceEdit(row, material) {
  const input = row?.querySelector('.mat-price-input');
  if (!input || !material) return;

  const raw = input.value.trim().replace(',', '.');
  const price = Number(raw);

  if (raw === '' || !Number.isFinite(price) || price < 0 || price > 1_000_000_000) {
    toast('Цена должна быть неотрицательным числом', 'error');
    input.focus();
    input.select();
    return;
  }

  if (price === material.price) {
    renderCatalogMaterials();
    return;
  }

  const save = row.querySelector('[data-action="save-price"]');
  const cancel = row.querySelector('[data-action="cancel-price"]');

  input.disabled = true;
  if (save) save.disabled = true;
  if (cancel) cancel.disabled = true;
  row.classList.add('is-saving');

  try {
    const data = await api.updateMaterial(material.id, { price });
    const updated = data.item;

    state.catalogRevision += 1;

    const index = state.materials.findIndex((item) => item.id === material.id);
    if (index !== -1) state.materials[index] = updated;

    const entry = state.dialogSelection.get(material.id);
    if (entry) {
      entry.name = updated.name;
      entry.unit = updated.unit;
      entry.price = updated.price;
      entry.category = updated.category;
    }

    const selected = state.selectedMaterials.find(
      (item) => item.id === material.id,
    );

    if (selected) {
      selected.price = updated.price;
      const total = state.selectedMaterials.reduce(
        (sum, item) => sum + item.qty * item.price,
        0,
      );
      els.materialsCost.value = String(round(total, 2));
      renderChips();
      recalc();
    }

    renderCatalogMaterials();
    toast('Цена обновлена', 'success');
  } catch (error) {
    row.classList.remove('is-saving');
    input.disabled = false;
    if (save) save.disabled = false;
    if (cancel) cancel.disabled = false;

    if (error.status === 404) {
      try {
        await refreshCatalogs();
        renderCatalogMaterials();
      } catch {
        // Список обновится при следующем открытии справочника.
      }
    } else {
      input.focus();
      input.select();
    }

    toast(error.message || 'Не удалось обновить цену', 'error');
  }
}

function renderCatalogMaterials() {
  const query = els.materialsSearch.value.trim().toLowerCase();
  const materials = state.materials.filter((material) => {
    if (!query) return true;
    return (
      material.name.toLowerCase().includes(query) ||
      String(material.category).toLowerCase().includes(query)
    );
  });

  els.materialsList.replaceChildren();

  if (materials.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'catalog-empty';
    empty.textContent = state.materials.length
      ? 'Материалы не найдены. Попробуйте другой запрос.'
      : 'В справочнике пока нет материалов. Добавьте первый ниже.';
    els.materialsList.append(empty);
    updateCatalogTotal();
    return;
  }

  for (const material of materials) {
    const selected = state.dialogSelection.has(material.id);
    const entry = state.dialogSelection.get(material.id);
    const row = document.createElement('div');
    row.className = 'mat-row';
    row.dataset.id = String(material.id);
    if (selected) row.classList.add('is-selected');

    const check = document.createElement('input');
    check.type = 'checkbox';
    check.className = 'mat-check';
    check.checked = selected;
    check.setAttribute('aria-label', `Выбрать материал «${material.name}»`);

    const info = document.createElement('div');
    info.className = 'mat-info';

    const name = document.createElement('span');
    name.className = 'mat-name';
    name.textContent = material.name;
    name.title = material.name;

    const meta = document.createElement('span');
    meta.className = 'mat-meta';
    meta.textContent = `${material.unit} · ${material.category} · ${money(material.price)} за ${material.unit}`;

    info.append(name, meta);

    const price = document.createElement('span');
    price.className = 'mat-price';
    price.textContent = `${money(material.price)} / ${material.unit}`;

    const qtyWrap = document.createElement('span');
    qtyWrap.className = 'mat-qty';
    const qtyInput = document.createElement('input');
    qtyInput.type = 'number';
    qtyInput.min = '0';
    qtyInput.step = '0.001';
    qtyInput.value = selected ? String(entry.qty) : '1';
    qtyInput.disabled = !selected;
    qtyInput.setAttribute('aria-label', `Количество «${material.name}»`);
    qtyWrap.append(qtyInput);

    const sum = document.createElement('span');
    sum.className = 'mat-sum';
    sum.textContent = selected
      ? money(Number(entry.qty) * material.price)
      : '—';

    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'icon-btn mat-edit';
    edit.dataset.action = 'edit-price';
    edit.dataset.id = String(material.id);
    edit.title = 'Изменить цену';
    edit.setAttribute('aria-label', `Изменить цену материала «${material.name}»`);
    edit.innerHTML = ICONS.edit;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'icon-btn icon-btn--danger mat-del';
    remove.dataset.action = 'delete-material';
    remove.dataset.id = String(material.id);
    remove.title = 'Удалить материал из справочника';
    remove.setAttribute('aria-label', `Удалить материал «${material.name}»`);
    remove.innerHTML = ICONS.trash;

    const actions = document.createElement('div');
    actions.className = 'mat-actions';
    actions.append(edit, remove);

    row.append(check, info, price, qtyWrap, sum, actions);
    els.materialsList.append(row);
  }

  updateCatalogTotal();
}

function renderCatalogProducts() {
  els.productsList.replaceChildren();

  if (state.products.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'catalog-empty';
    empty.textContent = 'В справочнике пока нет продукции. Добавьте первый товар ниже.';
    els.productsList.append(empty);
    return;
  }

  for (const product of state.products) {
    const row = document.createElement('div');
    row.className = 'product-row';

    const main = document.createElement('div');
    main.title = product.description || product.name;

    const name = document.createElement('span');
    name.className = 'product-row__name';
    name.textContent = product.name;

    const meta = document.createElement('span');
    meta.className = 'product-row__meta';
    const parts = [product.sku || 'без артикула', product.unit];
    if (product.description) parts.push(product.description);
    meta.textContent = parts.join(' · ');

    main.append(name, meta);

    const price = document.createElement('span');
    price.className = 'product-row__price';
    price.textContent =
      product.defaultPrice === null ? 'цена не задана' : money(product.defaultPrice);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'icon-btn icon-btn--danger';
    remove.dataset.action = 'delete-product';
    remove.dataset.id = String(product.id);
    remove.title = 'Удалить товар';
    remove.setAttribute('aria-label', `Удалить товар «${product.name}»`);
    remove.innerHTML = ICONS.trash;

    row.append(main, price, remove);
    els.productsList.append(row);
  }
}

/* Обработчики ------------------------------------------------------------ */

function bindEvents() {
  els.calcForm.addEventListener('submit', handleSave);

  for (const key of NUMERIC_KEYS) {
    const input = els[key];

    input.addEventListener('input', () => {
      state.touched.add(key);

      if (key === 'materialsCost' && state.selectedMaterials.length > 0) {
        state.selectedMaterials = [];
        renderChips();
      }

      recalc();
    });

    input.addEventListener('blur', () => {
      state.touched.add(key);
      recalc();
    });
  }

  els.productSelect.addEventListener('change', () => {
    const product = state.products.find(
      (item) => String(item.id) === els.productSelect.value,
    );

    if (product) {
      els.productName.value = product.name;
      if (product.defaultPrice !== null && product.defaultPrice !== undefined) {
        els.unitPrice.value = String(product.defaultPrice);
      }
    }

    recalc();
  });

  els.demoBtn.addEventListener('click', async () => {
    try {
      const demo = await api.getDemo();
      applyDemo(demo);
    } catch (error) {
      toast(error.message || 'Не удалось загрузить демо-данные', 'error');
    }
  });

  els.resetBtn.addEventListener('click', resetForm);

  els.materialChips.addEventListener('click', (event) => {
    const button = event.target.closest('.chip__remove');
    if (!button) return;

    const id = Number(button.dataset.id);
    state.selectedMaterials = state.selectedMaterials.filter(
      (material) => material.id !== id,
    );

    const total = state.selectedMaterials.reduce(
      (sum, material) => sum + material.qty * material.price,
      0,
    );
    els.materialsCost.value = state.selectedMaterials.length
      ? String(round(total, 2))
      : '';

    renderChips();
    recalc();
  });

  els.openCatalogBtn.addEventListener('click', openCatalog);
  els.closeCatalogBtn.addEventListener('click', closeCatalog);

  els.catalogDialog.addEventListener('click', (event) => {
    if (event.target === els.catalogDialog) closeCatalog();
  });

  els.catalogDialog.addEventListener('close', () => {
    document.body.classList.remove('dialog-open');
  });

  for (const button of tabButtons) {
    button.addEventListener('click', () => switchTab(button.dataset.tab));
  }

  els.materialsSearch.addEventListener('input', renderCatalogMaterials);

  els.materialsList.addEventListener('change', (event) => {
    if (!event.target.matches('.mat-check')) return;

    const row = event.target.closest('.mat-row');
    const id = Number(row.dataset.id);
    const material = state.materials.find((item) => item.id === id);
    if (!material) return;

    const qtyInput = row.querySelector('.mat-qty input');

    if (event.target.checked) {
      let qty = Number(qtyInput.value);
      if (!Number.isFinite(qty) || qty <= 0) {
        qty = 1;
        qtyInput.value = '1';
      }
      state.dialogSelection.set(id, { ...material, qty });
    } else {
      state.dialogSelection.delete(id);
    }

    updateMaterialRow(row);
    updateCatalogTotal();
  });

  els.materialsList.addEventListener('input', (event) => {
    if (!event.target.matches('.mat-qty input')) return;

    const row = event.target.closest('.mat-row');
    const id = Number(row.dataset.id);
    const material = state.materials.find((item) => item.id === id);
    if (!material) return;

    const qty = Number(event.target.value);
    state.dialogSelection.set(id, {
      ...material,
      qty: Number.isFinite(qty) && qty >= 0 ? qty : 0,
    });

    updateMaterialRow(row);
    updateCatalogTotal();
  });

  els.materialsList.addEventListener('click', async (event) => {
    const editButton = event.target.closest('[data-action="edit-price"]');
    if (editButton) {
      const id = Number(editButton.dataset.id);
      const material = state.materials.find((item) => item.id === id);
      if (!material) return;

      const editingRow = els.materialsList.querySelector('.mat-row.is-editing');
      if (editingRow && Number(editingRow.dataset.id) !== id) {
        renderCatalogMaterials();
      }

      const row = els.materialsList.querySelector(`.mat-row[data-id="${id}"]`);
      if (row) startPriceEdit(row, material);
      return;
    }

    const saveButton = event.target.closest('[data-action="save-price"]');
    if (saveButton) {
      const row = saveButton.closest('.mat-row');
      const id = Number(row?.dataset.id);
      const material = state.materials.find((item) => item.id === id);
      if (row && material) await savePriceEdit(row, material);
      return;
    }

    const cancelButton = event.target.closest('[data-action="cancel-price"]');
    if (cancelButton) {
      renderCatalogMaterials();
      return;
    }
  });

  els.materialsList.addEventListener('keydown', async (event) => {
    if (!event.target.matches('.mat-price-input')) return;

    if (event.key === 'Enter') {
      event.preventDefault();
      const row = event.target.closest('.mat-row');
      const id = Number(row?.dataset.id);
      const material = state.materials.find((item) => item.id === id);
      if (row && material) await savePriceEdit(row, material);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      renderCatalogMaterials();
    }
  });

  els.materialsList.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action="delete-material"]');
    if (!button) return;

    const id = Number(button.dataset.id);
    const material = state.materials.find((item) => item.id === id);
    if (!material) return;

    if (!window.confirm(`Удалить материал «${material.name}» из справочника?`)) {
      return;
    }

    try {
      await api.deleteMaterial(id);
      state.catalogRevision += 1;
      state.dialogSelection.delete(id);

      const wasSelected = state.selectedMaterials.some(
        (item) => item.id === id,
      );

      if (wasSelected) {
        state.selectedMaterials = state.selectedMaterials.filter(
          (item) => item.id !== id,
        );
        const total = state.selectedMaterials.reduce(
          (sum, item) => sum + item.qty * item.price,
          0,
        );
        els.materialsCost.value = state.selectedMaterials.length
          ? String(round(total, 2))
          : '';
        renderChips();
      }

      await refreshCatalogs();
      renderCatalogMaterials();
      recalc();
      toast('Материал удалён', 'success');
    } catch (error) {
      toast(error.message || 'Не удалось удалить материал', 'error');
    }
  });

  els.clearSelectionBtn.addEventListener('click', () => {
    state.dialogSelection.clear();
    renderCatalogMaterials();
  });

  els.applyMaterialsBtn.addEventListener('click', () => {
    const chosen = [];
    let total = 0;

    for (const [id, entry] of state.dialogSelection) {
      const material = state.materials.find((item) => item.id === id);
      const qty = Number(entry.qty);

      if (!material || !Number.isFinite(qty) || qty <= 0) continue;

      chosen.push({ ...material, qty });
      total += qty * material.price;
    }

    if (chosen.length === 0) {
      toast('Выберите хотя бы один материал', 'error');
      return;
    }

    state.selectedMaterials = chosen;
    els.materialsCost.value = String(round(total, 2));
    renderChips();
    recalc();
    closeCatalog();
    toast(
      `Добавлено ${chosen.length} поз. на ${money(total)}`,
      'success',
    );
  });

  els.addMaterialForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);

    const name = String(data.get('name') || '').trim();
    const price = Number(String(data.get('price') || '').replace(',', '.'));
    const unit = String(data.get('unit') || 'шт').trim() || 'шт';
    const category = String(data.get('category') || 'Прочее').trim() || 'Прочее';

    if (!name) {
      toast('Укажите название материала', 'error');
      return;
    }

    if (!Number.isFinite(price) || price < 0) {
      toast('Укажите корректную цену материала', 'error');
      return;
    }

    try {
      await api.addMaterial({ name, unit, price, category });
      state.catalogRevision += 1;
      await refreshCatalogs();
      form.reset();
      renderCatalogMaterials();
      toast('Материал добавлен в справочник', 'success');
    } catch (error) {
      toast(error.message || 'Не удалось добавить материал', 'error');
    }
  });

  els.productsList.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action="delete-product"]');
    if (!button) return;

    const id = Number(button.dataset.id);
    const product = state.products.find((item) => item.id === id);
    if (!product) return;

    if (!window.confirm(`Удалить товар «${product.name}»?`)) return;

    try {
      await api.deleteProduct(id);
      state.catalogRevision += 1;
      if (els.productSelect.value === String(id)) {
        els.productSelect.value = '';
      }
      await refreshCatalogs();
      renderCatalogProducts();
      recalc();
      toast('Товар удалён', 'success');
    } catch (error) {
      toast(error.message || 'Не удалось удалить товар', 'error');
    }
  });

  els.addProductForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);

    const name = String(data.get('name') || '').trim();
    const sku = String(data.get('sku') || '').trim();
    const unit = String(data.get('unit') || 'шт').trim() || 'шт';
    const priceRaw = String(data.get('defaultPrice') || '').trim();
    const defaultPrice = priceRaw === '' ? null : Number(priceRaw.replace(',', '.'));

    if (!name) {
      toast('Укажите название товара', 'error');
      return;
    }

    if (defaultPrice !== null && (!Number.isFinite(defaultPrice) || defaultPrice < 0)) {
      toast('Укажите корректную цену товара', 'error');
      return;
    }

    try {
      await api.addProduct({ name, sku: sku || null, unit, defaultPrice });
      state.catalogRevision += 1;
      await refreshCatalogs();
      form.reset();
      renderCatalogProducts();
      toast('Товар добавлен в справочник', 'success');
    } catch (error) {
      toast(error.message || 'Не удалось добавить товар', 'error');
    }
  });

  els.historySearch.addEventListener('input', () => {
    window.clearTimeout(state.historySearchTimer);
    state.historySearchTimer = window.setTimeout(() => {
      readHistoryFilters();
      refreshHistory();
    }, 250);
  });

  els.historyDateFrom.addEventListener('change', () => {
    readHistoryFilters();
    refreshHistory();
  });

  els.historyDateTo.addEventListener('change', () => {
    readHistoryFilters();
    refreshHistory();
  });

  els.historyOnlyLoss.addEventListener('change', () => {
    readHistoryFilters();
    refreshHistory();
  });

  els.historyResetBtn.addEventListener('click', () => {
    els.historySearch.value = '';
    els.historyDateFrom.value = '';
    els.historyDateTo.value = '';
    els.historyOnlyLoss.checked = false;
    readHistoryFilters();
    refreshHistory();
  });

  els.historyMoreBtn.addEventListener('click', () => {
    if (state.historyLoading || !state.historyHasMore) return;
    refreshHistory({ append: true });
  });

  els.historyBody.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;

    const id = Number(button.dataset.id);
    const item = state.history.find((calculation) => calculation.id === id);

    if (button.dataset.action === 'load' && item) {
      applyCalculation(item);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast('Расчёт загружен в форму', 'info');
      return;
    }

    if (button.dataset.action === 'delete') {
      if (!window.confirm(`Удалить расчёт «${item?.productName ?? ''}»?`)) {
        return;
      }

      try {
        await api.deleteCalculation(id);
        await loadHistory();
        toast('Расчёт удалён', 'success');
      } catch (error) {
        toast(error.message || 'Не удалось удалить расчёт', 'error');
      }
    }
  });

  els.clearHistoryBtn.addEventListener('click', async () => {
    if (state.history.length === 0) {
      toast('История уже пуста', 'info');
      return;
    }

    if (
      !window.confirm(
        'Удалить все сохранённые расчёты? Это действие нельзя отменить.',
      )
    ) {
      return;
    }

    try {
      await api.clearCalculations();
      await loadHistory();
      toast('История расчётов очищена', 'success');
    } catch (error) {
      toast(error.message || 'Не удалось очистить историю', 'error');
    }
  });
}

/* Запуск ----------------------------------------------------------------- */

async function checkHealth() {
  try {
    await api.health();
    els.dbStatus.classList.add('is-online');
    els.dbStatus.title = 'Локальная база SQLite подключена';
  } catch {
    els.dbStatus.classList.add('is-offline');
    els.dbStatus.title = 'Нет связи с сервером';
    const label = els.dbStatus.querySelector('span:last-child');
    if (label) label.textContent = 'Нет связи';
  }
}

async function init() {
  bindEvents();

  const [catalogsResult, historyResult, demoResult] = await Promise.allSettled([
    refreshCatalogs(),
    loadHistory(),
    api.getDemo(),
  ]);

  if (catalogsResult.status === 'rejected') {
    toast('Не удалось загрузить справочники', 'error');
  }

  if (historyResult.status === 'rejected') {
    toast('Не удалось загрузить историю расчётов', 'error');
  }

  if (demoResult.status === 'fulfilled') {
    applyDemo(demoResult.value, { silent: true });
  } else {
    recalc();
  }

  checkHealth();
}

init();
