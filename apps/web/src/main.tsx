import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { App } from './App';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { gcTime: 1000 * 60 * 60 * 24, staleTime: 30_000, networkMode: 'offlineFirst', retry: 2 },
    mutations: { gcTime: 1000 * 60 * 60 * 24, networkMode: 'offlineFirst', retry: 3 }
  }
});

const persister = createSyncStoragePersister({
  storage: window.localStorage,
  key: 'HMS_QUERY_CACHE'
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: 1000 * 60 * 60 * 24,
        dehydrateOptions: { shouldDehydrateMutation: () => true }
      }}
    >
      <App />
    </PersistQueryClientProvider>
  </React.StrictMode>
);