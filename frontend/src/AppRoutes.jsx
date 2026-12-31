import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import { ROLE_IDS } from './constants';
import { CatalogPage, HomePage, RecipePage, ReviewPage } from './pages/publicPages';
import {
  FavoritesPage,
  HistoryPage,
  LoginPage,
  MatchPage,
  PantryPage,
  PreferencesPage,
  ParametersPage,
  ProfilePage,
  RegisterPage
} from './pages/clientPages';
import { AdminDictionariesPage, AdminIngredientsPage, AdminRecipesPage, AdminReviewsPage, AdminStatsPage } from './pages/adminPages';
import { MyRecipePage } from './pages/myRecipePage';

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="catalog" element={<CatalogPage />} />
        <Route path="recipes/:id" element={<RecipePage />} />
        <Route path="recipes/:id/review" element={<ReviewPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />

        <Route path="client/profile" element={<ProtectedRoute allowRoles={[ROLE_IDS.CLIENT]}><ProfilePage /></ProtectedRoute>} />
        <Route path="client/parameters" element={<ProtectedRoute allowRoles={[ROLE_IDS.CLIENT]}><ParametersPage /></ProtectedRoute>} />
        <Route path="client/preferences" element={<ProtectedRoute allowRoles={[ROLE_IDS.CLIENT]}><PreferencesPage /></ProtectedRoute>} />
        <Route path="client/pantry" element={<ProtectedRoute allowRoles={[ROLE_IDS.CLIENT]}><PantryPage /></ProtectedRoute>} />
        <Route path="client/match" element={<ProtectedRoute allowRoles={[ROLE_IDS.CLIENT]}><MatchPage /></ProtectedRoute>} />
        <Route path="client/favorites" element={<ProtectedRoute allowRoles={[ROLE_IDS.CLIENT]}><FavoritesPage /></ProtectedRoute>} />
        <Route path="client/history" element={<ProtectedRoute allowRoles={[ROLE_IDS.CLIENT]}><HistoryPage /></ProtectedRoute>} />
        <Route path="client/my-recipe" element={<ProtectedRoute allowRoles={[ROLE_IDS.CLIENT]}><MyRecipePage /></ProtectedRoute>} />

        <Route path="admin" element={<ProtectedRoute allowRoles={[ROLE_IDS.ADMIN]}><AdminStatsPage /></ProtectedRoute>} />
        <Route path="admin/ingredients" element={<ProtectedRoute allowRoles={[ROLE_IDS.ADMIN]}><AdminIngredientsPage /></ProtectedRoute>} />
        <Route path="admin/recipes" element={<ProtectedRoute allowRoles={[ROLE_IDS.ADMIN]}><AdminRecipesPage /></ProtectedRoute>} />
        <Route path="admin/dictionaries" element={<ProtectedRoute allowRoles={[ROLE_IDS.ADMIN]}><AdminDictionariesPage /></ProtectedRoute>} />
        <Route path="admin/reviews" element={<ProtectedRoute allowRoles={[ROLE_IDS.ADMIN]}><AdminReviewsPage /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
