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
import SpecialProjects from '@/components/modules/SpecialProjects/SpecialProjects';
import SpecialProjectDetail from '@/components/modules/SpecialProjects/SpecialProjectDetail';
import { markTaskTimingTutorialSeen, markTaskTimingTutorialAfternoonSeen } from '@/lib/taskTiming';
import { dashboardDemoUser } from './dashboardPreviewData';
import '@/index.css';
import 'react-datepicker/dist/react-datepicker.css';

// Muestra local de Proyectos Especiales. Servida solo por scripts/preview-special-projects.js: las rutas y el servicio
// son los de verdad, sobre una base en memoria que se pierde al apagar la muestra.
const user = { ...dashboardDemoUser, modulePermissions: { ...dashboardDemoUser.modulePermissions, proyectos: true } };
const previous = localStorage.getItem('authToken');
if (previous && !previous.endsWith('.special-projects-local')) throw new Error('Este origen ya tiene una sesión. Usa un puerto distinto para no sustituirla.');
localStorage.setItem('authToken', `e30.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 86400 }))}.special-projects-local`);
localStorage.setItem('currentUser', JSON.stringify(user));
markTaskTimingTutorialSeen(localStorage, user.id);
markTaskTimingTutorialAfternoonSeen(localStorage, user.id);
const dark = new URLSearchParams(location.search).has('dark');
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
                      <Route path="/proyectos" element={<SpecialProjects />} />
                      <Route path="/proyectos/:projectId" element={<SpecialProjectDetail />} />
                      <Route path="*" element={<Navigate to="/proyectos" replace />} />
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
