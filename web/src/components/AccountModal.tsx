import React, { useEffect, useState } from 'react';
import {
  X,
  UserCheck,
  LogIn,
  UserPlus,
  LogOut,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import {
  fetchAccountHints,
  getAccountSnapshot,
  loginLocalAccount,
  logoutLocalAccount,
  registerLocalAccount,
  subscribeAccount,
  syncAccountMemoryNow,
  type AccountHint,
} from '../auth/accountManager';

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  profileId: string;
  memoryCount: number;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const AVATAR_EMOJIS = ['🎧', '⚡', '🌙', '💿', '🎹', '🔥', '🌿', '🚀'];

export const AccountModal: React.FC<AccountModalProps> = React.memo(function AccountModal({
  isOpen,
  onClose,
  profileId,
  memoryCount,
  onToast,
}) {
  const [snap, setSnap] = useState(() => getAccountSnapshot());
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatarEmoji, setAvatarEmoji] = useState('🎧');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hints, setHints] = useState<AccountHint[]>([]);

  useEffect(() => {
    setSnap(getAccountSnapshot());
    return subscribeAccount(() => setSnap(getAccountSnapshot()));
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    fetchAccountHints().then((list) => {
      setHints(list);
      if (list.length === 0) {
        setMode('register');
      }
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Введите логин и пароль');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        const res = await registerLocalAccount({
          username: username.trim(),
          password,
          displayName: displayName.trim() || username.trim(),
          avatarEmoji,
          linkedProfileId: profileId,
        });
        if (!res.ok) {
          setError(res.error || 'Не удалось зарегистрироваться');
          return;
        }
        onToast(`Аккаунт «${res.account?.displayName}» создан и синхронизирован!`, 'success');
        setPassword('');
      } else {
        const res = await loginLocalAccount({
          username: username.trim(),
          password,
          profileId,
        });
        if (!res.ok) {
          setError(res.error || 'Неверный логин или пароль');
          return;
        }
        onToast(`С возвращением, ${res.account?.displayName}! Заметки синхронизированы.`, 'success');
        setPassword('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualSync = async () => {
    const ok = await syncAccountMemoryNow(profileId);
    if (ok) {
      onToast('Личные заметки и радар синхронизированы', 'success');
    } else {
      onToast('Не удалось синхронизировать с сервером', 'error');
    }
  };

  const handleLogout = async () => {
    await logoutLocalAccount();
    onToast('Вы вышли из аккаунта (локальные данные сохранены)', 'info');
  };

  const favRadarCount =
    snap.radarPrefs.favoriteArtists.trance.length +
    snap.radarPrefs.favoriteArtists.techno.length +
    snap.radarPrefs.favoriteArtists.deep_house.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-md bg-[#0D0E15] border border-[#2B2F42] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[#2B2F42] bg-[#161822]/70">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#E8FF47]/15 border border-[#E8FF47]/30 flex items-center justify-center text-[#E8FF47] shrink-0">
              <UserCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#F5F5F0] truncate">
                Локальный аккаунт SpotDrop
              </h2>
              <p className="text-[11px] text-zinc-400">
                Синхронизация дерева прослушиваний, заметок и радара
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {snap.account ? (
            /* Authenticated State */
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#161822] border border-[#E8FF47]/30 flex items-center justify-between gap-3">
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="w-12 h-12 rounded-full bg-[#09090B] border border-[#E8FF47]/40 flex items-center justify-center text-2xl shrink-0">
                    {snap.account.avatarEmoji}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center space-x-1.5">
                      <h3 className="text-sm font-bold text-white truncate">
                        {snap.account.displayName}
                      </h3>
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    </div>
                    <p className="text-xs text-zinc-400 font-mono truncate">
                      @{snap.account.username}
                    </p>
                  </div>
                </div>

                <button
                  onClick={handleLogout}
                  className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-rose-500/20 border border-white/[0.08] hover:border-rose-500/40 text-xs text-zinc-300 hover:text-rose-300 font-semibold flex items-center space-x-1.5 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Выйти</span>
                </button>
              </div>

              {/* Sync Summary */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-[#111115] border border-white/[0.07]">
                  <p className="text-[11px] text-zinc-400">Отметок в дереве</p>
                  <p className="text-lg font-extrabold text-[#E8FF47] font-mono-tabular mt-0.5">
                    {memoryCount}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#111115] border border-white/[0.07]">
                  <p className="text-[11px] text-zinc-400">Избранных в радаре</p>
                  <p className="text-lg font-extrabold text-[#00E5FF] font-mono-tabular mt-0.5">
                    {favRadarCount}
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#111115] border border-white/[0.07] space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Статус синхронизации</span>
                  <span className="font-semibold text-emerald-400">
                    {snap.isSyncing
                      ? 'Синхронизация...'
                      : snap.lastSyncedAt
                      ? `Синхронизировано в ${new Date(snap.lastSyncedAt).toLocaleTimeString('ru-RU', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : 'Готово к синхронизации'}
                  </span>
                </div>
                {snap.lastSyncError && (
                  <p className="text-xs text-rose-400 flex items-center space-x-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{snap.lastSyncError}</span>
                  </p>
                )}
                <button
                  onClick={handleManualSync}
                  disabled={snap.isSyncing}
                  className="w-full py-2.5 rounded-xl bg-[#E8FF47] hover:bg-[#dcfa2a] disabled:opacity-60 text-[#09090B] font-extrabold text-xs flex items-center justify-center space-x-2 cursor-pointer transition-all"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${snap.isSyncing ? 'animate-spin' : ''}`} />
                  <span>Синхронизировать сейчас</span>
                </button>
              </div>

              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Данные сохраняются локально на вашем сервере в{' '}
                <code className="text-zinc-300">data/accounts/</code>. Войдите под тем же логином на
                телефоне или другом браузере, чтобы подтянуть историю прослушиваний, заметки и радар.
              </p>
            </div>
          ) : (
            /* Login / Register Form */
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-[#161822]/80 border border-white/[0.07] text-xs text-zinc-300 leading-relaxed flex items-start space-x-2.5">
                <Sparkles className="w-4 h-4 text-[#E8FF47] shrink-0 mt-0.5" />
                <span>
                  Публичный режим остаётся простым без входа (JSON-импорт). Личный аккаунт хранит
                  ваши заметки, прослушанные треки из календаря и выбранных артистов на сервере.
                </span>
              </div>

              {/* Mode Switch */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#111115] border border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[#E8FF47] text-[#09090B]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Вход</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
                    mode === 'register'
                      ? 'bg-[#E8FF47] text-[#09090B]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Создать аккаунт</span>
                </button>
              </div>

              {/* Existing Local Account Hints */}
              {mode === 'login' && hints.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-zinc-400">
                    Аккаунты на этом сервере:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {hints.map((h) => (
                      <button
                        key={h.username}
                        type="button"
                        onClick={() => setUsername(h.username)}
                        className={`px-2.5 py-1 rounded-full text-xs border transition-all cursor-pointer flex items-center space-x-1.5 ${
                          username.toLowerCase() === h.username.toLowerCase()
                            ? 'bg-[#E8FF47]/15 border-[#E8FF47]/50 text-[#E8FF47]'
                            : 'bg-[#161822] border-white/[0.08] text-zinc-300 hover:text-white'
                        }`}
                      >
                        <span>{h.avatarEmoji}</span>
                        <span className="font-semibold">{h.displayName}</span>
                        <span className="text-zinc-500 text-[10px]">@{h.username}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                    Логин (латиница / цифры)
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="например, lemon или alex"
                    autoComplete="username"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#161822] border border-[#2B2F42] focus:border-[#E8FF47] text-sm text-white placeholder-zinc-500 outline-none"
                  />
                </div>

                {mode === 'register' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                        Отображаемое имя
                      </label>
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Как вас называть"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#161822] border border-[#2B2F42] focus:border-[#E8FF47] text-sm text-white placeholder-zinc-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-400 mb-1.5">
                        Значок
                      </label>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {AVATAR_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => setAvatarEmoji(em)}
                            className={`w-9 h-9 rounded-xl border text-base flex items-center justify-center cursor-pointer transition-all ${
                              avatarEmoji === em
                                ? 'bg-[#E8FF47]/20 border-[#E8FF47] scale-105'
                                : 'bg-[#161822] border-white/[0.08] hover:border-white/25'
                            }`}
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                    Пароль
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Минимум 4 символа"
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#161822] border border-[#2B2F42] focus:border-[#E8FF47] text-sm text-white placeholder-zinc-500 outline-none"
                  />
                </div>

                {error && (
                  <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-300 flex items-center space-x-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-xl bg-[#E8FF47] hover:bg-[#dcfa2a] disabled:opacity-60 text-[#09090B] font-extrabold text-xs transition-all cursor-pointer"
                >
                  {submitting
                    ? 'Подождите...'
                    : mode === 'register'
                    ? 'Создать аккаунт и синхронизировать'
                    : 'Войти и синхронизировать'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
