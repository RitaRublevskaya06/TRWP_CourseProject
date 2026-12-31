import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatNum } from '../pages/pageHelpers';

export function Kbju({ calories, proteins, fats, carbs }) {
  if (calories == null && proteins == null) return null;
  return (
    <div className="kbju">
      <span>{formatNum(calories)} ккал</span>
      <span>Б {formatNum(proteins)}</span>
      <span>Ж {formatNum(fats)}</span>
      <span>У {formatNum(carbs)}</span>
    </div>
  );
}

export function KbjuLine({ calories, proteins, fats, carbs }) {
  if (calories == null && proteins == null) return null;
  return (
    <span className="kbju-line">
      {formatNum(calories)} ккал · Б {formatNum(proteins)} · Ж {formatNum(fats)} · У {formatNum(carbs)}
    </span>
  );
}

function StarIcon({ filled }) {
  return (
    <svg viewBox="0 0 24 24" className="star-icon" aria-hidden="true">
      <path
        d="M12 3.2l2.5 6.3 6.8.6-5.2 4.4 1.6 6.6L12 17.6 6.3 21.1l1.6-6.6L2.7 10.1l6.8-.6z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function StarRating({ value = 0, onChange, readOnly }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div
      className={readOnly ? 'star-row read-only' : 'star-row'}
      role={onChange && !readOnly ? 'radiogroup' : 'img'}
      aria-label={`${value} из 5`}
      onMouseLeave={() => setHover(0)}
    >
      {[1, 2, 3, 4, 5].map((n) => {
        const filled = n <= shown;
        if (readOnly || !onChange) {
          return (
            <span key={n} className={filled ? 'star on' : 'star'}>
              <StarIcon filled={filled} />
            </span>
          );
        }
        return (
          <button
            type="button"
            key={n}
            className={filled ? 'star-btn on' : 'star-btn'}
            aria-label={`${n} из 5`}
            aria-pressed={value === n}
            onMouseEnter={() => setHover(n)}
            onClick={() => onChange(n)}
          >
            <StarIcon filled={filled} />
          </button>
        );
      })}
    </div>
  );
}

export function NutritionBoard({ calories, proteins, fats, carbs }) {
  if (calories == null && proteins == null) return null;
  const p = Math.max(0, Number(proteins) || 0);
  const f = Math.max(0, Number(fats) || 0);
  const c = Math.max(0, Number(carbs) || 0);
  const sum = p + f + c;
  const r = 34;
  const circ = 2 * Math.PI * r;
  const parts = [
    { key: 'p', frac: sum ? p / sum : 0, color: '#6d8f57' },
    { key: 'f', frac: sum ? f / sum : 0, color: '#d97845' },
    { key: 'c', frac: sum ? c / sum : 0, color: '#c9a227' }
  ];
  let acc = 0;
  return (
    <div className="nutrition-board">
      <div className="nutrition-kcal">
        <strong>{formatNum(calories)}</strong>
        <span>килокалорий</span>
      </div>
      {sum ? (
        <svg className="bju-chart" viewBox="0 0 88 88" aria-hidden="true">
          <circle cx="44" cy="44" r={r} fill="none" stroke="#eef5e8" strokeWidth="11" />
          {parts.map((part) => {
            const dash = part.frac * circ;
            const rot = acc * 360 - 90;
            acc += part.frac;
            return (
              <circle
                key={part.key}
                cx="44"
                cy="44"
                r={r}
                fill="none"
                stroke={part.color}
                strokeWidth="11"
                strokeDasharray={`${dash} ${circ - dash}`}
                transform={`rotate(${rot} 44 44)`}
              />
            );
          })}
        </svg>
      ) : null}
      <div className="nutrition-macros">
        <div className="macro protein">
          <strong>{formatNum(proteins)}</strong>
          <span>Белки, г</span>
        </div>
        <div className="macro fat">
          <strong>{formatNum(fats)}</strong>
          <span>Жиры, г</span>
        </div>
        <div className="macro carb">
          <strong>{formatNum(carbs)}</strong>
          <span>Углеводы, г</span>
        </div>
      </div>
    </div>
  );
}

export function HeartIcon({ filled }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20s-7-4.4-7-9.2A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 2.8C19 15.6 12 20 12 20z" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

export function HistoryIcon({ filled }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 8v4.5l3 2" fill="none" stroke={filled ? '#fff' : 'currentColor'} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 7h14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M10 7V5h4v2" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M7 7l1 13h8l1-13" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M10 11v6M14 11v6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function ingredientLines(recipe) {
  const lines = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
  return lines.map((line) => ({
    key: line.RecipeIngredientId || line.IngredientId,
    text: `${line.IngredientName}${
      line.ScaledQuantity != null
        ? ` — ${formatNum(line.ScaledQuantity)} ${line.Unit || ''}`
        : line.Quantity != null
          ? ` — ${formatNum(line.Quantity)} ${line.Unit || ''}`
          : ''
    }`
  }));
}

export function RecipeCard({ recipe, tools, showIngredients, linkTitle, onKeep, onReplace }) {
  const navigate = useNavigate();
  const meta = [recipe.CategoryName, recipe.CookTimeMinutes ? `${recipe.CookTimeMinutes} мин` : ''].filter(Boolean).join(' · ');
  const lines = ingredientLines(recipe);
  function openRecipe(event) {
    if (event.target.closest('button, a, input, textarea, select')) return;
    if (!recipe.RecipeId) return;
    navigate(`/recipes/${recipe.RecipeId}`);
  }
  return (
    <article className="card recipe-card is-clickable" onClick={openRecipe} data-linked={linkTitle ? '1' : undefined}>
      <strong className="recipe-title">{recipe.Title}</strong>
      <div className="card-head">
        <p className="card-kicker">
          {meta}
          {recipe.IsUserRecipe ? <span className="unit-tag">Рецепт пользователя</span> : null}
        </p>
        {tools ? <div className="card-tools">{tools}</div> : null}
      </div>
      {recipe.ImagePath ? <img src={recipe.ImagePath} alt={recipe.Title} className="recipe-thumb" /> : null}
      {recipe.Description ? <p>{recipe.Description}</p> : null}
      <KbjuLine calories={recipe.Calories} proteins={recipe.Proteins} fats={recipe.Fats} carbs={recipe.Carbs} />
      {recipe.toBuy?.length ? <p className="buy-note">Купить: {recipe.toBuy.join(', ')}</p> : null}
      {recipe.warnings?.length ? (
        <div className="warn-note">
          {recipe.warnings.map((text) => <p key={text}>{text}</p>)}
          {onReplace || onKeep ? (
            <div className="warn-actions">
              {onKeep ? <button type="button" className="btn-ghost" onClick={onKeep}>Оставить</button> : null}
              {onReplace ? <button type="button" className="btn-replace" onClick={onReplace}>Заменить</button> : null}
            </div>
          ) : null}
        </div>
      ) : onReplace ? (
        <div className="slot-actions">
          <button type="button" className="btn-replace" onClick={onReplace}>Заменить</button>
        </div>
      ) : null}
      {showIngredients && lines.length ? (
        <div className="ingredient-open">
          <p className="fold-head">Ингредиенты</p>
          <ul className="ingredient-list">
            {lines.map((line) => <li key={line.key}>{line.text}</li>)}
          </ul>
        </div>
      ) : null}
    </article>
  );
}
