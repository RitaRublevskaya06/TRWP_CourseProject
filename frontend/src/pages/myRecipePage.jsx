import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import { messageClass } from './pageHelpers';

export function MyRecipePage() {
  const { token } = useAuth();
  const [categories, setCategories] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [mine, setMine] = useState([]);
  const [query, setQuery] = useState('');
  const [lines, setLines] = useState([]);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({
    title: '',
    description: '',
    steps: '',
    categoryId: '',
    servings: '1',
    cookTimeMinutes: '',
    quantity: ''
  });

  useEffect(() => {
    api('/api/public/categories').then(setCategories).catch(() => setCategories([]));
    api('/api/meta/ingredients', { token }).then(setIngredients).catch(() => setIngredients([]));
    api('/api/client/recipes', { token }).then(setMine).catch(() => setMine([]));
  }, [token]);

  const suggestions = ingredients
    .filter((item) => query && String(item.IngredientName).toLowerCase().includes(query.toLowerCase()))
    .filter((item) => !lines.some((line) => line.ingredientId === item.IngredientId))
    .slice(0, 6);

  function addLine(item) {
    const quantity = Number(form.quantity);
    if (!quantity) {
      setMsg('Укажите граммы перед добавлением продукта');
      return;
    }
    setLines((prev) => [...prev, {
      ingredientId: item.IngredientId,
      name: item.IngredientName,
      quantity,
      unit: item.Unit || 'г'
    }]);
    setQuery('');
    setForm((prev) => ({ ...prev, quantity: '' }));
    setMsg('');
  }

  function removeLine(index) {
    setLines((prev) => prev.filter((_, i) => i !== index));
  }

  async function submit(event) {
    event.preventDefault();
    try {
      const saved = await api('/api/client/recipes', {
        method: 'POST',
        token,
        body: {
          title: form.title,
          description: form.description,
          steps: form.steps,
          categoryId: Number(form.categoryId),
          servings: Number(form.servings) || 1,
          cookTimeMinutes: form.cookTimeMinutes ? Number(form.cookTimeMinutes) : null,
          ingredients: lines.map((line) => ({
            ingredientId: line.ingredientId,
            quantity: line.quantity,
            unit: line.unit
          }))
        }
      });
      setMsg(saved.message || 'Рецепт отправлен на проверку');
      setLines([]);
      setForm({ title: '', description: '', steps: '', categoryId: '', servings: '1', cookTimeMinutes: '', quantity: '' });
      const next = await api('/api/client/recipes', { token });
      setMine(next);
    } catch (error) {
      const text = error.message || '';
      setMsg(text.startsWith('Текст не опубликован') ? text : `Ошибка: ${text}`);
    }
  }

  return (
    <section className="planner">
      <header className="page-head">
        <p className="eyebrow">Кабинет</p>
        <h2>Мой рецепт</h2>
        <p className="lede">Рецепт сначала проверяется на мат и спам, затем ждёт администратора. В общий каталог он попадает только после публикации.</p>
      </header>
      <form className="form" onSubmit={submit}>
        <div className="card">
          <label className="stack-field">Название<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required /></label>
          <label className="stack-field">Описание<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} rows={3} /></label>
          <label className="stack-field">Шаги<textarea value={form.steps} onChange={(event) => setForm({ ...form, steps: event.target.value })} rows={4} /></label>
          <label className="stack-field">
            Категория
            <select value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })} required>
              <option value="">Выберите</option>
              {categories.map((category) => <option key={category.CategoryId} value={category.CategoryId}>{category.CategoryName}</option>)}
            </select>
          </label>
          <div className="split-fields">
            <label className="stack-field">Порций<input type="number" min="1" value={form.servings} onChange={(event) => setForm({ ...form, servings: event.target.value })} /></label>
            <label className="stack-field">Минуты<input type="number" min="1" value={form.cookTimeMinutes} onChange={(event) => setForm({ ...form, cookTimeMinutes: event.target.value })} /></label>
          </div>
          <label className="stack-field">
            Продукт из справочника
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Например, гречка" autoComplete="off" />
          </label>
          <label className="stack-field">Граммы<input className="pantry-qty" type="number" min="1" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} /></label>
          {suggestions.length ? (
            <div className="suggest-list">
              {suggestions.map((item) => (
                <button type="button" key={item.IngredientId} className="btn-ghost" onClick={() => addLine(item)}>
                  {item.IngredientName}
                </button>
              ))}
            </div>
          ) : null}
          {lines.length ? (
            <ul className="recipe-lines">
              {lines.map((line, index) => (
                <li key={line.ingredientId}>
                  {line.name} — {line.quantity} {line.unit}
                  <button type="button" className="line-remove" aria-label="Удалить продукт" title="Удалить" onClick={() => removeLine(index)}>×</button>
                </li>
              ))}
            </ul>
          ) : <p>Состав пока пуст.</p>}
          {msg && <p className={messageClass(msg)}>{msg}</p>}
        </div>
        <button type="submit" className="center-btn">Отправить на проверку</button>
      </form>
      {mine.length ? (
        <div className="card">
          <h3>Мои отправки</h3>
          {mine.map((item) => (
            <p key={item.RecipeDraftId}>{item.Title} — {item.Status === 'pending' ? 'на проверке' : item.Status === 'published' ? 'в каталоге' : 'отклонён'}{item.RejectReason ? `: ${item.RejectReason}` : ''}</p>
          ))}
        </div>
      ) : null}
    </section>
  );
}
