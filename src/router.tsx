import { Suspense, lazy } from 'react';
import { createBrowserRouter } from 'react-router';
import App from './App';
import { RouteFallback } from './components/Skeletons';
import { Home } from './pages/Home';
import { Saved } from './pages/Saved';
import { Settings } from './pages/Settings';

const Results = lazy(() => import('./pages/Results').then((m) => ({ default: m.Results })));
const RecordPage = lazy(() => import('./pages/Record').then((m) => ({ default: m.RecordPage })));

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
      { path: 'saved', element: <Saved /> },
      { path: 'settings', element: <Settings /> },
    ],
  },
]);
