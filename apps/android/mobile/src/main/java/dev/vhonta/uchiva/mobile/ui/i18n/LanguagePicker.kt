package dev.vhonta.uchiva.mobile.ui.i18n

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.ui.theme.LocalUchivaPalette
import dev.vhonta.uchiva.shared.i18n.AppLanguage

@Composable
internal fun LanguagePillButton(
    store: AppLanguageStore,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalUchivaPalette.current
    val effective = store.effectiveLanguage
    val cd = stringResource(R.string.language_picker_open_cd, effective.nativeName)
    OutlinedButton(
        onClick = onClick,
        shape = CircleShape,
        border = BorderStroke(1.dp, palette.border),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = palette.card,
            contentColor = palette.text,
        ),
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
        modifier = modifier.semantics { contentDescription = cd },
    ) {
        Text(
            "${effective.flag}  ${effective.nativeName}",
            style = MaterialTheme.typography.labelLarge,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
internal fun LanguagePickerDialog(
    store: AppLanguageStore,
    onDismiss: () -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val selectedOverride = store.selectedOverride
    val systemResolved = store.systemLanguage

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.language_picker_title)) },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                LanguageRow(
                    flag = "\uD83C\uDF10",
                    label = stringResource(R.string.language_system_default),
                    subtitle = "${systemResolved.flag} ${systemResolved.nativeName}",
                    isSelected = selectedOverride == null,
                    onClick = {
                        store.select(null)
                        onDismiss()
                    },
                )
                HorizontalDivider(
                    color = palette.border,
                    modifier = Modifier.padding(vertical = 4.dp),
                )
                AppLanguage.supportedLanguages.forEach { language ->
                    LanguageRow(
                        flag = language.flag,
                        label = language.nativeName,
                        subtitle = null,
                        isSelected = selectedOverride == language,
                        onClick = {
                            store.select(language)
                            onDismiss()
                        },
                    )
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text(stringResource(R.string.action_close))
            }
        },
    )
}

@Composable
private fun LanguageRow(
    flag: String,
    label: String,
    subtitle: String?,
    isSelected: Boolean,
    onClick: () -> Unit,
) {
    val palette = LocalUchivaPalette.current
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = if (isSelected) palette.playerTints[0] else palette.elevated.copy(alpha = 0.45f),
        border = BorderStroke(
            1.dp,
            if (isSelected) palette.action else palette.border.copy(alpha = 0.6f),
        ),
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable(role = Role.RadioButton, onClick = onClick)
            .semantics { selected = isSelected },
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(flag, style = MaterialTheme.typography.titleMedium)
            Column(Modifier.weight(1f)) {
                Text(
                    label,
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                    color = if (isSelected) palette.action else palette.text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (subtitle != null) {
                    Text(
                        subtitle,
                        style = MaterialTheme.typography.bodySmall,
                        color = palette.mutedText,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            if (isSelected) {
                Text(
                    "✓",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = palette.action,
                )
            }
        }
    }
}
