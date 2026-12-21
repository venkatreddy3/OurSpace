import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from './context/themeContext';
import useLenis from './hooks/useLenis';
import { initSocket, disconnectSocket } from './services/socket';
import { useAuthStore } from './store/authStore';

// Layouts
import DashboardLayout from './components/layout/DashboardLayout';
import AuthLayout from './components/layout/AuthLayout';

// Lazy-loaded Pages (keeps the initial bundle small so /login and / open faster)
const Home = lazy(() => import('./pages/Home'));
const Pinboard = lazy(() => import('./pages/Pinboard'));
const MemoryStack = lazy(() => import('./pages/MemoryStack'));
const Games = lazy(() => import('./pages/Games'));
const Recommendations = lazy(() => import('./pages/Recommendations'));
const Gallery = lazy(() => import('./pages/Gallery'));
const Settings = lazy(() => import('./pages/Settings'));
const Login = lazy(() => import('./pages/Login'));
const PairPartner = lazy(() => import('./pages/PairPartner'));
const CompleteProfile = lazy(() => import('./pages/CompleteProfile'));
const NotFound = lazy(() => import('./pages/NotFound'));
const PhoneUpload = lazy(() => import('./pages/PhoneUpload'));

const PageFallback: React.FC = () => (
  <div className="min-h-screen bg-background flex items-center justify-center">
    <svg className="animate-spin h-7 w-7 text-primary" fill="none" viewBox="0 0 24 24" aria-label="Loading">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  </div>
);

/**
 * App Entry Router Configuration
 * Purpose:
 * - Bootstraps the application layout routing.
 * - Initializes Lenis scrolling and Socket.io clients on app bootstrap.
 */
const App: React.FC = () => {
  // Activate Lenis Smooth Scroll
  useLenis();

  // The socket server requires a login, so connect only while signed in and drop it on sign-out
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  useEffect(() => {
    if (!isAuthenticated) return;
    initSocket();
    return () => {
      disconnectSocket();
    };
  }, [isAuthenticated]);

  return (
    <ThemeProvider>
      <BrowserRouter>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            {/* Authenticated/Dashboard Routes */}
            <Route path="/" element={<DashboardLayout />}>
              <Route index element={<Home />} />
              <Route path="pinboard" element={<Pinboard />} />
              <Route path="memory-stack" element={<MemoryStack />} />
              <Route path="games" element={<Games />} />
              <Route path="recommendations" element={<Recommendations />} />
              <Route path="gallery" element={<Gallery />} />
              <Route path="settings" element={<Settings />} />
            </Route>

            {/* Unauthenticated/Login Routes */}
            <Route path="/" element={<AuthLayout />}>
              <Route path="login" element={<Login />} />
              <Route path="complete-profile" element={<CompleteProfile />} />
              <Route path="pair-partner" element={<PairPartner />} />
            </Route>

            {/* Phone upload page (opened from the Gallery QR code, no dashboard chrome) */}
            <Route path="upload/:token" element={<PhoneUpload />} />

            {/* Wildcard 404 fallback */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ThemeProvider>
  );
};

export default App;
