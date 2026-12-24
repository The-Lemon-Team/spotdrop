package stack.lemon.spotdrop;

import android.content.Context;
import android.content.Intent;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Capacitor plugin bridging JS audio player state with Android MediaPlaybackService.
 */
@CapacitorPlugin(name = "BackgroundAudio")
public class BackgroundAudioPlugin extends Plugin {
    private static volatile BackgroundAudioPlugin activeInstance;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    public static void emitRemoteAction(String action) {
        BackgroundAudioPlugin instance = activeInstance;
        if (instance == null) return;
        JSObject payload = new JSObject();
        payload.put("action", action);
        instance.notifyListeners("remoteAction", payload);
    }

    @PluginMethod
    public void updateState(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        String title = call.getString("title", "SpotDrop");
        String artist = call.getString("artist", "Lemon Music");
        String album = call.getString("album", "");
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));
        boolean isTransitioning = Boolean.TRUE.equals(call.getBoolean("isTransitioning", false));

        Intent intent = new Intent(context, MediaPlaybackService.class);
        intent.setAction(MediaPlaybackService.ACTION_UPDATE);
        intent.putExtra(MediaPlaybackService.EXTRA_TITLE, title);
        intent.putExtra(MediaPlaybackService.EXTRA_ARTIST, artist);
        intent.putExtra(MediaPlaybackService.EXTRA_ALBUM, album);
        intent.putExtra(MediaPlaybackService.EXTRA_IS_PLAYING, isPlaying);
        intent.putExtra(MediaPlaybackService.EXTRA_IS_TRANSITIONING, isTransitioning);

        try {
            if (isPlaying || isTransitioning) {
                ContextCompat.startForegroundService(context, intent);
            } else {
                context.startService(intent);
            }
        } catch (Exception ignored) {
            try {
                ContextCompat.startForegroundService(context, intent);
            } catch (Exception ignoredAgain) {
            }
        }

        call.resolve();
    }

    @PluginMethod
    public void stopService(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            try {
                Intent intent = new Intent(context, MediaPlaybackService.class);
                intent.setAction(MediaPlaybackService.ACTION_STOP);
                context.startService(intent);
            } catch (Exception ignored) {
            }
        }
        call.resolve();
    }
}
