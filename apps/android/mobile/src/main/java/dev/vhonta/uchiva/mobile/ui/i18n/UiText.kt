package dev.vhonta.uchiva.mobile.ui.i18n

import android.content.Context
import androidx.annotation.PluralsRes
import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource

internal sealed interface UiText {
    data class Resource(
        @param:StringRes val resId: Int,
        val args: List<Any> = emptyList(),
    ) : UiText {
        constructor(@StringRes resId: Int, vararg args: Any) : this(resId, args.toList())
    }

    data class Plural(
        @param:PluralsRes val resId: Int,
        val quantity: Int,
        val args: List<Any> = listOf(quantity),
    ) : UiText

    data class Literal(val value: String) : UiText
}

@Composable
internal fun UiText.asString(): String = when (this) {
    is UiText.Resource -> if (args.isEmpty()) stringResource(resId) else stringResource(resId, *args.toTypedArray())
    is UiText.Plural -> pluralStringResource(resId, quantity, *args.toTypedArray())
    is UiText.Literal -> value
}

internal fun UiText.resolve(context: Context): String = when (this) {
    is UiText.Resource -> if (args.isEmpty()) context.getString(resId) else context.getString(resId, *args.toTypedArray())
    is UiText.Plural -> context.resources.getQuantityString(resId, quantity, *args.toTypedArray())
    is UiText.Literal -> value
}
