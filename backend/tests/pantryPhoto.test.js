/**
 * Модалка повторной правки: GET /api/client/pantry/photo/by-ingredient/:ingredientId
 * Дозагрузка фото: POST /api/client/pantry/photo/:photoId/attach
 * Требуется запущенный SQL Server (реальная база PRIMERSRecipePlannerDB).
 * Запуск: npm test
 */
const request = require('supertest');
const app = require('../src/app');
const { getPool, sql } = require('../src/config/db');

describe('GET /api/client/pantry/photo/by-ingredient/:ingredientId', () => {
  let token;
  let userId;

  beforeAll(async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'client@recipe.com', password: 'Client123!' });
    token = login.body.token;
    const pool = await getPool();
    const users = await pool.request().query("SELECT UserId FROM Users WHERE Email = N'client@recipe.com'");
    userId = users.recordset[0].UserId;
  });

  test('401 без токена — чужие фото не отдаём', async () => {
    await request(app).get('/api/client/pantry/photo/by-ingredient/59').expect(401);
  });

  test('200 при наличии фото у продукта', async () => {
    const pool = await getPool();
    await pool.request()
      .input('userId', sql.Int, userId)
      .input('ingredientId', sql.Int, 999777)
      .input('path', sql.NVarChar(500), '/api/uploads/pantry/test-photo.jpg')
      .input('status', sql.NVarChar(20), 'added')
      .query(`INSERT INTO PantryPhotoLog (UserId, ImagePath, IngredientId, Status)
              VALUES (@userId, @path, @ingredientId, @status)`);
    const res = await request(app)
      .get('/api/client/pantry/photo/by-ingredient/999777')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body[0].imagePath).toBe('/api/uploads/pantry/test-photo.jpg');
    expect(res.body[0].photoId).toEqual(expect.any(Number));
    expect(res.body[0].status).toBe('added');
    // уборка за тестом
    await pool.request()
      .input('userId', sql.Int, userId)
      .input('ingredientId', sql.Int, 999777)
      .query('DELETE FROM PantryPhotoLog WHERE UserId = @userId AND IngredientId = @ingredientId');
  });

  test('два фото: массив из 2 в порядке даты (свежее первым)', async () => {
    const pool = await getPool();
    for (const [path, status] of [['/api/uploads/pantry/test-old.jpg', 'added'], ['/api/uploads/pantry/test-new.jpg', 'recognized']]) {
      await pool.request()
        .input('userId', sql.Int, userId)
        .input('ingredientId', sql.Int, 999777)
        .input('path', sql.NVarChar(500), path)
        .input('status', sql.NVarChar(20), status)
        .query(`INSERT INTO PantryPhotoLog (UserId, ImagePath, IngredientId, Status)
                VALUES (@userId, @path, @ingredientId, @status)`);
    }
    const res = await request(app)
      .get('/api/client/pantry/photo/by-ingredient/999777')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.length).toBe(2);
    // свежее первым (ORDER BY PhotoId DESC)
    expect(res.body[0].imagePath).toBe('/api/uploads/pantry/test-new.jpg');
    expect(res.body[1].imagePath).toBe('/api/uploads/pantry/test-old.jpg');
    // уборка за тестом
    await pool.request()
      .input('userId', sql.Int, userId)
      .input('ingredientId', sql.Int, 999777)
      .query('DELETE FROM PantryPhotoLog WHERE UserId = @userId AND IngredientId = @ingredientId');
  });

  test('404 если у продукта фото нет', async () => {
    const res = await request(app)
      .get('/api/client/pantry/photo/by-ingredient/999778')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
  });

  test('attach: своё новое фото привязывается к продукту и видно в by-ingredient; повтор — 409', async () => {
    const pool = await getPool();
    // временный ингредиент в справочнике (attach привязывает только к существующему продукту)
    const ing = await pool.request()
      .input('name', sql.NVarChar(150), 'TEST-attach-продукт 22.12')
      .query(`INSERT INTO Ingredients (IngredientName, Unit, IsVegan, IsVegetarian, IsGlutenFree, IsSugarFree, IsActive)
              OUTPUT INSERTED.IngredientId AS Id
              VALUES (@name, N'г', 0, 0, 1, 1, 1)`);
    const ingredientId = ing.recordset[0].Id;
    const inserted = await pool.request()
      .input('userId', sql.Int, userId)
      .input('path', sql.NVarChar(500), '/api/uploads/pantry/test-attach.jpg')
      .input('status', sql.NVarChar(20), 'recognized')
      .query(`INSERT INTO PantryPhotoLog (UserId, ImagePath, Status)
              OUTPUT INSERTED.PhotoId AS Id
              VALUES (@userId, @path, @status)`);
    const photoId = inserted.recordset[0].Id;
    const res = await request(app)
      .post(`/api/client/pantry/photo/${photoId}/attach`)
      .set('Authorization', `Bearer ${token}`)
      .send({ ingredientId });
    expect(res.status).toBe(200);
    const list = await request(app)
      .get(`/api/client/pantry/photo/by-ingredient/${ingredientId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(list.status).toBe(200);
    expect(list.body.length).toBe(1);
    expect(list.body[0].status).toBe('added');
    // повторная привязка того же фото — 409
    const again = await request(app)
      .post(`/api/client/pantry/photo/${photoId}/attach`)
      .set('Authorization', `Bearer ${token}`)
      .send({ ingredientId });
    expect(again.status).toBe(409);
    // уборка: сначала журнал (FK на ингредиент), затем сам ингредиент
    await pool.request().input('id', sql.Int, photoId).query('DELETE FROM PantryPhotoLog WHERE PhotoId = @id');
    await pool.request().input('id', sql.Int, ingredientId).query('DELETE FROM Ingredients WHERE IngredientId = @id');
  });

  test('attach: чужое фото — 404', async () => {
    const pool = await getPool();
    const admins = await pool.request().query("SELECT UserId FROM Users WHERE Email = N'admin@recipe.com'");
    const adminId = admins.recordset[0].UserId;
    const inserted = await pool.request()
      .input('userId', sql.Int, adminId)
      .input('path', sql.NVarChar(500), '/api/uploads/pantry/test-foreign.jpg')
      .input('status', sql.NVarChar(20), 'recognized')
      .query(`INSERT INTO PantryPhotoLog (UserId, ImagePath, Status)
              OUTPUT INSERTED.PhotoId AS Id
              VALUES (@userId, @path, @status)`);
    const photoId = inserted.recordset[0].Id;
    const res = await request(app)
      .post(`/api/client/pantry/photo/${photoId}/attach`)
      .set('Authorization', `Bearer ${token}`)
      .send({ ingredientId: 59 });
    expect(res.status).toBe(404);
    // уборка
    await pool.request().input('id', sql.Int, photoId).query('DELETE FROM PantryPhotoLog WHERE PhotoId = @id');
  });
});

describe('DELETE /api/client/pantry/photo/:photoId', () => {
  let token;
  let userId;

  beforeAll(async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'client@recipe.com', password: 'Client123!' });
    token = login.body.token;
    const pool = await getPool();
    const users = await pool.request().query("SELECT UserId FROM Users WHERE Email = N'client@recipe.com'");
    userId = users.recordset[0].UserId;
  });

  test('401 без токена, 400 на мусорный id', async () => {
    await request(app).delete('/api/client/pantry/photo/1').expect(401);
    const bad = await request(app)
      .delete('/api/client/pantry/photo/abc')
      .set('Authorization', `Bearer ${token}`);
    expect(bad.status).toBe(400);
  });

  test('своё фото удаляется из журнала; чужое — 404 и остаётся на месте', async () => {
    const pool = await getPool();
    const inserted = await pool.request()
      .input('userId', sql.Int, userId)
      .input('path', sql.NVarChar(500), '/api/uploads/pantry/test-delete.jpg')
      .input('status', sql.NVarChar(20), 'added')
      .query(`INSERT INTO PantryPhotoLog (UserId, ImagePath, Status)
              OUTPUT INSERTED.PhotoId AS Id
              VALUES (@userId, @path, @status)`);
    const photoId = inserted.recordset[0].Id;
    const res = await request(app)
      .delete(`/api/client/pantry/photo/${photoId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const left = await pool.request().input('id', sql.Int, photoId)
      .query('SELECT PhotoId FROM PantryPhotoLog WHERE PhotoId = @id');
    expect(left.recordset.length).toBe(0);
    // повторное удаление того же — 404
    const again = await request(app)
      .delete(`/api/client/pantry/photo/${photoId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(again.status).toBe(404);
    // чужое фото: удаляем только через прямой SQL в уборке, маршрут должен отказать
    const admins = await pool.request().query("SELECT UserId FROM Users WHERE Email = N'admin@recipe.com'");
    const adminId = admins.recordset[0].UserId;
    const foreign = await pool.request()
      .input('userId', sql.Int, adminId)
      .input('path', sql.NVarChar(500), '/api/uploads/pantry/test-delete-foreign.jpg')
      .input('status', sql.NVarChar(20), 'added')
      .query(`INSERT INTO PantryPhotoLog (UserId, ImagePath, Status)
              OUTPUT INSERTED.PhotoId AS Id
              VALUES (@userId, @path, @status)`);
    const foreignId = foreign.recordset[0].Id;
    const deny = await request(app)
      .delete(`/api/client/pantry/photo/${foreignId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(deny.status).toBe(404);
    const foreignLeft = await pool.request().input('id', sql.Int, foreignId)
      .query('SELECT PhotoId FROM PantryPhotoLog WHERE PhotoId = @id');
    expect(foreignLeft.recordset.length).toBe(1);
    // уборка
    await pool.request().input('id', sql.Int, foreignId).query('DELETE FROM PantryPhotoLog WHERE PhotoId = @id');
  });
});
