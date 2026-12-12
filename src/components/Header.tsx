import { useEffect, useState } from 'react';
import { GithubIcon } from './icons/GithubIcon';
import { SettingsIcon } from './icons/UiIcons';

export function Header({ onOpenSettings, needsKey }: { onOpenSettings: () => void; needsKey: boolean }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 flex items-center justify-between px-[clamp(1.5rem,5vw,4rem)] transition-all duration-300 ease-out-expo ${
        scrolled ? 'border-b border-line bg-paper/90 py-3.5 backdrop-blur-xl' : 'py-5'
      }`}
    >
      <a href="#top" className="flex items-center gap-2 text-lg font-bold tracking-tight">
        <span aria-hidden className="grid size-7 place-items-center rounded-lg bg-ink text-sm text-paper">G</span>
        GitHub Guardian
      </a>
      <nav className="flex items-center gap-7">
        <a href="#how" className="hidden text-sm text-body transition-colors hover:text-ink sm:inline">How it works</a>
        <a
          href="https://github.com/Abdul-Awwal/Github-Guardian"
          target="_blank"
          rel="noopener noreferrer"
          className="hidden items-center gap-1.5 text-sm text-body transition-colors hover:text-ink sm:inline-flex"
        >
          <GithubIcon className="size-3.5" /> Source
        </a>
        <button onClick={onOpenSettings} className="btn-primary relative px-5 py-2 text-[0.85rem]">
          <SettingsIcon className="size-4 opacity-70" />
          Settings
          {needsKey && (
            <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-accent ring-2 ring-paper" aria-label="API key needed" />
          )}
        </button>
      </nav>
    </header>
  );
}
