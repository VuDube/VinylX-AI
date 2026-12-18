import React, { lazy, Suspense } from 'react';
import { createBrowserRouter } from 'react-router';
import App from './App';
import { Home } from './pages/Home';

const Results = lazy(() => import('./pages/Results').then((m) => ({ default: m.Results })));
const RecordPage = lazy(() => import('./pages/Record').then((m) => ({ default: m.RecordPage })));
const Saved = lazy(() => import('./pages/Saved').then((m) => ({ default: m.Saved })));
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })));

const RouteFallback: React.FC = () => (
  <div className="mx-auto max-w-7xl px-4 py-12">
    <div className="h-8 w-48 animate-pulse rounded bg-card" />
  </div>
);

export const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <Home /> },
      {
        path: 'search',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <Results />
          </Suspense>
        ),
      },
      {
        path: 'record/:id',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <RecordPage />
          </Suspense>
        ),
      },
      {
        path: 'saved',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <Saved />
          </Suspense>
        ),
      },
      {
        path: 'settings',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <Settings />
          </Suspense>
        ),
      },
    ],
  },
]);
