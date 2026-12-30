package dev.vhonta.uchiva.wear.ui.i18n

import android.content.Context
import androidx.annotation.PluralsRes
import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource

internal sealed interface WatchUiText {
    data class Resource(
        @param:StringRes val resId: Int,
        val args: List<Any> = emptyList(),
    ) : WatchUiText {
        constructor(@StringRes resId: Int, vararg args: Any) : this(resId, args.toList())
    }

    data class Plural(
        @param:PluralsRes val resId: Int,
        val quantity: Int,
        val args: List<Any> = listOf(quantity),
    ) : WatchUiText

    data class Literal(val value: String) : WatchUiText
}

@Composable
internal fun WatchUiText.asString(): String = when (this) {
    is WatchUiText.Resource -> if (args.isEmpty()) stringResource(resId) else stringResource(resId, *args.toTypedArray())
    is WatchUiText.Plural -> pluralStringResource(resId, quantity, *args.toTypedArray())
    is WatchUiText.Literal -> value
}

internal fun WatchUiText.resolve(context: Context): String = when (this) {
    is WatchUiText.Resource -> if (args.isEmpty()) context.getString(resId) else context.getString(resId, *args.toTypedArray())
    is WatchUiText.Plural -> context.resources.getQuantityString(resId, quantity, *args.toTypedArray())
    is WatchUiText.Literal -> value
}
