import React, { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext();

export const ThemeProvider = ({ children }) => {
  const [theme, setTheme] = useState(() => {
    // Check localStorage first
    const savedTheme = localStorage.getItem('theme');
    // Default to light mode if not found
    return savedTheme || 'light';
  });

  // Modo navideño (Rodny, 30 de noviembre de 2026): cada persona lo enciende o lo apaga, como el claro y el oscuro, y
  // se combina con los dos. Va apagado por defecto y se recuerda en este navegador.
  const [festive, setFestive] = useState(() => localStorage.getItem('festive') === 'navidad');

  useEffect(() => {
    const root = window.document.documentElement;
    const on = festive && !window.location.pathname.startsWith('/compartir/');
    root.classList.toggle('navidad', on);
    if (festive) localStorage.setItem('festive', 'navidad');
    else localStorage.removeItem('festive');
  }, [festive]);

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

  const toggleFestive = () => setFestive(prev => !prev);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme, festive, toggleFestive }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined)
    throw new Error('useTheme must be used within a ThemeProvider');
  return context;
};
