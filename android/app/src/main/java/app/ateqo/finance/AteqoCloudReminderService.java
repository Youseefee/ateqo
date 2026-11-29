package app.ateqo.finance;

import android.app.Service;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.view.animation.OvershootInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Displays a centered, cloud-shaped Messenger-style floating popup from "بوت العتيق"
 * over any app on Android. It cannot be swiped or dismissed by tapping outside;
 * it stays on screen until the user taps "آه، سجّل دلوقتي" or "لأ، مصرفتش حاجة".
 */
public class AteqoCloudReminderService extends Service {

    public static final String EXTRA_TITLE = "ateqo_cloud_title";
    public static final String EXTRA_BODY = "ateqo_cloud_body";
    public static final String EXTRA_OPEN_RECORD = "ateqo_open_record";

    private WindowManager windowManager;
    private View overlayView;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }

        String title = intent != null ? intent.getStringExtra(EXTRA_TITLE) : null;
        String body = intent != null ? intent.getStringExtra(EXTRA_BODY) : null;
        if (title == null || title.trim().isEmpty()) {
            title = "صرفت حاجة الساعة دي؟";
        }
        if (body == null || body.trim().isEmpty()) {
            body = "قولي بصوتك أو صوّر الفاتورة وأنا أسجّلها فوراً قبل ما تنسى.";
        }

        removeOverlayIfPresent();
        showCloudOverlay(title, body);
        return START_NOT_STICKY;
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value,
            getResources().getDisplayMetrics()
        ));
    }

    private GradientDrawable roundedRect(int fillColor, int radiusDp, int strokeColor, int strokeDp) {
        GradientDrawable d = new GradientDrawable();
        d.setShape(GradientDrawable.RECTANGLE);
        d.setColor(fillColor);
        d.setCornerRadius(dp(radiusDp));
        if (strokeDp > 0) {
            d.setStroke(dp(strokeDp), strokeColor);
        }
        return d;
    }

    private GradientDrawable circle(int fillColor, int strokeColor, int strokeDp) {
        GradientDrawable d = new GradientDrawable();
        d.setShape(GradientDrawable.OVAL);
        d.setColor(fillColor);
        if (strokeDp > 0) {
            d.setStroke(dp(strokeDp), strokeColor);
        }
        return d;
    }

    private void showCloudOverlay(String titleText, String bodyText) {
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        if (windowManager == null) {
            stopSelf();
            return;
        }

        int layoutFlag = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;

        int screenWidth = getResources().getDisplayMetrics().widthPixels;
        int cardWidth = Math.min(dp(340), screenWidth - dp(32));

        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
            cardWidth,
            WindowManager.LayoutParams.WRAP_CONTENT,
            layoutFlag,
            WindowManager.LayoutParams.FLAG_DIM_BEHIND
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
            PixelFormat.TRANSLUCENT
        );
        params.gravity = Gravity.CENTER;
        params.dimAmount = 0.48f;

        // Root wrapper (RTL) with fluffy cloud puffs on top
        FrameLayout root = new FrameLayout(this);
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        root.setClipChildren(false);
        root.setClipToPadding(false);
        root.setPadding(dp(4), dp(28), dp(4), dp(8));

        // Fluffy top cloud puffs
        LinearLayout puffsRow = new LinearLayout(this);
        puffsRow.setOrientation(LinearLayout.HORIZONTAL);
        puffsRow.setGravity(Gravity.CENTER_HORIZONTAL | Gravity.BOTTOM);
        FrameLayout.LayoutParams puffsLp = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            dp(64),
            Gravity.TOP | Gravity.CENTER_HORIZONTAL
        );
        puffsLp.topMargin = 0;

        View leftPuff = new View(this);
        leftPuff.setBackground(circle(Color.parseColor("#FFFFFF"), Color.parseColor("#E6E1D6"), 1));
        LinearLayout.LayoutParams lpLeft = new LinearLayout.LayoutParams(dp(48), dp(48));
        lpLeft.setMargins(dp(-10), 0, dp(-10), dp(4));
        puffsRow.addView(leftPuff, lpLeft);

        // Center cloud puff holding Bot Avatar + online green dot
        FrameLayout avatarBubble = new FrameLayout(this);
        avatarBubble.setBackground(circle(Color.parseColor("#FFFFFF"), Color.parseColor("#D5CEC0"), 1));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            avatarBubble.setElevation(dp(8));
        }

        FrameLayout avatarInner = new FrameLayout(this);
        avatarInner.setBackground(circle(Color.parseColor("#16423C"), 0, 0));
        FrameLayout.LayoutParams innerLp = new FrameLayout.LayoutParams(dp(48), dp(48), Gravity.CENTER);
        ImageView iconView = new ImageView(this);
        iconView.setImageResource(R.drawable.ic_stat_ateqo);
        iconView.setColorFilter(Color.parseColor("#FAF9F5"));
        FrameLayout.LayoutParams iconLp = new FrameLayout.LayoutParams(dp(26), dp(26), Gravity.CENTER);
        avatarInner.addView(iconView, iconLp);
        avatarBubble.addView(avatarInner, innerLp);

        // Green Messenger online dot
        View onlineDot = new View(this);
        onlineDot.setBackground(circle(Color.parseColor("#34D399"), Color.parseColor("#FFFFFF"), 2));
        FrameLayout.LayoutParams dotLp = new FrameLayout.LayoutParams(dp(14), dp(14), Gravity.BOTTOM | Gravity.START);
        dotLp.setMargins(dp(6), 0, 0, dp(6));
        avatarBubble.addView(onlineDot, dotLp);

        LinearLayout.LayoutParams lpCenter = new LinearLayout.LayoutParams(dp(64), dp(64));
        puffsRow.addView(avatarBubble, lpCenter);

        View rightPuff = new View(this);
        rightPuff.setBackground(circle(Color.parseColor("#FFFFFF"), Color.parseColor("#E6E1D6"), 1));
        LinearLayout.LayoutParams lpRight = new LinearLayout.LayoutParams(dp(44), dp(44));
        lpRight.setMargins(dp(-10), 0, dp(-10), dp(4));
        puffsRow.addView(rightPuff, lpRight);

        // Main Cloud Card Body
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(roundedRect(Color.parseColor("#FFFFFF"), 32, Color.parseColor("#D5CEC0"), 1));
        card.setPadding(dp(18), dp(36), dp(18), dp(18));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            card.setElevation(dp(14));
        }
        FrameLayout.LayoutParams cardLp = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT
        );
        cardLp.topMargin = dp(32);

        // Bot sender label
        TextView senderTv = new TextView(this);
        senderTv.setText("بوت العتيق  •  باعتلك رسالة الآن");
        senderTv.setTextColor(Color.parseColor("#16423C"));
        senderTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        senderTv.setTypeface(null, Typeface.BOLD);
        senderTv.setGravity(Gravity.CENTER_HORIZONTAL);
        LinearLayout.LayoutParams senderLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        senderLp.bottomMargin = dp(10);
        card.addView(senderTv, senderLp);

        // Messenger-style chat bubble
        LinearLayout msgBubble = new LinearLayout(this);
        msgBubble.setOrientation(LinearLayout.VERTICAL);
        msgBubble.setBackground(roundedRect(Color.parseColor("#F6F4EF"), 20, Color.parseColor("#E6E1D6"), 1));
        msgBubble.setPadding(dp(14), dp(12), dp(14), dp(12));
        LinearLayout.LayoutParams msgLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        msgLp.bottomMargin = dp(14);

        TextView titleTv = new TextView(this);
        titleTv.setText(titleText);
        titleTv.setTextColor(Color.parseColor("#1A1916"));
        titleTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        titleTv.setTypeface(null, Typeface.BOLD);
        titleTv.setGravity(Gravity.START);
        msgBubble.addView(titleTv);

        TextView bodyTv = new TextView(this);
        bodyTv.setText(bodyText);
        bodyTv.setTextColor(Color.parseColor("#5E5A52"));
        bodyTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        bodyTv.setGravity(Gravity.START);
        LinearLayout.LayoutParams bodyLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        bodyLp.topMargin = dp(4);
        msgBubble.addView(bodyTv, bodyLp);

        card.addView(msgBubble, msgLp);

        // Primary YES button -> Opens Ateqo straight into recording
        TextView yesBtn = new TextView(this);
        yesBtn.setText("آه، صرفت — سجّل دلوقتي");
        yesBtn.setTextColor(Color.parseColor("#FAF9F5"));
        yesBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        yesBtn.setTypeface(null, Typeface.BOLD);
        yesBtn.setGravity(Gravity.CENTER);
        yesBtn.setBackground(roundedRect(Color.parseColor("#16423C"), 18, 0, 0));
        yesBtn.setPadding(dp(16), dp(13), dp(16), dp(13));
        LinearLayout.LayoutParams yesLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        yesLp.bottomMargin = dp(8);
        yesBtn.setOnClickListener(v -> {
            removeOverlayIfPresent();
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            openIntent.putExtra(EXTRA_OPEN_RECORD, true);
            openIntent.putExtra(EXTRA_TITLE, titleText);
            openIntent.putExtra(EXTRA_BODY, bodyText);
            startActivity(openIntent);
            stopSelf();
        });
        card.addView(yesBtn, yesLp);

        // Secondary NO button -> Dismisses cleanly
        TextView noBtn = new TextView(this);
        noBtn.setText("لأ، مصرفتش حاجة");
        noBtn.setTextColor(Color.parseColor("#5E5A52"));
        noBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        noBtn.setTypeface(null, Typeface.BOLD);
        noBtn.setGravity(Gravity.CENTER);
        noBtn.setBackground(roundedRect(Color.parseColor("#EFECE5"), 18, Color.parseColor("#D5CEC0"), 1));
        noBtn.setPadding(dp(16), dp(11), dp(16), dp(11));
        noBtn.setOnClickListener(v -> {
            removeOverlayIfPresent();
            stopSelf();
        });
        card.addView(noBtn);

        root.addView(card, cardLp);
        root.addView(puffsRow, puffsLp);

        overlayView = root;
        windowManager.addView(overlayView, params);

        // Pop-in animation
        root.setScaleX(0.84f);
        root.setScaleY(0.84f);
        root.setAlpha(0f);
        root.animate()
            .scaleX(1f)
            .scaleY(1f)
            .alpha(1f)
            .setDuration(260)
            .setInterpolator(new OvershootInterpolator(1.1f))
            .start();
    }

    private void removeOverlayIfPresent() {
        if (windowManager != null && overlayView != null) {
            try {
                windowManager.removeView(overlayView);
            } catch (Exception ignored) {
            }
            overlayView = null;
        }
    }

    @Override
    public void onDestroy() {
        removeOverlayIfPresent();
        super.onDestroy();
    }
}
