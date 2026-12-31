package fetch

import com.sun.net.httpserver.HttpServer
import com.sun.net.httpserver.HttpsConfigurator
import com.sun.net.httpserver.HttpsServer
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import kotlinx.coroutines.runBlocking
import time.Clock
import java.net.InetSocketAddress
import java.net.URI
import java.time.Instant
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import javax.net.ssl.SSLContext
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds

class AiaTlsTest {
    @Test
    fun `인증서 AIA 확장에서 caIssuers URI만 추출한다`() {
        val root = TestCerts.issue("Test Root CA", isCa = true)
        val leaf = TestCerts.issue(
            commonName = "kupis.kw.ac.kr",
            issuer = root,
            aiaOcsp = listOf("http://ocsp.globalsign.com/gsgccr46ovtlsca2025"),
            aiaCaIssuers = listOf("http://secure.globalsign.com/cacert/gsgccr46ovtlsca2025.crt"),
        )
        assertEquals(
            listOf(URI("http://secure.globalsign.com/cacert/gsgccr46ovtlsca2025.crt")),
            extractCaIssuersUris(leaf.cert),
        )
        assertEquals(emptyList(), extractCaIssuersUris(root.cert))
    }

    @Test
    fun `AIA URI 정책은 허용된 호스트와 경로와 기본 포트만 통과시킨다`() {
        val policy = AiaUriPolicy.GLOBALSIGN
        assertTrue(policy.isAllowed(URI("http://secure.globalsign.com/cacert/gsgccr46ovtlsca2025.crt")))
        assertTrue(policy.isAllowed(URI("https://SECURE.GLOBALSIGN.COM/cacert/next.crt")))
        assertFalse(policy.isAllowed(URI("http://evil.example.com/cacert/ca.crt")))
        assertFalse(policy.isAllowed(URI("http://169.254.169.254/latest/meta-data/")))
        assertFalse(policy.isAllowed(URI("http://secure.globalsign.com:8080/cacert/gsgccr46ovtlsca2025.crt")))
        assertFalse(policy.isAllowed(URI("http://user@secure.globalsign.com/cacert/gsgccr46ovtlsca2025.crt")))
        assertFalse(policy.isAllowed(URI("http://secure.globalsign.com/other/file.crt")))
        assertFalse(policy.isAllowed(URI("http://secure.globalsign.com/cacert/../secret.crt")))
        assertFalse(policy.isAllowed(URI("file:///etc/passwd")))
        assertFalse(policy.isAllowed(URI("ldap://secure.globalsign.com/cacert/ca.crt")))
    }

    @Test
    fun `누락된 중간 인증서를 AIA로 보완해 TLS 연결에 성공하고 캐시한다`() = runBlocking {
        val root = TestCerts.issue("Test Root CA", isCa = true)
        val intermediate = TestCerts.issue("Test Intermediate CA", issuer = root, isCa = true)
        val aiaHits = AtomicInteger(0)

        withAiaServer(onRequest = { exchange ->
            aiaHits.incrementAndGet()
            val body = intermediate.cert.encoded
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }) { aiaBaseUrl, aiaPort ->
            val leaf = TestCerts.issue(
                commonName = "127.0.0.1",
                issuer = intermediate,
                ipAddresses = listOf("127.0.0.1"),
                aiaCaIssuers = listOf("$aiaBaseUrl/cacert/intermediate.crt"),
            )
            withHttpsServer(TestCerts.serverSslContext(leaf.keyPair.private, leaf.cert)) { httpsUrl ->
                val policy = localPolicy(aiaPort)
                val now = Instant.now()
                var current = now
                val clock = Clock { current }
                val delegate = TestCerts.trustManagerFor(root.cert)
                val cachingFetcher = CachingAiaCertificateFetcher(
                    delegate = HttpAiaCertificateFetcher(policy = policy, timeout = 3.seconds),
                    clock = clock,
                    ttl = 1.hours,
                )
                fun newSslContext() = createAiaSslContext(
                    delegate = delegate,
                    policy = policy,
                    fetcher = cachingFetcher,
                    clock = clock,
                )
                // 매 연결마다 새 SSLContext로 TLS 세션 재사용을 막아 캐시 동작을 검증한다.
                createHttpClient(createJavaEngine(newSslContext()), timeout = 5.seconds).use { client ->
                    assertEquals(FetchResult.Success("library-ok"), KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8"))
                    assertEquals(1, aiaHits.get())
                }
                createHttpClient(createJavaEngine(newSslContext()), timeout = 5.seconds).use { client ->
                    assertEquals(FetchResult.Success("library-ok"), KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8"))
                    assertEquals(1, aiaHits.get())
                }
                current = now.plusSeconds(2 * 3600)
                createHttpClient(createJavaEngine(newSslContext()), timeout = 5.seconds).use { client ->
                    assertEquals(FetchResult.Success("library-ok"), KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8"))
                    assertEquals(2, aiaHits.get())
                }
            }
        }
    }

    @Test
    fun `정상 인증서 체인을 제공하는 서버는 AIA 조회 없이 통과한다`() = runBlocking {
        val root = TestCerts.issue("Test Root CA", isCa = true)
        val intermediate = TestCerts.issue("Test Intermediate CA", issuer = root, isCa = true)
        val aiaHits = AtomicInteger(0)

        withAiaServer(onRequest = { exchange ->
            aiaHits.incrementAndGet()
            exchange.sendResponseHeaders(500, -1)
        }) { aiaBaseUrl, aiaPort ->
            val leaf = TestCerts.issue(
                commonName = "127.0.0.1",
                issuer = intermediate,
                ipAddresses = listOf("127.0.0.1"),
                aiaCaIssuers = listOf("$aiaBaseUrl/cacert/intermediate.crt"),
            )
            withHttpsServer(TestCerts.serverSslContext(leaf.keyPair.private, leaf.cert, intermediate.cert)) { httpsUrl ->
                val policy = localPolicy(aiaPort)
                val sslContext = createAiaSslContext(
                    delegate = TestCerts.trustManagerFor(root.cert),
                    policy = policy,
                    fetcher = HttpAiaCertificateFetcher(policy = policy, timeout = 3.seconds),
                )
                createHttpClient(createJavaEngine(sslContext), timeout = 5.seconds).use { client ->
                    val result = KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8")
                    assertEquals(FetchResult.Success("library-ok"), result)
                    assertEquals(0, aiaHits.get())
                }
            }
        }
    }

    @Test
    fun `신뢰할 수 없는 루트 CA의 인증서는 거부한다`() = runBlocking {
        val trustedRoot = TestCerts.issue("Trusted Root CA", isCa = true)
        val rogueRoot = TestCerts.issue("Rogue Root CA", isCa = true)
        val rogueIntermediate = TestCerts.issue("Rogue Intermediate CA", issuer = rogueRoot, isCa = true)

        withAiaServer(onRequest = { exchange ->
            val body = rogueIntermediate.cert.encoded
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }) { aiaBaseUrl, aiaPort ->
            val leaf = TestCerts.issue(
                commonName = "127.0.0.1",
                issuer = rogueIntermediate,
                ipAddresses = listOf("127.0.0.1"),
                aiaCaIssuers = listOf("$aiaBaseUrl/cacert/rogue.crt"),
            )
            withHttpsServer(TestCerts.serverSslContext(leaf.keyPair.private, leaf.cert)) { httpsUrl ->
                val policy = localPolicy(aiaPort)
                val sslContext = createAiaSslContext(
                    delegate = TestCerts.trustManagerFor(trustedRoot.cert),
                    policy = policy,
                    fetcher = HttpAiaCertificateFetcher(policy = policy, timeout = 3.seconds),
                )
                createHttpClient(createJavaEngine(sslContext), timeout = 5.seconds).use { client ->
                    val result = KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8")
                    assertIs<FetchResult.Failure>(result)
                }
            }
        }
    }

    @Test
    fun `만료된 서버 인증서는 거부하고 AIA 조회도 하지 않는다`() = runBlocking {
        val root = TestCerts.issue("Test Root CA", isCa = true)
        val intermediate = TestCerts.issue("Test Intermediate CA", issuer = root, isCa = true)
        val aiaHits = AtomicInteger(0)

        withAiaServer(onRequest = { exchange ->
            aiaHits.incrementAndGet()
            val body = intermediate.cert.encoded
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }) { aiaBaseUrl, aiaPort ->
            val expiredLeaf = TestCerts.issue(
                commonName = "127.0.0.1",
                issuer = intermediate,
                notBefore = Instant.now().minusSeconds(7200),
                notAfter = Instant.now().minusSeconds(60),
                ipAddresses = listOf("127.0.0.1"),
                aiaCaIssuers = listOf("$aiaBaseUrl/cacert/intermediate.crt"),
            )
            withHttpsServer(TestCerts.serverSslContext(expiredLeaf.keyPair.private, expiredLeaf.cert)) { httpsUrl ->
                val policy = localPolicy(aiaPort)
                val sslContext = createAiaSslContext(
                    delegate = TestCerts.trustManagerFor(root.cert),
                    policy = policy,
                    fetcher = HttpAiaCertificateFetcher(policy = policy, timeout = 3.seconds),
                )
                createHttpClient(createJavaEngine(sslContext), timeout = 5.seconds).use { client ->
                    val result = KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8")
                    assertIs<FetchResult.Failure>(result)
                    assertEquals(0, aiaHits.get())
                }
            }
        }
    }

    @Test
    fun `만료된 중간 인증서가 제공되면 요청은 실패한다`() = runBlocking {
        val root = TestCerts.issue("Test Root CA", isCa = true)
        val expiredIntermediate = TestCerts.issue(
            commonName = "Expired Intermediate CA",
            issuer = root,
            notBefore = Instant.now().minusSeconds(7200),
            notAfter = Instant.now().minusSeconds(60),
            isCa = true,
        )

        withAiaServer(onRequest = { exchange ->
            val body = expiredIntermediate.cert.encoded
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }) { aiaBaseUrl, aiaPort ->
            val leaf = TestCerts.issue(
                commonName = "127.0.0.1",
                issuer = expiredIntermediate,
                ipAddresses = listOf("127.0.0.1"),
                aiaCaIssuers = listOf("$aiaBaseUrl/cacert/expired.crt"),
            )
            withHttpsServer(TestCerts.serverSslContext(leaf.keyPair.private, leaf.cert)) { httpsUrl ->
                val policy = localPolicy(aiaPort)
                val sslContext = createAiaSslContext(
                    delegate = TestCerts.trustManagerFor(root.cert),
                    policy = policy,
                    fetcher = HttpAiaCertificateFetcher(policy = policy, timeout = 2.seconds),
                )
                createHttpClient(createJavaEngine(sslContext), timeout = 5.seconds).use { client ->
                    assertIs<FetchResult.Failure>(KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8"))
                }
            }
        }
    }

    @Test
    fun `호스트명이 일치하지 않는 인증서는 거부한다`() = runBlocking {
        val root = TestCerts.issue("Test Root CA", isCa = true)
        val intermediate = TestCerts.issue("Test Intermediate CA", issuer = root, isCa = true)

        withAiaServer(onRequest = { exchange ->
            val body = intermediate.cert.encoded
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }) { aiaBaseUrl, aiaPort ->
            val wrongHostLeaf = TestCerts.issue(
                commonName = "wrong.example.com",
                issuer = intermediate,
                dnsNames = listOf("wrong.example.com"),
                aiaCaIssuers = listOf("$aiaBaseUrl/cacert/intermediate.crt"),
            )
            withHttpsServer(TestCerts.serverSslContext(wrongHostLeaf.keyPair.private, wrongHostLeaf.cert)) { httpsUrl ->
                val policy = localPolicy(aiaPort)
                val sslContext = createAiaSslContext(
                    delegate = TestCerts.trustManagerFor(root.cert),
                    policy = policy,
                    fetcher = HttpAiaCertificateFetcher(policy = policy, timeout = 3.seconds),
                )
                createHttpClient(createJavaEngine(sslContext), timeout = 5.seconds).use { client ->
                    val result = KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8")
                    assertIs<FetchResult.Failure>(result)
                }
            }
        }
    }

    @Test
    fun `잘못된 중간 인증서나 손상된 응답이 제공되면 요청은 실패한다`() = runBlocking {
        val root = TestCerts.issue("Test Root CA", isCa = true)
        val realIntermediate = TestCerts.issue("Test Intermediate CA", issuer = root, isCa = true)
        val unrelatedCa = TestCerts.issue("Other Intermediate CA", issuer = root, isCa = true)
        val nonCa = TestCerts.issue("Test Intermediate CA", issuer = root, isCa = false)
        val badPayloads = listOf(
            unrelatedCa.cert.encoded,
            nonCa.cert.encoded,
            "not-a-certificate".toByteArray(),
        )

        for (payload in badPayloads) {
            withAiaServer(onRequest = { exchange ->
                exchange.sendResponseHeaders(200, payload.size.toLong())
                exchange.responseBody.use { it.write(payload) }
            }) { aiaBaseUrl, aiaPort ->
                val leaf = TestCerts.issue(
                    commonName = "127.0.0.1",
                    issuer = realIntermediate,
                    ipAddresses = listOf("127.0.0.1"),
                    aiaCaIssuers = listOf("$aiaBaseUrl/cacert/intermediate.crt"),
                )
                withHttpsServer(TestCerts.serverSslContext(leaf.keyPair.private, leaf.cert)) { httpsUrl ->
                    val policy = localPolicy(aiaPort)
                    val sslContext = createAiaSslContext(
                        delegate = TestCerts.trustManagerFor(root.cert),
                        policy = policy,
                        fetcher = HttpAiaCertificateFetcher(policy = policy, timeout = 3.seconds),
                    )
                    createHttpClient(createJavaEngine(sslContext), timeout = 5.seconds).use { client ->
                        val result = KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8")
                        assertIs<FetchResult.Failure>(result)
                    }
                }
            }
        }
    }

    @Test
    fun `AIA 조회가 실패하거나 타임아웃되면 요청이 실패한다`() = runBlocking {
        val root = TestCerts.issue("Test Root CA", isCa = true)
        val intermediate = TestCerts.issue("Test Intermediate CA", issuer = root, isCa = true)

        // HTTP 500
        withAiaServer(onRequest = { exchange ->
            exchange.sendResponseHeaders(500, -1)
        }) { aiaBaseUrl, aiaPort ->
            val leaf = TestCerts.issue(
                commonName = "127.0.0.1",
                issuer = intermediate,
                ipAddresses = listOf("127.0.0.1"),
                aiaCaIssuers = listOf("$aiaBaseUrl/cacert/intermediate.crt"),
            )
            withHttpsServer(TestCerts.serverSslContext(leaf.keyPair.private, leaf.cert)) { httpsUrl ->
                val policy = localPolicy(aiaPort)
                val sslContext = createAiaSslContext(
                    delegate = TestCerts.trustManagerFor(root.cert),
                    policy = policy,
                    fetcher = HttpAiaCertificateFetcher(policy = policy, timeout = 2.seconds),
                )
                createHttpClient(createJavaEngine(sslContext), timeout = 5.seconds).use { client ->
                    assertIs<FetchResult.Failure>(KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8"))
                }
            }
        }

        // 타임아웃
        withAiaServer(onRequest = { exchange ->
            Thread.sleep(1500)
            val body = intermediate.cert.encoded
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }) { aiaBaseUrl, aiaPort ->
            val leaf = TestCerts.issue(
                commonName = "127.0.0.1",
                issuer = intermediate,
                ipAddresses = listOf("127.0.0.1"),
                aiaCaIssuers = listOf("$aiaBaseUrl/cacert/intermediate.crt"),
            )
            withHttpsServer(TestCerts.serverSslContext(leaf.keyPair.private, leaf.cert)) { httpsUrl ->
                val policy = localPolicy(aiaPort)
                val sslContext = createAiaSslContext(
                    delegate = TestCerts.trustManagerFor(root.cert),
                    policy = policy,
                    fetcher = HttpAiaCertificateFetcher(policy = policy, timeout = 200.milliseconds),
                )
                createHttpClient(createJavaEngine(sslContext), timeout = 5.seconds).use { client ->
                    assertIs<FetchResult.Failure>(KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8"))
                }
            }
        }
    }

    @Test
    fun `허용되지 않은 AIA URI나 허용되지 않은 서버 호스트는 AIA 조회를 시도하지 않는다`() = runBlocking {
        val root = TestCerts.issue("Test Root CA", isCa = true)
        val intermediate = TestCerts.issue("Test Intermediate CA", issuer = root, isCa = true)
        val aiaHits = AtomicInteger(0)

        withAiaServer(onRequest = { exchange ->
            aiaHits.incrementAndGet()
            val body = intermediate.cert.encoded
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }) { aiaBaseUrl, aiaPort ->
            val leaf = TestCerts.issue(
                commonName = "127.0.0.1",
                issuer = intermediate,
                ipAddresses = listOf("127.0.0.1"),
                aiaCaIssuers = listOf("$aiaBaseUrl/cacert/intermediate.crt"),
            )
            withHttpsServer(TestCerts.serverSslContext(leaf.keyPair.private, leaf.cert)) { httpsUrl ->
                // 1) AIA URI 정책 불일치 (GlobalSign만 허용)
                val sslContextDisallowedUri = createAiaSslContext(
                    delegate = TestCerts.trustManagerFor(root.cert),
                    policy = AiaUriPolicy.GLOBALSIGN,
                    fetcher = HttpAiaCertificateFetcher(policy = AiaUriPolicy.GLOBALSIGN, timeout = 2.seconds),
                )
                createHttpClient(createJavaEngine(sslContextDisallowedUri), timeout = 5.seconds).use { client ->
                    assertIs<FetchResult.Failure>(KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8"))
                }

                // 2) 서버 호스트 불일치 (kupis.kw.ac.kr만 허용)
                val policy = localPolicy(aiaPort)
                val sslContextDisallowedServer = createAiaSslContext(
                    delegate = TestCerts.trustManagerFor(root.cert),
                    policy = policy,
                    fetcher = HttpAiaCertificateFetcher(policy = policy, timeout = 2.seconds),
                    allowedServerHosts = setOf("kupis.kw.ac.kr"),
                )
                createHttpClient(createJavaEngine(sslContextDisallowedServer), timeout = 5.seconds).use { client ->
                    assertIs<FetchResult.Failure>(KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8"))
                }
                assertEquals(0, aiaHits.get())
            }
        }
    }

    @Test
    fun `허용되지 않은 위치로의 AIA 리다이렉트와 응답 크기 초과는 거부한다`() = runBlocking {
        val root = TestCerts.issue("Test Root CA", isCa = true)
        val intermediate = TestCerts.issue("Test Intermediate CA", issuer = root, isCa = true)

        // 허용되지 않은 호스트로의 리다이렉트
        withAiaServer(onRequest = { exchange ->
            exchange.responseHeaders.add("Location", "http://evil.example.com/cacert/ca.crt")
            exchange.sendResponseHeaders(302, -1)
        }) { aiaBaseUrl, aiaPort ->
            val leaf = TestCerts.issue(
                commonName = "127.0.0.1",
                issuer = intermediate,
                ipAddresses = listOf("127.0.0.1"),
                aiaCaIssuers = listOf("$aiaBaseUrl/cacert/intermediate.crt"),
            )
            withHttpsServer(TestCerts.serverSslContext(leaf.keyPair.private, leaf.cert)) { httpsUrl ->
                val policy = localPolicy(aiaPort)
                val sslContext = createAiaSslContext(
                    delegate = TestCerts.trustManagerFor(root.cert),
                    policy = policy,
                    fetcher = HttpAiaCertificateFetcher(policy = policy, timeout = 2.seconds),
                )
                createHttpClient(createJavaEngine(sslContext), timeout = 5.seconds).use { client ->
                    assertIs<FetchResult.Failure>(KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8"))
                }
            }
        }

        // 응답 크기 초과
        withAiaServer(onRequest = { exchange ->
            val oversized = ByteArray(1024)
            exchange.sendResponseHeaders(200, oversized.size.toLong())
            exchange.responseBody.use { it.write(oversized) }
        }) { aiaBaseUrl, aiaPort ->
            val leaf = TestCerts.issue(
                commonName = "127.0.0.1",
                issuer = intermediate,
                ipAddresses = listOf("127.0.0.1"),
                aiaCaIssuers = listOf("$aiaBaseUrl/cacert/intermediate.crt"),
            )
            withHttpsServer(TestCerts.serverSslContext(leaf.keyPair.private, leaf.cert)) { httpsUrl ->
                val policy = localPolicy(aiaPort)
                val sslContext = createAiaSslContext(
                    delegate = TestCerts.trustManagerFor(root.cert),
                    policy = policy,
                    fetcher = HttpAiaCertificateFetcher(policy = policy, timeout = 2.seconds, maxBytes = 256),
                )
                createHttpClient(createJavaEngine(sslContext), timeout = 5.seconds).use { client ->
                    assertIs<FetchResult.Failure>(KtorFetcher(client, retries = 0).get(httpsUrl, "UTF-8"))
                }
            }
        }
    }

    @Test
    fun `KtorFetcher는 지정된 호스트만 전용 클라이언트로 보낸다`() = runBlocking {
        val defaultCalls = mutableListOf<String>()
        val libraryCalls = mutableListOf<String>()
        val defaultClient = createHttpClient(
            MockEngine { req ->
                defaultCalls += req.url.host
                respond("default")
            },
        )
        val libraryClient = createHttpClient(
            MockEngine { req ->
                libraryCalls += req.url.host
                respond("library")
            },
        )
        val fetcher = KtorFetcher(
            client = defaultClient,
            hostClients = mapOf("kupis.kw.ac.kr" to libraryClient),
        )
        assertEquals(FetchResult.Success("library"), fetcher.get("https://kupis.kw.ac.kr/bbs/list/1", "UTF-8"))
        assertEquals(FetchResult.Success("default"), fetcher.get("https://www.kw.ac.kr/ko/life/notice.jsp", "UTF-8"))
        assertEquals(listOf("kupis.kw.ac.kr"), libraryCalls)
        assertEquals(listOf("www.kw.ac.kr"), defaultCalls)
    }

    private fun localPolicy(port: Int) = AiaUriPolicy(
        allowedHosts = setOf("127.0.0.1"),
        allowedPorts = setOf(port),
        allowedPathPrefixes = listOf("/cacert/"),
    )

    private suspend fun withAiaServer(
        onRequest: (com.sun.net.httpserver.HttpExchange) -> Unit,
        block: suspend (baseUrl: String, port: Int) -> Unit,
    ) {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val pool = Executors.newCachedThreadPool()
        server.executor = pool
        server.createContext("/") { exchange ->
            try {
                onRequest(exchange)
            } finally {
                exchange.close()
            }
        }
        server.start()
        try {
            val port = server.address.port
            block("http://127.0.0.1:$port", port)
        } finally {
            server.stop(0)
            pool.shutdownNow()
        }
    }

    private suspend fun withHttpsServer(sslContext: SSLContext, block: suspend (url: String) -> Unit) {
        val server = HttpsServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val pool = Executors.newCachedThreadPool()
        server.executor = pool
        server.httpsConfigurator = HttpsConfigurator(sslContext)
        server.createContext("/") { exchange ->
            val body = "library-ok".toByteArray()
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
            exchange.close()
        }
        server.start()
        try {
            block("https://127.0.0.1:${server.address.port}/")
        } finally {
            server.stop(0)
            pool.shutdownNow()
        }
    }
}
