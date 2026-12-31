/**
 * Тесты журнала поисков SearchLog (п. 3.2.12) без SQL Server: пул БД замокан.
 * Запуск: npm test
 */
const request = require('supertest');
const jwt = require('jsonwebtoken');

const mockQueries = [];

jest.mock('../src/config/db', () => ({
  sql: {
    Int: 'Int',
    NVarChar: jest.fn(() => 'NVarChar'),
    MAX: 'Max'
  },
  getPool: jest.fn(async () => ({
    request: () => {
      const inputs = {};
      const reqMock = {
        input: (name, type, value) => {
          inputs[name] = value;
          return reqMock;
        },
        query: async (text) => {
          mockQueries.push({ text: String(text), inputs });
          return { recordset: [], rowsAffected: [1] };
        }
      };
      return reqMock;
    }
  }))
}));

const app = require('../src/app');

const clientToken = jwt.sign({ userId: 7, roleId: 2 }, process.env.JWT_SECRET || 'secret_key');
const adminToken = jwt.sign({ userId: 1, roleId: 3 }, process.env.JWT_SECRET || 'secret_key');

beforeEach(() => {
  mockQueries.length = 0;
});

describe('Журнал поисков SearchLog', () => {
  test('POST /api/public/search-log без токена — 201, UserId NULL', async () => {
    const res = await request(app).post('/api/public/search-log').send({ query: '  креветки  ' }).expect(201);
    expect(res.body).toEqual({ logged: true });
    expect(mockQueries).toHaveLength(1);
    expect(mockQueries[0].text).toMatch(/INSERT INTO SearchLog/i);
    expect(mockQueries[0].inputs.userId).toBeNull();
    expect(mockQueries[0].inputs.query).toBe('креветки');
  });

  test('POST /api/public/search-log с токеном — UserId из JWT', async () => {
    const res = await request(app)
      .post('/api/public/search-log')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ query: 'гречка' })
      .expect(201);
    expect(res.body).toEqual({ logged: true });
    expect(mockQueries).toHaveLength(1);
    expect(mockQueries[0].inputs.userId).toBe(7);
  });

  test('Повторный запрос с того же IP в пределах 10 секунд — троттлинг, записи нет', async () => {
    const res = await request(app).post('/api/public/search-log').send({ query: 'суп' }).expect(200);
    expect(res.body).toEqual({ logged: false, reason: 'throttled' });
    expect(mockQueries).toHaveLength(0);
  });

  test('Короткая строка (меньше 2 символов) — 400 до обращения к БД', async () => {
    const res = await request(app).post('/api/public/search-log').send({ query: '  а ' }).expect(400);
    expect(res.body.error).toMatch(/коротк/i);
    expect(mockQueries).toHaveLength(0);
  });

  test('GET /api/admin/stats — recipes и topQueries массивы, SearchLog запрашивается', async () => {
    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Array.isArray(res.body.recipes)).toBe(true);
    expect(Array.isArray(res.body.topQueries)).toBe(true);
    const searchQuery = mockQueries.find((item) => /SearchLog/i.test(item.text));
    expect(searchQuery).toBeTruthy();
    expect(searchQuery.text).toMatch(/TOP 10/);
  });
});
