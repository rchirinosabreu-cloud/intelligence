import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import AppLayout from '@/components/layout/AppLayout';
import BrainToaster from '@/components/ui/BrainToaster';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ConfirmDialogProvider } from '@/components/ui/ConfirmDialog';
import Activity from '@/components/modules/Activity';
import { markTaskTimingTutorialSeen, markTaskTimingTutorialAfternoonSeen } from '@/lib/taskTiming';
import { dashboardDemoUser } from './dashboardPreviewData';
import '@/index.css';
import 'react-datepicker/dist/react-datepicker.css';

// Muestra local de la oficina virtual de Actividad. Servida solo por scripts/preview-activity-office.js, con datos
// de ejemplo: `?escena=dia|noche|finde|cerrada` cambia la hora y `?dark` el tema.
const user = { ...dashboardDemoUser, modulePermissions: { ...dashboardDemoUser.modulePermissions, actividad: true } };
const previous = localStorage.getItem('authToken');
if (previous && !previous.endsWith('.activity-office-local')) throw new Error('Este origen ya tiene una sesión. Usa un puerto distinto para no sustituirla.');
localStorage.setItem('authToken', `e30.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 86400 }))}.activity-office-local`);
localStorage.setItem('currentUser', JSON.stringify(user));
markTaskTimingTutorialSeen(localStorage, user.id);
markTaskTimingTutorialAfternoonSeen(localStorage, user.id);
const params = new URLSearchParams(location.search);
const dark = params.has('dark');
// La muestra lee la escena de la dirección y la manda en cada consulta de Actividad.
const scene = params.get('escena') || 'dia';
const nativeFetch = window.fetch.bind(window);
window.fetch = (input, init) => nativeFetch(typeof input === 'string' && input.includes('/api/activity/') ? `${input}${input.includes('?') ? '&' : '?'}escena=${scene}` : input, init);
document.documentElement.classList.toggle('dark', dark);
localStorage.setItem('theme', dark ? 'dark' : 'light');
// La muestra enseña el módulo sin adornos de temporada.
localStorage.setItem('festive', 'no');

function SignedIn({ children }) {
  const { currentUser, isLoading } = useAuth();
  if (isLoading || !currentUser) return <div className="flex min-h-screen items-center justify-center text-sm text-zinc-500">Cargando…</div>;
  return children;
}

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

createRoot(document.getElementById('root')).render(
  <MotionConfig reducedMotion="user">
    <ConfirmDialogProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ThemeProvider>
            <BrowserRouter>
              <Routes>
                <Route path="*" element={<SignedIn>
                  <AppLayout>
                    <Routes>
                      <Route path="/actividad" element={<Activity />} />
                      <Route path="*" element={<Navigate to={`/actividad${location.search}`} replace />} />
                    </Routes>
                  </AppLayout>
                </SignedIn>} />
              </Routes>
              <BrainToaster />
            </BrowserRouter>
          </ThemeProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ConfirmDialogProvider>
  </MotionConfig>
);
