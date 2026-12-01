import React, { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext();

export const ThemeProvider = ({ children }) => {
  const [theme, setTheme] = useState(() => {
    // Check localStorage first
    const savedTheme = localStorage.getItem('theme');
    // Default to light mode if not found
    return savedTheme || 'light';
  });

  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove('light', 'dark');

    // El enlace que ve el cliente (/compartir/…) va siempre en claro (Rodny, 21 de noviembre de 2026): quien lo abre
    // desde un navegador donde usa la plataforma en oscuro tiene que ver lo mismo que el cliente. No toca la preferencia.
    if (window.location.pathname.startsWith('/compartir/')) {
      root.classList.add('light');
      return;
    }

    if (theme === 'system') {
      const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
      root.classList.add(systemTheme);
      return;
    }

    root.classList.add(theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => (prev === 'light' ? 'dark' : 'light'));
  };

  // Modo navideño (Rodny, 1 de diciembre de 2026): cada persona lo enciende o lo apaga, como claro y oscuro, y se
  // recuerda en este navegador. Adornos reales y mesurados (gorros en los avatares, guirnaldas y lazos en algunos
  // paneles); nunca en el enlace del cliente (/compartir/…).
  const [festive, setFestive] = useState(() => {
    try { return localStorage.getItem('festive') === 'navidad'; } catch { return false; }
  });

  useEffect(() => {
    const on = festive && !window.location.pathname.startsWith('/compartir/');
    window.document.documentElement.classList.toggle('navidad', on);
    try {
      if (festive) localStorage.setItem('festive', 'navidad');
      else localStorage.removeItem('festive');
    } catch { /* sin almacenamiento: dura solo esta visita */ }
  }, [festive]);

  const toggleFestive = () => setFestive(prev => !prev);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme, festive, toggleFestive }}>
      {children}
    </ThemeContext.Provider>
  );
};

// Seguro fuera del proveedor (devuelve false): los avatares y adornos se usan en muchas pantallas.
export const useFestive = () => {
  const context = useContext(ThemeContext);
  return Boolean(context?.festive) && !window.location.pathname.startsWith('/compartir/');
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined)
    throw new Error('useTheme must be used within a ThemeProvider');
  return context;
};
