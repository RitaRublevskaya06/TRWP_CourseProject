import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import CheckList from '../components/CheckList';
import ConfirmModal from '../components/common/ConfirmModal';
import { formatNum, formatWhen, messageClass } from '../pages/pageHelpers';

function DictionaryBlock({ title, endpoint, idKey, nameKey, withSort }) {
  const { token } = useAuth();
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ name: '', description: '', sortOrder: 0 });
  const [editId, setEditId] = useState(null);
  const [msg, setMsg] = useState('');
  const [removeId, setRemoveId] = useState(null);

  function load() {
    api(endpoint, { token }).then(setRows).catch((error) => setMsg(error.message));
  }
  useEffect(load, [token, endpoint]);

  async function submit(event) {
    event.preventDefault();
    const body = { name: form.name, description: form.description, sortOrder: Number(form.sortOrder) || 0 };
    try {
      if (editId) await api(`${endpoint}/${editId}`, { method: 'PUT', token, body });
      else await api(endpoint, { method: 'POST', token, body });
      setForm({ name: '', description: '', sortOrder: 0 });
      setEditId(null);
      setMsg('Сохранено');
      load();
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  async function remove() {
    try {
      await api(`${endpoint}/${removeId}`, { method: 'DELETE', token });
      setMsg('Удалено');
      load();
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    } finally {
      setRemoveId(null);
    }
  }

  return (
    <section className="card">
      <h3>{title}</h3>
      <form className="dict-form" onSubmit={submit}>
        <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Название" required />
        {!withSort && <input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Описание" />}
        {withSort && <input type="number" value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: event.target.value })} placeholder="Порядок" />}
        <button type="submit">{editId ? 'Обновить' : 'Добавить'}</button>
      </form>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
      {rows.map((row) => (
        <div className="dict-row" key={row[idKey]}>
          <div>
            <strong>{row[nameKey]}</strong>
            {row.Description ? <div className="form-subtitle">{row.Description}</div> : null}
          </div>
          <div className="row">
            <button type="button" onClick={() => { setEditId(row[idKey]); setForm({ name: row[nameKey], description: row.Description || '', sortOrder: row.SortOrder || 0 }); }}>Править</button>
            <button type="button" className="danger-btn" onClick={() => setRemoveId(row[idKey])}>Удалить</button>
          </div>
        </div>
      ))}
      <ConfirmModal open={Boolean(removeId)} title="Удалить запись?" text="Если запись уже используется, сервер откажется её удалять." onCancel={() => setRemoveId(null)} onConfirm={remove} />
    </section>
  );
}

export function AdminDictionariesPage() {
  return (
    <div className="dict-grid">
      <header className="page-head">
        <p className="eyebrow">Администрирование</p>
        <h2>Справочники</h2>
      </header>
      <DictionaryBlock title="Цели питания" endpoint="/api/admin/goals" idKey="GoalId" nameKey="GoalName" />
      <DictionaryBlock title="Аллергены" endpoint="/api/admin/allergens" idKey="AllergenId" nameKey="AllergenName" />
      <DictionaryBlock title="Ограничения" endpoint="/api/admin/restrictions" idKey="RestrictionId" nameKey="RestrictionName" />
      <DictionaryBlock title="Категории блюд" endpoint="/api/admin/categories" idKey="CategoryId" nameKey="CategoryName" withSort />
    </div>
  );
}

const emptyIngredient = {
  ingredientName: '', unit: 'г', caloriesPer100g: '', proteinsPer100g: '', fatsPer100g: '', carbsPer100g: '',
  isVegan: false, isVegetarian: false, isGlutenFree: false, isSugarFree: false, isActive: true, allergenIds: []
};

export function AdminIngredientsPage() {
  const { token } = useAuth();
  const [rows, setRows] = useState([]);
  const [allergens, setAllergens] = useState([]);
  const [form, setForm] = useState(emptyIngredient);
  const [editId, setEditId] = useState(null);
  const [msg, setMsg] = useState('');

  function load() {
    api('/api/admin/ingredients', { token }).then(setRows).catch((error) => setMsg(error.message));
  }
  useEffect(() => {
    load();
    api('/api/meta/allergens').then(setAllergens).catch(() => setAllergens([]));
  }, [token]);

  function edit(row) {
    setEditId(row.IngredientId);
    setForm({
      ingredientName: row.IngredientName,
      unit: row.Unit,
      caloriesPer100g: row.CaloriesPer100g ?? '',
      proteinsPer100g: row.ProteinsPer100g ?? '',
      fatsPer100g: row.FatsPer100g ?? '',
      carbsPer100g: row.CarbsPer100g ?? '',
      isVegan: Boolean(row.IsVegan),
      isVegetarian: Boolean(row.IsVegetarian),
      isGlutenFree: Boolean(row.IsGlutenFree),
      isSugarFree: Boolean(row.IsSugarFree),
      isActive: Boolean(row.IsActive),
      allergenIds: row.allergenIds || []
    });
  }

  async function submit(event) {
    event.preventDefault();
    try {
      const path = editId ? `/api/admin/ingredients/${editId}` : '/api/admin/ingredients';
      await api(path, { method: editId ? 'PUT' : 'POST', token, body: form });
      setForm(emptyIngredient);
      setEditId(null);
      setMsg('Ингредиент сохранён');
      load();
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  async function remove(id) {
    try {
      const result = await api(`/api/admin/ingredients/${id}`, { method: 'DELETE', token });
      setMsg(result.message);
      load();
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  return (
    <section>
      <header className="page-head">
        <p className="eyebrow">Продукты</p>
        <h2>Справочник ингредиентов</h2>
      </header>
      <form className="form" onSubmit={submit}>
        <input value={form.ingredientName} onChange={(event) => setForm({ ...form, ingredientName: event.target.value })} placeholder="Название" required />
        <input value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} placeholder="Единица: г, мл или шт" />
        <div className="grid">
          <input value={form.caloriesPer100g} onChange={(event) => setForm({ ...form, caloriesPer100g: event.target.value })} placeholder="Ккал на 100 г / на 1 шт" />
          <input value={form.proteinsPer100g} onChange={(event) => setForm({ ...form, proteinsPer100g: event.target.value })} placeholder="Белки" />
          <input value={form.fatsPer100g} onChange={(event) => setForm({ ...form, fatsPer100g: event.target.value })} placeholder="Жиры" />
          <input value={form.carbsPer100g} onChange={(event) => setForm({ ...form, carbsPer100g: event.target.value })} placeholder="Углеводы" />
        </div>
        <div className="flag-row">
          {[
            ['isVegan', 'Веган'],
            ['isVegetarian', 'Вегетарианский'],
            ['isGlutenFree', 'Без глютена'],
            ['isSugarFree', 'Без сахара'],
            ['isActive', 'Активен']
          ].map(([key, label]) => (
            <label key={key}>
              <input type="checkbox" checked={Boolean(form[key])} onChange={(event) => setForm({ ...form, [key]: event.target.checked })} />
              {label}
            </label>
          ))}
        </div>
        <p>Аллергены ингредиента</p>
        <CheckList options={allergens} selected={form.allergenIds} onChange={(allergenIds) => setForm({ ...form, allergenIds })} idKey="AllergenId" labelKey="AllergenName" />
        <div className="row row-center">
          <button type="submit">{editId ? 'Обновить' : 'Добавить'}</button>
          {editId && <button type="button" onClick={() => { setEditId(null); setForm(emptyIngredient); }}>Отмена</button>}
        </div>
      </form>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
      <div className="table-wrap admin-list-gap">
        <table className="simple-table">
          <thead>
            <tr><th>Продукт</th><th>Ккал</th><th>Флаги</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.IngredientId}>
                <td>{row.IngredientName}{row.IsActive ? '' : ' (скрыт)'}</td>
                <td>{formatNum(row.CaloriesPer100g)}</td>
                <td>{[row.IsVegan && 'веган', row.IsVegetarian && 'вегет.', row.IsGlutenFree && 'без глютена', row.IsSugarFree && 'без сахара'].filter(Boolean).join(', ')}</td>
                <td>
                  <button type="button" onClick={() => edit(row)}>Править</button>
                  <button type="button" onClick={() => remove(row.IngredientId)}>Удалить</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const emptyRecipe = {
  title: '', description: '', instructions: '', categoryId: '', servings: 1, cookTimeMinutes: '',
  calories: '', proteins: '', fats: '', carbs: '', imagePath: '',
  ingredients: [{ ingredientId: '', quantity: '', unit: 'г' }]
};

export function AdminRecipesPage() {
  const { token } = useAuth();
  const [rows, setRows] = useState([]);
  const [categories, setCategories] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [form, setForm] = useState(emptyRecipe);
  const [editId, setEditId] = useState(null);
  const [removeId, setRemoveId] = useState(null);
  const [msg, setMsg] = useState('');

  function load() {
    api('/api/admin/recipes', { token }).then(setRows).catch((error) => setMsg(error.message));
  }
  useEffect(() => {
    load();
    api('/api/public/categories').then(setCategories).catch(() => setCategories([]));
    api('/api/meta/ingredients', { token }).then(setIngredients).catch(() => setIngredients([]));
  }, [token]);

  function edit(recipe) {
    setEditId(recipe.RecipeId);
    setForm({
      title: recipe.Title,
      description: recipe.Description || '',
      instructions: recipe.Instructions || '',
      categoryId: String(recipe.CategoryId),
      servings: recipe.Servings,
      cookTimeMinutes: recipe.CookTimeMinutes ?? '',
      calories: recipe.Calories ?? '',
      proteins: recipe.Proteins ?? '',
      fats: recipe.Fats ?? '',
      carbs: recipe.Carbs ?? '',
      imagePath: recipe.ImagePath || '',
      ingredients: (recipe.ingredients || []).map((line) => ({
        ingredientId: String(line.IngredientId),
        quantity: line.Quantity,
        unit: line.Unit
      }))
    });
  }

  function updateLine(index, patch) {
    const ingredientsLines = form.ingredients.map((line, lineIndex) => (lineIndex === index ? { ...line, ...patch } : line));
    setForm({ ...form, ingredients: ingredientsLines });
  }

  async function submit(event) {
    event.preventDefault();
    const body = {
      ...form,
      categoryId: Number(form.categoryId),
      servings: Number(form.servings) || 1,
      ingredients: form.ingredients
        .filter((line) => line.ingredientId && line.quantity)
        .map((line) => ({ ingredientId: Number(line.ingredientId), quantity: Number(line.quantity), unit: line.unit || 'г' }))
    };
    if (body.calories === '') delete body.calories;
    try {
      const path = editId ? `/api/admin/recipes/${editId}` : '/api/admin/recipes';
      await api(path, { method: editId ? 'PUT' : 'POST', token, body });
      setForm(emptyRecipe);
      setEditId(null);
      setMsg('Рецепт сохранён. Если калории пустые, сервер считает их по составу.');
      load();
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  async function remove() {
    try {
      await api(`/api/admin/recipes/${removeId}`, { method: 'DELETE', token });
      setMsg('Рецепт удалён');
      load();
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    } finally {
      setRemoveId(null);
    }
  }

  return (
    <section>
      <header className="page-head">
        <p className="eyebrow">База рецептов</p>
        <h2>{editId ? 'Редактировать рецепт' : 'Добавить рецепт'}</h2>
      </header>
      <form className="form" onSubmit={submit}>
        <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Название" required />
        <textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Краткое описание" />
        <textarea value={form.instructions} onChange={(event) => setForm({ ...form, instructions: event.target.value })} placeholder="Шаги приготовления" />
        <select value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })} required>
          <option value="">Категория</option>
          {categories.map((category) => <option key={category.CategoryId} value={category.CategoryId}>{category.CategoryName}</option>)}
        </select>
        <input type="number" min="1" value={form.servings} onChange={(event) => setForm({ ...form, servings: event.target.value })} placeholder="Порций" />
        <input type="number" value={form.cookTimeMinutes} onChange={(event) => setForm({ ...form, cookTimeMinutes: event.target.value })} placeholder="Минуты" />
        <input value={form.imagePath} onChange={(event) => setForm({ ...form, imagePath: event.target.value })} placeholder="Ссылка на фото" />
        <div className="grid">
          <input value={form.calories} onChange={(event) => setForm({ ...form, calories: event.target.value })} placeholder="Ккал на порцию" />
          <input value={form.proteins} onChange={(event) => setForm({ ...form, proteins: event.target.value })} placeholder="Белки" />
          <input value={form.fats} onChange={(event) => setForm({ ...form, fats: event.target.value })} placeholder="Жиры" />
          <input value={form.carbs} onChange={(event) => setForm({ ...form, carbs: event.target.value })} placeholder="Углеводы" />
        </div>
        <p>Состав. Пустые КБЖУ сервер заполнит сам.</p>
        {form.ingredients.map((line, index) => (
          <div className="grid" key={`${index}-${line.ingredientId}`}>
            <select value={line.ingredientId} onChange={(event) => updateLine(index, { ingredientId: event.target.value })}>
              <option value="">Ингредиент</option>
              {ingredients.map((item) => <option key={item.IngredientId} value={item.IngredientId}>{item.IngredientName}</option>)}
            </select>
            <input value={line.quantity} onChange={(event) => updateLine(index, { quantity: event.target.value })} placeholder="Количество" />
            <input value={line.unit} onChange={(event) => updateLine(index, { unit: event.target.value })} placeholder="Ед." />
          </div>
        ))}
        <button type="button" className="plus-btn" aria-label="Добавить ингредиент" title="Добавить ингредиент" onClick={() => setForm({ ...form, ingredients: [...form.ingredients, { ingredientId: '', quantity: '', unit: 'г' }] })}>+</button>
        <div className="admin-save-stack">
          <button type="submit">Сохранить рецепт</button>
          {editId && <button type="button" className="btn-ghost" onClick={() => { setEditId(null); setForm(emptyRecipe); }}>Отмена</button>}
        </div>
      </form>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
      <div className="recipe-admin-list">
      {rows.map((recipe) => (
        <article className="card" key={recipe.RecipeId}>
          <strong>{recipe.Title}</strong>
          <p>{recipe.CategoryName} · {formatNum(recipe.Calories)} ккал</p>
          <div className="row">
            <button type="button" onClick={() => edit(recipe)}>Править</button>
            <button type="button" onClick={() => setRemoveId(recipe.RecipeId)}>Удалить</button>
          </div>
        </article>
      ))}
      </div>
      <ConfirmModal open={Boolean(removeId)} title="Удалить рецепт?" text="Если блюдо уже в избранном или в истории меню, удаление будет отклонено." onCancel={() => setRemoveId(null)} onConfirm={remove} />
    </section>
  );
}

export function AdminReviewsPage() {
  const { token } = useAuth();
  const [rows, setRows] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [msg, setMsg] = useState('');
  const [rejectId, setRejectId] = useState(null);
  const [reason, setReason] = useState('');

  function load() {
    api('/api/admin/reviews/pending', { token }).then(setRows).catch((error) => setMsg(error.message));
    api('/api/admin/recipe-drafts', { token }).then(setDrafts).catch(() => setDrafts([]));
  }
  useEffect(load, [token]);

  async function approve(id) {
    try {
      await api(`/api/admin/reviews/${id}/approve`, { method: 'PUT', token });
      setMsg('Отзыв опубликован');
      setRejectId(null);
      load();
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  async function rejectDraft(id) {
    const why = window.prompt('Почему отклонить рецепт?');
    if (!why) return;
    try {
      await api(`/api/admin/recipe-drafts/${id}/reject`, { method: 'POST', token, body: { reason: why } });
      setMsg('Рецепт отклонён');
      load();
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  async function publishDraft(id) {
    try {
      await api(`/api/admin/recipe-drafts/${id}/publish`, { method: 'POST', token });
      setMsg('Рецепт опубликован в каталоге');
      load();
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  async function reject(event) {
    event.preventDefault();
    try {
      await api(`/api/admin/reviews/${rejectId}/reject`, { method: 'PUT', token, body: { reason } });
      setMsg('Отзыв отклонён');
      setRejectId(null);
      setReason('');
      load();
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  return (
    <section>
      <header className="page-head">
        <p className="eyebrow">Модерация</p>
        <h2>Проверка</h2>
        <p className="lede">Отзывы и свои рецепты, которые ещё не опубликованы.</p>
      </header>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
      {rows.length === 0 && <p>Нет отзывов на модерации.</p>}
      <div className="recipe-admin-list">
        {rows.map((row) => (
          <article className="card" key={row.ReviewId}>
            <strong><Link to={`/recipes/${row.RecipeId}`}>{row.Title}</Link></strong>
            <p className="muted-hint">{row.FullName} · {row.Rating} из 5</p>
            <p>{row.ReviewText}</p>
            <div className="row">
              <button type="button" onClick={() => approve(row.ReviewId)}>Одобрить</button>
              <button type="button" className="btn-ghost" onClick={() => { setRejectId(row.ReviewId); setReason(''); }}>Отклонить</button>
            </div>
            {rejectId === row.ReviewId && (
              <form className="review-form" onSubmit={reject}>
                <textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Причина отклонения" rows={3} required />
                <div className="row">
                  <button type="submit">Отклонить с причиной</button>
                  <button type="button" className="btn-ghost" onClick={() => setRejectId(null)}>Отмена</button>
                </div>
              </form>
            )}
          </article>
        ))}
      </div>
      <h3 className="page-subhead">Свои рецепты на проверке</h3>
      {drafts.length === 0 && <p>Нет рецептов от пользователей.</p>}
      <div className="recipe-admin-list">
        {drafts.map((draft) => (
          <article className="card" key={draft.RecipeDraftId}>
            <strong>{draft.Title}</strong>
            <p className="muted-hint">
              {draft.FullName}{draft.Email ? ` · ${draft.Email}` : ''} · {formatWhen(draft.CreatedAt)} · На проверке
            </p>
            {draft.Description ? <p>{draft.Description}</p> : null}
            {draft.Steps ? <p>{draft.Steps}</p> : null}
            {(draft.ingredients || []).length ? (
              <div>
                <p className="muted-hint">Состав:</p>
                <ul className="ingredient-list">
                  {(draft.ingredients || []).map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="row">
              <button type="button" onClick={() => publishDraft(draft.RecipeDraftId)}>Опубликовать</button>
              <button type="button" className="btn-ghost" onClick={() => rejectDraft(draft.RecipeDraftId)}>Отклонить</button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function AdminStatsPage() {
  const { token } = useAuth();
  const [rows, setRows] = useState([]);
  const [topQueries, setTopQueries] = useState([]);
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api('/api/admin/stats', { token }).then((data) => {
      setRows(data.recipes || []);
      setTopQueries(data.topQueries || []);
    }).catch((error) => setMsg(error.message));
    api('/api/admin/users', { token }).then(setUsers).catch(() => setUsers([]));
  }, [token]);

  return (
    <section>
      <header className="page-head">
        <p className="eyebrow">Статистика</p>
        <h2>Сводка</h2>
        <p className="lede">Считается по сохранённым меню и избранному. Запросы — по журналу поиска за 30 дней.</p>
      </header>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
      <div className="stats-grid">
        <div className="card">
          <h3 className="page-subhead">Популярные блюда</h3>
          <div className="table-wrap stats-scroll">
            <table className="simple-table stats-table stats-dishes">
              <thead>
                <tr><th>Блюдо</th><th>Категория</th><th>В меню</th><th>В избранном</th></tr>
              </thead>
              <tbody>
                {rows.slice(0, 15).map((row) => (
                  <tr key={row.RecipeId}>
                    <td>{row.Title}</td>
                    <td>{row.CategoryName}</td>
                    <td>{row.MenuPicks}</td>
                    <td>{row.FavoriteCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <h3 className="page-subhead">Популярные запросы</h3>
          {topQueries.length ? (
            <div className="table-wrap">
              <table className="simple-table stats-table stats-queries">
                <thead>
                  <tr><th>Запрос</th><th>Количество</th></tr>
                </thead>
                <tbody>
                  {topQueries.map((row) => (
                    <tr key={row.query}>
                      <td className="query-cell" title={row.query}>{row.query}</td>
                      <td>{row.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p>Пока нет данных</p>}
        </div>
      </div>
      <h3 className="page-subhead">Пользователи</h3>
      {users.map((user) => (
        <p key={user.UserId}>{user.FullName} · {user.Email} · {user.RoleName} · {user.IsActive ? 'активен' : 'отключён'}</p>
      ))}
    </section>
  );
}
