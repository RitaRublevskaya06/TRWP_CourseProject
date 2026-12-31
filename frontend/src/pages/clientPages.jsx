import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, uploadFile } from '../api';
import { useAuth } from '../auth/AuthContext';
import CheckList from '../components/CheckList';
import { HeartIcon, HistoryIcon, RecipeCard, Kbju, KbjuLine, TrashIcon } from '../components/RecipeCard';
import { MEAL_OPTIONS } from '../constants';
import {
  ageFromBirth,
  compositionLooksValid,
  dateInputValue,
  downloadTextFile,
  formatNum,
  formatDayLabel,
  formatDayShort,
  groupMenusByDay,
  localISODate,
  mealItemLabel,
  messageClass,
  proteinTags,
  readShoppingList,
  recipeIdsFromMenus,
  shoppingListFileText,
  splitShopping,
  writeShoppingList
} from './pageHelpers';

export function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [msg, setMsg] = useState('');

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await login(form.get('email'), form.get('password'));
      navigate('/');
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  if (user) return <p>Вы уже вошли. <Link to="/">На главную</Link></p>;
  return (
    <section className="auth-card">
      <p className="eyebrow">Аккаунт</p>
      <h2>Вход</h2>
      <form className="form login-form" onSubmit={submit}>
        <input name="email" type="email" placeholder="Email" required />
        <input name="password" type="password" placeholder="Пароль" required />
        <button type="submit">Войти</button>
      </form>
      <Link to="/register" className="btn-link btn-entry btn-outline">Регистрация</Link>
      <p className="muted-hint">Демо: client@recipe.com / Client123! или admin@recipe.com / Admin123!</p>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
    </section>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [msg, setMsg] = useState('');

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await api('/api/auth/register', {
        method: 'POST',
        body: {
          fullName: form.get('fullName'),
          email: form.get('email'),
          password: form.get('password')
        }
      });
      setMsg('Регистрация выполнена. Теперь можно войти.');
      setTimeout(() => navigate('/login'), 600);
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  return (
    <section className="auth-card">
      <p className="eyebrow">Аккаунт</p>
      <h2>Регистрация</h2>
      <form className="form" onSubmit={submit}>
        <input name="fullName" placeholder="ФИО" required />
        <input name="email" type="email" placeholder="Email" required />
        <input name="password" type="password" placeholder="Пароль" required />
        <button type="submit">Создать аккаунт</button>
      </form>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
    </section>
  );
}

export function ProfilePage() {
  const { token, user, refreshUser } = useAuth();
  const [form, setForm] = useState({
    fullName: user?.fullName || '',
    email: user?.email || '',
    birthDate: ''
  });
  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarFile, setAvatarFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [profileAge, setProfileAge] = useState(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordAgain, setPasswordAgain] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!user?.id || !token) return;
    setForm((prev) => ({
      ...prev,
      fullName: user.fullName || prev.fullName,
      email: user.email || prev.email
    }));
    api('/api/auth/me', { token })
      .then((me) => {
        const birthDate = dateInputValue(me.BirthDate);
        setField('birthDate', birthDate);
        setProfileAge(ageFromBirth(birthDate) ?? (me.Age == null ? null : Number(me.Age)));
      })
      .catch(() => setProfileAge(null));
    api(`/api/files/user/${user.id}`, { token })
      .then((files) => setAvatarUrl(files.find((file) => file.IsMain)?.FilePath || files[0]?.FilePath || ''))
      .catch(() => setAvatarUrl(''));
  }, [token, user?.id, user?.fullName, user?.email]);

  useEffect(() => {
    if (!avatarFile) {
      setPreview('');
      return undefined;
    }
    const url = URL.createObjectURL(avatarFile);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

  function setField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function savePassword() {
    if (password.length < 6) {
      setMsg('Ошибка: пароль должен быть не короче 6 символов');
      return;
    }
    if (password !== passwordAgain) {
      setMsg('Ошибка: пароли не совпадают');
      return;
    }
    try {
      await api('/api/client/profile', { method: 'PUT', token, body: { password } });
      setPassword('');
      setPasswordAgain('');
      setPasswordOpen(false);
      setMsg('Пароль изменён');
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  async function submit(event) {
    event.preventDefault();
    try {
      await api('/api/client/profile', {
        method: 'PUT',
        token,
        body: {
          fullName: form.fullName,
          email: form.email,
          birthDate: form.birthDate
        }
      });
      if (avatarFile) {
        const uploaded = await uploadFile('/api/files/upload', avatarFile, { token, folder: 'users' });
        await api('/api/files/link', {
          method: 'POST',
          token,
          body: {
            entityType: 'User',
            entityId: user.id,
            fileName: avatarFile.name,
            filePath: uploaded.filePath,
            mimeType: avatarFile.type || 'image/jpeg',
            isMain: true
          }
        });
        setAvatarUrl(uploaded.filePath);
        setAvatarFile(null);
        window.dispatchEvent(new CustomEvent('avatar-updated', { detail: uploaded.filePath }));
      }
      await refreshUser();
      setMsg('Профиль сохранён');
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  const photo = preview || avatarUrl;
  return (
    <section className="planner">
      <header className="page-head">
        <p className="eyebrow">Кабинет</p>
        <h2>Профиль</h2>
        <p className="lede">Имя и почта уже подставлены из вашего входа. Меняйте их, только если нужно.</p>
      </header>
      <form className="planner-panel profile-layout" onSubmit={submit}>
        <div className="profile-photo">
          {photo ? <img src={photo} alt="" className="avatar-lg" /> : <div className="avatar-lg avatar-fallback">{(form.fullName || '?').trim()[0]}</div>}
          <label className="file-pick">
            Выбрать фото
            <input type="file" accept="image/*" onChange={(event) => setAvatarFile(event.target.files?.[0] || null)} />
          </label>
        </div>
        <div className="profile-fields">
          <div className="profile-grid">
            <label className="stack-field">
              ФИО
              <input value={form.fullName} onChange={(event) => setField('fullName', event.target.value)} required />
            </label>
            <label className="stack-field">
              Email
              <input value={form.email} onChange={(event) => setField('email', event.target.value)} type="email" required />
            </label>
            <label className="stack-field">
              Дата рождения
              <input type="date" value={form.birthDate} onChange={(event) => setField('birthDate', event.target.value)} />
            </label>
            <label className="stack-field">
              Возраст
              <input className="age-field" readOnly value={(ageFromBirth(form.birthDate) ?? profileAge) == null ? '' : `${ageFromBirth(form.birthDate) ?? profileAge} лет`} />
            </label>
          </div>
          <div className="profile-actions">
            {!passwordOpen ? (
              <button type="button" className="btn-ghost" onClick={() => setPasswordOpen(true)}>Изменить пароль</button>
            ) : (
              <div className="password-box">
                <label className="stack-field">
                  Новый пароль
                  <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" autoComplete="new-password" />
                </label>
                <label className="stack-field">
                  Подтвердите пароль
                  <input value={passwordAgain} onChange={(event) => setPasswordAgain(event.target.value)} type="password" autoComplete="new-password" />
                </label>
                <div className="row">
                  <button type="button" onClick={savePassword}>Сохранить пароль</button>
                  <button type="button" className="btn-ghost" onClick={() => { setPasswordOpen(false); setPassword(''); setPasswordAgain(''); }}>Отмена</button>
                </div>
              </div>
            )}
            <button type="submit">Сохранить профиль</button>
          </div>
        </div>
      </form>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
    </section>
  );
}

function ShopLists({ have, buy }) {
  return (
    <section className="shop-split">
      <article className="shop-col have">
        <h3><span className="shop-ico" aria-hidden="true">✓</span> Уже есть</h3>
        {have?.length ? (
          <ul className="ingredient-list">
            {have.map((row) => <li key={row.name}>{row.name} — {formatNum(row.quantity)} {row.unit}</li>)}
          </ul>
        ) : <p>пусто</p>}
      </article>
      <article className="shop-col buy">
        <h3><span className="shop-ico" aria-hidden="true">+</span> Нужно купить</h3>
        {buy?.length ? (
          <ul className="ingredient-list">
            {buy.map((row) => <li key={row.name}>{row.name} — {formatNum(row.quantity)} {row.unit}</li>)}
          </ul>
        ) : <p>пусто</p>}
      </article>
    </section>
  );
}

// Подпись над названием дополнения в окне: «Салат к обеду», «Дополнение к ужину» и т.п.
function extraMealTitle(mealType, categoryName) {
  const what = String(categoryName || '').toLowerCase().includes('салат') ? 'Салат' : 'Дополнение';
  if (mealType === 'Lunch') return `${what} к обеду`;
  if (mealType === 'Dinner') return `${what} к ужину`;
  return `${what} к приёму`;
}

// В заметке запасов состав хранится с приставкой «Состав: » — в поле её не показываем
function compositionText(notes) {
  return String(notes || '').replace(/^состав:\s*/i, '').trim();
}

// Пояснение цветной строки запасов: срок годности истёк или истекает в ближайшие 2 дня
function expiryNote(expiresAt) {
  if (!expiresAt) return null;
  const today = new Date(localISODate(0) + 'T00:00:00');
  const days = Math.round((new Date(expiresAt + 'T00:00:00') - today) / 86400000);
  const ru = String(expiresAt).split('-').reverse().join('.');
  if (days < 0) return `Срок годности истёк ${ru}`;
  if (days === 0) return `Истекает сегодня — ${ru}`;
  if (days <= 2) return `Истекает через ${days} дн. — ${ru}`;
  return null;
}

// ISO-дату (или первые 10 символов) — в «ДД.ММ.ГГГГ» для текстового показа в строке
function isoToRuDate(value) {
  const iso = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('.') : '';
}

// Иконки строки запасов: карандаш (редактировать) и галочка (сохранить строку)
const PENCIL_ICON = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
  </svg>
);
const CHECK_ICON = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z" />
  </svg>
);

// Строка запасов в виде для таблицы: граммы пустым полем, даты строками
function normalizePantryRow(row) {
  return {
    ...row,
    Quantity: row.Quantity == null || Number(row.Quantity) === 0 ? '' : String(row.Quantity),
    ManufacturedAt: row.ManufacturedAt || '',
    ExpiresAt: row.ExpiresAt || '',
    Notes: row.Notes || ''
  };
}

// Модальное окно распознавания: показываем прочитанное, пользователь правит и подтверждает.
// Пока окно открыто, в справочнике и запасах ничего нет — «Отмена» просто закрывает окно.
// Режим edit (edit=true) — повторная правка уже добавленного продукта: название и тип
// только для чтения (IngredientName общий для всех), сохранение через PUT /api/client/pantry.
function OcrModal({ isOpen, onClose, onRetry, previewSrc, loading, error, parsed, onConfirm, photos = null, edit = false, title = 'Распознавание этикетки', typeName = '', initial = null, onAddPhoto = null, addPhotoDisabled = false, addingPhoto = false, onDeleteThumb = null }) {
  const [name, setName] = useState('');
  const [composition, setComposition] = useState('');
  const [manufacturedAt, setManufacturedAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [quantity, setQuantity] = useState('');
  const [activePhoto, setActivePhoto] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Сбрасываем поля при новом распознанном фото
  useEffect(() => {
    if (parsed) {
      setName(parsed.name || '');
      setComposition(parsed.composition || '');
      setManufacturedAt(initial?.manufacturedAt || '');
      setExpiresAt(initial?.expiresAt || '');
      setQuantity(initial?.quantity || '');
      setActivePhoto(0);
      setSaveError('');
    }
  }, [parsed, initial]);

  // Дозагруженное фото становится активным в полосе миниатюр
  // (в режиме правки первое заполнение списка не переключает — активным остаётся первое фото)
  const prevLastRef = useRef(undefined);
  const lastPhotoId = photos && photos.length ? photos[photos.length - 1].photoId : null;
  useEffect(() => {
    const count = photos?.length || 0;
    if (count > 1 && (prevLastRef.current !== undefined || !edit) && prevLastRef.current !== lastPhotoId) {
      setActivePhoto(count - 1);
    }
    prevLastRef.current = lastPhotoId;
  }, [lastPhotoId, edit]);

  // Удаление фото (исчез id из списка) — активным становится первое оставшееся
  const photoIdsKey = photos ? photos.map((photo) => String(photo.photoId)).join(',') : '';
  const prevIdsRef = useRef('');
  useEffect(() => {
    const prev = prevIdsRef.current;
    if (prev && photoIdsKey) {
      const removed = prev.split(',').some((id) => id && !photoIdsKey.split(',').includes(id));
      if (removed) setActivePhoto(0);
    }
    prevIdsRef.current = photoIdsKey;
  }, [photoIdsKey]);

  if (!isOpen) return null;

  const showForm = Boolean(parsed) && !loading;
  // Активное фото для просмотра в режиме правки (миниатюры переключают)
  const shownPhoto = photos && photos.length ? photos[Math.min(activePhoto, photos.length - 1)] : null;

  function requestClose() {
    if (!saving) onClose();
  }

  function pickThumbnail(index) {
    setActivePhoto(Math.max(0, Math.min(index, (photos?.length || 1) - 1)));
  }

  async function confirm() {
    setSaving(true);
    setSaveError('');
    try {
      // В режиме правки название и калории не отправляются: они общие для всех пользователей
      const fields = edit
        ? {
            composition: composition.trim(),
            manufacturedAt: manufacturedAt || null,
            expiresAt: expiresAt || null,
            quantity: quantity === '' ? null : Number(quantity)
          }
        : {
            name: name.trim(),
            composition: composition.trim(),
            manufacturedAt: manufacturedAt || null,
            expiresAt: expiresAt || null,
            quantity: quantity === '' ? null : Number(quantity),
            // Калорийность с этикетки уходит в справочник — без неё КБЖУ в таблице нули
            calories: parsed?.calories ?? null
          };
      await onConfirm(fields);
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={requestClose}>
      <div className="modal-card modal-ocr" onClick={(e) => e.stopPropagation()}>
        <header className="modal-ocr-head">
          <div>
            <h3>{title}</h3>
            <p className="muted-hint">{edit ? 'Фото этикетки и сохранённые данные продукта.' : 'Поправьте, что прочиталось с упаковки, и подтвердите.'}</p>
          </div>
          <button type="button" className="modal-close" aria-label="Закрыть" onClick={requestClose}>×</button>
        </header>

        <div className="modal-ocr-body">
          <div>
            <div className={loading ? 'ocr-preview is-loading' : 'ocr-preview'}>
              {shownPhoto
                ? <img src={shownPhoto.imagePath} alt="Фото этикетки" />
                : previewSrc && <img src={previewSrc} alt="Фото этикетки" />}
            </div>
            {/* Полоса миниатюр: в режиме правки видна и при одном фото — иначе последнее не удалить */}
            {photos && photos.length > 0 && (edit || photos.length > 1) && (
              <div className="ocr-thumbs">
                {photos.map((photo, index) => (
                  <div key={photo.photoId ?? index}>
                    <img
                      src={photo.imagePath}
                      className={index === activePhoto ? 'ocr-thumb active' : 'ocr-thumb'}
                      alt=""
                      onClick={() => {
                        setActivePhoto(index);
                        // add-режим: состав — данные этого фото; имя подставляем только если
                        // у фото оно распознано (пустое не затирает уже введённое/лучшее)
                        // (в режиме правки поля — данные продукта, фото не меняет их)
                        if (!edit && photo.parsedName !== undefined) {
                          if (photo.parsedName) setName(photo.parsedName);
                          setComposition(photo.parsedComposition || '');
                        }
                      }}
                    />
                    {onDeleteThumb && photo.photoId && (edit || index > 0) && (
                      <button
                        type="button"
                        className="ocr-thumb-del"
                        aria-label="Удалить фото"
                        title="Удалить фото"
                        onClick={() => onDeleteThumb(photo.photoId, index)}
                      >×</button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {onAddPhoto && (
              <div className="ocr-add-photo">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={onAddPhoto}
                  disabled={addPhotoDisabled || addingPhoto || loading}
                >
                  {addingPhoto ? 'Загружаем…' : edit ? 'Загрузить ещё фото' : 'Добавить фото'}
                </button>
                {addPhotoDisabled && <p className="muted-hint">Максимум 5 фото на продукт</p>}
              </div>
            )}
          </div>

          {loading && (
            <div className="ocr-status" role="status">
              <div className="ocr-spinner" />
              <p>Распознаём этикетку…</p>
              <p className="muted-hint">Это занимает до полминуты. Ничего не сохранится, пока вы не нажмёте «Подтвердить».</p>
            </div>
          )}

          {!loading && error && (
            <div className="ocr-status" role="alert">
              <div className="ocr-error">
                <p><strong>Этикетку прочитать не удалось</strong></p>
                <p className="muted-hint">{error}</p>
              </div>
            </div>
          )}

          {showForm && (
            <div className="ocr-result">
              <p className="panel-label">Мы увидели</p>
              <label className="stack-field">
                Название
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Например: Масло топленое" disabled={edit} />
              </label>
              {edit && (
                <label className="stack-field">
                  Тип
                  <input value={typeName || 'Прочее'} disabled />
                </label>
              )}
              <label className="stack-field">
                Состав / Заметка
                <textarea value={composition} onChange={(e) => setComposition(e.target.value)} placeholder="Состав не распознан, впишите вручную" rows={3} />
                {!composition && (previewSrc || (photos && photos.length)) && (
                  <p className="muted-hint">На фото состав не читается — сфотографируйте блок «Состав» ближе и без блика.</p>
                )}
              </label>
              <div className="split-fields">
                <label className="stack-field">
                  Изготовлен
                  <input type="date" value={manufacturedAt} onChange={(e) => setManufacturedAt(e.target.value)} />
                </label>
                <label className="stack-field">
                  Годен до
                  <input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
                </label>
              </div>
              <label className="stack-field">
                Количество, {parsed?.unit || 'г'}
                <input type="number" min="0" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="необязательно" />
              </label>
              {parsed?.calories != null && <p className="muted-hint">Калорийность по этикетке: {formatNum(parsed.calories)} ккал на 100 г.</p>}
              <p className="muted-hint">{edit ? '«Отмена» закроет окно без сохранения правок.' : '«Отмена» ничего не сохраняет — продукт попадёт в запасы только после подтверждения.'}</p>
            </div>
          )}
        </div>

        <footer className="modal-ocr-actions">
          {saveError && <p className="ocr-save-error" role="alert">Ошибка: {saveError}</p>}
          <button type="button" className="btn-ghost" onClick={requestClose} disabled={saving}>Отмена</button>
          {!loading && error && <button type="button" onClick={onRetry}>Выбрать другое фото</button>}
          {showForm && (
            <button type="button" onClick={confirm} disabled={saving || addingPhoto || (!edit && !name.trim())}>
              {saving ? 'Сохраняем…' : edit ? 'Сохранить' : 'Подтвердить'}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

const OCR_PHOTO_LIMIT = 5;

export function PantryPage() {
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fromMatch = searchParams.get('from') === 'match';
  const tab = searchParams.get('tab') === 'buy' ? 'buy' : 'stock';
  const [ingredients, setIngredients] = useState([]);
  const [types, setTypes] = useState([]);
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState('');
  const [shopping, setShopping] = useState(null);
  const [msg, setMsg] = useState('');
  const photoRef = useRef(null);

  // Сообщение живёт 6 секунд и гаснет — не «висит» под таблицей
  useEffect(() => {
    if (!msg) return undefined;
    const timer = setTimeout(() => setMsg(''), 6000);
    return () => clearTimeout(timer);
  }, [msg]);

  // Состояние для модального окна OCR: пока окно открыто, в базе ничего нет
  const [ocrModal, setOcrModal] = useState({
    isOpen: false,
    previewUrl: null,
    imagePath: '',
    photoId: null,
    loading: false,
    parsed: null,
    error: null,
    extraPhotos: []
  });
  // Модалка повторной правки: продукт из строки запасов; фото — отдельным состоянием,
  // чтобы обновление миниатюр не пересоздавало parsed и не затирало правки полей
  const [editModal, setEditModal] = useState(null);
  // Режим построчного редактирования (карандаш): IngredientId строки с активными полями
  const [editingId, setEditingId] = useState(null);
  const [editPhotos, setEditPhotos] = useState([]);
  const [addingPhoto, setAddingPhoto] = useState(false);

  async function onPantryPhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    // Дозагрузка в открытую модалку правки: распознать, привязать к продукту, обновить миниатюры
    if (editModal) {
      setAddingPhoto(true);
      try {
        const data = await uploadFile('/api/upload_receipt', file, { token, folder: 'pantry' });
        await api(`/api/client/pantry/photo/${data.photoId}/attach`, {
          method: 'POST',
          token,
          body: { ingredientId: Number(editModal.row.IngredientId) }
        });
        const photos = await api(`/api/client/pantry/photo/by-ingredient/${editModal.row.IngredientId}`, { token });
        setEditPhotos(photos);
        setMsg('Фото добавлено к продукту');
      } catch (error) {
        setMsg(`Не удалось добавить фото: ${error.message}`);
      } finally {
        setAddingPhoto(false);
      }
      return;
    }
    // Второе фото в окне первого подтверждения: распознаём и добавляем в миниатюры, поля не трогаем.
    // Распознанные данные фото сохраняем — при клике по миниатюре они подставляются в поля
    if (ocrModal.isOpen && ocrModal.parsed) {
      setAddingPhoto(true);
      try {
        const data = await uploadFile('/api/upload_receipt', file, { token, folder: 'pantry' });
        setOcrModal((prev) => ({
          ...prev,
          extraPhotos: [...prev.extraPhotos, {
            photoId: data.photoId,
            imagePath: data.imagePath || prev.previewUrl,
            parsedName: data.parsedName || '',
            parsedComposition: data.parsedComposition || ''
          }]
        }));
      } catch (error) {
        setMsg(`Не удалось добавить фото: ${error.message}`);
      } finally {
        setAddingPhoto(false);
      }
      return;
    }
    // Превью до ответа сервера — локальная копия файла
    const previewUrl = URL.createObjectURL(file);
    setOcrModal({
      isOpen: true,
      previewUrl,
      imagePath: '',
      photoId: null,
      loading: true,
      parsed: null,
      error: null,
      extraPhotos: []
    });
    try {
      const data = await uploadFile('/api/upload_receipt', file, { token, folder: 'pantry' });
      setOcrModal((prev) => ({
        ...prev,
        loading: false,
        imagePath: data.imagePath || prev.previewUrl,
        photoId: data.photoId ?? null,
        parsed: {
          name: data.parsedName || '',
          composition: data.parsedComposition || '',
          calories: data.caloriesPer100g ?? null,
          unit: data.unit || 'г'
        }
      }));
    } catch (error) {
      setOcrModal((prev) => ({
        ...prev,
        loading: false,
        parsed: null,
        error: error.message || 'Ошибка при распознавании'
      }));
    }
  }

  // Подтверждение: только здесь продукт попадает в справочник и запасы.
  // Дополнительные фото (вторая сторона этикетки) едут тем же запросом и привязываются к одному продукту
  async function confirmOcrPhoto(fields) {
    const data = await api(`/api/upload_receipt/${ocrModal.photoId}/confirm`, {
      method: 'POST',
      token,
      body: {
        ...fields,
        extraPhotoIds: ocrModal.extraPhotos.map((photo) => photo.photoId).filter(Boolean)
      }
    });
    setRows((data.items || []).map(normalizePantryRow));
    closeOcrModal();
    setMsg(data.message || 'Добавлено в запасы');
  }

  function closeOcrModal() {
    if (ocrModal.previewUrl) {
      URL.revokeObjectURL(ocrModal.previewUrl);
    }
    setOcrModal({
      isOpen: false,
      previewUrl: null,
      imagePath: '',
      photoId: null,
      loading: false,
      parsed: null,
      error: null,
      extraPhotos: []
    });
  }

  function retryOcr() {
    closeOcrModal();
    photoRef.current?.click();
  }

  // Данные модалки повторной правки: поля строки запасов (фото живут в editPhotos отдельно).
  // Мусорная заметка (старый OCR) не показывается — пустое поле с «впишите вручную»;
  // в БД ничего не затирается, сохранится то, что введёт пользователь
  const editData = useMemo(() => (editModal ? {
    typeName: editModal.row.TypeName || 'Прочее',
    parsed: {
      name: editModal.row.IngredientName,
      composition: compositionLooksValid(compositionText(editModal.row.Notes)) ? compositionText(editModal.row.Notes) : '',
      calories: editModal.row.CaloriesPer100g,
      unit: editModal.row.Unit
    },
    initial: {
      manufacturedAt: editModal.row.ManufacturedAt,
      expiresAt: editModal.row.ExpiresAt,
      quantity: editModal.row.Quantity
    }
  } : null), [editModal]);

  // Карандаш у строки с фото открывает модалку правки, у строки без фото включает
  // редактирование прямо в таблице. Клик по самой строке: с фото — модалка, без фото — ничего
  async function openEditModal(row, fromPencil = false) {
    setEditModal({ row });
    setEditPhotos([]);
    try {
      const photos = await api(`/api/client/pantry/photo/by-ingredient/${row.IngredientId}`, { token });
      setEditPhotos(photos);
    } catch (error) {
      setEditModal(null);
      if (fromPencil) setEditingId(Number(row.IngredientId));
    }
  }

  // Крестик на миниатюре в модалке правки: удалить фото из журнала и обновить полосу
  async function deleteEditPhoto(photoId) {
    try {
      await api(`/api/client/pantry/photo/${photoId}`, { method: 'DELETE', token });
      const photos = await api(`/api/client/pantry/photo/by-ingredient/${editModal.row.IngredientId}`, { token });
      setEditPhotos(photos);
      if (photos.length) {
        setMsg('Фото удалено');
      } else {
        setEditModal(null);
        setMsg('Фото удалены — правьте поля в строке таблицы');
      }
    } catch (error) {
      setMsg(`Не удалось удалить фото: ${error.message}`);
    }
  }

  // Крестик на дозагруженном фото в окне подтверждения: убрать из списка и из журнала
  async function deleteExtraPhoto(photoId) {
    try {
      await api(`/api/client/pantry/photo/${photoId}`, { method: 'DELETE', token });
      setOcrModal((prev) => ({ ...prev, extraPhotos: prev.extraPhotos.filter((photo) => photo.photoId !== photoId) }));
      setMsg('Фото удалено');
    } catch (error) {
      setMsg(`Не удалось удалить фото: ${error.message}`);
    }
  }

  // Название и тип не отправляются: они общие для всех пользователей (справочник)
  async function saveEditModal(fields) {
    const id = Number(editModal.row.IngredientId);
    const updated = rows.map((item) => (Number(item.IngredientId) === id ? {
      ...item,
      Quantity: fields.quantity == null ? '' : String(fields.quantity),
      ManufacturedAt: fields.manufacturedAt || '',
      ExpiresAt: fields.expiresAt || '',
      Notes: fields.composition ? `Состав: ${fields.composition}` : ''
    } : item));
    await savePantryRows(updated);
    setRows(updated);
    setEditModal(null);
    setMsg(`Сохранено: ${editModal.row.IngredientName}`);
  }

  useEffect(() => {
    if (!token) return;
    api('/api/meta/ingredients', { token }).then(setIngredients).catch(() => setIngredients([]));
    api('/api/meta/ingredient-types').then(setTypes).catch(() => setTypes([]));
    api('/api/client/pantry', { token })
      .then((list) => setRows(list.map(normalizePantryRow)))
      .catch(() => setRows([]));
    setShopping(readShoppingList(user?.id));
  }, [token, user?.id]);

  async function addIngredient(name) {
    const found = ingredients.find((item) => String(item.IngredientName).toLowerCase() === name.toLowerCase());
    try {
      let id = found ? Number(found.IngredientId) : null;
      if (!id) {
        const result = await api('/api/client/dictionary', { method: 'POST', token, body: { kind: 'ingredient', name } });
        const rows = await api('/api/meta/ingredients', { token });
        setIngredients(rows);
        id = Number(result.id);
      }
      if (id) addProduct({ IngredientId: id, IngredientName: name, Unit: 'г', TypeId: types.at(-1)?.TypeId || '', TypeName: types.at(-1)?.TypeName || 'Прочее' });
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  async function savePantryRows(list) {
    await api('/api/client/pantry', {
      method: 'PUT',
      token,
      body: {
        items: list.map((row) => ({
          ingredientId: row.IngredientId,
          quantity: row.Quantity === '' || row.Quantity == null ? null : Number(row.Quantity),
          typeId: row.TypeId ? Number(row.TypeId) : null,
          manufacturedAt: row.ManufacturedAt || null,
          expiresAt: row.ExpiresAt || null,
          notes: row.Notes || null
        }))
      }
    });
  }

  async function savePantry(event) {
    event.preventDefault();
    try {
      await savePantryRows(rows);
      if (fromMatch) navigate('/client/match');
      else setMsg('Запасы сохранены');
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  // Галочка в редактируемой строке: тот же PUT /api/client/pantry, выход из режима правки
  async function saveInlineRow() {
    try {
      await savePantryRows(rows);
      setEditingId(null);
      setMsg('Запасы сохранены');
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  function addProduct(item) {
    const id = Number(item.IngredientId);
    if (!id || rows.some((row) => Number(row.IngredientId) === id)) return;
    setRows((prev) => [...prev, {
      IngredientId: id,
      IngredientName: item.IngredientName,
      TypeId: item.TypeId || '',
      TypeName: item.TypeName || 'Прочее',
      Unit: item.Unit || 'г',
      CaloriesPer100g: item.CaloriesPer100g,
      ProteinsPer100g: item.ProteinsPer100g,
      FatsPer100g: item.FatsPer100g,
      CarbsPer100g: item.CarbsPer100g,
      Quantity: '',
      ManufacturedAt: '',
      ExpiresAt: '',
      Notes: ''
    }]);
    setQuery('');
  }

  function patchRow(id, field, value) {
    setRows((prev) => prev.map((row) => (Number(row.IngredientId) === id ? { ...row, [field]: value } : row)));
  }

  function nutritionOf(row) {
    const hasData = row.CaloriesPer100g != null || row.ProteinsPer100g != null || row.FatsPer100g != null || row.CarbsPer100g != null;
    if (!hasData) return { empty: true };
    const qty = Number(row.Quantity);
    const unit = String(row.Unit || '').toLowerCase();
    // Пустые граммы — показываем справочно на 100 г, заполненные — пересчитываем
    const factor = qty ? (unit === 'шт' || unit === 'pcs' ? qty : qty / 100) : 1;
    const scale = (value) => (value == null ? null : (Number(value) || 0) * factor);
    return {
      empty: false,
      per100: !qty,
      calories: scale(row.CaloriesPer100g),
      proteins: scale(row.ProteinsPer100g),
      fats: scale(row.FatsPer100g),
      carbs: scale(row.CarbsPer100g)
    };
  }

  const suggestions = ingredients
    .filter((item) => !rows.some((row) => Number(row.IngredientId) === Number(item.IngredientId)))
    .filter((item) => !query || String(item.IngredientName).toLowerCase().includes(query.toLowerCase()))
    .slice(0, 8);

  function openTab(next) {
    const params = new URLSearchParams(searchParams);
    if (next === 'buy') params.set('tab', 'buy');
    else params.delete('tab');
    navigate({ pathname: '/client/pantry', search: params.toString() }, { replace: true });
  }

  return (
    <section className="planner">
      <header className="page-head">
        <p className="eyebrow">Кабинет</p>
        <h2>Продукты дома</h2>
        <p className="lede">Запасы — таблица того, что уже дома: тип, граммы, КБЖУ на это количество, даты и заметка. Пустые даты можно не заполнять. Если граммов меньше, чем в рецепте, остаток попадёт в покупки.</p>
      </header>
      <div className="meal-pills pantry-tabs">
        <button type="button" className={tab === 'stock' ? 'meal-pill active' : 'meal-pill'} onClick={() => openTab('stock')}>Запасы</button>
        <button type="button" className={tab === 'buy' ? 'meal-pill active' : 'meal-pill'} onClick={() => openTab('buy')}>Покупки</button>
      </div>
      {tab === 'stock' ? (
        <form className="form" onSubmit={savePantry}>
          <div className="card">
            <label className="stack-field">
              Добавить продукт
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Название из справочника" />
            </label>
            <input ref={photoRef} type="file" accept="image/*" hidden onChange={onPantryPhoto} />
            <button type="button" className="btn-ghost" onClick={() => photoRef.current?.click()}>Загрузить фото</button>
            {query && suggestions.length ? (
              <div className="suggest-list">
                {suggestions.map((item) => (
                  <button type="button" key={item.IngredientId} className="btn-ghost" onClick={() => addProduct(item)}>
                    {item.IngredientName}{item.TypeName ? ` · ${item.TypeName}` : ''}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="pantry-table-wrap">
              <table className="pantry-table">
                <thead>
                  <tr>
                    <th>Продукт</th>
                    <th>Тип</th>
                    <th>Сколько</th>
                    <th>КБЖУ на это количество</th>
                    <th>Изготовлен</th>
                    <th>Годен до</th>
                    <th>Заметка</th>
                    <th>Действия</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length ? rows.map((row) => {
                    const food = nutritionOf(row);
                    const soon = row.ExpiresAt && row.ExpiresAt <= localISODate(2);
                    const editing = Number(editingId) === Number(row.IngredientId);
                    const kbjuCell = (
                      <td>
                        {food.empty
                          ? <span className="muted-hint">нет данных</span>
                          : `${food.per100 ? 'на 100 г: ' : ''}${formatNum(food.calories)} ккал · Б ${formatNum(food.proteins)} · Ж ${formatNum(food.fats)} · У ${formatNum(food.carbs)}`}
                      </td>
                    );
                    const removeCell = (
                      <button type="button" className="pantry-remove" aria-label="Убрать" title="Удалить из запасов" onClick={() => setRows((prev) => prev.filter((item) => item.IngredientId !== row.IngredientId))}>×</button>
                    );
                    const actionsCell = (buttons) => (
                      <td>
                        <div className="pantry-actions">{buttons}</div>
                      </td>
                    );
                    return (
                      <tr
                        key={row.IngredientId}
                        className={soon ? 'expires-soon' : ''}
                        title={expiryNote(row.ExpiresAt) || 'Фото этикетки и правки'}
                      >
                        <td>{row.IngredientName}</td>
                        {editing ? (
                          <>
                            <td>
                              <select value={row.TypeId || ''} onChange={(event) => {
                                const typeId = Number(event.target.value);
                                const type = types.find((item) => Number(item.TypeId) === typeId);
                                setRows((prev) => prev.map((item) => (
                                  Number(item.IngredientId) === Number(row.IngredientId)
                                    ? { ...item, TypeId: typeId, TypeName: type?.TypeName || '' }
                                    : item
                                )));
                              }}>
                                {!row.TypeId ? <option value="">Прочее</option> : null}
                                {types.map((type) => <option key={type.TypeId} value={type.TypeId}>{type.TypeName}</option>)}
                              </select>
                            </td>
                            <td>
                              <input className="pantry-qty" type="number" min="0" step="1" placeholder="0" value={row.Quantity} onChange={(event) => patchRow(row.IngredientId, 'Quantity', event.target.value)} />
                              <span className="unit-tag">{row.Unit || 'г'}</span>
                            </td>
                            {kbjuCell}
                            <td><input type="date" value={row.ManufacturedAt} onChange={(event) => patchRow(row.IngredientId, 'ManufacturedAt', event.target.value)} /></td>
                            <td><input type="date" className={soon ? 'expired-date' : undefined} value={row.ExpiresAt} onChange={(event) => patchRow(row.IngredientId, 'ExpiresAt', event.target.value)} /></td>
                            <td><input value={row.Notes} placeholder="необязательно" onChange={(event) => patchRow(row.IngredientId, 'Notes', event.target.value)} /></td>
                            {actionsCell([
                              <button key="save" type="button" className="icon-btn on" aria-label="Сохранить строку" title="Сохранить" onClick={saveInlineRow}>{CHECK_ICON}</button>,
                              removeCell
                            ])}
                          </>
                        ) : (
                          <>
                            <td>{row.TypeName || 'Прочее'}</td>
                            <td>
                              {row.Quantity !== '' && row.Quantity != null
                                ? `${row.Quantity} ${row.Unit || 'г'}`
                                : <span className="muted-hint">—</span>}
                            </td>
                            {kbjuCell}
                            <td>{row.ManufacturedAt ? isoToRuDate(row.ManufacturedAt) : <span className="muted-hint">—</span>}</td>
                            <td>{row.ExpiresAt ? <span className={soon ? 'expired-date' : undefined}>{isoToRuDate(row.ExpiresAt)}</span> : <span className="muted-hint">—</span>}</td>
                            <td title={compositionText(row.Notes) || undefined}>
                              {compositionText(row.Notes)
                                ? <span className="pantry-note">{compositionText(row.Notes)}</span>
                                : <span className="muted-hint">необязательно</span>}
                            </td>
                            {actionsCell([
                              <button key="edit" type="button" className="icon-btn" aria-label="Редактировать" title="Редактировать" onClick={() => openEditModal(row, true)}>{PENCIL_ICON}</button>,
                              removeCell
                            ])}
                          </>
                        )}
                      </tr>
                    );
                  }) : (
                    <tr><td colSpan="8">Пока пусто. Найдите продукт выше и добавьте строку.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <AddOwn label="Добавить свой продукт" onAdd={addIngredient} />
            <div className="pantry-footer">
              {msg && <p className={messageClass(msg)}>{msg}</p>}
              <button type="submit" className="center-btn">{fromMatch ? 'Сохранить и вернуться' : 'Сохранить запасы'}</button>
            </div>
          </div>
        </form>
      ) : (
        <div className="form">
          {shopping ? (
            <>
              <ShopLists have={shopping.have} buy={shopping.buy} />
              <button type="button" className="center-btn" onClick={() => downloadTextFile('spisok-pokupok.txt', shoppingListFileText(shopping))}>Скачать список</button>
            </>
          ) : (
            <p className="lede">Списка ещё нет. Составьте меню в генераторе и нажмите «Список покупок».</p>
          )}
        </div>
      )}

      <OcrModal
        isOpen={ocrModal.isOpen}
        onClose={closeOcrModal}
        onRetry={retryOcr}
        previewSrc={ocrModal.imagePath || ocrModal.previewUrl}
        loading={ocrModal.loading}
        error={ocrModal.error}
        parsed={ocrModal.parsed}
        onConfirm={confirmOcrPhoto}
        photos={ocrModal.parsed && ocrModal.extraPhotos.length
          ? [{ photoId: ocrModal.photoId, imagePath: ocrModal.imagePath || ocrModal.previewUrl, parsedName: ocrModal.parsed.name, parsedComposition: ocrModal.parsed.composition }, ...ocrModal.extraPhotos]
          : null}
        onAddPhoto={() => photoRef.current?.click()}
        addPhotoDisabled={1 + ocrModal.extraPhotos.length >= OCR_PHOTO_LIMIT}
        addingPhoto={addingPhoto}
        onDeleteThumb={deleteExtraPhoto}
      />
      {editData && (
        <OcrModal
          isOpen
          edit
          title="Правки продукта"
          typeName={editData.typeName}
          photos={editPhotos}
          parsed={editData.parsed}
          initial={editData.initial}
          onClose={() => setEditModal(null)}
          onConfirm={saveEditModal}
          onAddPhoto={() => photoRef.current?.click()}
          addPhotoDisabled={editPhotos.length >= OCR_PHOTO_LIMIT}
          addingPhoto={addingPhoto}
          onDeleteThumb={deleteEditPhoto}
        />
      )}
    </section>
  );
}

export function ParametersPage() {
  const { token } = useAuth();
  const [goals, setGoals] = useState([]);
  const [form, setForm] = useState({ weightKg: '', heightCm: '', birthDate: '', gender: '', activityLevel: 'Sedentary', goalId: '' });
  const [storedAge, setStoredAge] = useState(null);
  const [norm, setNorm] = useState(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api('/api/meta/goals').then(setGoals).catch(() => setGoals([]));
    api('/api/auth/me', { token }).then((me) => {
      setStoredAge(me.Age == null ? null : Number(me.Age));
      setForm({
        weightKg: me.WeightKg ?? '',
        heightCm: me.HeightCm ?? '',
        birthDate: dateInputValue(me.BirthDate),
        gender: me.Gender || '',
        activityLevel: me.ActivityLevel || 'Sedentary',
        goalId: me.GoalId ? String(me.GoalId) : ''
      });
    }).catch((error) => setMsg(error.message));
  }, [token]);

  useEffect(() => {
    const age = ageFromBirth(form.birthDate) ?? storedAge;
    const timer = setTimeout(() => {
      api('/api/client/calorie-preview', {
        method: 'POST',
        token,
        body: {
          weightKg: form.weightKg,
          heightCm: form.heightCm,
          age,
          gender: form.gender || null,
          activityLevel: form.activityLevel || 'Sedentary',
          goalId: form.goalId ? Number(form.goalId) : null
        }
      }).then(setNorm).catch(() => setNorm(null));
    }, 200);
    return () => clearTimeout(timer);
  }, [form, storedAge, token]);

  function setField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    try {
      await api('/api/client/profile', {
        method: 'PUT',
        token,
        body: {
          weightKg: form.weightKg,
          heightCm: form.heightCm,
          birthDate: form.birthDate,
          gender: form.gender || null,
          activityLevel: form.activityLevel || 'Sedentary',
          goalId: form.goalId ? Number(form.goalId) : null
        }
      });
      setMsg('Параметры сохранены');
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  return (
    <section className="planner">
      <header className="page-head">
        <p className="eyebrow">Расчёт</p>
        <h2>Параметры питания</h2>
        <p className="lede">Пол, возраст, рост, вес, активность и цель. Имя и почта живут в профиле. Если рост или вес не указаны, норма берётся из середины диапазона таблицы по возрасту и полу.</p>
      </header>
      <form className="planner-panel" onSubmit={submit}>
        <div className="param-grid">
          <article className="param-card">
            <div className="param-title"><span className="step-num">1</span><h3>Пол</h3></div>
            <div className="choice-row">
              <button type="button" className={form.gender === 'Male' ? 'choice active' : 'choice'} onClick={() => setField('gender', 'Male')}>Мужской</button>
              <button type="button" className={form.gender === 'Female' ? 'choice active' : 'choice'} onClick={() => setField('gender', 'Female')}>Женский</button>
            </div>
          </article>
          <article className="param-card">
            <div className="param-title"><span className="step-num">2</span><h3>Возраст</h3></div>
            <input type="date" value={form.birthDate} onChange={(event) => setField('birthDate', event.target.value)} />
            <input className="age-field" readOnly value={(ageFromBirth(form.birthDate) ?? storedAge) == null ? '' : `${ageFromBirth(form.birthDate) ?? storedAge} лет`} />
          </article>
          <article className="param-card">
            <div className="param-title"><span className="step-num">3</span><h3>Рост</h3></div>
            <label className="unit-field">
              <input value={form.heightCm} onChange={(event) => setField('heightCm', event.target.value)} type="number" min="50" max="250" placeholder="168" />
              <span>см</span>
            </label>
          </article>
          <article className="param-card">
            <div className="param-title"><span className="step-num">4</span><h3>Вес</h3></div>
            <label className="unit-field">
              <input value={form.weightKg} onChange={(event) => setField('weightKg', event.target.value)} type="number" min="20" max="400" step="0.1" placeholder="62.5" />
              <span>кг</span>
            </label>
          </article>
        </div>
        <article className="param-card">
          <div className="param-title"><span className="step-num">5</span><h3>Активность</h3></div>
          <div className="choice-row thirds">
            <button type="button" className={form.activityLevel === 'Sedentary' ? 'choice active' : 'choice'} onClick={() => setField('activityLevel', 'Sedentary')}>Сидячий</button>
            <button type="button" className={form.activityLevel === 'Moderate' ? 'choice active' : 'choice'} onClick={() => setField('activityLevel', 'Moderate')}>Умеренный</button>
            <button type="button" className={form.activityLevel === 'Active' ? 'choice active' : 'choice'} onClick={() => setField('activityLevel', 'Active')}>Активный</button>
          </div>
          <p className="muted-hint">Коэффициент к формуле Миффлина — Сан Жеора: сидячий ×1,2, умеренный ×1,55, активный ×1,725.</p>
        </article>
        <label className="stack-field">
          Цель питания
          <select value={form.goalId} onChange={(event) => setField('goalId', event.target.value)}>
            <option value="">Не выбрана</option>
            {goals.map((goal) => <option key={goal.GoalId} value={goal.GoalId}>{goal.GoalName}</option>)}
          </select>
        </label>
        <p className="norm-line">
          {norm?.dailyCalories
            ? `Суточная норма: ${formatNum(norm.dailyCalories)} ккал. ${norm.source === 'table' ? 'Середина таблицы, точных роста или веса нет.' : 'Формула Миффлина — Сан Жеора.'} Похудение снижает норму на 15%, набор массы повышает на 15%.`
            : 'Укажите пол и возраст — без них норму не посчитать.'}
        </p>
        <button type="submit">Сохранить параметры</button>
      </form>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
    </section>
  );
}

function ownStorageKey(userId) {
  return userId ? `ration-own-${userId}` : '';
}

function readOwn(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(ownStorageKey(userId)) || '{}');
    return {
      allergen: saved.allergen || [],
      restriction: saved.restriction || [],
      like: saved.like || [],
      dislike: saved.dislike || []
    };
  } catch (error) {
    return { allergen: [], restriction: [], like: [], dislike: [] };
  }
}

function AddOwn({ label, onAdd }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');

  function submit() {
    const name = text.trim();
    if (name.length < 2) return;
    onAdd(name);
    setText('');
    setOpen(false);
  }

  if (!open) {
    return <button type="button" className="btn-ghost add-own" onClick={() => setOpen(true)}>+ {label}</button>;
  }
  return (
    <div className="own-row">
      <input value={text} onChange={(event) => setText(event.target.value)} placeholder={label} />
      <button type="button" onClick={submit}>Добавить</button>
    </div>
  );
}

export function PreferencesPage() {
  const { token, user } = useAuth();
  const [allergens, setAllergens] = useState([]);
  const [restrictions, setRestrictions] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [allergenIds, setAllergenIds] = useState([]);
  const [restrictionIds, setRestrictionIds] = useState([]);
  const [likeIds, setLikeIds] = useState([]);
  const [dislikeIds, setDislikeIds] = useState([]);
  const [customText, setCustomText] = useState('');
  const [mine, setMine] = useState(() => readOwn(user?.id));
  const [msg, setMsg] = useState('');

  useEffect(() => {
    Promise.all([
      api('/api/meta/allergens'),
      api('/api/meta/restrictions'),
      api('/api/meta/ingredients'),
      api('/api/client/preferences', { token })
    ]).then(([allergenRows, restrictionRows, ingredientRows, prefs]) => {
      setAllergens(allergenRows);
      setRestrictions(restrictionRows);
      setIngredients(ingredientRows);
      setAllergenIds(prefs.allergenIds || []);
      setRestrictionIds(prefs.restrictionIds || []);
      setLikeIds(prefs.likeIds || []);
      setDislikeIds(prefs.dislikeIds || []);
      setCustomText((prefs.customTerms || []).join(', '));
    }).catch((error) => setMsg(error.message));
  }, [token]);

  function remember(bucket, name) {
    setMine((prev) => {
      const next = { ...prev, [bucket]: [...new Set([...(prev[bucket] || []), name])] };
      const key = ownStorageKey(user?.id);
      if (key) localStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  }

  async function addOwn(bucket, name) {
    const kind = bucket === 'like' || bucket === 'dislike' ? 'ingredient' : bucket;
    const lists = { allergen: allergens, restriction: restrictions, ingredient: ingredients };
    const keys = {
      allergen: ['AllergenId', 'AllergenName'],
      restriction: ['RestrictionId', 'RestrictionName'],
      ingredient: ['IngredientId', 'IngredientName']
    };
    const [idKey, labelKey] = keys[kind];
    const found = lists[kind].find((item) => String(item[labelKey]).toLowerCase() === name.toLowerCase());
    try {
      let id = found ? Number(found[idKey]) : null;
      if (!id) {
        const result = await api('/api/client/dictionary', { method: 'POST', token, body: { kind, name } });
        const path = kind === 'allergen' ? '/api/meta/allergens' : kind === 'restriction' ? '/api/meta/restrictions' : '/api/meta/ingredients';
        const rows = await api(path, { token });
        if (kind === 'allergen') setAllergens(rows);
        else if (kind === 'restriction') setRestrictions(rows);
        else setIngredients(rows);
        id = Number(result.id);
      }
      if (bucket === 'allergen') setAllergenIds((prev) => [...new Set([...prev, id])]);
      else if (bucket === 'restriction') setRestrictionIds((prev) => [...new Set([...prev, id])]);
      else if (bucket === 'like') setLikeIds((prev) => [...new Set([...prev, id])]);
      else setDislikeIds((prev) => [...new Set([...prev, id])]);
      remember(bucket, name);
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  async function save(event) {
    event.preventDefault();
    try {
      const saved = await api('/api/client/preferences', {
        method: 'PUT',
        token,
        body: { allergenIds, restrictionIds, likeIds, dislikeIds, customText }
      });
      if (Array.isArray(saved.allergenIds)) setAllergenIds(saved.allergenIds);
      if (Array.isArray(saved.dislikeIds)) setDislikeIds(saved.dislikeIds);
      if (Array.isArray(saved.customTerms)) setCustomText(saved.customTerms.join(', '));
      setMsg(saved.message || 'Предпочтения сохранены');
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  return (
    <section className="planner">
      <header className="page-head">
        <p className="eyebrow">Вкусы</p>
        <h2>Что исключить и что оставить</h2>
        <p className="lede">Отметьте готовые пункты или добавьте новый в том же списке.</p>
      </header>
      <form className="form" onSubmit={save}>
        <div className="card">
          <h4>Аллергены</h4>
          <CheckList options={allergens} selected={allergenIds} onChange={setAllergenIds} idKey="AllergenId" labelKey="AllergenName" mineNames={mine.allergen} />
          {customText ? <p className="muted-hint">Уже только у вас: {customText}</p> : null}
          <AddOwn label="Добавить аллерген" onAdd={(name) => addOwn('allergen', name)} />
        </div>
        <div className="card">
          <h4>Ограничения</h4>
          <p className="muted-hint">Если не хотите супы на обед, отметьте «Без супов». Своё ограничение можно добавить в этот же список.</p>
          <CheckList options={restrictions} selected={restrictionIds} onChange={setRestrictionIds} idKey="RestrictionId" labelKey="RestrictionName" mineNames={mine.restriction} />
          <AddOwn label="Добавить ограничение" onAdd={(name) => addOwn('restriction', name)} />
        </div>
        <div className="grid">
          <div className="card">
            <h4>Любимые продукты</h4>
            <CheckList options={ingredients} selected={likeIds} onChange={setLikeIds} idKey="IngredientId" labelKey="IngredientName" mineNames={mine.like} />
            <AddOwn label="Добавить продукт" onAdd={(name) => addOwn('like', name)} />
          </div>
          <div className="card">
            <h4>Нелюбимые продукты</h4>
            <CheckList options={ingredients} selected={dislikeIds} onChange={setDislikeIds} idKey="IngredientId" labelKey="IngredientName" mineNames={mine.dislike} />
            <AddOwn label="Добавить продукт" onAdd={(name) => addOwn('dislike', name)} />
          </div>
        </div>
        <button type="submit" className="center-btn">Сохранить</button>
      </form>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
    </section>
  );
}

function DayStat({ day, dailyCalories }) {
  // Процент дня — с учётом салатов-дополнений: без них день с супом+салатом показывал заниженный процент
  const sum = (day.meals || []).reduce((acc, meal) => {
    const extras = (meal.extras || []).reduce((a, extra) => a + (Number(extra.Calories) || 0), 0);
    return acc + (Number(meal.picked?.Calories) || 0) + extras;
  }, 0);
  const percent = dailyCalories ? Math.round((sum / dailyCalories) * 100) : null;
  return (
    <p className="muted-hint">
      За день {formatNum(sum)} ккал{percent != null ? ` · ${percent}% от нормы` : ''}
    </p>
  );
}

function MatchResult({ item, token, servings, mealType, favorite, inHistory, onFavorite, onHistory, onMessage, showIngredients, onKeep, onReplace }) {
  async function favoriteToggle() {
    try {
      if (favorite) {
        await api(`/api/client/favorites/${item.RecipeId}`, { method: 'DELETE', token });
        onFavorite(item.RecipeId, false);
      } else {
        await api('/api/client/favorites', { method: 'POST', token, body: { recipeId: item.RecipeId } });
        onFavorite(item.RecipeId, true);
      }
    } catch (error) {
      onMessage(`Ошибка: ${error.message}`);
    }
  }

  async function saveMenu() {
    try {
      if (inHistory) {
        await api(`/api/client/history/recipes/${item.RecipeId}`, { method: 'DELETE', token });
        onHistory(item.RecipeId, false);
      } else {
        await api('/api/client/menus', { method: 'POST', token, body: { mealType, servings, recipeIds: [item.RecipeId] } });
        onHistory(item.RecipeId, true);
      }
    } catch (error) {
      onMessage(`Ошибка: ${error.message}`);
    }
  }

  const tools = (
    <>
      <button type="button" className={favorite ? 'icon-btn liked' : 'icon-btn'} aria-label={favorite ? 'Убрать из избранного' : 'В избранное'} title={favorite ? 'Убрать из избранного' : 'В избранное'} onClick={favoriteToggle}>
        <HeartIcon filled={favorite} />
      </button>
      <button type="button" className={inHistory ? 'icon-btn on' : 'icon-btn'} aria-label={inHistory ? 'Убрать из истории' : 'В историю'} title="В историю" onClick={saveMenu}>
        <HistoryIcon filled={inHistory} />
      </button>
    </>
  );
  return <RecipeCard recipe={item} tools={tools} showIngredients={showIngredients} linkTitle onKeep={onKeep} onReplace={onReplace} />;
}

function planKey(userId) {
  return userId ? `ration-plan-${userId}` : '';
}

function readPlan(userId) {
  if (!userId) return null;
  try {
    return JSON.parse(sessionStorage.getItem(planKey(userId)) || 'null');
  } catch (error) {
    return null;
  }
}

export function MatchPage() {
  const { token, user } = useAuth();
  const saved = readPlan(user?.id);
  const [browseMeal, setBrowseMeal] = useState(saved?.browseMeal || 'Lunch');
  const [meals, setMeals] = useState(saved?.meals?.length ? saved.meals : ['Breakfast', 'Lunch', 'Dinner']);
  const [servings, setServings] = useState(saved?.servings || 1);
  const [days, setDays] = useState(saved?.days || 1);
  const [usePantry, setUsePantry] = useState(Boolean(saved?.usePantry));
  const [result, setResult] = useState(saved?.result || null);
  const [plan, setPlan] = useState(saved?.plan || null);
  const [confirmed, setConfirmed] = useState(Boolean(saved?.confirmed));
  const [keptSlots, setKeptSlots] = useState(saved?.keptSlots || []);
  const [favoriteIds, setFavoriteIds] = useState([]);
  const [historyIds, setHistoryIds] = useState([]);
  const [msg, setMsg] = useState('');
  const [shopOpen, setShopOpen] = useState(false);
  // Дополнение (салат к обеду/ужину), открытое в отдельной модалке
  const [extraModal, setExtraModal] = useState(null);
  const [extraBusy, setExtraBusy] = useState(false);
  // Модалка выбора замены: список альтернатив слота при «Заменить»
  const [replaceModal, setReplaceModal] = useState(null);

  useEffect(() => {
    if (!token) return;
    api('/api/client/favorites', { token })
      .then((rows) => setFavoriteIds(rows.map((row) => row.RecipeId)))
      .catch(() => setFavoriteIds([]));
    api('/api/client/menus', { token })
      .then((menus) => setHistoryIds(recipeIdsFromMenus(menus)))
      .catch(() => setHistoryIds([]));
  }, [token]);

  useEffect(() => {
    const key = planKey(user?.id);
    if (!key) return;
    if (!result && !plan) {
      sessionStorage.removeItem(key);
      return;
    }
    sessionStorage.setItem(key, JSON.stringify({ browseMeal, meals, servings, days, usePantry, result, plan, confirmed, keptSlots }));
  }, [user?.id, browseMeal, meals, servings, days, usePantry, result, plan, confirmed, keptSlots]);

  function markFavorite(recipeId, added) {
    setFavoriteIds((prev) => (added ? [...new Set([...prev, recipeId])] : prev.filter((id) => id !== recipeId)));
  }

  function markHistory(recipeId, added) {
    setHistoryIds((prev) => (added ? [...new Set([...prev, recipeId])] : prev.filter((id) => id !== recipeId)));
  }

  function pantryMode() {
    return usePantry ? 'hard' : 'off';
  }

  function slotKey(day, mealType) {
    return `${day}-${mealType}`;
  }

  function replaceSlot(dayNum, mealType, chosen) {
    if (!plan?.plan) return;
    const day = plan.plan.find((row) => row.day === dayNum);
    const meal = day?.meals.find((row) => row.mealType === mealType);
    if (!meal) return;
    const others = plan.plan.flatMap((row) => row.meals
      .filter((slot) => !(row.day === dayNum && slot.mealType === mealType))
      .map((slot) => slot.picked)
      .filter(Boolean));
    const usedIds = new Set(others.map((item) => item.RecipeId));
    const blockedProteins = new Set();
    (day?.meals || [])
      .filter((slot) => slot.mealType !== mealType)
      .forEach((slot) => proteinTags(slot.picked || {}).forEach((tag) => blockedProteins.add(tag)));
    plan.plan
      .filter((row) => row.day < dayNum && row.day >= dayNum - 3)
      .forEach((row) => row.meals.forEach((slot) => proteinTags(slot.picked || {}).forEach((tag) => blockedProteins.add(tag))));
    const free = (item) => !usedIds.has(item.RecipeId);
    const proteinOk = (item) => {
      const tags = proteinTags(item);
      return tags.length === 0 || tags.every((tag) => !blockedProteins.has(tag));
    };
    const alts = meal.alternatives || [];
    // Выбранный из списка вариант имеет приоритет; без выбора — ближайшее по калориям
    let next = chosen || null;
    if (!next) {
      next = alts.find((item) => free(item) && proteinOk(item))
        || alts.find((item) => free(item))
        || alts[0];
    }
    if (!next) {
      setMsg('Других вариантов для этого приёма нет');
      return;
    }
    const target = Number(meal.targetCalories) || 0;
    const calories = Number(next.Calories) || 0;
    const warnings = [...(next.warnings || [])];
    if (target && calories > target * 1.12) {
      warnings.push(`Выше нормы ${meal.mealLabel.toLowerCase()} на ${Math.round(calories - target)} ккал — можно оставить.`);
    }
    const deficit = target ? target - calories : 0;
    const extras = deficit >= 80
      ? alts.filter((item) => {
        const name = String(item.CategoryName || '').toLowerCase();
        const extra = Number(item.Calories) || 0;
        return item.RecipeId !== next.RecipeId && (name.includes('салат') || name.includes('перекус')) && extra >= 50 && extra <= deficit + 40;
      }).slice(0, 1)
      : [];
    setConfirmed(false);
    setKeptSlots((prev) => prev.filter((key) => key !== slotKey(dayNum, mealType)));
    setPlan((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        plan: prev.plan.map((row) => {
          if (row.day !== dayNum) return row;
          return {
            ...row,
            meals: row.meals.map((slot) => {
              if (slot.mealType !== mealType) return slot;
              const rest = (slot.alternatives || []).filter((item) => item.RecipeId !== next.RecipeId);
              if (slot.picked) rest.push(slot.picked);
              return { ...slot, picked: { ...next, warnings }, alternatives: rest, extras };
            })
          };
        })
      };
    });
    setMsg(warnings.length ? 'Блюдо заменено. Смотрите предупреждение по калориям.' : extras.length ? 'Блюдо заменено, к приёму добавлен лёгкий гарнир.' : 'Блюдо заменено');
  }

  function shoppingLists() {
    return splitShopping(plan?.plan, plan?.pantryIds, plan?.pantryQty);
  }

  // Точечная правка одного слота плана (как replaceSlot: меню становится неподтверждённым)
  function patchSlot(dayNum, mealType, updater) {
    setConfirmed(false);
    setPlan((prev) => (prev ? {
      ...prev,
      plan: prev.plan.map((row) => (row.day !== dayNum ? row : {
        ...row,
        meals: row.meals.map((slot) => (slot.mealType !== mealType ? slot : updater(slot)))
      }))
    } : prev));
  }

  // Замена показывает новый салат прямо в окне; в меню он попадёт при закрытии окна
  async function replaceExtraInModal() {
    if (!extraModal || extraBusy) return;
    setExtraBusy(true);
    try {
      const categories = await api('/api/public/categories');
      const salad = categories.find((item) => String(item.CategoryName || '').toLowerCase().includes('салат'));
      if (!salad) throw new Error('Категория «Салат» не найдена');
      const rows = await api(`/api/public/recipes?categoryId=${salad.CategoryId}`, { token });
      const slot = plan?.plan
        ?.find((row) => row.day === extraModal.dayNum)
        ?.meals.find((item) => item.mealType === extraModal.mealType);
      const used = new Set([
        ...extraModal.seenIds,
        slot?.picked?.RecipeId,
        ...(slot?.extras || []).map((item) => item.RecipeId)
      ]);
      const target = Number(extraModal.preview.Calories) || 0;
      const candidates = rows.filter((item) => !used.has(item.RecipeId));
      if (!candidates.length) throw new Error('Других салатов в каталоге больше нет');
      candidates.sort((a, b) => Math.abs(Number(a.Calories) - target) - Math.abs(Number(b.Calories) - target));
      const next = candidates[0];
      const detail = await api(`/api/public/recipes/${next.RecipeId}`, { token });
      const factor = Number(plan?.servings) || 1;
      const replacement = {
        ...next,
        ingredients: (detail.ingredients || []).map((line) => ({
          ...line,
          ScaledQuantity: (Number(line.Quantity) || 0) * factor
        }))
      };
      setExtraModal((prev) => ({
        ...prev,
        preview: replacement,
        seenIds: [...prev.seenIds, replacement.RecipeId],
        error: ''
      }));
    } catch (error) {
      setExtraModal((prev) => ({ ...prev, error: error.message }));
    } finally {
      setExtraBusy(false);
    }
  }

  // Закрытие окна (крестик, клик по фону): применяем последний показанный салат к меню
  function closeExtraModal() {
    if (!extraModal) return;
    const { dayNum, mealType, original, preview } = extraModal;
    const changed = preview.RecipeId !== original.RecipeId;
    setExtraModal(null);
    if (changed) {
      patchSlot(dayNum, mealType, (slot) => ({
        ...slot,
        extras: (slot.extras || []).map((item) => (item.RecipeId === original.RecipeId ? preview : item))
      }));
      setMsg(`Дополнение заменено на «${preview.Title}». Не забудьте нажать «Подтвердить меню».`);
    }
  }

  // «Убрать» удаляет исходное дополнение из меню сразу
  function removeExtra() {
    if (!extraModal) return;
    const { dayNum, mealType, original } = extraModal;
    patchSlot(dayNum, mealType, (slot) => ({
      ...slot,
      extras: (slot.extras || []).filter((item) => item.RecipeId !== original.RecipeId)
    }));
    setExtraModal(null);
    setMsg('Дополнение убрано из приёма. Не забудьте нажать «Подтвердить меню».');
  }

  function menuFileText() {
    const menuText = (plan?.plan || []).map((day) => {
      const rows = day.meals.map((meal) => {
        const dish = meal.picked;
        return dish ? `${meal.mealLabel}: ${dish.Title} (${formatNum(dish.Calories)} ккал)` : `${meal.mealLabel}: нет блюда`;
      });
      return `День ${day.day}${day.date ? ` (${formatDayShort(day.date)})` : ''}\n${rows.join('\n')}`;
    }).join('\n\n');
    return `Норма ${formatNum(plan?.dailyCalories)} ккал. Цель: ${plan?.goalName || 'не указана'}.\n\n${menuText}\n`;
  }

  async function confirmMenu() {
    if (!plan?.plan) return;
    try {
      const ids = [];
      for (const day of plan.plan) {
        for (const meal of day.meals) {
          if (!meal.picked) continue;
          const recipeIds = [meal.picked.RecipeId, ...(meal.extras || []).map((extra) => extra.RecipeId)];
          await api('/api/client/menus', {
            method: 'POST',
            token,
            body: {
              mealType: meal.mealType,
              servings: Number(plan.servings) || 1,
              recipeIds,
              plannedDate: day.date || localISODate(day.day - 1)
            }
          });
          ids.push(...recipeIds);
        }
      }
      setHistoryIds((prev) => [...new Set([...prev, ...ids])]);
      setConfirmed(true);
      setMsg('Меню подтверждено и сохранено в историю');
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  function saveShoppingFromPlan() {
    const lists = shoppingLists();
    writeShoppingList(user?.id, lists);
    setMsg('Список покупок сохранён в «Продукты дома»');
  }

  function clearPlan() {
    setResult(null);
    setPlan(null);
    setConfirmed(false);
    setKeptSlots([]);
    setShopOpen(false);
    setMsg('');
  }

  async function match(event) {
    event.preventDefault();
    setPlan(null);
    // Тихий журнал поисков для статистики админа: пишем выбранный приём пищи
    const mealLabel = MEAL_OPTIONS.find((option) => option.id === browseMeal)?.label || browseMeal;
    api('/api/public/search-log', { method: 'POST', token, body: { query: mealLabel } }).catch(() => {});
    try {
      const data = await api('/api/client/match', {
        method: 'POST',
        token,
        body: { mealType: browseMeal, servings: Number(servings), pantryMode: pantryMode() }
      });
      setResult(data);
      setMsg(data.items.length ? '' : (data.emptyHint || 'Подходящих рецептов нет. Ослабьте аллергены и ограничения в «Аллергены и вкусы».'));
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  async function dayMenu() {
    setResult(null);
    const count = Math.min(7, Math.max(1, Number(days) || 1));
    try {
      const data = await api('/api/client/menu/day', {
        method: 'POST',
        token,
        body: { servings: Number(servings), days: count, meals, pantryMode: pantryMode(), startDate: localISODate() }
      });
      setPlan(data);
      setConfirmed(false);
      setKeptSlots([]);
      setMsg('');
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  return (
    <section className="planner">
      <header className="page-head">
        <p className="eyebrow">Генератор меню</p>
        <h2>Меню на несколько дней</h2>
        <p className="lede">Плашки задают состав меню. «Составить меню» собирает их на 1–7 дней. «Подобрать» только показывает варианты одного приёма — его выбирают в списке, а не последней нажатой плашкой.</p>
      </header>
      <p className="pref-callout">
        Если у вас есть аллергия, ограничения или вы хотите указать любимые и нелюбимые продукты, перейдите в раздел{' '}
        <Link to="/client/preferences">Аллергены и вкусы</Link>.
      </p>
      <form className="planner-panel" onSubmit={match}>
        <p className="panel-label">Что войдёт в меню</p>
        <div className="meal-pills">
          {MEAL_OPTIONS.map((meal) => {
            const on = meals.includes(meal.id);
            return (
              <button
                key={meal.id}
                type="button"
                className={on ? 'meal-pill active' : 'meal-pill'}
                aria-pressed={on}
                onClick={() => {
                  if (on && meals.length === 1) return;
                  setMeals(on ? meals.filter((id) => id !== meal.id) : [...meals, meal.id]);
                }}
              >
                {meal.label}
              </button>
            );
          })}
        </div>
        <div className="pantry-flags">
          <div className="checks">
            <label>
              <input type="checkbox" checked={usePantry} onChange={(event) => setUsePantry(event.target.checked)} />
              <span>Готовить из того, что есть</span>
            </label>
          </div>
        </div>
        <div className="planner-fields">
          <label className="stack-field">
            Количество человек
            <input type="number" min="1" max="20" value={servings} onChange={(event) => setServings(event.target.value)} />
          </label>
          <label className="stack-field">
            На сколько дней
            <input type="number" min="1" max="7" value={days} onChange={(event) => setDays(event.target.value)} />
          </label>
          <label className="stack-field">
            Варианты для подбора
            <select value={browseMeal} onChange={(event) => setBrowseMeal(event.target.value)}>
              {MEAL_OPTIONS.map((meal) => <option key={meal.id} value={meal.id}>{meal.label}</option>)}
            </select>
          </label>
        </div>
        <div className="row">
          <button type="submit">Подобрать</button>
          <button type="button" className="btn-warm" onClick={dayMenu}>Составить меню</button>
          <Link className="btn-ghost" to="/client/pantry?from=match">Продукты дома</Link>
          <button type="button" className="btn-ghost" onClick={clearPlan}>Очистить</button>
        </div>
      </form>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
      {result && (
        <div className="card">
          <p>Цель: {result.goalName || 'не указана'}. Норма на день: {formatNum(result.dailyCalories)} ккал{result.calorieSource === 'table' ? ' (по таблице)' : ''}. На этот приём: {formatNum(result.targetCalories)} ккал.</p>
          <p className="muted-hint">Отсеяно рецептов: {result.excludedCount}. КБЖУ ниже — на одного человека, состав пересчитан на {result.servings}.</p>
          {(result.warnings || []).map((warning) => <p key={warning}>{warning}</p>)}
        </div>
      )}
      <div className="grid">
        {result?.items.map((item) => (
          <div key={item.RecipeId}>
            <MatchResult
              item={item}
              token={token}
              servings={result.servings}
              mealType={result.mealType}
              favorite={favoriteIds.includes(item.RecipeId)}
              inHistory={historyIds.includes(item.RecipeId)}
              onFavorite={markFavorite}
              onHistory={markHistory}
              onMessage={setMsg}
            />
          </div>
        ))}
      </div>
      {plan?.plan && (
        <p className="norm-line">Норма на день: {formatNum(plan.dailyCalories)} ккал{plan.calorieSource === 'table' ? ' по таблице' : ''}. Цель: {plan.goalName || 'не указана'}.</p>
      )}
      {plan?.plan && (
        <div className="row">
          <button type="button" className="btn-warm" onClick={confirmMenu}>Подтвердить меню</button>
          <button type="button" className="btn-ghost" onClick={() => downloadTextFile('menu.txt', menuFileText())}>Скачать файл</button>
          <button type="button" className="btn-ghost" onClick={() => setShopOpen(true)}>Список покупок</button>
        </div>
      )}
      {plan?.plan?.map((day) => (
        <section className="day-block" key={day.day}>
          <h3 className="page-subhead">День {day.day}{day.date ? ` (${formatDayShort(day.date)})` : ''}</h3>
          <DayStat day={day} dailyCalories={plan.dailyCalories} />
          <div className="grid planner-menu">
            {day.meals.map((meal) => {
              const key = slotKey(day.day, meal.mealType);
              const kept = keptSlots.includes(key);
              const warn = Boolean(meal.picked?.warnings?.length) && !confirmed;
              return (
              <div key={meal.mealType} className="day-slot">
                <p className="meal-kicker">{meal.mealLabel}{meal.picked?.Calories != null ? ` · ${formatNum(meal.picked.Calories)} ккал` : ''}</p>
                {meal.picked ? (
                  <MatchResult
                    item={{
                      ...meal.picked,
                      CategoryName: meal.picked.CategoryName || meal.mealLabel,
                      warnings: kept ? [] : meal.picked.warnings
                    }}
                    token={token}
                    servings={plan.servings}
                    mealType={meal.mealType}
                    favorite={favoriteIds.includes(meal.picked.RecipeId)}
                    inHistory={historyIds.includes(meal.picked.RecipeId)}
                    onFavorite={markFavorite}
                    onHistory={markHistory}
                    onMessage={setMsg}
                    showIngredients
                    onKeep={warn && !kept ? () => setKeptSlots((prev) => [...new Set([...prev, key])]) : undefined}
                    onReplace={() => setReplaceModal({ dayNum: day.day, mealType: meal.mealType, meal })}
                  />
                ) : (
                  <article className="card">
                    <h3>{meal.mealLabel}</h3>
                    <p>Нет подходящего блюда</p>
                    {(meal.alternatives || []).length ? <button type="button" className="btn-ghost" onClick={() => replaceSlot(day.day, meal.mealType)}>Подобрать другое</button> : null}
                  </article>
                )}
                {(meal.extras || []).map((extra) => (
                  <button
                    type="button"
                    className="extra-dish"
                    key={extra.RecipeId}
                    title="Показать состав"
                    onClick={() => setExtraModal({
                      dayNum: day.day,
                      mealType: meal.mealType,
                      original: extra,
                      preview: extra,
                      seenIds: [extra.RecipeId],
                      error: ''
                    })}
                  >
                    + {extra.Title} · {formatNum(extra.Calories)} ккал
                  </button>
                ))}
              </div>
              );
            })}
          </div>
        </section>
      ))}
      {shopOpen && plan?.plan && (
        <div className="modal-overlay" onClick={() => setShopOpen(false)}>
          <div className="modal-card modal-shop" onClick={(event) => event.stopPropagation()}>
            <header className="modal-shop-head">
              <div>
                <h3>Список покупок</h3>
                <p className="muted-hint">Считается по текущему меню и запасам. Можно сохранить в кабинет или скачать файл.</p>
              </div>
              <button type="button" className="modal-close" aria-label="Закрыть" onClick={() => setShopOpen(false)}>×</button>
            </header>
            <ShopLists have={shoppingLists().have} buy={shoppingLists().buy} />
            <div className="modal-shop-actions">
              <button type="button" onClick={saveShoppingFromPlan}>Сохранить</button>
              <button type="button" className="btn-ghost" onClick={() => downloadTextFile('spisok-pokupok.txt', shoppingListFileText(shoppingLists()))}>Скачать</button>
              <Link className="btn-ghost" to="/client/pantry?tab=buy">Открыть в кабинете</Link>
            </div>
          </div>
        </div>
      )}
      {extraModal && (
        <div className="modal-overlay" onClick={closeExtraModal}>
          <div className="modal-card modal-extra" onClick={(event) => event.stopPropagation()}>
            <header className="modal-extra-head">
              <div className="modal-extra-titles">
                <p className="modal-extra-kicker">{extraMealTitle(extraModal.mealType, extraModal.preview.CategoryName)}</p>
                <h3>{extraModal.preview.Title}</h3>
                <Kbju
                  calories={extraModal.preview.Calories}
                  proteins={extraModal.preview.Proteins}
                  fats={extraModal.preview.Fats}
                  carbs={extraModal.preview.Carbs}
                />
              </div>
              <button type="button" className="modal-close" aria-label="Закрыть" onClick={closeExtraModal}>×</button>
            </header>
            {extraModal.preview.ImagePath ? (
              <img
                key={extraModal.preview.RecipeId}
                className="modal-extra-photo"
                src={extraModal.preview.ImagePath}
                alt={extraModal.preview.Title}
              />
            ) : (
              <div className="modal-extra-photo modal-extra-photo-empty" aria-hidden="true">
                <svg viewBox="0 0 48 48" width="42" height="42" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 25h34a17 17 0 0 1-34 0Z" />
                  <path d="M24 19c-6-1-8-6-4-9 5-3 11 2 4 9Z" />
                  <path d="M24 19c3-4 8-4 10-1" />
                </svg>
              </div>
            )}
            <div className="modal-extra-body">
              <p className="panel-label">Ингредиенты</p>
              {(extraModal.preview.ingredients || []).length ? (
                <ul className="ingredient-list">
                  {extraModal.preview.ingredients.map((line) => (
                    <li key={line.RecipeIngredientId || line.IngredientId}>
                      {line.IngredientName} — {formatNum(line.ScaledQuantity ?? line.Quantity)} {line.Unit || ''}
                    </li>
                  ))}
                </ul>
              ) : <p className="muted-hint">Состав не указан</p>}
            </div>
            <footer className="modal-extra-actions">
              {extraModal.error && <p className="modal-extra-error" role="alert">{extraModal.error}</p>}
              <button type="button" className="btn-quiet-danger" disabled={extraBusy} onClick={removeExtra}>Убрать из приёма</button>
              <button type="button" className="btn-replace" disabled={extraBusy} onClick={replaceExtraInModal}>
                {extraBusy ? 'Ищем замену…' : 'Заменить'}
              </button>
            </footer>
          </div>
        </div>
      )}
      {replaceModal && (
        <div className="modal-overlay" onClick={() => setReplaceModal(null)}>
          <div className="modal-card" onClick={(event) => event.stopPropagation()}>
            <header className="card-head">
              <div>
                <h3>Заменить блюдо</h3>
                <p className="muted-hint">Приём: {replaceModal.meal.mealLabel}. Подходящие варианты — нажмите «Выбрать».</p>
              </div>
              <button type="button" className="modal-close" aria-label="Закрыть" onClick={() => setReplaceModal(null)}>×</button>
            </header>
            {(replaceModal.meal.alternatives || []).length ? (
              <div className="grid">
                {replaceModal.meal.alternatives.slice(0, 4).map((item) => (
                  <article className="card" key={item.RecipeId}>
                    <strong className="recipe-title">{item.Title}</strong>
                    <KbjuLine calories={item.Calories} proteins={item.Proteins} fats={item.Fats} carbs={item.Carbs} />
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => {
                        replaceSlot(replaceModal.dayNum, replaceModal.mealType, item);
                        setReplaceModal(null);
                      }}
                    >
                      Выбрать
                    </button>
                  </article>
                ))}
              </div>
            ) : (
              <p className="muted-hint">Подходящих замен нет</p>
            )}
            <div className="row">
              <button type="button" className="btn-ghost" onClick={() => setReplaceModal(null)}>Отмена</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function FavoritesPage() {
  const { token } = useAuth();
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState('');

  function load() {
    api('/api/client/favorites', { token }).then(setRows).catch((error) => setMsg(error.message));
  }
  useEffect(load, [token]);

  async function remove(recipeId) {
    try {
      await api(`/api/client/favorites/${recipeId}`, { method: 'DELETE', token });
      load();
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  return (
    <section className="favorites-page">
      <header className="page-head">
        <p className="eyebrow">Кабинет</p>
        <h2>Избранное</h2>
      </header>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
      {rows.length === 0 ? <p className="favorites-empty">Пока пусто</p> : (
        <div className="grid cards-4 favorites-grid">
          {rows.map((recipe) => (
            <RecipeCard
              key={recipe.FavoriteId}
              recipe={recipe}
              tools={(
                <button type="button" className="icon-btn liked" aria-label="Убрать из избранного" title="Убрать из избранного" onClick={() => remove(recipe.RecipeId)}>
                  <HeartIcon filled />
                </button>
              )}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export function HistoryPage() {
  const { token } = useAuth();
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState('');

  function load() {
    api('/api/client/menus', { token }).then(setRows).catch((error) => setMsg(error.message));
  }
  useEffect(load, [token]);

  async function removeDay(menus) {
    try {
      for (const menu of menus) {
        await api(`/api/client/menus/${menu.MenuId}`, { method: 'DELETE', token });
      }
      load();
    } catch (error) {
      setMsg(`Ошибка: ${error.message}`);
    }
  }

  const days = groupMenusByDay(rows);
  // Колонка PlannedDate может отсутствовать в старых схемах — тогда подсказку не показываем
  const hasPlannedColumn = rows.some((row) => 'PlannedDate' in row);

  return (
    <section className="history-page">
      <header className="page-head">
        <p className="eyebrow">Кабинет</p>
        <h2>История меню</h2>
      </header>
      {msg && <p className={messageClass(msg)}>{msg}</p>}
      {rows.length === 0 ? <p>Подборов пока нет</p> : days.map((day) => {
        const total = day.menus.reduce((sum, menu) => (
          sum + (menu.items || []).reduce((acc, item) => acc + (Number(item.Calories) || 0), 0)
        ), 0);
        const people = day.menus[0]?.Servings;
        // Рваный день: все записи карточки сохранены без PlannedDate (старые записи до колонки)
        const isLegacyDay = hasPlannedColumn
          && (day.menus || []).length > 0
          && (day.menus || []).every((menu) => !menu.PlannedDate);
        return (
          <article className="card history-day" key={`${day.dateKey}-${day.menus[0]?.MenuId}`}>
            <header className="history-day-head">
              <div>
                <h3>Меню на {formatDayLabel(day.dateKey)}</h3>
                {people ? <p className="muted-hint">{people} чел.</p> : null}
              </div>
              <button
                type="button"
                className="icon-btn danger"
                aria-label="Удалить день из истории"
                title="Удалить"
                onClick={() => removeDay(day.menus)}
              >
                <TrashIcon />
              </button>
            </header>
            {isLegacyDay && (
              <div className="warn-note">
                <p>Старое меню — удалите день и подтвердите меню заново, чтобы он считался по дате рациона.</p>
              </div>
            )}
            <ul className="history-meals">
              {day.menus.flatMap((menu) => (menu.items || []).map((item) => (
                <li key={`${menu.MenuId}-${item.RecipeId}`}>
                  <span className="history-meal">{mealItemLabel(menu.MealLabel, menu.MealType, item.CategoryName)}</span>
                  <Link to={`/recipes/${item.RecipeId}`}>{item.Title}</Link>
                  <KbjuLine calories={item.Calories} proteins={item.Proteins} fats={item.Fats} carbs={item.Carbs} />
                </li>
              )))}
            </ul>
            <p className="history-total">{formatNum(total)} ккал за день</p>
          </article>
        );
      })}
    </section>
  );
}
