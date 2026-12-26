package com.ch4r1y.banknotifs

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BankNotifsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("BankNotifs")

    Function("isEnabled") {
      (Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: "").split(':').any { it.startsWith(context.packageName + "/") }
    }

    Function("openSettings") {
      val cn = ComponentName(context, BankNotificationService::class.java).flattenToString()
      val intent = if (android.os.Build.VERSION.SDK_INT >= 30) {
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, cn)
      } else {
        Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS")
      }
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        context.startActivity(intent)
      } catch (_: Throwable) {
        context.startActivity(Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }

    Function("getPending") {
      BankNotifsStore.read(context).toString()
    }

    Function("remove") { ids: List<String> ->
      BankNotifsStore.remove(context, ids.toSet())
    }

    // expo-widgets names the provider class "<widget>Provider"
    Function("widgetCount") { name: String ->
      AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context.packageName, "${context.packageName}.${name}Provider")).size
    }

    Function("getAllApps") { BankNotifsStore.allApps(context) }
    Function("setAllApps") { v: Boolean -> BankNotifsStore.setAllApps(context, v) }
  }
}
