package com.intera.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Allow inspecting the WebView from chrome://inspect on a connected PC.
        WebView.setWebContentsDebuggingEnabled(true);

        // Capacitor's default handler tries `new Intent(ACTION_VIEW, uri)` for every
        // external URL, which cannot resolve an `intent://` URL (the scheme Google
        // Scene Viewer / "View in your room" AR uses) — so AR silently never launches.
        // Parse those URLs correctly and start the real intent instead.
        final WebView webView = this.getBridge().getWebView();
        webView.setWebViewClient(new BridgeWebViewClient(this.getBridge()) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme();
                if ("intent".equals(scheme) || "market".equals(scheme)) {
                    String raw = uri.toString();
                    try {
                        Intent intent = Intent.parseUri(raw, Intent.URI_INTENT_SCHEME);
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        getApplicationContext().startActivity(intent);
                        return true;
                    } catch (Exception e) {
                        // Target app (e.g. Scene Viewer) missing: use the page's fallback URL.
                        try {
                            Intent parsed = Intent.parseUri(raw, Intent.URI_INTENT_SCHEME);
                            String fallback = parsed.getStringExtra("browser_fallback_url");
                            if (fallback != null && !fallback.isEmpty()) {
                                view.loadUrl(fallback);
                            }
                        } catch (Exception ignored) {
                            // Nothing else we can do; swallow so the WebView does not error out.
                        }
                    }
                    return true;
                }
                return super.shouldOverrideUrlLoading(view, request);
            }
        });
    }
}
