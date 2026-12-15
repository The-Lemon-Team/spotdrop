import React, { memo, useEffect, useState } from 'react';
import { User, Music, Sparkles, Network, HardDrive, WifiOff, Zap } from 'lucide-react';
import type { MusicProfile } from '../types';
import {
  getConnectionSnapshot,
  subscribeServerConfig,
  isCapacitorEnvironment,
} from '../auth/authManager';

interface HeaderProps {
  currentProfile: MusicProfile | null;
  trackCount: number;
  onOpenProfileModal: () => void;
  onOpenTailscaleModal: () => void;
  onOpenDesktopSettingsModal?: () => void;
  onOpenLanding: () => void;
}

export const Header: React.FC<HeaderProps> = memo(function Header({
  currentProfile,
  trackCount,
  onOpenProfileModal,
  onOpenTailscaleModal,
  onOpenDesktopSettingsModal,
  onOpenLanding,
}) {
  const [conn, setConn] = useState(() => getConnectionSnapshot());

  useEffect(() => {
    setConn(getConnectionSnapshot());
    return subscribeServerConfig(() => {
      setConn(getConnectionSnapshot());
    });
  }, []);

  const isNative = isCapacitorEnvironment();
  const modeLabel =
    conn.state === 'offline'
      ? 'Офлайн'
      : conn.state === 'checking'
      ? 'Связь...'
      : conn.effectiveMode === 'tailscale'
      ? 'Tailscale'
      : conn.effectiveMode === 'funnel'
      ? 'Funnel'
      : conn.effectiveMode === 'lan'
      ? 'LAN'
      : conn.effectiveMode === 'custom'
      ? 'Сервер'
      : 'Online';

  return (
    <header className="flex items-center justify-between px-3 sm:px-6 py-2.5 sm:py-3.5 border-b border-[#2B2F42]/40 bg-[#0D0E15]/90 backdrop-blur sticky top-0 z-30 gap-2">
      {/* Brand & Active Profile */}
      <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
        <button
          onClick={onOpenLanding}
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#161822] hover:bg-[#212433] border border-[#00E5FF]/30 flex items-center justify-center shrink-0 shadow-lg shadow-[#00E5FF]/5 transition-all cursor-pointer"
          title="SpotDrop Главная / Импорт"
        >
          <Music className="w-5 h-5 text-[#00E5FF]" />
        </button>
        <div className="min-w-0">
          <div className="flex items-center space-x-1.5">
            <h1
              onClick={onOpenLanding}
              className="text-base sm:text-xl font-black tracking-wider sm:tracking-widest text-[#00E5FF] leading-tight select-none whitespace-nowrap cursor-pointer hover:opacity-90"
            >
              SPOTDROP
            </h1>
            {currentProfile?.isMaster && (
              <span className="hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#00E5FF]/10 text-[#00E5FF] border border-[#00E5FF]/30">
                BETA
              </span>
            )}
          </div>
          <p className="text-[11px] sm:text-xs text-[#B2B9C8] font-medium flex items-center space-x-1 truncate">
            <span className="truncate">{currentProfile?.name || 'Spotify Library'}</span>
            <span>•</span>
            <span className="text-[#00E5FF] shrink-0">{trackCount.toLocaleString()}</span>
          </p>
        </div>
      </div>

      {/* Header Actions */}
      <div className="flex items-center space-x-1.5 sm:space-x-2.5 shrink-0">
        {/* New Import / Dropzone Button */}
        <button
          onClick={onOpenLanding}
          className="hidden md:flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-[#161822] hover:bg-[#212433] border border-[#2B2F42] hover:border-[#00E5FF]/50 transition-all text-xs font-semibold text-[#00E5FF] cursor-pointer"
          title="Загрузить новый Spotify Export"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Новый импорт</span>
        </button>

        {/* Network & Tailscale Pill Button */}
        <button
          onClick={onOpenTailscaleModal}
          className={`flex items-center space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-[#161822] hover:bg-[#212433] border transition-all text-xs cursor-pointer ${
            conn.state === 'offline'
              ? 'border-rose-500/40 text-rose-300'
              : conn.effectiveMode === 'tailscale'
              ? 'border-[#00E5FF]/40 text-[#00E5FF]'
              : 'border-[#2B2F42] hover:border-[#00E5FF]/50 text-[#B2B9C8]'
          }`}
          title="Подключение Tailscale & Сервер"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              conn.state === 'online'
                ? 'bg-emerald-400 animate-pulse'
                : conn.state === 'checking'
                ? 'bg-amber-400 animate-pulse'
                : 'bg-rose-500'
            }`}
          />
          {conn.state === 'offline' ? (
            <WifiOff className="w-3.5 h-3.5 text-rose-400" />
          ) : conn.effectiveMode === 'tailscale' ? (
            <Zap className="w-3.5 h-3.5 text-[#00E5FF]" />
          ) : (
            <Network className="w-3.5 h-3.5 text-emerald-400 hidden xs:block" />
          )}
          <span
            className={`font-semibold text-[11px] ${
              conn.state === 'offline'
                ? 'text-rose-300'
                : conn.effectiveMode === 'tailscale'
                ? 'text-[#00E5FF]'
                : 'text-emerald-300'
            }`}
          >
            {modeLabel}
          </span>
        </button>

        {/* Desktop Cache & Settings Button (hidden on Capacitor mobile where Downloaded tab manages device cache) */}
        {onOpenDesktopSettingsModal && !isNative && (
          <button
            onClick={onOpenDesktopSettingsModal}
            className="flex items-center space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-[#161822] hover:bg-[#212433] border border-[#2B2F42] hover:border-[#00E5FF]/50 transition-all text-xs text-[#B2B9C8] cursor-pointer"
            title="Десктоп Настройки & Кэш"
          >
            <HardDrive className="w-3.5 h-3.5 text-[#00E5FF]" />
            <span className="text-xs text-[#B2B9C8] hidden md:inline">Кэш</span>
          </button>
        )}

        {/* Profile Switcher Button */}
        <button
          onClick={onOpenProfileModal}
          className="flex items-center space-x-1.5 sm:space-x-2 px-3 py-1.5 sm:py-2 rounded-full bg-[#161822] hover:bg-[#212433] border border-[#2B2F42] hover:border-[#00E5FF]/50 transition-all text-sm font-medium text-[#F3F4F6] group cursor-pointer"
          title="Профили"
        >
          <span className="text-sm sm:text-base">{currentProfile?.avatarEmoji || '🎧'}</span>
          <span className="hidden lg:inline font-semibold text-xs tracking-wider uppercase text-[#B2B9C8] group-hover:text-[#00E5FF]">
            Profiles
          </span>
          <User className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#00E5FF]" />
        </button>
      </div>
    </header>
  );
});
