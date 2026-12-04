'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

type AdminTheme = 'light' | 'dark';

interface AdminThemeContextType {
  theme: AdminTheme;
  toggleTheme: () => void;
  setTheme: (theme: AdminTheme) => void;
  isDark: boolean;
}

const AdminThemeContext = createContext<AdminThemeContextType>({
  theme: 'light',
  toggleTheme: () => {},
  setTheme: () => {},
  isDark: false,
});

export function AdminThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AdminTheme>('light');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('zimor_admin_theme') as AdminTheme | null;
      if (saved === 'dark' || saved === 'light') {
        setThemeState(saved);
      } else {
        setThemeState('light');
      }
    } catch {
      setThemeState('light');
    }
    setMounted(true);
  }, []);

  const setTheme = (newTheme: AdminTheme) => {
    setThemeState(newTheme);
    try {
      localStorage.setItem('zimor_admin_theme', newTheme);
    } catch {
      // Ignore storage access errors
    }
  };

  const toggleTheme = () => {
    setThemeState((curr) => {
      const next = curr === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem('zimor_admin_theme', next);
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  };

  return (
    <AdminThemeContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme,
        isDark: theme === 'dark',
      }}
    >
      <div className={theme === 'dark' ? 'dark admin-dark' : 'admin-light'}>
        {children}
      </div>
    </AdminThemeContext.Provider>
  );
}

export function useAdminTheme() {
  return useContext(AdminThemeContext);
}
