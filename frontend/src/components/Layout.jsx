import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { api } from '../api';
import { ROLE_IDS, ROLE_LABEL } from '../constants';

function ScrollToTopFab() {
  const { pathname } = useLocation();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => setVisible(window.scrollY > 280);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [pathname]);

  if (!visible) return null;
  return createPortal(
    <button type="button" className="scroll-top-fab" aria-label="Наверх" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
      ↑
    </button>,
    document.body
  );
}

function LeafMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="15" />
      <path d="M16 8c4 4 6 8 6 12a6 6 0 0 1-12 0c0-4 2-8 6-12z" />
      <path d="M16 12v10" />
    </svg>
  );
}

export default function Layout() {
  const { pathname } = useLocation();
  const { user, token, logout } = useAuth();
  const role = user?.roleId;
  const [avatarUrl, setAvatarUrl] = useState('');
  const [cabinetOpen, setCabinetOpen] = useState(false);

  useEffect(() => {
    if (!user?.id || !token || role === ROLE_IDS.ADMIN) {
      setAvatarUrl('');
      return;
    }
    api(`/api/files/user/${user.id}`, { token })
      .then((files) => setAvatarUrl(files.find((file) => file.IsMain)?.FilePath || files[0]?.FilePath || ''))
      .catch(() => setAvatarUrl(''));
  }, [user?.id, token, role, pathname]);

  useEffect(() => {
    function onAvatar(event) {
      setAvatarUrl(event.detail || '');
    }
    window.addEventListener('avatar-updated', onAvatar);
    return () => window.removeEventListener('avatar-updated', onAvatar);
  }, []);

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="site-header-inner">
          <Link to="/" className="brand">
            <LeafMark />
            <span>
              <strong>Рацион</strong>
              <small>подбор меню на день</small>
            </span>
          </Link>

          <nav className="menu">
            <NavLink to="/" end>Главная</NavLink>
            <NavLink to="/catalog">Рецепты</NavLink>
            {role === ROLE_IDS.CLIENT && <NavLink to="/client/match">Генератор меню</NavLink>}
            {role === ROLE_IDS.ADMIN && (
              <>
                <NavLink to="/admin" end>Статистика</NavLink>
                <NavLink to="/admin/recipes">База рецептов</NavLink>
                <NavLink to="/admin/ingredients">Продукты</NavLink>
                <NavLink to="/admin/dictionaries">Справочники</NavLink>
                <NavLink to="/admin/reviews">Проверка</NavLink>
              </>
            )}
          </nav>

          <div className="header-actions">
            {user ? (
              <div className="user-tools">
                <div className="header-avatar-wrap" title={user.fullName}>
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="" className="header-avatar" />
                  ) : (
                    <div className="header-avatar-placeholder">
                      {((user.fullName || user.email || '?').trim()[0] || '?').toUpperCase()}
                    </div>
                  )}
                </div>
                <span className="who">{user.fullName}<small>{ROLE_LABEL[user.roleId]}</small></span>
                {role === ROLE_IDS.CLIENT && (
                  <button type="button" className="btn-ghost" onClick={() => setCabinetOpen(true)}>Кабинет</button>
                )}
                <button type="button" className="btn-ghost" onClick={logout}>Выйти</button>
              </div>
            ) : (
              <div className="guest-tools">
                <Link to="/register" className="btn-link btn-entry btn-link-soft">Регистрация</Link>
                <Link to="/login" className="btn-link btn-entry">Вход</Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {cabinetOpen && (
        <div className="modal-overlay" onClick={() => setCabinetOpen(false)}>
          <div className="modal-card modal-cabinet" onClick={(event) => event.stopPropagation()}>
            <h3 className="modal-title-center">Кабинет</h3>
            <div className="modal-cabinet-actions">
              <Link className="modal-nav-btn" to="/client/profile" onClick={() => setCabinetOpen(false)}>Профиль</Link>
              <Link className="modal-nav-btn" to="/client/parameters" onClick={() => setCabinetOpen(false)}>Параметры</Link>
              <Link className="modal-nav-btn" to="/client/preferences" onClick={() => setCabinetOpen(false)}>Аллергены и вкусы</Link>
              <Link className="modal-nav-btn" to="/client/pantry" onClick={() => setCabinetOpen(false)}>Продукты дома</Link>
              <Link className="modal-nav-btn" to="/client/pantry?tab=buy" onClick={() => setCabinetOpen(false)}>Список покупок</Link>
              <Link className="modal-nav-btn" to="/client/favorites" onClick={() => setCabinetOpen(false)}>Избранное</Link>
              <Link className="modal-nav-btn" to="/client/history" onClick={() => setCabinetOpen(false)}>История меню</Link>
              <Link className="modal-nav-btn" to="/client/my-recipe" onClick={() => setCabinetOpen(false)}>Мой рецепт</Link>
            </div>
          </div>
        </div>
      )}

      <main className="page">
        <Outlet />
      </main>
      <ScrollToTopFab />
    </div>
  );
}
