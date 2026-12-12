/**
 * Демонстрационные данные: справочники, пример расчёта и история.
 * Используются при первом создании базы и кнопкой «Демо-данные».
 */

export const DEMO_PRODUCTS = [
  {
    name: 'Круассан классический',
    sku: 'CR-001',
    unit: 'шт',
    defaultPrice: 89,
    description: 'Слоёный круассан на сливочном масле, вес 70 г',
  },
  {
    name: 'Багет французский',
    sku: 'BG-014',
    unit: 'шт',
    defaultPrice: 120,
    description: 'Багет на закваске, вес 250 г',
  },
  {
    name: 'Печенье овсяное',
    sku: 'CK-207',
    unit: 'шт',
    defaultPrice: 65,
    description: 'Овсяное печенье с изюмом, вес 45 г',
  },
  {
    name: 'Набор подарочный',
    sku: 'GIFT-01',
    unit: 'набор',
    defaultPrice: 449,
    description: 'Подарочный набор из трёх видов выпечки',
  },
];

export const DEMO_MATERIALS = [
  { name: 'Мука пшеничная в/с', unit: 'кг', price: 62, category: 'Сырьё' },
  { name: 'Сахар-песок', unit: 'кг', price: 78, category: 'Сырьё' },
  { name: 'Масло сливочное 82,5%', unit: 'кг', price: 980, category: 'Сырьё' },
  { name: 'Дрожжи прессованные', unit: 'кг', price: 240, category: 'Сырьё' },
  { name: 'Соль поваренная', unit: 'кг', price: 18, category: 'Сырьё' },
  { name: 'Упаковка крафт-пакет', unit: 'шт', price: 9.5, category: 'Упаковка' },
  { name: 'Этикетка самоклеящаяся', unit: 'шт', price: 2.4, category: 'Упаковка' },
  { name: 'Коробка транспортная', unit: 'шт', price: 34, category: 'Логистика' },
];

/** Состав сырья для демонстрационного расчёта (сумма = 8 097 ₽). */
export const DEMO_SELECTED_MATERIALS = [
  { name: 'Мука пшеничная в/с', qty: 40 },
  { name: 'Сахар-песок', qty: 6 },
  { name: 'Масло сливочное 82,5%', qty: 5 },
  { name: 'Дрожжи прессованные', qty: 1 },
  { name: 'Соль поваренная', qty: 0.5 },
];

export const DEMO_CALCULATION = {
  productName: 'Круассан классический',
  productSku: 'CR-001',
  materialsCost: 8097,
  laborCost: 9000,
  packagingCost: 3200,
  overheadPercent: 18,
  batchSize: 500,
  unitPrice: 89,
  note: 'Демонстрационный расчёт: партия круассанов, 500 шт.',
};

export const DEMO_HISTORY = [
  {
    productSku: 'CR-001',
    productName: 'Круассан классический',
    materialsCost: 8097,
    laborCost: 9000,
    packagingCost: 3200,
    overheadPercent: 18,
    batchSize: 500,
    unitPrice: 89,
    note: 'Демонстрационный расчёт: партия круассанов, 500 шт.',
    createdAt: '2026-11-28 08:15:00',
  },
  {
    productSku: 'BG-014',
    productName: 'Багет французский',
    materialsCost: 9800,
    laborCost: 7600,
    packagingCost: 2100,
    overheadPercent: 15,
    batchSize: 300,
    unitPrice: 120,
    note: 'Пробная партия для новой точки',
    createdAt: '2026-11-30 12:40:00',
  },
  {
    productSku: 'CK-207',
    productName: 'Печенье овсяное',
    materialsCost: 6400,
    laborCost: 5200,
    packagingCost: 1800,
    overheadPercent: 22,
    batchSize: 400,
    unitPrice: 65,
    note: 'Партия перед праздниками',
    createdAt: '2026-12-02 09:05:00',
  },
  {
    productSku: 'GIFT-01',
    productName: 'Набор подарочный',
    materialsCost: 15000,
    laborCost: 12000,
    packagingCost: 6000,
    overheadPercent: 25,
    batchSize: 100,
    unitPrice: 449,
    note: 'Подарочная линейка, низкая маржа',
    createdAt: '2026-12-04 16:30:00',
  },
];
