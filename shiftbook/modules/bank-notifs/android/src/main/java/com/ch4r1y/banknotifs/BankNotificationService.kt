package com.ch4r1y.banknotifs

import android.app.Notification
import android.content.Context
import android.provider.Telephony
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject

/**
 * Keeps payment notifications from banking / wallet apps so Shiftbook can add them as expenses.
 * Only notifications that contain a money amount with a currency are kept, only on the device,
 * and only until the app reads them (at most 200).
 */
class BankNotificationService : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    try {
      val pkg = sbn.packageName ?: return
      if (pkg == packageName) return
      val n = sbn.notification ?: return
      val ex = n.extras ?: return
      val known = BankNotifsStore.knownApp(pkg)
      if (n.category == Notification.CATEGORY_PROMO || (!known && isChat(pkg, n))) return
      val title = ex.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
      val text = ex.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
        ?: ex.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""
      val all = "$title $text"
      if (!known && !BankNotifsStore.allApps(this)) return
      if (!MONEY.containsMatchIn(all)) return
      BankNotifsStore.add(this, JSONObject().apply {
        put("id", "${pkg}_${sbn.postTime}_${(title + text).hashCode()}")
        put("app", pkg)
        put("known", known)
        put("title", title)
        put("text", text)
        put("ts", sbn.postTime)
      })
    } catch (_: Throwable) {
    }
  }

  /** Messengers, mail and social apps. A bank's text message is a chat too, so the phone's own SMS app stays. */
  private fun isChat(pkg: String, n: Notification): Boolean {
    if (CHAT.containsMatchIn(pkg)) return true
    val sms = try { Telephony.Sms.getDefaultSmsPackage(this) } catch (_: Throwable) { null }
    if (pkg == sms) return false
    return n.category == Notification.CATEGORY_EMAIL || n.category == Notification.CATEGORY_SOCIAL
      || n.extras.getString(Notification.EXTRA_TEMPLATE)?.endsWith("MessagingStyle") == true
  }

  companion object {
    /** Messengers, social networks, mail and browsers: a sum in a chat is not a payment. Same list in src/bankParse.ts. */
    private val CHAT = Regex("""(?<!pro)gram(?![a-z])|whatsapp|viber|securesms|signal|facebook|messenger|discord|slack|snapchat|skype|tiktok|musically|twitter|reddit|linkedin|vkontakte|tencent|naver\.line|android\.gm$|mail|outlook|chrome|firefox|browser|youtube|microsoft\.teams""", RegexOption.IGNORE_CASE)
    private val MONEY = Regex("""\d[\d\s.,]*\s?(₴|грн|uah|us\$|\$|usd|дол|€|eur|євро|£|gbp|zł|pln|chf|czk|kč)|(₴|\$|€|£|zł|kč|uah|usd|eur|gbp|pln|chf|czk)\s?[-−–+]?\s?\d""", RegexOption.IGNORE_CASE)
  }
}

object BankNotifsStore {
  private const val PREFS = "shiftbook_bank_notifs"
  private const val KEY = "queue"
  private const val ALL = "all_apps"

  /** Banking and wallet apps popular in Ukraine and Europe. Other apps only when the user turns on "all apps". */
  private val APPS = setOf(
    "com.ftband.mono", "ua.privatbank.ap24", "ua.privatbank.p24", "com.fuib.android.spot.online", "ua.alfabank.mobile.android",
    "ua.com.abank", "com.abank24", "ua.raiffeisen.myraif", "com.raiffeisen.online.android", "ua.oschadbank.online", "ua.oschadbank.mobile",
    "com.izibank.app", "ua.com.sportbank", "com.ukrsibbank.client.android", "ua.pravex.online", "com.otpbank.online", "com.kredobank.mobile",
    "com.ideabank.ua", "ua.com.ukrgasbank.online", "ua.com.trustee", "com.trustee.app", "com.sensebank.mobile", "com.monobank.mono",
    "com.google.android.apps.walletnfcrel", "com.revolut.revolut", "com.wise.android", "com.transferwise.android", "com.paypal.android.p2pmobile",
    "com.samsung.android.spay", "pl.pkobp.iko", "com.mbank.mobile", "pl.mbank", "com.payoneer.android", "com.n26.app",
  )

  fun knownApp(pkg: String) = pkg in APPS
  fun allApps(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(ALL, false)
  fun setAllApps(ctx: Context, v: Boolean) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(ALL, v).apply()

  @Synchronized
  fun add(ctx: Context, item: JSONObject) {
    val arr = read(ctx)
    for (i in 0 until arr.length()) if (arr.getJSONObject(i).optString("id") == item.optString("id")) return
    arr.put(item)
    val out = JSONArray()
    val from = maxOf(0, arr.length() - 200)
    for (i in from until arr.length()) out.put(arr.get(i))
    write(ctx, out)
  }

  @Synchronized
  fun read(ctx: Context): JSONArray = try {
    JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]"))
  } catch (_: Throwable) {
    JSONArray()
  }

  @Synchronized
  fun remove(ctx: Context, ids: Set<String>) {
    val arr = read(ctx)
    val out = JSONArray()
    for (i in 0 until arr.length()) {
      val o = arr.getJSONObject(i)
      if (o.optString("id") !in ids) out.put(o)
    }
    write(ctx, out)
  }

  private fun write(ctx: Context, arr: JSONArray) {
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, arr.toString()).apply()
  }
}
