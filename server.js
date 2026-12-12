import http from 'node:http';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  DEFAULT_DB_PATH,
  mapCalculation,
  mapCalculationMaterial,
  mapMaterial,
  mapProduct,
  openDatabase,
} from './db.js';
import {
  DEMO_CALCULATION,
  DEMO_SELECTED_MATERIALS,
} from './demo.js';
import { calculate, round, validateInputs } from './public/js/calc.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const BODY_LIMIT = 256 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

class HttpError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function createServer({ dbPath = DEFAULT_DB_PATH } = {}) {
  const db = openDatabase(dbPath);

  const server = http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || '127.0.0.1';
      const url = new URL(req.url, `http://${host}`);
      const pathname = decodeURIComponent(url.pathname);

      if (pathname.startsWith('/api/')) {
        await handleApi(req, res, url, pathname, db);
        return;
      }

      await serveStatic(req, res, pathname);
    } catch (error) {
      handleError(error, res);
    }
  });

  server.on('close', () => {
    try {
      db.close();
    } catch {
      // База уже закрыта — это не ошибка.
    }
  });

  return server;
}

async function handleApi(req, res, url, pathname, db) {
  if (pathname === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      app: 'cost-calculator',
      database: 'sqlite',
    });
    return;
  }

  if (pathname === '/api/demo' && req.method === 'GET') {
    const materials = db
      .prepare('SELECT * FROM materials ORDER BY name COLLATE NOCASE;')
      .all()
      .map(mapMaterial);

    const selectedMaterials = DEMO_SELECTED_MATERIALS.flatMap((selected) => {
      const material = materials.find((item) => item.name === selected.name);
      return material ? [{ ...material, qty: selected.qty }] : [];
    });

    sendJson(res, 200, {
      calculation: DEMO_CALCULATION,
      selectedMaterials,
    });
    return;
  }

  if (pathname === '/api/materials') {
    if (req.method === 'GET') {
      const items = db
        .prepare(
          `SELECT * FROM materials
           ORDER BY category COLLATE NOCASE, name COLLATE NOCASE;`,
        )
        .all()
        .map(mapMaterial);
      sendJson(res, 200, { items });
      return;
    }

    if (req.method === 'POST') {
      const body = await readJson(req);
      const input = validateMaterial(body);
      assertMaterialNameUnique(db, input.name);

      const info = db
        .prepare(
          `INSERT INTO materials (name, unit, price, category)
           VALUES (?, ?, ?, ?)`,
        )
        .run(input.name, input.unit, input.price, input.category);

      const row = db
        .prepare('SELECT * FROM materials WHERE id = ?;')
        .get(Number(info.lastInsertRowid));
      sendJson(res, 201, { item: mapMaterial(row) });
      return;
    }

    throw new HttpError(405, 'Метод не поддерживается');
  }

  const materialMatch = pathname.match(/^\/api\/materials\/(\d+)$/);
  if (materialMatch) {
    const id = Number(materialMatch[1]);
    const existing = db
      .prepare('SELECT * FROM materials WHERE id = ?;')
      .get(id);
    if (!existing) throw new HttpError(404, 'Материал не найден');

    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = await readJson(req);
      const input = validateMaterial({ ...mapMaterial(existing), ...body });
      assertMaterialNameUnique(db, input.name, id);

      db.prepare(
        `UPDATE materials
         SET name = ?, unit = ?, price = ?, category = ?
         WHERE id = ?`,
      ).run(input.name, input.unit, input.price, input.category, id);

      const row = db
        .prepare('SELECT * FROM materials WHERE id = ?;')
        .get(id);
      sendJson(res, 200, { item: mapMaterial(row) });
      return;
    }

    if (req.method === 'DELETE') {
      db.prepare('DELETE FROM materials WHERE id = ?;').run(id);
      res.writeHead(204, securityHeaders());
      res.end();
      return;
    }

    throw new HttpError(405, 'Метод не поддерживается');
  }

  if (pathname === '/api/products') {
    if (req.method === 'GET') {
      const items = db
        .prepare('SELECT * FROM products ORDER BY name COLLATE NOCASE;')
        .all()
        .map(mapProduct);
      sendJson(res, 200, { items });
      return;
    }

    if (req.method === 'POST') {
      const body = await readJson(req);
      const input = validateProduct(body);
      try {
        const info = db
          .prepare(
            `INSERT INTO products (name, sku, unit, default_price, description)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .run(
            input.name,
            input.sku,
            input.unit,
            input.defaultPrice,
            input.description,
          );

        const row = db
          .prepare('SELECT * FROM products WHERE id = ?;')
          .get(Number(info.lastInsertRowid));
        sendJson(res, 201, { item: mapProduct(row) });
      } catch (error) {
        if (String(error.message).includes('UNIQUE')) {
          throw new HttpError(409, 'Товар с таким артикулом уже существует');
        }
        throw error;
      }
      return;
    }

    throw new HttpError(405, 'Метод не поддерживается');
  }

  const productMatch = pathname.match(/^\/api\/products\/(\d+)$/);
  if (productMatch) {
    const id = Number(productMatch[1]);
    const existing = db.prepare('SELECT * FROM products WHERE id = ?;').get(id);
    if (!existing) throw new HttpError(404, 'Товар не найден');

    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = await readJson(req);
      const input = validateProduct({ ...mapProduct(existing), ...body });
      try {
        db.prepare(
          `UPDATE products
           SET name = ?, sku = ?, unit = ?, default_price = ?, description = ?
           WHERE id = ?`,
        ).run(
          input.name,
          input.sku,
          input.unit,
          input.defaultPrice,
          input.description,
          id,
        );
      } catch (error) {
        if (String(error.message).includes('UNIQUE')) {
          throw new HttpError(409, 'Товар с таким артикулом уже существует');
        }
        throw error;
      }

      const row = db.prepare('SELECT * FROM products WHERE id = ?;').get(id);
      sendJson(res, 200, { item: mapProduct(row) });
      return;
    }

    if (req.method === 'DELETE') {
      db.prepare('DELETE FROM products WHERE id = ?;').run(id);
      res.writeHead(204, securityHeaders());
      res.end();
      return;
    }

    throw new HttpError(405, 'Метод не поддерживается');
  }

  if (pathname === '/api/calculations') {
    if (req.method === 'GET') {
      const requested = Number(url.searchParams.get('limit') ?? 50);
      const limit = Number.isFinite(requested)
        ? Math.min(Math.max(Math.trunc(requested), 1), 200)
        : 50;

      const requestedOffset = Number(url.searchParams.get('offset') ?? 0);
      const offset = Number.isFinite(requestedOffset)
        ? Math.min(Math.max(Math.trunc(requestedOffset), 0), 1_000_000)
        : 0;

      const q = (url.searchParams.get('q') ?? '').trim();
      const dateFrom = normalizeDateFilter(url.searchParams.get('dateFrom'));
      const dateTo = normalizeDateFilter(url.searchParams.get('dateTo'));
      const onlyLoss = ['1', 'true', 'on'].includes(
        (url.searchParams.get('onlyLoss') ?? '').toLowerCase(),
      );

      const conditions = [];
      const params = [];

      if (q) {
        conditions.push(`(
          contains_nocase(product_name, ?)
          OR contains_nocase(COALESCE(note, ''), ?)
          OR EXISTS (
            SELECT 1 FROM calculation_materials cm
            WHERE cm.calculation_id = calculations.id
              AND contains_nocase(cm.name, ?)
          )
        )`);
        params.push(q, q, q);
      }

      if (dateFrom) {
        conditions.push(`date(created_at, 'localtime') >= date(?)`);
        params.push(dateFrom);
      }

      if (dateTo) {
        conditions.push(`date(created_at, 'localtime') <= date(?)`);
        params.push(dateTo);
      }

      if (onlyLoss) {
        conditions.push('unit_profit < 0');
      }

      const where = conditions.length
        ? `WHERE ${conditions.join(' AND ')}`
        : '';

      const rows = db
        .prepare(
          `SELECT * FROM calculations
           ${where}
           ORDER BY datetime(created_at) DESC, id DESC
           LIMIT ? OFFSET ?;`,
        )
        .all(...params, limit, offset);

      const materialsByCalculation = loadMaterialsByCalculation(
        db,
        rows.map((row) => Number(row.id)),
      );

      const items = rows.map((row) =>
        mapCalculation(
          row,
          materialsByCalculation.get(Number(row.id)) ?? [],
        ),
      );

      const total = Number(
        db
          .prepare(`SELECT COUNT(*) AS n FROM calculations ${where};`)
          .get(...params).n,
      );
      sendJson(res, 200, {
        items,
        total,
        limit,
        offset,
        hasMore: offset + items.length < total,
      });
      return;
    }

    if (req.method === 'POST') {
      const body = await readJson(req);
      const { valid, errors, values } = validateInputs({
        materialsCost: body.materialsCost,
        laborCost: body.laborCost,
        packagingCost: body.packagingCost,
        overheadPercent: body.overheadPercent,
        batchSize: body.batchSize,
        unitPrice: body.unitPrice,
      });

      if (!valid) {
        throw new HttpError(422, 'Проверьте исходные данные', { errors });
      }

      let productId = null;
      if (body.productId !== undefined && body.productId !== null && body.productId !== '') {
        productId = Number(body.productId);
        if (!Number.isInteger(productId) || productId <= 0) {
          throw new HttpError(422, 'Некорректный идентификатор товара');
        }
        const product = db
          .prepare('SELECT id, name FROM products WHERE id = ?;')
          .get(productId);
        if (!product) throw new HttpError(404, 'Товар не найден');
      }

      let productName =
        typeof body.productName === 'string' ? body.productName.trim() : '';
      if (!productName && productId) {
        const product = db
          .prepare('SELECT name FROM products WHERE id = ?;')
          .get(productId);
        productName = product?.name ?? '';
      }
      if (!productName) productName = 'Без названия';
      if (productName.length > 120) {
        throw new HttpError(422, 'Название расчёта слишком длинное');
      }

      const note =
        typeof body.note === 'string' ? body.note.trim().slice(0, 500) : null;

      const materials = validateCalculationMaterials(db, body.materials);
      if (materials.length > 0) {
        values.materialsCost = round(
          materials.reduce(
            (sum, material) => sum + material.qty * material.price,
            0,
          ),
          2,
        );
      }

      const result = calculate(values);
      const createdAt = new Date().toISOString().slice(0, 19).replace('T', ' ');

      let calculationId;
      db.exec('BEGIN IMMEDIATE;');
      try {
        const info = db
          .prepare(
            `INSERT INTO calculations (
               product_id, product_name, materials_cost, labor_cost,
               packaging_cost, overhead_percent, batch_size, unit_price,
               direct_cost, overhead_cost, total_cost, unit_cost,
               unit_profit, batch_profit, margin_percent, note, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            productId,
            productName,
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
            note || null,
            createdAt,
          );

        calculationId = Number(info.lastInsertRowid);

        if (materials.length > 0) {
          const insertMaterial = db.prepare(
            `INSERT INTO calculation_materials (
               calculation_id, material_id, name, unit, qty, price,
               total_cost, position
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          );

          materials.forEach((material, index) => {
            insertMaterial.run(
              calculationId,
              material.materialId,
              material.name,
              material.unit,
              material.qty,
              material.price,
              material.totalCost,
              index,
            );
          });
        }

        db.exec('COMMIT;');
      } catch (error) {
        db.exec('ROLLBACK;');
        throw error;
      }

      const row = db
        .prepare('SELECT * FROM calculations WHERE id = ?;')
        .get(calculationId);
      const savedMaterials =
        loadMaterialsByCalculation(db, [calculationId]).get(calculationId) ?? [];
      sendJson(res, 201, { item: mapCalculation(row, savedMaterials) });
      return;
    }

    if (req.method === 'DELETE') {
      db.prepare('DELETE FROM calculations;').run();
      res.writeHead(204, securityHeaders());
      res.end();
      return;
    }

    throw new HttpError(405, 'Метод не поддерживается');
  }

  const calculationMatch = pathname.match(/^\/api\/calculations\/(\d+)$/);
  if (calculationMatch) {
    const id = Number(calculationMatch[1]);
    if (req.method === 'DELETE') {
      const info = db.prepare('DELETE FROM calculations WHERE id = ?;').run(id);
      if (Number(info.changes) === 0) {
        throw new HttpError(404, 'Расчёт не найден');
      }
      res.writeHead(204, securityHeaders());
      res.end();
      return;
    }
    throw new HttpError(405, 'Метод не поддерживается');
  }

  throw new HttpError(404, 'API-метод не найден');
}

/**
 * Загружает состав материалов для набора расчётов одним запросом.
 * Возвращает Map: id расчёта → массив позиций состава.
 */
function loadMaterialsByCalculation(db, calculationIds) {
  const result = new Map();
  if (calculationIds.length === 0) return result;

  const placeholders = calculationIds.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT * FROM calculation_materials
       WHERE calculation_id IN (${placeholders})
       ORDER BY calculation_id, position, id;`,
    )
    .all(...calculationIds);

  for (const row of rows) {
    const calculationId = Number(row.calculation_id);
    if (!result.has(calculationId)) result.set(calculationId, []);
    result.get(calculationId).push(mapCalculationMaterial(row));
  }

  return result;
}

/**
 * Проверяет и нормализует состав материалов.
 * Итоговая стоимость позиции всегда пересчитывается на сервере.
 */
function validateCalculationMaterials(db, raw) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new HttpError(422, 'Состав материалов должен быть массивом');
  }
  if (raw.length > 500) {
    throw new HttpError(422, 'Слишком много позиций в составе материалов');
  }

  const errors = {};
  const items = [];
  const knownIds = new Set(
    db.prepare('SELECT id FROM materials;').all().map((row) => Number(row.id)),
  );

  raw.forEach((entry, index) => {
    const prefix = `materials[${index}]`;

    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors[prefix] = 'Некорректная позиция состава';
      return;
    }

    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    if (!name) errors[`${prefix}.name`] = 'Укажите название материала';
    else if (name.length > 120) {
      errors[`${prefix}.name`] = 'Название материала слишком длинное';
    }

    const unit = typeof entry.unit === 'string' ? entry.unit.trim() : '';
    if (!unit) errors[`${prefix}.unit`] = 'Укажите единицу измерения';
    else if (unit.length > 20) {
      errors[`${prefix}.unit`] = 'Единица измерения слишком длинная';
    }

    const qty = Number(entry.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      errors[`${prefix}.qty`] = 'Количество должно быть больше нуля';
    } else if (qty > 1_000_000_000) {
      errors[`${prefix}.qty`] = 'Слишком большое количество';
    }

    const price = Number(entry.price);
    if (!Number.isFinite(price) || price < 0) {
      errors[`${prefix}.price`] = 'Цена должна быть неотрицательным числом';
    } else if (price > 1_000_000_000) {
      errors[`${prefix}.price`] = 'Слишком большая цена';
    }

    let materialId = null;
    if (
      entry.materialId !== undefined &&
      entry.materialId !== null &&
      entry.materialId !== ''
    ) {
      const id = Number(entry.materialId);
      if (Number.isInteger(id) && id > 0 && knownIds.has(id)) {
        materialId = id;
      }
    }

    const hasError =
      errors[`${prefix}.name`] ||
      errors[`${prefix}.unit`] ||
      errors[`${prefix}.qty`] ||
      errors[`${prefix}.price`];

    if (!hasError) {
      items.push({
        materialId,
        name,
        unit,
        qty,
        price,
        totalCost: round(qty * price, 2),
      });
    }
  });

  if (Object.keys(errors).length > 0) {
    throw new HttpError(422, 'Проверьте состав материалов', { errors });
  }

  return items;
}

function normalizeDateFilter(value) {
  if (typeof value !== 'string') return null;

  const date = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10) === date ? date : null;
}

function normalizeMaterialName(name) {
  return String(name)
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('ru-RU');
}

function assertMaterialNameUnique(db, name, excludeId = null) {
  const normalized = normalizeMaterialName(name);
  const duplicate = db
    .prepare('SELECT id, name FROM materials;')
    .all()
    .find(
      (row) =>
        Number(row.id) !== excludeId &&
        normalizeMaterialName(row.name) === normalized,
    );

  if (duplicate) {
    throw new HttpError(
      409,
      `Материал с названием «${duplicate.name}» уже есть в справочнике`,
      { name: duplicate.name },
    );
  }
}

function validateMaterial(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new HttpError(422, 'Укажите название материала');
  if (name.length > 120) {
    throw new HttpError(422, 'Название материала слишком длинное');
  }

  const unit =
    typeof body.unit === 'string' && body.unit.trim()
      ? body.unit.trim().slice(0, 20)
      : 'шт';
  const category =
    typeof body.category === 'string' && body.category.trim()
      ? body.category.trim().slice(0, 60)
      : 'Прочее';

  const price = Number(body.price);
  if (!Number.isFinite(price) || price < 0) {
    throw new HttpError(422, 'Цена материала должна быть неотрицательным числом');
  }
  if (price > 1_000_000_000) {
    throw new HttpError(422, 'Слишком большая цена материала');
  }

  return { name, unit, category, price };
}

function validateProduct(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new HttpError(422, 'Укажите название товара');
  if (name.length > 120) throw new HttpError(422, 'Название товара слишком длинное');

  let sku = null;
  if (typeof body.sku === 'string' && body.sku.trim()) {
    sku = body.sku.trim().slice(0, 40);
  }

  const unit =
    typeof body.unit === 'string' && body.unit.trim()
      ? body.unit.trim().slice(0, 20)
      : 'шт';

  let defaultPrice = null;
  if (body.defaultPrice !== undefined && body.defaultPrice !== null && body.defaultPrice !== '') {
    defaultPrice = Number(body.defaultPrice);
    if (!Number.isFinite(defaultPrice) || defaultPrice < 0) {
      throw new HttpError(422, 'Цена товара должна быть неотрицательным числом');
    }
  }

  const description =
    typeof body.description === 'string' && body.description.trim()
      ? body.description.trim().slice(0, 500)
      : null;

  return { name, sku, unit, defaultPrice, description };
}

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    throw new HttpError(405, 'Метод не поддерживается');
  }

  const relativePath = pathname === '/' ? 'index.html' : pathname.slice(1);
  const filePath = path.resolve(PUBLIC_DIR, relativePath);

  if (
    filePath !== PUBLIC_DIR &&
    !filePath.startsWith(PUBLIC_DIR + path.sep)
  ) {
    throw new HttpError(404, 'Файл не найден');
  }

  let data;
  try {
    data = await fsp.readFile(filePath);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') {
      throw new HttpError(404, 'Страница не найдена');
    }
    throw error;
  }

  const extension = path.extname(filePath).toLowerCase();
  const headers = {
    ...securityHeaders(),
    'Content-Type': MIME_TYPES[extension] || 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': 'no-cache',
  };

  res.writeHead(200, headers);
  if (req.method === 'HEAD') res.end();
  else res.end(data);
}

function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
      "img-src 'self' data:; font-src 'self'; connect-src 'self'; " +
      "base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  };
}

async function readJson(req) {
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) {
      throw new HttpError(413, 'Слишком большой запрос');
    }
    chunks.push(chunk);
  }

  if (chunks.length === 0) return {};

  const text = Buffer.concat(chunks).toString('utf8');
  try {
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed;
  } catch {
    throw new HttpError(400, 'Некорректный JSON');
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...securityHeaders(),
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function handleError(error, res) {
  if (res.headersSent) {
    res.destroy();
    return;
  }

  if (error instanceof HttpError) {
    const payload = { error: error.message };
    if (error.details) Object.assign(payload, error.details);
    sendJson(res, error.status, payload);
    return;
  }

  console.error('Необработанная ошибка сервера:', error);
  sendJson(res, 500, { error: 'Внутренняя ошибка сервера' });
}

const isMain =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  const dbPath = process.env.DB_PATH || DEFAULT_DB_PATH;
  const server = createServer({ dbPath });

  server.listen(port, host, () => {
    const address = server.address();
    console.log('');
    console.log('  Калькулятор себестоимости запущен');
    console.log(`  http://${host}:${address.port}`);
    console.log(`  База данных: ${dbPath}`);
    console.log('');
    console.log('  Остановка: Ctrl+C');
    console.log('');
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Порт ${port} занят. Укажите другой: PORT=3001 npm start`);
    } else {
      console.error(error);
    }
    process.exitCode = 1;
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 2000).unref();
    });
  }
}
