import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isCapacitorEnvironment } from '../auth/authManager';

export type NativeRemoteAction = 'play' | 'pause' | 'toggle' | 'next' | 'previous' | 'stop';

interface BackgroundAudioPluginInterface {
  updateState(options: {
    title: string;
    artist: string;
    album?: string;
    isPlaying: boolean;
    isTransitioning: boolean;
  }): Promise<void>;
  stopService(): Promise<void>;
  addListener(
    eventName: 'remoteAction',
    listenerFunc: (event: { action: NativeRemoteAction }) => void
  ): Promise<PluginListenerHandle>;
}

const BackgroundAudio = registerPlugin<BackgroundAudioPluginInterface>('BackgroundAudio');

export function syncNativePlaybackState(options: {
  title: string;
  artist: string;
  album?: string;
  isPlaying: boolean;
  isTransitioning: boolean;
}): void {
  if (!isCapacitorEnvironment()) return;
  BackgroundAudio.updateState(options).catch(() => {});
}

export function stopNativePlaybackService(): void {
  if (!isCapacitorEnvironment()) return;
  BackgroundAudio.stopService().catch(() => {});
}

export function subscribeNativeRemoteActions(
  handler: (action: NativeRemoteAction) => void
): () => void {
  if (!isCapacitorEnvironment()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  BackgroundAudio.addListener('remoteAction', (ev) => {
    if (!disposed && ev?.action) {
      handler(ev.action);
    }
  })
    .then((h) => {
      if (disposed) {
        h.remove().catch(() => {});
      } else {
        handle = h;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    handle?.remove().catch(() => {});
  };
}
