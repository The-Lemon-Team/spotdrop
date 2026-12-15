import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  ShieldCheck,
  Copy,
  Check,
  Smartphone,
  Globe,
  Link2,
  Wifi,
  RefreshCw,
  Server,
  Zap,
} from 'lucide-react';
import {
  getNetworkInfo,
  getServerPresets,
  getConnectionSnapshot,
  setServerMode,
  probeServerEndpoint,
  checkAndEnsureConnection,
  getCustomServerUrl,
  isCapacitorEnvironment,
  type NetworkInfo,
  type ServerPresetId,
  type ServerProbeResult,
} from '../auth/authManager';

interface TailscaleInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onServerChanged?: (label: string) => void;
}

export const TailscaleInfoModal: React.FC<TailscaleInfoModalProps> = ({
  isOpen,
  onClose,
  onServerChanged,
}) => {
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [copiedPublic, setCopiedPublic] = useState(false);
  const [copiedVpn, setCopiedVpn] = useState(false);
  const [copiedCurrent, setCopiedCurrent] = useState(false);
  const [probes, setProbes] = useState<Record<string, ServerProbeResult>>({});
  const [isProbing, setIsProbing] = useState(false);
  const [customUrlInput, setCustomUrlInput] = useState(getCustomServerUrl());
  const [snapshot, setSnapshot] = useState(() => getConnectionSnapshot());

  const runDiagnostics = useCallback(async () => {
    setIsProbing(true);
    const presets = getServerPresets();
    const results = await Promise.all(
      presets.map((p) =>
        probeServerEndpoint(p.id, p.id === 'custom' ? customUrlInput : p.url, 3500)
      )
    );
    const map: Record<string, ServerProbeResult> = {};
    for (const r of results) {
      map[r.id] = r;
    }
    setProbes(map);
    setSnapshot(getConnectionSnapshot());
    setIsProbing(false);
  }, [customUrlInput]);

  useEffect(() => {
    if (isOpen) {
      setCustomUrlInput(getCustomServerUrl());
      setSnapshot(getConnectionSnapshot());
      getNetworkInfo().then(setNetworkInfo);
      runDiagnostics();
    }
  }, [isOpen, runDiagnostics]);

  if (!isOpen) return null;

  const isNative = isCapacitorEnvironment();
  const presets = getServerPresets();

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
  const currentPort = typeof window !== 'undefined' ? window.location.port || '3005' : '3005';
  const tsIp = networkInfo?.tailscaleIp || (currentHost.startsWith('100.') ? currentHost : '100.82.53.11');

  const funnelHost = networkInfo?.funnelHost || 'alovingpc.tail0f092f.ts.net';
  const publicUrl = `https://${funnelHost}`;
  const vpnUrl = `http://${tsIp}:${networkInfo?.port || currentPort}`;
  const currentUrl = isNative
    ? snapshot.baseUrl || vpnUrl
    : typeof window !== 'undefined'
    ? window.location.href
    : publicUrl;

  const handleSelectPreset = async (mode: ServerPresetId) => {
    if (mode === 'custom') {
      setServerMode('custom', customUrlInput);
    } else {
      setServerMode(mode);
    }
    const res = await checkAndEnsureConnection(false);
    setSnapshot(getConnectionSnapshot());
    const chosen = presets.find((p) => p.id === mode);
    if (onServerChanged) {
      onServerChanged(
        res.connected
          ? `Подключено: ${chosen?.shortLabel || mode} (${res.latencyMs ?? 0} мс)`
          : `Выбран сервер: ${chosen?.shortLabel || mode} (офлайн — работает локальный кэш)`
      );
    }
  };

  const copyToClipboard = async (text: string, setSuccess: (val: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
      setSuccess(true);
      setTimeout(() => setSuccess(false), 2000);
    } catch (err) {
      console.warn('Copy failed', err);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div className="bg-[#161822] border border-[#2B2F42] rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl space-y-3.5 p-4 sm:p-6 max-h-[88vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#00E5FF]/10 border border-[#00E5FF]/30 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-[#00E5FF]" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#F3F4F6]">Tailscale & Сервер SpotDrop</h3>
              <p className="text-[11px] text-[#8E95A5]">
                Вся музыка на сервере • Приоритет подключения — Tailscale VPN
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#8E95A5] hover:text-[#F3F4F6] rounded-lg hover:bg-[#212433] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Active Server Status Banner */}
        <div className="p-3.5 rounded-xl bg-[#0D0E15] border border-[#2B2F42] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center space-x-2">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  snapshot.state === 'online'
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                    : snapshot.state === 'checking'
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-rose-500'
                }`}
              />
              <span className="text-xs font-bold text-white truncate">
                {snapshot.state === 'online'
                  ? `Подключено (${snapshot.effectiveMode.toUpperCase()})`
                  : snapshot.state === 'checking'
                  ? 'Проверка соединения...'
                  : 'Нет связи с сервером (доступен оффлайн-кэш)'}
              </span>
              {snapshot.latencyMs !== null && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  {snapshot.latencyMs} мс
                </span>
              )}
            </div>
            <p className="text-[11px] font-mono text-[#00E5FF] truncate mt-1">
              {snapshot.baseUrl || (typeof window !== 'undefined' ? window.location.origin : vpnUrl)}
            </p>
            {snapshot.isFallback && (
              <p className="text-[10px] text-amber-300 mt-0.5">
                Резервный канал: Tailscale VPN временно недоступен
              </p>
            )}
          </div>

          <button
            onClick={runDiagnostics}
            disabled={isProbing}
            className="p-2 rounded-xl bg-[#161822] hover:bg-[#212433] border border-[#2B2F42] text-[#00E5FF] transition-all cursor-pointer shrink-0 disabled:opacity-50"
            title="Перепроверить доступность серверов"
          >
            <RefreshCw className={`w-4 h-4 ${isProbing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Server Switcher (Tailscale First!) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#8E95A5] flex items-center space-x-1.5">
              <Server className="w-3.5 h-3.5 text-[#00E5FF]" />
              <span>Выбор канала связи</span>
            </span>
            {!isNative && snapshot.mode !== 'relative' && (
              <button
                onClick={() => handleSelectPreset('relative')}
                className="text-[11px] text-[#00E5FF] hover:underline cursor-pointer"
              >
                Сбросить на текущий хост
              </button>
            )}
          </div>

          <div className="space-y-2">
            {presets.map((preset) => {
              const isSelected = snapshot.mode === preset.id;
              const probe = probes[preset.id];
              const isCustom = preset.id === 'custom';

              return (
                <div
                  key={preset.id}
                  className={`p-3 rounded-xl border transition-all ${
                    isSelected
                      ? 'bg-[#00E5FF]/10 border-[#00E5FF]/60 shadow-lg shadow-[#00E5FF]/5'
                      : 'bg-[#0D0E15] border-[#2B2F42] hover:border-[#00E5FF]/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      onClick={() => handleSelectPreset(preset.id)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <div className="flex items-center space-x-2">
                        {preset.id === 'tailscale' ? (
                          <Zap className="w-4 h-4 text-[#00E5FF] shrink-0" />
                        ) : preset.id === 'funnel' ? (
                          <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : preset.id === 'lan' ? (
                          <Wifi className="w-4 h-4 text-amber-400 shrink-0" />
                        ) : (
                          <Smartphone className="w-4 h-4 text-[#FF2E93] shrink-0" />
                        )}
                        <span className="text-xs sm:text-sm font-bold text-[#F3F4F6] truncate">
                          {preset.label}
                        </span>
                        {isSelected && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#00E5FF] text-[#0D0E15] shrink-0">
                            Активен
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#8E95A5] mt-0.5">{preset.description}</p>
                      {!isCustom && (
                        <p className="text-[11px] font-mono text-[#B2B9C8] mt-1 break-all">
                          {preset.url}
                        </p>
                      )}
                    </button>

                    {/* Live Reachability Badge */}
                    <div className="shrink-0 text-right">
                      {probe ? (
                        probe.ok ? (
                          <span className="inline-flex items-center space-x-1 text-[10px] font-mono font-semibold px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            <span>{probe.latencyMs} мс</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-[10px] font-semibold px-2 py-1 rounded-lg bg-rose-500/10 text-rose-300 border border-rose-500/20">
                            Недоступен
                          </span>
                        )
                      ) : (
                        <span className="text-[10px] text-[#8E95A5]">...</span>
                      )}
                    </div>
                  </div>

                  {isCustom && (
                    <div className="mt-2.5 flex items-center space-x-2">
                      <input
                        type="text"
                        value={customUrlInput}
                        onChange={(e) => setCustomUrlInput(e.target.value)}
                        placeholder="http://100.x.x.x:3005"
                        className="flex-1 px-3 py-1.5 bg-[#161822] border border-[#2B2F42] focus:border-[#00E5FF] rounded-lg text-xs font-mono text-white outline-none"
                      />
                      <button
                        onClick={() => handleSelectPreset('custom')}
                        className="px-3 py-1.5 rounded-lg bg-[#00E5FF] hover:bg-[#00E5FF]/90 text-[#0D0E15] font-bold text-xs cursor-pointer shrink-0"
                      >
                        Применить
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Shareable URLs (collapsed neatly for quick copy) */}
        <div className="pt-2 border-t border-[#2B2F42]/60 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] text-[#8E95A5]">
            <span className="flex items-center space-x-1.5 font-semibold text-[#B2B9C8]">
              <Link2 className="w-3.5 h-3.5 text-[#00E5FF]" />
              <span>Быстрое копирование адресов</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              onClick={() => copyToClipboard(vpnUrl, setCopiedVpn)}
              className="flex items-center justify-center space-x-1.5 px-3 py-2 rounded-xl bg-[#0D0E15] hover:bg-[#212433] border border-[#2B2F42] text-xs font-semibold text-[#F3F4F6] cursor-pointer"
            >
              {copiedVpn ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-[#00E5FF]" />}
              <span>{copiedVpn ? 'Скопировано' : 'Tailscale IP'}</span>
            </button>

            <button
              onClick={() => copyToClipboard(publicUrl, setCopiedPublic)}
              className="flex items-center justify-center space-x-1.5 px-3 py-2 rounded-xl bg-[#0D0E15] hover:bg-[#212433] border border-[#2B2F42] text-xs font-semibold text-[#F3F4F6] cursor-pointer"
            >
              {copiedPublic ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-emerald-400" />}
              <span>{copiedPublic ? 'Скопировано' : 'Funnel HTTPS'}</span>
            </button>

            <button
              onClick={() => copyToClipboard(currentUrl, setCopiedCurrent)}
              className="flex items-center justify-center space-x-1.5 px-3 py-2 rounded-xl bg-[#0D0E15] hover:bg-[#212433] border border-[#2B2F42] text-xs font-semibold text-[#F3F4F6] cursor-pointer"
            >
              {copiedCurrent ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-[#B2B9C8]" />}
              <span>{copiedCurrent ? 'Скопировано' : 'Текущий URL'}</span>
            </button>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="pt-2 flex items-center justify-end border-t border-[#2B2F42]/60">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-[#00E5FF] hover:bg-[#00E5FF]/90 text-xs font-bold text-[#0D0E15] rounded-xl transition-colors cursor-pointer"
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
};
