package com.rutaviva.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Lo que la web no puede hacer sola en Android:
 * - barras(): la barra de la hora y la de los botones, claras de día y oscuras de noche (ponTema() en controlador.js).
 * - window.RvSeguro: recuerda si la app se cerró de golpe mientras arrancaban los gráficos 3D, para abrir la siguiente vez con los sencillos (escena.js).
 */
@CapacitorPlugin(name = "RvTelefono")
public class RvTelefono extends Plugin {

    private static boolean procesoYaVisto = false;
    private SharedPreferences datos;
    private boolean mal = false;
    private Integer color = null;
    private boolean claro = true;

    @Override
    public void load() {
        super.load();
        datos = getContext().getSharedPreferences("rv_seguro", Context.MODE_PRIVATE);
        // la marca sigue puesta y este proceso es nuevo: el anterior murió con los gráficos 3D a medio arrancar
        mal = datos.getBoolean("mal", false) || (!procesoYaVisto && datos.getBoolean("probando", false));
        procesoYaVisto = true;
        datos.edit().putBoolean("mal", mal).putBoolean("probando", false).commit();
        getBridge().getWebView().addJavascriptInterface(this, "RvSeguro");
    }

    /* salir de la app con normalidad no cuenta como cierre de golpe */
    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        datos.edit().putBoolean("probando", false).commit();
    }

    @JavascriptInterface
    public boolean mal() {
        return mal;
    }

    /* true justo antes de dibujar los gráficos 3D por primera vez; false cuando ya llevan unos segundos bien. commit(): se guarda en el acto, aunque la app se cierre un instante después */
    @JavascriptInterface
    public void probando(boolean si) {
        datos.edit().putBoolean("probando", si).commit();
    }

    /* se quiere volver a probar los gráficos 3D */
    @JavascriptInterface
    public void olvidar() {
        mal = false;
        datos.edit().putBoolean("mal", false).commit();
    }

    @PluginMethod
    public void barras(PluginCall call) {
        try {
            color = Color.parseColor(call.getString("color", ""));
        } catch (IllegalArgumentException e) {
            call.reject("color no válido");
            return;
        }
        claro = Boolean.TRUE.equals(call.getBoolean("claro", true));
        getActivity().runOnUiThread(this::pintar);
        call.resolve();
    }

    /* al girar el teléfono o cambiar su modo oscuro, Capacitor repone sus colores: los de la app se vuelven a poner justo después */
    @Override
    protected void handleOnConfigurationChanged(Configuration nueva) {
        super.handleOnConfigurationChanged(nueva);
        getBridge().getWebView().post(this::pintar);
    }

    @SuppressWarnings("deprecation")
    private void pintar() {
        if (color == null || getActivity() == null) return;
        Window w = getActivity().getWindow();
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
        c.setAppearanceLightStatusBars(claro);
        c.setAppearanceLightNavigationBars(claro);
        // hasta Android 14 cada barra tiene su color (antes de Android 8 los botones de abajo solo pueden ser blancos: esa se queda negra)
        w.setStatusBarColor(color);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) w.setNavigationBarColor(color);
        // desde Android 15 las barras son transparentes: se ve el fondo de la ventana
        w.getDecorView().setBackgroundColor(color);
        ((View) getBridge().getWebView().getParent()).setBackgroundColor(color);
    }
}
