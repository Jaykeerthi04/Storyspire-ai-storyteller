import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

type Theme = 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>('light');
  const themeRef = useRef<Theme>('light');
  const userChangedTheme = useRef(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem('theme')
      .then((savedTheme) => {
        if (!active || userChangedTheme.current) return;
        if (savedTheme === 'dark' || savedTheme === 'light') {
          themeRef.current = savedTheme;
          setTheme(savedTheme);
        }
      })
      .catch((error) => {
        console.error('Failed to load saved theme preference:', error);
      });

    return () => {
      active = false;
    };
  }, []);

  const toggleTheme = () => {
    userChangedTheme.current = true;
    const newTheme = themeRef.current === 'light' ? 'dark' : 'light';
    themeRef.current = newTheme;
    setTheme(newTheme);
    AsyncStorage.setItem('theme', newTheme).catch((error) => {
      console.error('Failed to save theme preference:', error);
    });
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, isDark: theme === 'dark' }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
}
