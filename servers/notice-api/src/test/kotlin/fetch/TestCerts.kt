package fetch

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.math.BigInteger
import java.net.InetAddress
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.security.spec.ECGenParameterSpec
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.concurrent.atomic.AtomicLong
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509ExtendedTrustManager

internal object TestCerts {
    private val serial = AtomicLong(1000)
    private val generalizedTime = DateTimeFormatter.ofPattern("yyyyMMddHHmmss'Z'").withZone(ZoneOffset.UTC)

    data class IssuedCert(val keyPair: KeyPair, val cert: X509Certificate)

    fun generateKeyPair(): KeyPair = KeyPairGenerator.getInstance("EC").apply {
        initialize(ECGenParameterSpec("secp256r1"))
    }.generateKeyPair()

    fun issue(
        commonName: String,
        issuer: IssuedCert? = null,
        notBefore: Instant = Instant.now().minusSeconds(3600),
        notAfter: Instant = Instant.now().plusSeconds(86400),
        isCa: Boolean = false,
        dnsNames: List<String> = emptyList(),
        ipAddresses: List<String> = emptyList(),
        aiaCaIssuers: List<String> = emptyList(),
        aiaOcsp: List<String> = emptyList(),
    ): IssuedCert {
        val keyPair = generateKeyPair()
        val issuerName = issuer?.cert?.subjectX500Principal?.encoded ?: dn(commonName)
        val signingKey = issuer?.keyPair?.private ?: keyPair.private
        val cert = buildSignedCert(
            subjectDn = dn(commonName),
            issuerDn = issuerName,
            publicKeyInfo = keyPair.public.encoded,
            signingKey = signingKey,
            notBefore = notBefore,
            notAfter = notAfter,
            isCa = isCa,
            dnsNames = dnsNames,
            ipAddresses = ipAddresses,
            aiaCaIssuers = aiaCaIssuers,
            aiaOcsp = aiaOcsp,
        )
        return IssuedCert(keyPair, cert)
    }

    fun trustManagerFor(vararg roots: X509Certificate): X509ExtendedTrustManager {
        val ks = KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null) }
        roots.forEachIndexed { idx, cert -> ks.setCertificateEntry("root-$idx", cert) }
        val tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(ks) }
        return tmf.trustManagers.filterIsInstance<X509ExtendedTrustManager>().first()
    }

    fun serverSslContext(key: PrivateKey, vararg chain: X509Certificate): SSLContext {
        val password = "changeit".toCharArray()
        val ks = KeyStore.getInstance("PKCS12").apply {
            load(null)
            setKeyEntry("server", key, password, chain)
        }
        val kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()).apply { init(ks, password) }
        return SSLContext.getInstance("TLS").apply { init(kmf.keyManagers, null, null) }
    }

    private fun buildSignedCert(
        subjectDn: ByteArray,
        issuerDn: ByteArray,
        publicKeyInfo: ByteArray,
        signingKey: PrivateKey,
        notBefore: Instant,
        notAfter: Instant,
        isCa: Boolean,
        dnsNames: List<String>,
        ipAddresses: List<String>,
        aiaCaIssuers: List<String>,
        aiaOcsp: List<String>,
    ): X509Certificate {
        val sigAlg = sequence(oid(1, 2, 840, 10045, 4, 3, 2)) // ecdsa-with-SHA256
        val extensions = buildList {
            add(
                extension(
                    oid(2, 5, 29, 19),
                    critical = true,
                    value = if (isCa) sequence(derBoolean(true)) else sequence(),
                ),
            )
            if (isCa) {
                // keyCertSign (bit 5) + cRLSign (bit 6)
                add(extension(oid(2, 5, 29, 15), critical = true, value = bitString(byteArrayOf(0x06), unusedBits = 1)))
            } else {
                // digitalSignature (bit 0)
                add(extension(oid(2, 5, 29, 15), critical = true, value = bitString(byteArrayOf(0x80.toByte()), unusedBits = 7)))
            }
            if (dnsNames.isNotEmpty() || ipAddresses.isNotEmpty()) {
                val names = dnsNames.map { tag(0x82, it.toByteArray(Charsets.US_ASCII)) } +
                    ipAddresses.map { tag(0x87, InetAddress.getByName(it).address) }
                add(extension(oid(2, 5, 29, 17), critical = false, value = sequence(*names.toTypedArray())))
            }
            if (aiaCaIssuers.isNotEmpty() || aiaOcsp.isNotEmpty()) {
                val entries = aiaOcsp.map {
                    sequence(oid(1, 3, 6, 1, 5, 5, 7, 48, 1), tag(0x86, it.toByteArray(Charsets.US_ASCII)))
                } + aiaCaIssuers.map {
                    sequence(oid(1, 3, 6, 1, 5, 5, 7, 48, 2), tag(0x86, it.toByteArray(Charsets.US_ASCII)))
                }
                add(extension(oid(1, 3, 6, 1, 5, 5, 7, 1, 1), critical = false, value = sequence(*entries.toTypedArray())))
            }
        }
        val tbs = sequence(
            tag(0xA0, integer(BigInteger.valueOf(2))), // v3
            integer(BigInteger.valueOf(serial.incrementAndGet())),
            sigAlg,
            issuerDn,
            sequence(genTime(notBefore), genTime(notAfter)),
            subjectDn,
            publicKeyInfo,
            tag(0xA3, sequence(*extensions.toTypedArray())),
        )
        val sig = Signature.getInstance("SHA256withECDSA").apply {
            initSign(signingKey)
            update(tbs)
        }.sign()
        val der = sequence(tbs, sigAlg, bitString(sig, unusedBits = 0))
        return CertificateFactory.getInstance("X.509").generateCertificate(ByteArrayInputStream(der)) as X509Certificate
    }

    private fun dn(commonName: String): ByteArray = sequence(
        set(sequence(oid(2, 5, 4, 3), tag(0x0C, commonName.toByteArray(Charsets.UTF_8)))),
    )

    private fun extension(oidBytes: ByteArray, critical: Boolean, value: ByteArray): ByteArray = if (critical) {
        sequence(oidBytes, derBoolean(true), octetString(value))
    } else {
        sequence(oidBytes, octetString(value))
    }

    private fun sequence(vararg items: ByteArray): ByteArray = tag(0x30, concat(*items))
    private fun set(vararg items: ByteArray): ByteArray = tag(0x31, concat(*items))
    private fun octetString(bytes: ByteArray): ByteArray = tag(0x04, bytes)
    private fun derBoolean(value: Boolean): ByteArray = tag(0x01, byteArrayOf(if (value) 0xFF.toByte() else 0x00))
    private fun integer(value: BigInteger): ByteArray = tag(0x02, value.toByteArray())
    private fun bitString(bytes: ByteArray, unusedBits: Int): ByteArray = tag(0x03, byteArrayOf(unusedBits.toByte()) + bytes)
    private fun genTime(instant: Instant): ByteArray = tag(0x18, generalizedTime.format(instant).toByteArray(Charsets.US_ASCII))

    private fun oid(vararg arcs: Int): ByteArray {
        val out = ByteArrayOutputStream()
        out.write(arcs[0] * 40 + arcs[1])
        for (i in 2 until arcs.size) {
            var v = arcs[i]
            val buf = mutableListOf<Int>()
            buf.add(v and 0x7F)
            v = v ushr 7
            while (v > 0) {
                buf.add((v and 0x7F) or 0x80)
                v = v ushr 7
            }
            for (b in buf.reversed()) out.write(b)
        }
        return tag(0x06, out.toByteArray())
    }

    private fun tag(tagByte: Int, content: ByteArray): ByteArray {
        val out = ByteArrayOutputStream()
        out.write(tagByte)
        val len = content.size
        when {
            len < 0x80 -> out.write(len)

            len <= 0xFF -> {
                out.write(0x81)
                out.write(len)
            }

            len <= 0xFFFF -> {
                out.write(0x82)
                out.write(len ushr 8)
                out.write(len and 0xFF)
            }

            else -> {
                out.write(0x83)
                out.write(len ushr 16)
                out.write((len ushr 8) and 0xFF)
                out.write(len and 0xFF)
            }
        }
        out.write(content)
        return out.toByteArray()
    }

    private fun concat(vararg chunks: ByteArray): ByteArray {
        val out = ByteArrayOutputStream()
        chunks.forEach(out::write)
        return out.toByteArray()
    }
}
