import React from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AgencyLogo, agencyBrandAttributes } from '@/components/agency/AgencyBrand';
import { useAgency } from '@/context/AgencyContext';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { availableAgencyModules } from '@/lib/publicAgency';
import { RouteErrorBoundary } from '@/components/errors/ApplicationErrorBoundary';

const navClass = ({ isActive }) => `inline-flex min-h-11 items-center rounded-lg px-3 text-sm ${isActive ? 'agency-brand-action bg-primary/10 font-semibold text-brand-cyan-deep dark:text-brand-cyan' : 'hover:bg-muted'}`;

export function AgencyHome() {
  const agency = useAgency();
  const { currentUser } = useAuth();
  const modules = availableAgencyModules(agency, currentUser);
  const date = new Intl.DateTimeFormat('es', { dateStyle: 'full', timeZone: agency.timeZone }).format(new Date());
  return <section className="space-y-4">
    <header>
      <h1 className="break-words text-2xl font-semibold">Inicio</h1>
      <p className="text-sm text-muted-foreground">{date} · {agency.timeZone}</p>
    </header>
    {modules.length ? <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {modules.map(module => <li key={module.key}><Link to={module.path} className="block rounded-xl border bg-card p-5 text-card-foreground hover:border-primary">{module.label}</Link></li>)}
    </ul> : <p>Tu cuenta aún no tiene módulos habilitados.</p>}
  </section>;
}

export function AgencyWorkspace({ children }) {
  const { currentUser, logout } = useAuth();
  const agency = useAgency();
  const { theme, toggleTheme } = useTheme();
  const { pathname } = useLocation();
  return <div {...agencyBrandAttributes(agency)} className="min-h-screen bg-background text-foreground">
    <header className="border-b">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 px-4 py-2 sm:px-6">
        <Link to="/" className="flex min-w-0 max-w-full items-center gap-2 py-2 text-lg font-semibold">
          <AgencyLogo agency={agency} className="h-8 w-auto max-w-20 shrink-0 object-contain" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{agency.name}</span>
        </Link>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Link to="/perfil" className="inline-flex min-h-11 items-center">Mi perfil</Link>
          <button type="button" onClick={toggleTheme} className="min-h-11">{theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}</button>
          <button type="button" onClick={logout} className="min-h-11">Cerrar sesión</button>
        </div>
      </div>
    </header>
    <div className="mx-auto max-w-7xl px-4 pt-3 sm:px-6">
      <nav aria-label="Módulos de la agencia" className="flex flex-wrap items-center gap-1 border-b pb-3">
        <NavLink end to="/" className={navClass}>Inicio</NavLink>
        {availableAgencyModules(agency, currentUser).map(module =>
          <NavLink key={module.key} to={module.path} className={navClass}>{module.label}</NavLink>)}
      </nav>
      <main className="min-w-0 py-6"><RouteErrorBoundary key={pathname}>{children}</RouteErrorBoundary></main>
    </div>
  </div>;
}
