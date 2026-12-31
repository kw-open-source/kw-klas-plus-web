package fetch

import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.java.Java
import time.Clock
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.net.Socket
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.security.KeyStore
import java.security.cert.CertPathBuilderException
import java.security.cert.CertificateException
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.time.Instant
import java.util.Date
import java.util.concurrent.ConcurrentHashMap
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLEngine
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509ExtendedTrustManager
import kotlin.time.Duration
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.seconds
import kotlin.time.toJavaDuration

const val LIBRARY_HOST = "kupis.kw.ac.kr"

private const val AIA_EXTENSION_OID = "1.3.6.1.5.5.7.1.1"
private val CA_ISSUERS_OID_BYTES = byteArrayOf(0x2B, 0x06, 0x01, 0x05, 0x05, 0x07, 0x30, 0x02)
private val REDIRECT_STATUSES = setOf(301, 302, 303, 307, 308)

data class AiaUriPolicy(
    val allowedHosts: Set<String>,
    val allowedSchemes: Set<String> = setOf("http", "https"),
    val allowedPorts: Set<Int>? = null,
    val allowedPathPrefixes: List<String> = emptyList(),
) {
    private val hosts = allowedHosts.map { it.lowercase() }.toSet()
    private val schemes = allowedSchemes.map { it.lowercase() }.toSet()

    fun isAllowed(uri: URI): Boolean {
        val scheme = uri.scheme?.lowercase() ?: return false
        if (scheme !in schemes) return false
        if (uri.userInfo != null) return false
        val host = uri.host?.lowercase() ?: return false
        if (host !in hosts) return false
        if (!isPortAllowed(scheme, uri.port)) return false
        val rawPath = uri.rawPath ?: return false
        if (rawPath.contains("%2e", ignoreCase = true) || rawPath.contains('\\')) return false
        if (rawPath.split('/').any { it == ".." }) return false
        val normalizedPath = uri.normalize().path ?: return false
        return allowedPathPrefixes.isEmpty() || allowedPathPrefixes.any { normalizedPath.startsWith(it) }
    }

    private fun isPortAllowed(scheme: String, port: Int): Boolean {
        if (allowedPorts != null) return port in allowedPorts
        return when (scheme) {
            "http" -> port == -1 || port == 80
            "https" -> port == -1 || port == 443
            else -> false
        }
    }

    companion object {
        val GLOBALSIGN = AiaUriPolicy(
            allowedHosts = setOf("secure.globalsign.com"),
            allowedPathPrefixes = listOf("/cacert/"),
        )
    }
}

fun interface AiaCertificateFetcher {
    fun fetch(uri: URI): List<X509Certificate>
}

class HttpAiaCertificateFetcher(
    private val policy: AiaUriPolicy,
    private val timeout: Duration = 5.seconds,
    private val maxBytes: Int = 64 * 1024,
    private val maxRedirects: Int = 2,
) : AiaCertificateFetcher {
    private val client: HttpClient = HttpClient.newBuilder()
        .connectTimeout(timeout.toJavaDuration())
        .followRedirects(HttpClient.Redirect.NEVER)
        .build()

    override fun fetch(uri: URI): List<X509Certificate> {
        var current = uri
        repeat(maxRedirects + 1) { attempt ->
            if (!policy.isAllowed(current)) throw CertificateException("허용되지 않은 AIA URI: $current")
            val request = HttpRequest.newBuilder(current)
                .header("User-Agent", USER_AGENT)
                .timeout(timeout.toJavaDuration())
                .GET()
                .build()
            val response = try {
                client.send(request, HttpResponse.BodyHandlers.ofInputStream())
            } catch (e: InterruptedException) {
                Thread.currentThread().interrupt()
                throw CertificateException("AIA 인증서 조회가 중단되었습니다: $current", e)
            } catch (e: Exception) {
                throw CertificateException("AIA 인증서 조회 실패: $current", e)
            }
            val status = response.statusCode()
            if (status in REDIRECT_STATUSES && attempt < maxRedirects) {
                response.body().close()
                val location = response.headers().firstValue("Location").orElse(null)
                    ?: throw CertificateException("AIA 리다이렉트 위치가 없습니다: $current")
                current = current.resolve(location)
                return@repeat
            }
            if (status != 200) {
                response.body().close()
                throw CertificateException("AIA 인증서 조회 실패: HTTP $status ($current)")
            }
            val bytes = response.body().use { readBounded(it, current) }
            val certs = CertificateFactory.getInstance("X.509")
                .generateCertificates(ByteArrayInputStream(bytes))
                .filterIsInstance<X509Certificate>()
            if (certs.isEmpty()) throw CertificateException("AIA 응답에 X.509 인증서가 없습니다: $current")
            return certs
        }
        throw CertificateException("AIA 리다이렉트 횟수 초과: $uri")
    }

    private fun readBounded(stream: java.io.InputStream, uri: URI): ByteArray {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(4096)
        var total = 0
        while (true) {
            val read = stream.read(buf)
            if (read == -1) break
            total += read
            if (total > maxBytes) throw CertificateException("AIA 응답 크기가 상한(${maxBytes}B)을 넘었습니다: $uri")
            out.write(buf, 0, read)
        }
        return out.toByteArray()
    }
}

class CachingAiaCertificateFetcher(
    private val delegate: AiaCertificateFetcher,
    private val clock: Clock = Clock.System,
    private val ttl: Duration = 24.hours,
    private val maxEntries: Int = 32,
) : AiaCertificateFetcher {
    private data class Entry(val certs: List<X509Certificate>, val expiresAt: Instant)

    private val cache = ConcurrentHashMap<URI, Entry>()

    override fun fetch(uri: URI): List<X509Certificate> {
        val now = clock.now()
        cache[uri]?.takeIf { now.isBefore(it.expiresAt) }?.let { return it.certs }
        val certs = delegate.fetch(uri)
        val minNotAfter = certs.minOf { it.notAfter.toInstant() }
        val expiresAt = minOf(now.plusMillis(ttl.inWholeMilliseconds), minNotAfter)
        if (now.isBefore(expiresAt)) {
            if (cache.size >= maxEntries) {
                cache.entries.removeIf { !now.isBefore(it.value.expiresAt) }
                if (cache.size >= maxEntries) cache.clear()
            }
            cache[uri] = Entry(certs, expiresAt)
        }
        return certs
    }
}

class AiaTrustManager(
    private val delegate: X509ExtendedTrustManager,
    private val policy: AiaUriPolicy,
    private val fetcher: AiaCertificateFetcher,
    allowedServerHosts: Set<String> = emptySet(),
    private val maxDepth: Int = 3,
    private val clock: Clock = Clock.System,
) : X509ExtendedTrustManager() {
    private val trustedSubjects = delegate.acceptedIssuers.map { it.subjectX500Principal }.toSet()
    private val serverHosts = allowedServerHosts.map { it.lowercase() }.toSet()

    override fun getAcceptedIssuers(): Array<X509Certificate> = delegate.acceptedIssuers

    override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) = delegate.checkClientTrusted(chain, authType)

    override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?, socket: Socket?) =
        delegate.checkClientTrusted(chain, authType, socket)

    override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?, engine: SSLEngine?) =
        delegate.checkClientTrusted(chain, authType, engine)

    override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) =
        verifyWithAia(chain, peerHost = null) { delegate.checkServerTrusted(it, authType) }

    override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?, socket: Socket?) =
        verifyWithAia(chain, peerHost = socketPeerHost(socket)) { delegate.checkServerTrusted(it, authType, socket) }

    override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?, engine: SSLEngine?) =
        verifyWithAia(chain, peerHost = enginePeerHost(engine)) { delegate.checkServerTrusted(it, authType, engine) }

    private fun verifyWithAia(chain: Array<out X509Certificate>?, peerHost: String?, verify: (Array<X509Certificate>) -> Unit) {
        if (chain.isNullOrEmpty()) {
            verify(emptyArray())
            return
        }
        val original = Array(chain.size) { chain[it] }
        try {
            verify(original)
            return
        } catch (firstError: CertificateException) {
            if (!isPathBuildingFailure(firstError)) throw firstError
            if (serverHosts.isNotEmpty() && peerHost?.lowercase() !in serverHosts) throw firstError
            // 리프 인증서 자체가 만료되었거나 아직 유효하지 않으면 AIA 조회 없이 즉시 거부한다.
            try {
                original[0].checkValidity(Date.from(clock.now()))
            } catch (_: CertificateException) {
                throw firstError
            }
            val (supplemented, errors) = fetchIntermediates(original)
            if (supplemented.isEmpty()) {
                errors.forEach(firstError::addSuppressed)
                throw firstError
            }
            verify((original.toList() + supplemented).toTypedArray())
        }
    }

    private fun fetchIntermediates(chain: Array<X509Certificate>): Pair<List<X509Certificate>, List<Throwable>> {
        val seen = chain.toMutableSet()
        val supplemented = mutableListOf<X509Certificate>()
        val errors = mutableListOf<Throwable>()
        var current = chain.last()
        repeat(maxDepth) {
            if (current.issuerX500Principal == current.subjectX500Principal) return supplemented to errors
            if (current.issuerX500Principal in trustedSubjects) return supplemented to errors
            val uris = extractCaIssuersUris(current).filter(policy::isAllowed)
            if (uris.isEmpty()) return supplemented to errors
            var matched: X509Certificate? = null
            for (uri in uris) {
                val candidates = try {
                    fetcher.fetch(uri)
                } catch (e: Exception) {
                    errors += e
                    continue
                }
                matched = candidates.firstOrNull { candidate ->
                    candidate.basicConstraints >= 0 &&
                        candidate.subjectX500Principal == current.issuerX500Principal &&
                        candidate !in seen &&
                        runCatching { current.verify(candidate.publicKey) }.isSuccess
                }
                if (matched != null) break
            }
            if (matched == null) return supplemented to errors
            seen += matched
            supplemented += matched
            current = matched
        }
        return supplemented to errors
    }

    private fun isPathBuildingFailure(error: Throwable): Boolean {
        var cur: Throwable? = error
        while (cur != null) {
            if (cur is CertPathBuilderException) return true
            cur = cur.cause
        }
        return false
    }

    private fun socketPeerHost(socket: Socket?): String? =
        (socket as? SSLSocket)?.handshakeSession?.peerHost ?: socket?.inetAddress?.hostName

    private fun enginePeerHost(engine: SSLEngine?): String? = engine?.peerHost ?: engine?.handshakeSession?.peerHost
}

fun defaultTrustManager(): X509ExtendedTrustManager {
    val tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply {
        init(null as KeyStore?)
    }
    return tmf.trustManagers.filterIsInstance<X509ExtendedTrustManager>().first()
}

fun createAiaSslContext(
    delegate: X509ExtendedTrustManager = defaultTrustManager(),
    policy: AiaUriPolicy = AiaUriPolicy.GLOBALSIGN,
    fetcher: AiaCertificateFetcher = CachingAiaCertificateFetcher(HttpAiaCertificateFetcher(policy)),
    allowedServerHosts: Set<String> = emptySet(),
    clock: Clock = Clock.System,
): SSLContext {
    val trustManager = AiaTrustManager(
        delegate = delegate,
        policy = policy,
        fetcher = fetcher,
        allowedServerHosts = allowedServerHosts,
        clock = clock,
    )
    return SSLContext.getInstance("TLS").apply { init(null, arrayOf(trustManager), null) }
}

fun createJavaEngine(sslContext: SSLContext): HttpClientEngine = Java.create {
    config {
        sslContext(sslContext)
    }
}

fun createLibraryHttpEngine(): HttpClientEngine = createJavaEngine(
    createAiaSslContext(
        policy = AiaUriPolicy.GLOBALSIGN,
        allowedServerHosts = setOf(LIBRARY_HOST),
    ),
)

// RFC 5280 AuthorityInfoAccess(1.3.6.1.5.5.7.1.1)의 DER OCTET STRING에서 id-ad-caIssuers URI를 읽는다.
fun extractCaIssuersUris(cert: X509Certificate): List<URI> {
    val raw = cert.getExtensionValue(AIA_EXTENSION_OID) ?: return emptyList()
    val outer = readDerTlv(raw, 0, raw.size) ?: return emptyList()
    if (outer.tag != 0x04) return emptyList()
    val seq = readDerTlv(raw, outer.valueStart, outer.end) ?: return emptyList()
    if (seq.tag != 0x30) return emptyList()
    val uris = mutableListOf<URI>()
    var pos = seq.valueStart
    while (pos < seq.end) {
        val desc = readDerTlv(raw, pos, seq.end) ?: break
        pos = desc.end
        if (desc.tag != 0x30) continue
        val method = readDerTlv(raw, desc.valueStart, desc.end) ?: continue
        if (method.tag != 0x06) continue
        if (!matchesBytes(raw, method.valueStart, method.end, CA_ISSUERS_OID_BYTES)) continue
        val location = readDerTlv(raw, method.end, desc.end) ?: continue
        if (location.tag != 0x86) continue
        val text = String(raw, location.valueStart, location.end - location.valueStart, Charsets.US_ASCII)
        runCatching { URI(text) }.getOrNull()?.let(uris::add)
    }
    return uris
}

private data class DerTlv(val tag: Int, val valueStart: Int, val end: Int)

private fun readDerTlv(bytes: ByteArray, offset: Int, limit: Int): DerTlv? {
    if (offset + 2 > limit) return null
    val tag = bytes[offset].toInt() and 0xFF
    val firstLen = bytes[offset + 1].toInt() and 0xFF
    var cursor = offset + 2
    val length = if (firstLen < 0x80) {
        firstLen
    } else {
        val count = firstLen and 0x7F
        if (count == 0 || count > 4 || cursor + count > limit) return null
        var acc = 0
        repeat(count) {
            acc = (acc shl 8) or (bytes[cursor++].toInt() and 0xFF)
        }
        acc
    }
    if (length < 0 || cursor + length > limit) return null
    return DerTlv(tag, cursor, cursor + length)
}

private fun matchesBytes(bytes: ByteArray, start: Int, end: Int, expected: ByteArray): Boolean {
    if (end - start != expected.size) return false
    for (i in expected.indices) {
        if (bytes[start + i] != expected[i]) return false
    }
    return true
}
