import React, { memo, useEffect, useState } from 'react';
import {
  User,
  Disc3,
  UploadCloud,
  Network,
  HardDrive,
  WifiOff,
  Zap,
  Link2,
  UserCheck,
} from 'lucide-react';
import type { MusicProfile } from '../types';
import {
  getConnectionSnapshot,
  subscribeServerConfig,
  isCapacitorEnvironment,
} from '../auth/authManager';
import { getAccountSnapshot, subscribeAccount } from '../auth/accountManager';

interface HeaderProps {
  currentProfile: MusicProfile | null;
  trackCount: number;
  isPublicMode: boolean;
  onOpenProfileModal: () => void;
  onOpenAccountModal?: () => void;
  onOpenTailscaleModal: () => void;
  onOpenDesktopSettingsModal?: () => void;
  onOpenLanding: () => void;
  onCopyPermanentLink?: () => void;
  onGoHome?: () => void;
}

export const Header: React.FC<HeaderProps> = memo(function Header({
  currentProfile,
  trackCount,
  isPublicMode,
  onOpenProfileModal,
  onOpenAccountModal,
  onOpenTailscaleModal,
  onOpenDesktopSettingsModal,
  onOpenLanding,
  onCopyPermanentLink,
  onGoHome,
}) {
  const [conn, setConn] = useState(() => getConnectionSnapshot());
  const [accountSnap, setAccountSnap] = useState(() => getAccountSnapshot());

  useEffect(() => {
    setConn(getConnectionSnapshot());
    return subscribeServerConfig(() => {
      setConn(getConnectionSnapshot());
    });
  }, []);

  useEffect(() => {
    setAccountSnap(getAccountSnapshot());
    return subscribeAccount(() => {
      setAccountSnap(getAccountSnapshot());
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
    <header className="flex items-center justify-between px-3 sm:px-6 py-2.5 sm:py-3 border-b border-white/[0.07] bg-[#09090B]/90 backdrop-blur-xl sticky top-0 z-30 gap-2 max-w-full overflow-x-clip">
      {/* Brand & Active Profile */}
      <div className="flex items-center space-x-2 sm:space-x-3 min-w-0 flex-1 overflow-hidden">
        <button
          onClick={onGoHome || onOpenLanding}
          className="relative w-8 h-8 sm:w-10 sm:h-10 rounded-full vinyl-disc flex items-center justify-center shrink-0 transition-transform hover:scale-105 cursor-pointer"
          title="SpotDrop · Главная полка"
        >
          <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-[#E8FF47] flex items-center justify-center shadow-inner">
            <Disc3 className="w-2 h-2 sm:w-2.5 sm:h-2.5 text-[#09090B]" />
          </div>
        </button>

        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="flex items-center space-x-2 min-w-0">
            <h1
              onClick={onGoHome || onOpenLanding}
              className="font-display text-sm sm:text-xl font-extrabold tracking-normal sm:tracking-wide text-[#F5F5F0] leading-tight select-none truncate cursor-pointer hover:text-[#E8FF47] transition-colors"
            >
              SPOTDROP
            </h1>
            <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-[#E8FF47]/12 text-[#E8FF47] border border-[#E8FF47]/30 shrink-0 whitespace-nowrap">
              {isPublicMode ? 'PUBLIC DROP' : 'LEMON MUSIC'}
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-zinc-400 font-medium flex items-center space-x-1 sm:space-x-1.5 min-w-0">
            <span className="truncate">{currentProfile?.name || 'Личная библиотека'}</span>
            <span className="text-zinc-600 shrink-0">•</span>
            <span className="font-mono-tabular text-[#E8FF47]/90 shrink-0">
              {trackCount.toLocaleString()}
            </span>
          </p>
        </div>
      </div>

      {/* Header Actions */}
      <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
        {/* Public Mode: Permanent Link Copy */}
        {isPublicMode && onCopyPermanentLink && (
          <button
            onClick={onCopyPermanentLink}
            className="flex items-center space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-[#E8FF47]/15 hover:bg-[#E8FF47]/25 border border-[#E8FF47]/40 transition-all text-xs font-bold text-[#E8FF47] cursor-pointer shrink-0"
            title="Скопировать постоянную ссылку на этот треклист"
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Постоянная ссылка</span>
          </button>
        )}

        {/* JSON Import / Public Drop Button */}
        <button
          onClick={onOpenLanding}
          className="hidden md:flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] hover:border-[#E8FF47]/40 transition-all text-xs font-semibold text-zinc-200 hover:text-[#E8FF47] cursor-pointer shrink-0"
          title="Импорт Spotify JSON / Публичная ссылка"
        >
          <UploadCloud className="w-3.5 h-3.5 text-[#E8FF47]" />
          <span>{isPublicMode ? 'Свой JSON' : 'Импорт JSON'}</span>
        </button>

        {/* Personal Mode Only: Network & Tailscale Pill */}
        {!isPublicMode && (
          <button
            onClick={onOpenTailscaleModal}
            className={`flex items-center space-x-1 sm:space-x-1.5 px-2 sm:px-3 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border transition-all text-xs cursor-pointer shrink-0 ${
              conn.state === 'offline'
                ? 'border-rose-500/40 text-rose-300'
                : conn.effectiveMode === 'tailscale'
                ? 'border-[#E8FF47]/35 text-[#E8FF47]'
                : 'border-white/[0.08] text-zinc-300'
            }`}
            title="Подключение Tailscale & Сервер"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                conn.state === 'online'
                  ? 'bg-emerald-400 animate-pulse'
                  : conn.state === 'checking'
                  ? 'bg-amber-400 animate-pulse'
                  : 'bg-rose-500'
              }`}
            />
            {conn.state === 'offline' ? (
              <WifiOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            ) : conn.effectiveMode === 'tailscale' ? (
              <Zap className="w-3.5 h-3.5 text-[#E8FF47] shrink-0" />
            ) : (
              <Network className="w-3.5 h-3.5 text-emerald-400 hidden sm:block shrink-0" />
            )}
            <span className="font-semibold text-[11px] whitespace-nowrap">{modeLabel}</span>
          </button>
        )}

        {/* Personal Mode Only: Desktop Cache & Settings Button (Desktop only) */}
        {!isPublicMode && onOpenDesktopSettingsModal && !isNative && (
          <button
            onClick={onOpenDesktopSettingsModal}
            className="hidden sm:flex items-center space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/[0.18] transition-all text-xs text-zinc-300 cursor-pointer shrink-0"
            title="Настройки и оффлайн-кэш"
          >
            <HardDrive className="w-3.5 h-3.5 text-[#E8FF47]" />
            <span className="text-xs hidden lg:inline">Кэш</span>
          </button>
        )}

        {/* Personal Mode Only: Local Account & Sync Button */}
        {!isPublicMode && onOpenAccountModal && (
          <button
            onClick={onOpenAccountModal}
            className={`flex items-center space-x-1 sm:space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-full border transition-all text-xs font-semibold cursor-pointer shrink-0 ${
              accountSnap.account
                ? 'bg-emerald-400/12 border-emerald-400/35 text-emerald-300 hover:bg-emerald-400/20'
                : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.09] text-zinc-300 hover:text-[#E8FF47]'
            }`}
            title={
              accountSnap.account
                ? `Аккаунт @${accountSnap.account.username} · Синхронизация заметок`
                : 'Войти или создать локальный аккаунт для синхронизации'
            }
          >
            {accountSnap.account ? (
              <>
                <span className="text-sm leading-none">{accountSnap.account.avatarEmoji}</span>
                <span className="hidden md:inline max-w-[90px] truncate">
                  {accountSnap.account.displayName}
                </span>
              </>
            ) : (
              <>
                <UserCheck className="w-3.5 h-3.5 text-[#E8FF47] shrink-0" />
                <span className="hidden md:inline">Аккаунт</span>
              </>
            )}
          </button>
        )}

        {/* Profile Switcher Button */}
        <button
          onClick={onOpenProfileModal}
          className="flex items-center space-x-1 sm:space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] hover:border-[#E8FF47]/40 transition-all text-xs font-semibold text-[#F5F5F0] group cursor-pointer shrink-0"
          title="Переключить библиотеку / профиль"
        >
          <span className="text-sm leading-none">{currentProfile?.avatarEmoji || '🎧'}</span>
          <span className="hidden lg:inline text-zinc-300 group-hover:text-[#E8FF47]">
            Профили
          </span>
          <User className="w-3.5 h-3.5 text-zinc-400 group-hover:text-[#E8FF47] shrink-0" />
        </button>
      </div>
    </header>
  );
});
