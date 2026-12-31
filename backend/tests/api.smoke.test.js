/**
 * Дымовые тесты API без SQL Server: публичные ответы, валидация и 401/404.
 * Запуск: npm test
 */
const request = require('supertest');
const app = require('../src/app');

describe('API smoke (без БД)', () => {
  test('GET /api/health — 200', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body).toMatchObject({ status: 'OK', service: 'RecipePlanner' });
  });

  test('GET /api/public/app-info — описание приложения', async () => {
    const res = await request(app).get('/api/public/app-info').expect(200);
    expect(res.body.name).toEqual(expect.any(String));
    expect(Array.isArray(res.body.rules)).toBe(true);
  });

  test('GET /api/meta/roles — гость, клиент, администратор', async () => {
    const res = await request(app).get('/api/meta/roles').expect(200);
    expect(res.body).toEqual({ GUEST: 1, CLIENT: 2, ADMIN: 3 });
  });

  test('POST /api/auth/login без email и пароля — 400', async () => {
    const res = await request(app).post('/api/auth/login').send({}).expect(400);
    expect(res.body.error).toMatch(/email|пароль/i);
  });

  test('POST /api/auth/register без полей — 400', async () => {
    const res = await request(app).post('/api/auth/register').send({}).expect(400);
    expect(res.body.error).toMatch(/email|пароль|ФИО/i);
  });

  test('POST /api/auth/register с коротким паролем — 400 до обращения к БД', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'new@example.com', password: '123', fullName: 'Иванова Анна' })
      .expect(400);
    expect(res.body.error).toMatch(/парол/i);
  });

  test('POST /api/client/match без токена — 401', async () => {
    await request(app).post('/api/client/match').send({ mealType: 'Breakfast', servings: 2 }).expect(401);
  });

  test('GET /api/client/favorites без токена — 401', async () => {
    await request(app).get('/api/client/favorites').expect(401);
  });

  test('GET /api/admin/recipes без токена — 401', async () => {
    await request(app).get('/api/admin/recipes').expect(401);
  });

  test('GET /api/admin/reviews/pending без токена — 401', async () => {
    await request(app).get('/api/admin/reviews/pending').expect(401);
  });

  test('POST /api/client/reviews без токена — 401', async () => {
    await request(app).post('/api/client/reviews').send({ recipeId: 1, rating: 5, reviewText: 'Вкусно' }).expect(401);
  });

  test('GET /api/auth/me с невалидным JWT — 401', async () => {
    await request(app).get('/api/auth/me').set('Authorization', 'Bearer invalid.jwt.token').expect(401);
  });

  test('GET /api/unknown-route-xyz — 404 JSON', async () => {
    const res = await request(app).get('/api/unknown-route-xyz').expect(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });
});
