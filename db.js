import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { calculate } from './public/js/calc.js';
import {
  DEMO_HISTORY,
  DEMO_MATERIALS,
  DEMO_PRODUCTS,
} from './demo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DEFAULT_DB_PATH =
  process.env.DB_PATH || path.join(__dirname, 'data', 'calculator.db');

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS materials (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT    NOT NULL,
    unit        TEXT    NOT NULL DEFAULT 'шт',
    price       REAL    NOT NULL CHECK (price >= 0),
    category    TEXT    NOT NULL DEFAULT 'Прочее',
    created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS products (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL,
    sku           TEXT    UNIQUE,
    unit          TEXT    NOT NULL DEFAULT 'шт',
    default_price REAL    CHECK (default_price IS NULL OR default_price >= 0),
    description   TEXT,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS calculations (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id       INTEGER REFERENCES products(id) ON DELETE SET NULL,
    product_name     TEXT    NOT NULL,
    materials_cost   REAL    NOT NULL CHECK (materials_cost >= 0),
    labor_cost       REAL    NOT NULL CHECK (labor_cost >= 0),
    packaging_cost   REAL    NOT NULL CHECK (packaging_cost >= 0),
    overhead_percent REAL    NOT NULL CHECK (overhead_percent >= 0),
    batch_size       INTEGER NOT NULL CHECK (batch_size > 0),
    unit_price       REAL    NOT NULL CHECK (unit_price >= 0),
    direct_cost      REAL    NOT NULL,
    overhead_cost    REAL    NOT NULL,
    total_cost       REAL    NOT NULL,
    unit_cost        REAL    NOT NULL,
    unit_profit      REAL    NOT NULL,
    batch_profit     REAL    NOT NULL,
    margin_percent   REAL,
    note             TEXT,
    created_at       TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS calculation_materials (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    calculation_id INTEGER NOT NULL REFERENCES calculations(id) ON DELETE CASCADE,
    material_id    INTEGER REFERENCES materials(id) ON DELETE SET NULL,
    name           TEXT    NOT NULL,
    unit           TEXT    NOT NULL,
    qty            REAL    NOT NULL CHECK (qty > 0),
    price          REAL    NOT NULL CHECK (price >= 0),
    total_cost     REAL    NOT NULL CHECK (total_cost >= 0),
    position       INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX IF NOT EXISTS idx_calculations_created_at
    ON calculations (created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_materials_name
    ON materials (name);
  CREATE INDEX IF NOT EXISTS idx_calculation_materials_calculation
    ON calculation_materials (calculation_id);
`;

/**
 * Открывает (или создаёт) базу и один раз наполняет её демо-данными.
 * Флаг наполнения хранится в PRAGMA user_version, поэтому удалённые
 * пользователем записи не появляются снова после перезапуска.
 */
export function openDatabase(dbPath = DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);

  db.function('contains_nocase', (value, needle) => {
    if (value === null || value === undefined) return 0;
    const haystack = String(value).normalize('NFKC').toLocaleLowerCase('ru-RU');
    const query = String(needle ?? '')
      .normalize('NFKC')
      .toLocaleLowerCase('ru-RU');
    return haystack.includes(query) ? 1 : 0;
  });

  const version = Number(
    db.prepare('PRAGMA user_version;').get()?.user_version ?? 0,
  );

  if (version < 1) {
    seedDatabase(db);
    db.exec('PRAGMA user_version = 1;');
  }

  return db;
}

function seedDatabase(db) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const insertMaterial = db.prepare(
      `INSERT INTO materials (name, unit, price, category)
       VALUES (?, ?, ?, ?)`,
    );
    for (const material of DEMO_MATERIALS) {
      insertMaterial.run(
        material.name,
        material.unit,
        material.price,
        material.category,
      );
    }

    const insertProduct = db.prepare(
      `INSERT INTO products (name, sku, unit, default_price, description)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (const product of DEMO_PRODUCTS) {
      insertProduct.run(
        product.name,
        product.sku,
        product.unit,
        product.defaultPrice,
        product.description,
      );
    }

    const products = db
      .prepare('SELECT id, sku FROM products;')
      .all()
      .map((row) => ({ id: Number(row.id), sku: row.sku }));
    const productIdBySku = new Map(products.map((p) => [p.sku, p.id]));

    const insertCalculation = db.prepare(
      `INSERT INTO calculations (
         product_id, product_name, materials_cost, labor_cost,
         packaging_cost, overhead_percent, batch_size, unit_price,
         direct_cost, overhead_cost, total_cost, unit_cost,
         unit_profit, batch_profit, margin_percent, note, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const demo of DEMO_HISTORY) {
      const values = {
        materialsCost: demo.materialsCost,
        laborCost: demo.laborCost,
        packagingCost: demo.packagingCost,
        overheadPercent: demo.overheadPercent,
        batchSize: demo.batchSize,
        unitPrice: demo.unitPrice,
      };
      const result = calculate(values);

      insertCalculation.run(
        productIdBySku.get(demo.productSku) ?? null,
        demo.productName,
        values.materialsCost,
        values.laborCost,
        values.packagingCost,
        values.overheadPercent,
        values.batchSize,
        values.unitPrice,
        result.directCost,
        result.overheadCost,
        result.totalCost,
        result.unitCost,
        result.unitProfit,
        result.batchProfit,
        result.marginPercent,
        demo.note,
        demo.createdAt,
      );
    }

    db.exec('COMMIT;');
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}

export function mapMaterial(row) {
  return {
    id: Number(row.id),
    name: row.name,
    unit: row.unit,
    price: row.price,
    category: row.category,
    createdAt: row.created_at,
  };
}

export function mapProduct(row) {
  return {
    id: Number(row.id),
    name: row.name,
    sku: row.sku,
    unit: row.unit,
    defaultPrice: row.default_price,
    description: row.description,
    createdAt: row.created_at,
  };
}

export function mapCalculation(row, materials = []) {
  return {
    id: Number(row.id),
    productId: row.product_id == null ? null : Number(row.product_id),
    productName: row.product_name,
    materialsCost: row.materials_cost,
    laborCost: row.labor_cost,
    packagingCost: row.packaging_cost,
    overheadPercent: row.overhead_percent,
    batchSize: Number(row.batch_size),
    unitPrice: row.unit_price,
    directCost: row.direct_cost,
    overheadCost: row.overhead_cost,
    totalCost: row.total_cost,
    unitCost: row.unit_cost,
    unitProfit: row.unit_profit,
    batchProfit: row.batch_profit,
    marginPercent: row.margin_percent,
    note: row.note,
    createdAt: row.created_at,
    materials,
  };
}

export function mapCalculationMaterial(row) {
  return {
    id: Number(row.id),
    calculationId: Number(row.calculation_id),
    materialId: row.material_id == null ? null : Number(row.material_id),
    name: row.name,
    unit: row.unit,
    qty: row.qty,
    price: row.price,
    totalCost: row.total_cost,
  };
}
