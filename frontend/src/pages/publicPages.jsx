import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import { HeartIcon, HistoryIcon, RecipeCard, NutritionBoard, StarRating } from '../components/RecipeCard';
import { ROLE_IDS } from '../constants';
import { formatNum, instructionSteps, mealFromCategory, messageClass, recipeIdsFromMenus } from './pageHelpers';

// Тарелки на главной: клик по картинке открывает рецепт
const HERO_PLATES = [
  { image: '/hero-main.jpg', title: 'Лосось с брокколи', recipeId: 136, mod: 'main' },
  { image: '/hero-side.jpg', title: 'Салат из помидоров и огурцов', recipeId: 13, mod: 'side' },
  { image: '/hero-small.jpg', title: 'Фруктовый салат', recipeId: 15, mod: 'small' }
];

export function HomePage() {
  const { user } = useAuth();
  const planLink = !user ? '/login' : user.roleId === ROLE_IDS.CLIENT ? '/client/match' : '/';
  return (
    <section>
      <div className="hero-split">
        <div className="hero-copy">
          <p className="eyebrow">План питания на день</p>
          <h2>Тарелка на сегодня уже собрана.</h2>
          <p className="lede">
            Посчитаем калории и подберём завтрак, обед и ужин. Перекус, выпечку и десерт можно добавить в этот же день.
          </p>
          <div className="hero-actions">
            <Link to="/catalog" className="btn-link">Смотреть рецепты</Link>
            <Link to={planLink} className="btn-link btn-link-warm">Составить план</Link>
          </div>
        </div>
        <div className="hero-plates">
          {HERO_PLATES.map((plate) => (
            <figure className={`hero-plate ${plate.mod}`} key={plate.recipeId}>
              <Link to={`/recipes/${plate.recipeId}`} aria-label={plate.title}>
                <img src={plate.image} alt={plate.title} />
              </Link>
              <figcaption>{plate.title}</figcaption>
            </figure>
          ))}
        </div>
      </div>
      <div className="feature-grid">
        {[
          ['Каталог', 'Название, категория и состав блюда открыты без входа.'],
          ['Генератор меню', 'Завтрак, обед и ужин собираются на срок до недели. Остальные приёмы включаются отдельно.'],
          ['Аллергены', 'Ограничение ставится на продукт и действует во всех рецептах.'],
          ['КБЖУ', 'Калории, белки, жиры и углеводы считаются на порцию.']
        ].map(([title, text], index) => (
          <article className="feature-card" key={title}>
            <span className="step-num">{index + 1}</span>
            <h3>{title}</h3>
            <p>{text}</p>
          </article>
        ))}
      </div>

      <article className="home-essay">
        <p className="eyebrow">Зачем это считать</p>
        <h2>Рацион — это число на день, а не набор случайных блюд</h2>
        <div className="essay-copy">
          <p>Без нормы легко съесть два обеда и решить, что день был лёгким. Приложение сначала считает калории по весу, росту, возрасту и цели, и только потом ищет блюда рядом с этой цифрой.</p>
          <p>Похудение забирает 15% от спокойного дня, набор массы добавляет 15%. Поддержание веса и правильное питание оставляют норму как есть. Аллерген и нелюбимый продукт убирают рецепт до того, как он попадёт в меню.</p>
        </div>
      </article>

      <article className="home-pantry">
        <header>
          <p className="eyebrow">Из чего состоит тарелка</p>
          <h2>Польза продуктов, которые уже есть в базе</h2>
        </header>
        <ul>
          <li>
            <strong>Крупа даёт энергию</strong>
            <span>Гречка, рис, овсянка и картофель закрывают углеводы. Сами по себе они сытят недолго, поэтому в обеде и ужине рядом лежит белок.</span>
          </li>
          <li>
            <strong>Белок держит до следующего приёма</strong>
            <span>Курица, индейка, рыба, яйцо, творог и фасоль. Если цель — похудение или набор массы, блюдо от 20 г белка получает преимущество при подборе.</span>
          </li>
          <li>
            <strong>Овощ добавляет объём</strong>
            <span>Кабачок, тыква, брокколи, помидор и капуста почти не двигают калории, но заполняют тарелку. Гарнир с овощем выглядит как еда, а не как одна крупа.</span>
          </li>
          <li>
            <strong>Выпечка остаётся редкой</strong>
            <span>Блины, кексы и запеканки есть в каталоге. В обычный день они выключены: включение забирает часть нормы, а не прибавляет калории сверху.</span>
          </li>
        </ul>
      </article>

      <section className="home-rail">
        <header className="page-head">
          <p className="eyebrow">Как считается меню</p>
          <h2>Три правила подбора</h2>
        </header>
        <ol>
          <li>
            <span>01</span>
            <div>
              <h3>Сначала аллерген</h3>
              <p>Ограничение стоит на продукте, не на блюде. Лактоза убирает молоко, сыр и творог из всех приёмов. Нелюбимый продукт исключается так же.</p>
            </div>
          </li>
          <li>
            <span>02</span>
            <div>
              <h3>Потом норма калорий</h3>
              <p>Формула Миффлина — Сан Жеора и коэффициент 1,2: день без тренировки. От этой цифры уже зависят доли завтрака, обеда и ужина.</p>
            </div>
          </li>
          <li>
            <span>03</span>
            <div>
              <h3>И только затем доли дня</h3>
              <p>Обычный день: завтрак 25%, обед 40%, ужин 35%. На карточке плана калории показаны на одного человека, даже если за столом несколько.</p>
              <div className="share-bar" aria-hidden="true">
                <span>Завтрак 25%</span>
                <span>Обед 40%</span>
                <span>Ужин 35%</span>
              </div>
              <p className="rail-note">Перекус забирает 10% нормы, выпечка и десерт — по 8%. Сумма дня остаётся той же.</p>
            </div>
          </li>
        </ol>
      </section>
    </section>
  );
}

export function CatalogPage() {
  const { token, user } = useAuth();
  const [categories, setCategories] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [filters, setFilters] = useState({ q: '', ingredient: '', categoryId: '' });
  const [favoriteIds, setFavoriteIds] = useState([]);
  const [savedIds, setSavedIds] = useState([]);
  const [msg, setMsg] = useState('');

  async function load(next = filters) {
    const params = new URLSearchParams();
    if (next.q) params.set('q', next.q);
    if (next.ingredient) params.set('ingredient', next.ingredient);
    if (next.categoryId) params.set('categoryId', next.categoryId);
    try {
      const rows = await api(`/api/public/recipes?${params.toString()}`, { token });
      setRecipes(rows);
      setMsg(rows.length ? '' : 'Ничего не найдено');
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  // Тихий журнал поисков для статистики админа: ошибки не показываем и поиск не блокируем
  function logSearch() {
    const query = `${filters.q} ${filters.ingredient}`.replace(/\s+/g, ' ').trim();
    if (query.length < 2) return;
    api('/api/public/search-log', { method: 'POST', token, body: { query } }).catch(() => {});
  }

  useEffect(() => {
    api('/api/public/categories').then(setCategories).catch(() => setCategories([]));
    load();
    if (user?.roleId === ROLE_IDS.CLIENT && token) {
      api('/api/client/favorites', { token })
        .then((rows) => setFavoriteIds(rows.map((row) => row.RecipeId)))
        .catch(() => setFavoriteIds([]));
      api('/api/client/menus', { token })
        .then((menus) => setSavedIds(recipeIdsFromMenus(menus)))
        .catch(() => setSavedIds([]));
    }
  }, [token, user?.roleId]);

  async function toggleFavorite(recipe) {
    const saved = favoriteIds.includes(recipe.RecipeId);
    try {
      if (saved) {
        await api(`/api/client/favorites/${recipe.RecipeId}`, { method: 'DELETE', token });
        setFavoriteIds((prev) => prev.filter((id) => id !== recipe.RecipeId));
      } else {
        await api('/api/client/favorites', { method: 'POST', token, body: { recipeId: recipe.RecipeId } });
        setFavoriteIds((prev) => [...prev, recipe.RecipeId]);
      }
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  async function saveHistory(recipe) {
    const saved = savedIds.includes(recipe.RecipeId);
    try {
      if (saved) {
        await api(`/api/client/history/recipes/${recipe.RecipeId}`, { method: 'DELETE', token });
        setSavedIds((prev) => prev.filter((id) => id !== recipe.RecipeId));
      } else {
        await api('/api/client/menus', {
          method: 'POST',
          token,
          body: { mealType: mealFromCategory(recipe.CategoryName), servings: 1, recipeIds: [recipe.RecipeId] }
        });
        setSavedIds((prev) => [...new Set([...prev, recipe.RecipeId])]);
      }
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  return (
    <section>
      <header className="page-head">
        <p className="eyebrow">Каталог</p>
        <h2>Рецепты</h2>
        {!user && <p className="lede">Название, категория и состав открыты всем. Шаги и КБЖУ — после входа.</p>}
      </header>
      <form className="search-panel" onSubmit={(event) => { event.preventDefault(); logSearch(); load(); }}>
        <input className="search-input" placeholder="Название рецепта" value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} />
        <input placeholder="Ингредиент, например креветки" value={filters.ingredient} onChange={(event) => setFilters({ ...filters, ingredient: event.target.value })} />
        <select value={filters.categoryId} onChange={(event) => setFilters({ ...filters, categoryId: event.target.value })}>
          <option value="">Все категории</option>
          {categories.map((category) => <option key={category.CategoryId} value={category.CategoryId}>{category.CategoryName}</option>)}
        </select>
        <button type="submit" className="search-go" aria-label="Найти">Найти</button>
      </form>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
      <div className="grid cards-4">
        {recipes.map((recipe) => {
          const liked = favoriteIds.includes(recipe.RecipeId);
          const inHistory = savedIds.includes(recipe.RecipeId);
          const tools = user?.roleId === ROLE_IDS.CLIENT ? (
            <>
              <button type="button" className={liked ? 'icon-btn liked' : 'icon-btn'} aria-label={liked ? 'Убрать из избранного' : 'В избранное'} title="В избранное" onClick={() => toggleFavorite(recipe)}>
                <HeartIcon filled={liked} />
              </button>
              <button type="button" className={inHistory ? 'icon-btn on' : 'icon-btn'} aria-label={inHistory ? 'Убрать из истории' : 'В историю'} title="В историю" onClick={() => saveHistory(recipe)}>
                <HistoryIcon filled={inHistory} />
              </button>
            </>
          ) : null;
          return <RecipeCard key={recipe.RecipeId} recipe={recipe} tools={tools} />;
        })}
      </div>
    </section>
  );
}

export function RecipePage() {
  const { id } = useParams();
  const { token, user } = useAuth();
  const [recipe, setRecipe] = useState(null);
  const [liked, setLiked] = useState(false);
  const [inMenu, setInMenu] = useState(false);
  const [msg, setMsg] = useState('');
  const [reviews, setReviews] = useState([]);
  const [mine, setMine] = useState(null);
  const isClient = user?.roleId === ROLE_IDS.CLIENT;

  useEffect(() => {
    setMsg('');
    api(`/api/public/recipes/${id}`, { token })
      .then(setRecipe)
      .catch((error) => setMsg(error.message));
    if (isClient && token) {
      api('/api/client/favorites', { token })
        .then((rows) => setLiked(rows.some((row) => row.RecipeId === Number(id))))
        .catch(() => setLiked(false));
      api('/api/client/menus', { token })
        .then((menus) => setInMenu(recipeIdsFromMenus(menus).includes(Number(id))))
        .catch(() => setInMenu(false));
    }
    api(`/api/public/recipes/${id}/reviews`, { token })
      .then((data) => {
        setReviews(data.reviews || []);
        setMine(data.mine || null);
      })
      .catch(() => {
        setReviews([]);
        setMine(null);
      });
  }, [id, token, isClient]);

  async function toggleFavorite() {
    try {
      if (liked) {
        await api(`/api/client/favorites/${id}`, { method: 'DELETE', token });
        setLiked(false);
      } else {
        await api('/api/client/favorites', { method: 'POST', token, body: { recipeId: Number(id) } });
        setLiked(true);
      }
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  async function saveHistory() {
    try {
      if (inMenu) {
        await api(`/api/client/history/recipes/${id}`, { method: 'DELETE', token });
        setInMenu(false);
      } else {
        await api('/api/client/menus', {
          method: 'POST',
          token,
          body: { mealType: mealFromCategory(recipe.CategoryName), servings: 1, recipeIds: [Number(id)] }
        });
        setInMenu(true);
      }
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  if (!recipe) return <p className={messageClass(msg)}>{msg || 'Загрузка...'}</p>;
  const full = Boolean(recipe.Instructions || recipe.Calories != null);
  const steps = instructionSteps(recipe.Instructions);
  return (
    <section className="card recipe-detail">
      <h3 className="recipe-title">{recipe.Title}</h3>
      <div className="card-head">
        <p className="card-kicker">
          {[recipe.CategoryName, recipe.CookTimeMinutes ? `${recipe.CookTimeMinutes} мин` : '', recipe.Servings ? `на ${recipe.Servings} чел.` : ''].filter(Boolean).join(' · ')}
        </p>
        {recipe.IsUserRecipe ? <span className="unit-tag">Рецепт пользователя</span> : null}
        {isClient && (
          <div className="card-tools">
            <button type="button" className={liked ? 'icon-btn liked' : 'icon-btn'} aria-label={liked ? 'Убрать из избранного' : 'В избранное'} title="В избранное" onClick={toggleFavorite}>
              <HeartIcon filled={liked} />
            </button>
            <button type="button" className={inMenu ? 'icon-btn on' : 'icon-btn'} aria-label={inMenu ? 'Убрать из истории' : 'В историю'} title="В историю" onClick={saveHistory}>
              <HistoryIcon filled={inMenu} />
            </button>
          </div>
        )}
      </div>
      <div className="recipe-detail-split">
        <div className="recipe-copy">
          {recipe.ImagePath && (
            <figure className="recipe-hero-frame">
              <img src={recipe.ImagePath} alt="" className="recipe-hero" />
            </figure>
          )}
          {recipe.Description && <p className="recipe-lead">{recipe.Description}</p>}
          <div className="recipe-section">
            <h4>Ингредиенты</h4>
            {full ? (
              <ul className="ingredient-list detail-list">
                {(recipe.ingredients || []).map((item) => (
                  <li key={item.RecipeIngredientId || item.IngredientId}>
                    {item.IngredientName} — {formatNum(item.Quantity)} {item.Unit}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ingredient-names">{(recipe.ingredientNames || []).join(', ') || 'Состав не указан'}</p>
            )}
          </div>
          {full && (
            <>
              <div className="recipe-section">
                <h4>Пищевая ценность на порцию</h4>
                <NutritionBoard calories={recipe.Calories} proteins={recipe.Proteins} fats={recipe.Fats} carbs={recipe.Carbs} />
              </div>
              <div className="recipe-section">
                <h4>Приготовление</h4>
                {steps.length ? (
                  <ol className="recipe-steps">
                    {steps.map((step) => <li key={step}>{step}</li>)}
                  </ol>
                ) : <p className="recipe-text">Шаги не заполнены</p>}
              </div>
            </>
          )}
        </div>
      </div>
      {!full && <p className="muted-hint recipe-section">Войдите как пользователь, чтобы увидеть шаги приготовления и КБЖУ.</p>}
      <div className="recipe-section">
      <h4>Отзывы</h4>
      {mine && (
        <article className="review-card mine">
          <div className="review-head">
            <strong>Ваш отзыв</strong>
            <span className={mine.Status === 'Отклонён' ? 'review-status bad' : 'review-status'}>{mine.Status}</span>
          </div>
          <StarRating value={mine.Rating} readOnly />
          <p>{mine.ReviewText}</p>
          {mine.Status === 'Отклонён' && mine.ModerationNote && <p className="muted-hint">Причина: {mine.ModerationNote}</p>}
          {mine.Status === 'Опубликован' && <p className="muted-hint">Если изменить текст, отзыв снова уйдёт на модерацию.</p>}
        </article>
      )}
      {reviews.length === 0 && !mine && <p className="muted-hint">Пока нет отзывов.</p>}
      {reviews.map((item) => (
        <article className="review-card" key={item.ReviewId}>
          <div className="review-head">
            <strong>{item.FullName}</strong>
            <StarRating value={item.Rating} readOnly />
          </div>
          <p>{item.ReviewText}</p>
        </article>
      ))}
      {isClient && (
        <div className="review-cta">
          <Link className="btn-link" to={`/recipes/${id}/review`}>{mine ? 'Изменить отзыв' : 'Оставить отзыв'}</Link>
          {mine && <span className="muted-hint">Ваш отзыв уже сохранён — можно изменить текст.</span>}
        </div>
      )}
      {!user && <p className="muted-hint">Войдите, чтобы оставить отзыв.</p>}
      {msg && <p className={messageClass(msg)}>{msg}</p>}
      </div>
    </section>
  );
}

// Страница формы отзыва: открывается с карточки рецепта, после отправки возвращает назад
export function ReviewPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { token, user } = useAuth();
  const [recipe, setRecipe] = useState(null);
  const [mine, setMine] = useState(null);
  const [rating, setRating] = useState(0);
  const [reviewText, setReviewText] = useState('');
  const [msg, setMsg] = useState('');
  const isClient = user?.roleId === ROLE_IDS.CLIENT;

  useEffect(() => {
    api(`/api/public/recipes/${id}`, { token })
      .then(setRecipe)
      .catch((error) => setMsg(error.message));
    api(`/api/public/recipes/${id}/reviews`, { token })
      .then((data) => {
        setMine(data.mine || null);
        if (data.mine) {
          setRating(data.mine.Rating || 5);
          setReviewText(data.mine.ReviewText || '');
        }
      })
      .catch(() => setMine(null));
  }, [id, token]);

  async function sendReview(event) {
    event.preventDefault();
    if (!rating) {
      setMsg('Поставьте оценку звёздами');
      return;
    }
    try {
      await api('/api/client/reviews', {
        method: 'POST',
        token,
        body: { recipeId: Number(id), rating, reviewText }
      });
      navigate(`/recipes/${id}`);
    } catch (error) {
      const text = error.message || '';
      setMsg(text.startsWith('Текст не опубликован') ? text : `Ошибка: ${text}`);
    }
  }

  return (
    <section className="review-page">
      <header className="page-head">
        <p className="eyebrow">Отзыв</p>
        <h2>{recipe ? recipe.Title : 'Загрузка...'}</h2>
        <p className="lede">Отзыв появится на странице рецепта после проверки модератором.</p>
      </header>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
      {isClient ? (
        <form className="card review-form-card" onSubmit={sendReview}>
          <p className="panel-label">Оценка</p>
          <StarRating value={rating} onChange={setRating} />
          <label className="stack-field">
            Текст отзыва
            <textarea
              value={reviewText}
              onChange={(event) => setReviewText(event.target.value)}
              placeholder="Расскажите, как прошло приготовление и понравился ли вкус"
              rows={5}
              required
            />
          </label>
          <div className="row">
            <button type="submit">{mine ? 'Сохранить отзыв' : 'Отправить отзыв'}</button>
            <Link className="btn-ghost" to={`/recipes/${id}`}>Назад к рецепту</Link>
          </div>
        </form>
      ) : (
        <p className="muted-hint">Оставлять отзывы могут клиенты. <Link to="/login">Войти</Link></p>
      )}
    </section>
  );
}
