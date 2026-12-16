package dev.vhonta.uchiva.mobile.data.session

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import android.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONObject
import java.io.File
import java.security.KeyStore

internal data class Credential(
    val token: String,
    val expiresAt: Long?,
    val refresh: String? = null,
    val operationId: String? = null,
    val registration: Boolean = false,
    val signedOut: Boolean = false,
) {
    fun isExpired(): Boolean = expiresAt?.let { it <= System.currentTimeMillis() } ?: false
}

internal class CredentialStore(context: Context, filename: String = "access-credential") {
    private val file = AtomicFile(File(context.noBackupFilesDir, filename))
    private val alias = "uchiva-access"

    fun load(): Credential? {
        return try {
            val saved = JSONObject(file.readFully().toString(Charsets.UTF_8))
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, decode(saved.getString("iv"))))
            val payload = JSONObject(cipher.doFinal(decode(saved.getString("data"))).toString(Charsets.UTF_8))
            Credential(
                payload.getString("token"),
                if (payload.isNull("expiresAt")) null else payload.getLong("expiresAt"),
                if (payload.isNull("refresh")) null else payload.getString("refresh"),
                if (payload.isNull("operationId")) null else payload.getString("operationId"),
                payload.optBoolean("registration"),
                payload.optBoolean("signedOut"),
            )
        } catch (_: Exception) {
            clear()
            null
        }
    }

    fun save(credential: Credential) {
        val payload = JSONObject().put("token", credential.token).put("expiresAt", credential.expiresAt)
            .put("refresh", credential.refresh).put("operationId", credential.operationId)
            .put("registration", credential.registration).put("signedOut", credential.signedOut)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val saved = JSONObject()
            .put("iv", Base64.encodeToString(cipher.iv, Base64.NO_WRAP))
            .put("data", Base64.encodeToString(cipher.doFinal(payload.toString().toByteArray(Charsets.UTF_8)), Base64.NO_WRAP))
        val output = file.startWrite()
        try {
            output.write(saved.toString().toByteArray(Charsets.UTF_8))
            file.finishWrite(output)
        } catch (error: Exception) {
            file.failWrite(output)
            throw error
        }
    }

    fun clear() { file.delete() }

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        return store.getKey(alias, null) as? SecretKey ?: KeyGenerator
            .getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
            .apply {
                init(
                    KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                        .build(),
                )
            }
            .generateKey()
    }

    private fun decode(value: String): ByteArray = Base64.decode(value, Base64.NO_WRAP)
}
