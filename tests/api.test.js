import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from '../server.js';

let server;
let base;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), 'cost-calculator-test-'));
  server = createServer({ dbPath: path.join(tempDir, 'test.db') });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
  }
});

async function getJson(pathname) {
  const response = await fetch(base + pathname);
  const body = await response.json();
  return { response, body };
}

async function sendJson(pathname, method, payload) {
  const response = await fetch(base + pathname, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const text = await response.text();
  return {
    response,
    body: text ? JSON.parse(text) : null,
  };
}

test('healthcheck отвечает', async () => {
  const { response, body } = await getJson('/api/health');
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.database, 'sqlite');
});

test('база наполнена демонстрационными материалами и товарами', async () => {
  const materials = await getJson('/api/materials');
  assert.equal(materials.response.status, 200);
  assert.equal(materials.body.items.length, 8);
  assert.ok(materials.body.items.some((m) => m.name === 'Мука пшеничная в/с'));

  const products = await getJson('/api/products');
  assert.equal(products.response.status, 200);
  assert.equal(products.body.items.length, 4);
  assert.ok(products.body.items.some((p) => p.sku === 'CR-001'));
});

test('история расчётов содержит демо-записи с корректными формулами', async () => {
  const { response, body } = await getJson('/api/calculations');
  assert.equal(response.status, 200);
  assert.equal(body.total, 4);
  assert.equal(body.items.length, 4);

  const croissant = body.items.find((item) => item.productName === 'Круассан классический');
  assert.ok(croissant);
  assert.equal(croissant.directCost, 20297);
  assert.ok(Math.abs(croissant.totalCost - 23950.46) < 1e-9);
  assert.ok(Math.abs(croissant.unitCost - 47.90092) < 1e-9);
  assert.ok(Math.abs(croissant.batchProfit - 20549.54) < 1e-9);
  assert.ok(croissant.marginPercent > 46 && croissant.marginPercent < 47);
});

test('история фильтруется по кириллице без учёта регистра, датам и убыточности', async () => {
  const all = await getJson('/api/calculations');
  const croissant = all.body.items.find(
    (item) => item.productName === 'Круассан классический',
  );
  assert.ok(croissant);

  const byProduct = await getJson(
    `/api/calculations?q=${encodeURIComponent('КРУАССАН')}`,
  );
  assert.equal(byProduct.response.status, 200);
  assert.ok(byProduct.body.items.some((item) => item.id === croissant.id));

  const byNote = await getJson(
    `/api/calculations?q=${encodeURIComponent('ПОДАРОЧНАЯ')}`,
  );
  assert.equal(byNote.response.status, 200);
  assert.ok(
    byNote.body.items.some(
      (item) => item.productName === 'Набор подарочный',
    ),
  );

  const materialName = 'Уникальный Ингредиент Фильтра';
  const withMaterial = await sendJson('/api/calculations', 'POST', {
    productName: 'Расчёт с уникальным сырьём',
    materialsCost: 100,
    laborCost: 0,
    packagingCost: 0,
    overheadPercent: 0,
    batchSize: 10,
    unitPrice: 50,
    materials: [
      {
        name: materialName,
        unit: 'кг',
        qty: 2,
        price: 50,
      },
    ],
  });
  assert.equal(withMaterial.response.status, 201);

  const byMaterial = await getJson(
    `/api/calculations?q=${encodeURIComponent('уникальный ингредиент фильтра')}`,
  );
  assert.equal(byMaterial.response.status, 200);
  assert.ok(
    byMaterial.body.items.some(
      (item) => item.id === withMaterial.body.item.id,
    ),
  );

  const localDate = (value) => {
    const date = new Date(`${value.replace(' ', 'T')}Z`);
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-');
  };

  const day = localDate(croissant.createdAt);
  const byDate = await getJson(
    `/api/calculations?dateFrom=${day}&dateTo=${day}`,
  );
  assert.equal(byDate.response.status, 200);
  assert.ok(byDate.body.items.some((item) => item.id === croissant.id));
  assert.ok(
    byDate.body.items.every((item) => localDate(item.createdAt) === day),
  );

  const loss = await sendJson('/api/calculations', 'POST', {
    productName: 'Убыточный фильтр-тест',
    materialsCost: 1000,
    laborCost: 500,
    packagingCost: 100,
    overheadPercent: 10,
    batchSize: 10,
    unitPrice: 1,
    note: 'Уникальная заметка убыточного расчёта',
  });
  assert.equal(loss.response.status, 201);
  assert.ok(loss.body.item.unitProfit < 0);

  const onlyLoss = await getJson(
    `/api/calculations?onlyLoss=1&q=${encodeURIComponent('убыточный фильтр-тест')}`,
  );
  assert.equal(onlyLoss.response.status, 200);
  assert.equal(onlyLoss.body.total, 1);
  assert.equal(onlyLoss.body.items[0].id, loss.body.item.id);
  assert.ok(onlyLoss.body.items.every((item) => item.unitProfit < 0));

  await fetch(`${base}/api/calculations/${withMaterial.body.item.id}`, {
    method: 'DELETE',
  });
  await fetch(`${base}/api/calculations/${loss.body.item.id}`, {
    method: 'DELETE',
  });
});

test('история поддерживает пагинацию и hasMore', async () => {
  const ids = [];

  for (let index = 1; index <= 3; index += 1) {
    const created = await sendJson('/api/calculations', 'POST', {
      productName: `Пагинация Тест ${index}`,
      materialsCost: 100,
      laborCost: 0,
      packagingCost: 0,
      overheadPercent: 0,
      batchSize: 10,
      unitPrice: 50,
    });
    assert.equal(created.response.status, 201);
    ids.push(created.body.item.id);
  }

  const query = encodeURIComponent('пагинация тест');
  const first = await getJson(
    `/api/calculations?q=${query}&limit=2&offset=0`,
  );
  assert.equal(first.response.status, 200);
  assert.equal(first.body.total, 3);
  assert.equal(first.body.items.length, 2);
  assert.equal(first.body.limit, 2);
  assert.equal(first.body.offset, 0);
  assert.equal(first.body.hasMore, true);

  const second = await getJson(
    `/api/calculations?q=${query}&limit=2&offset=2`,
  );
  assert.equal(second.response.status, 200);
  assert.equal(second.body.total, 3);
  assert.equal(second.body.items.length, 1);
  assert.equal(second.body.offset, 2);
  assert.equal(second.body.hasMore, false);

  const loaded = [
    ...first.body.items.map((item) => item.id),
    ...second.body.items.map((item) => item.id),
  ];
  assert.equal(new Set(loaded).size, 3);
  for (const id of ids) assert.ok(loaded.includes(id));

  for (const id of ids) {
    await fetch(`${base}/api/calculations/${id}`, { method: 'DELETE' });
  }
});

test('демо-эндпоинт отдаёт расчёт и состав сырья', async () => {
  const { response, body } = await getJson('/api/demo');
  assert.equal(response.status, 200);
  assert.equal(body.calculation.batchSize, 500);
  assert.equal(body.selectedMaterials.length, 5);

  const sum = body.selectedMaterials.reduce(
    (acc, item) => acc + item.qty * item.price,
    0,
  );
  assert.ok(Math.abs(sum - 8097) < 1e-9);
});

test('сохранение расчёта пересчитывает формулы на сервере', async () => {
  const { response, body } = await sendJson('/api/calculations', 'POST', {
    productName: 'Тестовый товар',
    materialsCost: 1000,
    laborCost: 500,
    packagingCost: 200,
    overheadPercent: 10,
    batchSize: 100,
    unitPrice: 25,
    note: 'Проверка API',
  });

  assert.equal(response.status, 201);
  assert.equal(body.item.productName, 'Тестовый товар');
  assert.equal(body.item.directCost, 1700);
  assert.equal(body.item.overheadCost, 170);
  assert.equal(body.item.totalCost, 1870);
  assert.ok(Math.abs(body.item.unitCost - 18.7) < 1e-9);
  assert.ok(Math.abs(body.item.unitProfit - 6.3) < 1e-9);
  assert.ok(Math.abs(body.item.batchProfit - 630) < 1e-9);
  assert.ok(Math.abs(body.item.marginPercent - 25.2) < 1e-9);

  const id = body.item.id;
  const all = await getJson('/api/calculations');
  assert.equal(all.body.total, 5);

  const removed = await fetch(`${base}/api/calculations/${id}`, { method: 'DELETE' });
  assert.equal(removed.status, 204);

  const afterDelete = await getJson('/api/calculations');
  assert.equal(afterDelete.body.total, 4);
});

test('сервер принимает строки с запятой и пробелами', async () => {
  const { response, body } = await sendJson('/api/calculations', 'POST', {
    productName: 'Строковые значения',
    materialsCost: '1 000,50',
    laborCost: '500',
    packagingCost: '200',
    overheadPercent: '12,5',
    batchSize: '10',
    unitPrice: '300',
  });

  assert.equal(response.status, 201);
  assert.equal(body.item.materialsCost, 1000.5);
  assert.equal(body.item.overheadPercent, 12.5);
  assert.equal(body.item.batchSize, 10);

  await fetch(`${base}/api/calculations/${body.item.id}`, { method: 'DELETE' });
});

test('сервер отклоняет партию 0 и отрицательные значения', async () => {
  const zeroBatch = await sendJson('/api/calculations', 'POST', {
    productName: 'Ошибка',
    materialsCost: 100,
    laborCost: 100,
    packagingCost: 100,
    overheadPercent: 10,
    batchSize: 0,
    unitPrice: 50,
  });

  assert.equal(zeroBatch.response.status, 422);
  assert.ok(zeroBatch.body.errors.batchSize);

  const negative = await sendJson('/api/calculations', 'POST', {
    productName: 'Ошибка',
    materialsCost: -100,
    laborCost: 100,
    packagingCost: 100,
    overheadPercent: 10,
    batchSize: 10,
    unitPrice: 50,
  });

  assert.equal(negative.response.status, 422);
  assert.ok(negative.body.errors.materialsCost);
});

test('сохранение и восстановление состава материалов', async () => {
  const { response, body } = await sendJson('/api/calculations', 'POST', {
    productName: 'Расчёт с составом',
    materialsCost: 999999,
    laborCost: 1000,
    packagingCost: 300,
    overheadPercent: 10,
    batchSize: 50,
    unitPrice: 100,
    note: 'Состав сохранён',
    materials: [
      {
        materialId: 1,
        name: 'Мука пшеничная в/с',
        unit: 'кг',
        price: 62,
        qty: 10,
        totalCost: 1,
      },
      { name: 'Сахар-песок', unit: 'кг', price: 78, qty: 2.5 },
    ],
  });

  assert.equal(response.status, 201);
  // Сумма состава (62*10 + 78*2.5 = 815) важнее присланного materialsCost.
  assert.equal(body.item.materialsCost, 815);
  assert.equal(body.item.materials.length, 2);

  const [first, second] = body.item.materials;
  assert.equal(first.materialId, 1);
  assert.equal(first.name, 'Мука пшеничная в/с');
  assert.equal(first.unit, 'кг');
  assert.equal(first.qty, 10);
  assert.equal(first.price, 62);
  assert.equal(first.totalCost, 620); // totalCost пересчитан, а не взят из запроса
  assert.equal(second.materialId, null);
  assert.equal(second.name, 'Сахар-песок');
  assert.equal(second.totalCost, 195);

  const id = body.item.id;

  // Прямая проверка записи в SQLite.
  const db = new DatabaseSync(path.join(tempDir, 'test.db'), { readOnly: true });
  const rows = db
    .prepare(
      `SELECT * FROM calculation_materials
       WHERE calculation_id = ?
       ORDER BY position;`,
    )
    .all(id);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, 'Мука пшеничная в/с');
  assert.equal(rows[0].qty, 10);
  assert.equal(rows[0].unit, 'кг');
  assert.equal(rows[0].price, 62);
  assert.equal(rows[0].total_cost, 620);
  db.close();

  // История отдаёт состав вместе с расчётом.
  const all = await getJson('/api/calculations');
  const saved = all.body.items.find((item) => item.id === id);
  assert.ok(saved);
  assert.equal(saved.materials.length, 2);
  assert.equal(saved.materials[1].name, 'Сахар-песок');

  // Удаление расчёта каскадно удаляет его состав.
  const removed = await fetch(`${base}/api/calculations/${id}`, {
    method: 'DELETE',
  });
  assert.equal(removed.status, 204);

  const afterDb = new DatabaseSync(path.join(tempDir, 'test.db'), {
    readOnly: true,
  });
  const left = afterDb
    .prepare(
      'SELECT COUNT(*) AS n FROM calculation_materials WHERE calculation_id = ?;',
    )
    .get(id);
  assert.equal(Number(left.n), 0);
  afterDb.close();
});

test('расчёты без состава остаются совместимыми', async () => {
  const { response, body } = await sendJson('/api/calculations', 'POST', {
    productName: 'Без состава',
    materialsCost: 1000,
    laborCost: 500,
    packagingCost: 200,
    overheadPercent: 10,
    batchSize: 100,
    unitPrice: 25,
  });

  assert.equal(response.status, 201);
  assert.deepEqual(body.item.materials, []);
  assert.equal(body.item.materialsCost, 1000);

  const all = await getJson('/api/calculations');
  const demo = all.body.items.find(
    (item) => item.productName === 'Круассан классический',
  );
  assert.ok(demo);
  assert.deepEqual(demo.materials, []);
  assert.equal(demo.materialsCost, 8097);

  await fetch(`${base}/api/calculations/${body.item.id}`, { method: 'DELETE' });
});

test('некорректный состав материалов отклоняется', async () => {
  const zeroQty = await sendJson('/api/calculations', 'POST', {
    productName: 'Ошибка состава',
    materialsCost: 100,
    laborCost: 100,
    packagingCost: 100,
    overheadPercent: 10,
    batchSize: 10,
    unitPrice: 50,
    materials: [{ name: 'Мука', unit: 'кг', price: 62, qty: 0 }],
  });
  assert.equal(zeroQty.response.status, 422);
  assert.ok(zeroQty.body.errors['materials[0].qty']);

  const notArray = await sendJson('/api/calculations', 'POST', {
    productName: 'Ошибка состава',
    materialsCost: 100,
    laborCost: 100,
    packagingCost: 100,
    overheadPercent: 10,
    batchSize: 10,
    unitPrice: 50,
    materials: { name: 'Мука' },
  });
  assert.equal(notArray.response.status, 422);
  assert.equal(notArray.body.error, 'Состав материалов должен быть массивом');
});

test('удаление материала сохраняет снимок в составе расчёта', async () => {
  const createdMaterial = await sendJson('/api/materials', 'POST', {
    name: 'Временный материал',
    unit: 'кг',
    price: 50,
    category: 'Тест',
  });
  assert.equal(createdMaterial.response.status, 201);
  const materialId = createdMaterial.body.item.id;

  const saved = await sendJson('/api/calculations', 'POST', {
    productName: 'Снимок материала',
    materialsCost: 500,
    laborCost: 0,
    packagingCost: 0,
    overheadPercent: 0,
    batchSize: 10,
    unitPrice: 100,
    materials: [
      {
        materialId,
        name: 'Временный материал',
        unit: 'кг',
        price: 50,
        qty: 10,
      },
    ],
  });
  assert.equal(saved.response.status, 201);
  const calculationId = saved.body.item.id;

  const removedMaterial = await fetch(`${base}/api/materials/${materialId}`, {
    method: 'DELETE',
  });
  assert.equal(removedMaterial.status, 204);

  const all = await getJson('/api/calculations');
  const item = all.body.items.find((entry) => entry.id === calculationId);
  assert.ok(item);
  assert.equal(item.materials.length, 1);
  assert.equal(item.materials[0].materialId, null);
  assert.equal(item.materials[0].name, 'Временный материал');
  assert.equal(item.materials[0].qty, 10);
  assert.equal(item.materials[0].totalCost, 500);

  await fetch(`${base}/api/calculations/${calculationId}`, {
    method: 'DELETE',
  });
});

test('CRUD материалов работает', async () => {
  const created = await sendJson('/api/materials', 'POST', {
    name: 'Тестовый ингредиент',
    unit: 'кг',
    price: 123.45,
    category: 'Тест',
  });

  assert.equal(created.response.status, 201);
  assert.equal(created.body.item.name, 'Тестовый ингредиент');

  const id = created.body.item.id;
  const updated = await sendJson(`/api/materials/${id}`, 'PUT', {
    price: 150,
  });
  assert.equal(updated.response.status, 200);
  assert.equal(updated.body.item.price, 150);
  assert.equal(updated.body.item.name, 'Тестовый ингредиент');

  const invalid = await sendJson('/api/materials', 'POST', {
    name: '',
    price: -1,
  });
  assert.equal(invalid.response.status, 422);

  const removed = await fetch(`${base}/api/materials/${id}`, { method: 'DELETE' });
  assert.equal(removed.status, 204);

  const materials = await getJson('/api/materials');
  assert.equal(materials.body.items.length, 8);
});

test('материалы защищены от дубликатов названий без учёта регистра', async () => {
  const first = await sendJson('/api/materials', 'POST', {
    name: 'Тестовый Дубликат',
    unit: 'кг',
    price: 10,
    category: 'Тест',
  });
  assert.equal(first.response.status, 201);
  const firstId = first.body.item.id;

  const exact = await sendJson('/api/materials', 'POST', {
    name: 'Тестовый Дубликат',
    unit: 'кг',
    price: 20,
  });
  assert.equal(exact.response.status, 409);
  assert.match(exact.body.error, /уже есть в справочнике/);

  const caseAndSpaces = await sendJson('/api/materials', 'POST', {
    name: '  тестовый   дубликат ',
    unit: 'кг',
    price: 20,
  });
  assert.equal(caseAndSpaces.response.status, 409);

  const other = await sendJson('/api/materials', 'POST', {
    name: 'Другой материал',
    unit: 'кг',
    price: 5,
    category: 'Тест',
  });
  assert.equal(other.response.status, 201);
  const otherId = other.body.item.id;

  const rename = await sendJson(`/api/materials/${otherId}`, 'PUT', {
    name: 'ТЕСТОВЫЙ ДУБЛИКАТ',
  });
  assert.equal(rename.response.status, 409);

  const sameName = await sendJson(`/api/materials/${firstId}`, 'PUT', {
    name: 'Тестовый Дубликат',
    price: 15,
  });
  assert.equal(sameName.response.status, 200);
  assert.equal(sameName.body.item.price, 15);

  const yo = await sendJson('/api/materials', 'POST', {
    name: 'Ёлочный тест',
    unit: 'кг',
    price: 1,
    category: 'Тест',
  });
  assert.equal(yo.response.status, 201);

  const yoDuplicate = await sendJson('/api/materials', 'POST', {
    name: 'ёлочный тест',
    unit: 'кг',
    price: 1,
    category: 'Тест',
  });
  assert.equal(yoDuplicate.response.status, 409);

  await fetch(`${base}/api/materials/${firstId}`, { method: 'DELETE' });
  await fetch(`${base}/api/materials/${otherId}`, { method: 'DELETE' });
  await fetch(`${base}/api/materials/${yo.body.item.id}`, { method: 'DELETE' });
});

test('PUT материала только с ценой обновляет цену и сохраняет остальные поля', async () => {
  const created = await sendJson('/api/materials', 'POST', {
    name: 'Материал для цены',
    unit: 'кг',
    price: 100,
    category: 'Тест',
  });
  assert.equal(created.response.status, 201);

  const id = created.body.item.id;
  const updated = await sendJson(`/api/materials/${id}`, 'PUT', {
    price: 150,
  });
  assert.equal(updated.response.status, 200);
  assert.equal(updated.body.item.price, 150);
  assert.equal(updated.body.item.name, 'Материал для цены');
  assert.equal(updated.body.item.unit, 'кг');
  assert.equal(updated.body.item.category, 'Тест');

  const negative = await sendJson(`/api/materials/${id}`, 'PUT', {
    price: -1,
  });
  assert.equal(negative.response.status, 422);

  const missing = await sendJson('/api/materials/999999', 'PUT', {
    price: 1,
  });
  assert.equal(missing.response.status, 404);

  const listed = await getJson('/api/materials');
  const saved = listed.body.items.find((item) => item.id === id);
  assert.equal(saved.price, 150);

  await fetch(`${base}/api/materials/${id}`, { method: 'DELETE' });
});

test('изменение цены материала не меняет сохранённый расчёт', async () => {
  const material = await sendJson('/api/materials', 'POST', {
    name: 'Материал для снимка цены',
    unit: 'кг',
    price: 100,
    category: 'Тест',
  });
  assert.equal(material.response.status, 201);

  const materialId = material.body.item.id;
  const calculation = await sendJson('/api/calculations', 'POST', {
    productName: 'Расчёт со снимком цены',
    materialsCost: 200,
    laborCost: 0,
    packagingCost: 0,
    overheadPercent: 0,
    batchSize: 10,
    unitPrice: 50,
    materials: [
      {
        materialId,
        name: 'Материал для снимка цены',
        unit: 'кг',
        price: 100,
        qty: 2,
      },
    ],
  });
  assert.equal(calculation.response.status, 201);

  const calculationId = calculation.body.item.id;
  const updated = await sendJson(`/api/materials/${materialId}`, 'PUT', {
    price: 150,
  });
  assert.equal(updated.response.status, 200);

  const history = await getJson('/api/calculations');
  const saved = history.body.items.find((item) => item.id === calculationId);
  assert.ok(saved);
  assert.equal(saved.materials.length, 1);
  assert.equal(saved.materials[0].price, 100);
  assert.equal(saved.materials[0].totalCost, 200);

  await fetch(`${base}/api/calculations/${calculationId}`, {
    method: 'DELETE',
  });
  await fetch(`${base}/api/materials/${materialId}`, { method: 'DELETE' });
});

test('CRUD товаров работает и защищает уникальность артикула', async () => {
  const created = await sendJson('/api/products', 'POST', {
    name: 'Тестовый товар',
    sku: 'TEST-01',
    unit: 'шт',
    defaultPrice: 999,
    description: 'Для теста',
  });
  assert.equal(created.response.status, 201);

  const duplicate = await sendJson('/api/products', 'POST', {
    name: 'Дубликат',
    sku: 'TEST-01',
  });
  assert.equal(duplicate.response.status, 409);

  const removed = await fetch(`${base}/api/products/${created.body.item.id}`, {
    method: 'DELETE',
  });
  assert.equal(removed.status, 204);
});

test('статика отдаёт приложение и защищена от обхода пути', async () => {
  const page = await fetch(base + '/');
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(html, /Калькулятор себестоимости/);

  const traversal = await fetch(base + '/..%2fserver.js');
  assert.equal(traversal.status, 404);
});

test('неизвестный API возвращает 404 JSON', async () => {
  const { response, body } = await getJson('/api/unknown');
  assert.equal(response.status, 404);
  assert.ok(body.error);
});
