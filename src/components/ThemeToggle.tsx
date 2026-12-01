import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../hooks/useTheme.ts';

interface ThemeToggleProps {
  variant?: 'segmented' | 'compact';
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ variant = 'segmented' }) => {
  const { theme, setTheme, toggleTheme } = useTheme();
  const isLight = theme === 'light';

  if (variant === 'compact') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        role="switch"
        aria-checked={isLight}
        aria-label={`Switch to ${isLight ? 'dark' : 'light'} theme`}
        className="min-h-[38px] inline-flex items-center gap-2 border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 transition-colors whitespace-nowrap cursor-pointer"
      >
        {isLight ? (
          <>
            <Moon className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span>Dark Mode</span>
          </>
        ) : (
          <>
            <Sun className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span>Light Mode</span>
          </>
        )}
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label="Theme preference"
      className="grid grid-cols-2 border border-zinc-800 bg-[#09090B] p-1 gap-1"
    >
      <button
        type="button"
        onClick={() => setTheme('light')}
        aria-pressed={isLight}
        className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
          isLight
            ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
            : 'text-zinc-400 hover:text-zinc-100'
        }`}
      >
        <Sun className="h-3.5 w-3.5 shrink-0" />
        <span>Light</span>
      </button>
      <button
        type="button"
        onClick={() => setTheme('dark')}
        aria-pressed={!isLight}
        className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
          !isLight
            ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
            : 'text-zinc-400 hover:text-zinc-100'
        }`}
      >
        <Moon className="h-3.5 w-3.5 shrink-0" />
        <span>Dark</span>
      </button>
    </div>
  );
};
