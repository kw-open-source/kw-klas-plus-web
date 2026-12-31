package fetch

import board.BoardConfig
import board.Fixtures
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpMethod
import io.ktor.http.content.OutgoingContent
import kotlinx.coroutines.runBlocking
import run.HttpPageSource
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

class DormFetcherTest {
    @Test
    fun `기숙사 페이지 번호는 POST 폼으로 전달한다`() = runBlocking {
        val board = BoardConfig.load(File("config/boards.json").readText()).board("dorm")
        val engine = MockEngine { request ->
            assertEquals(HttpMethod.Post, request.method)
            assertEquals("https://kw.happydorm.or.kr/bbs/getBbsList.do", request.url.toString())
            assertEquals(USER_AGENT, request.headers["User-Agent"])
            val body = request.body as OutgoingContent.ByteArrayContent
            assertEquals("cPage=2&rows=10&bbs_locgbn=KW&bbs_id=notice&sType=&sWord=", body.bytes().decodeToString())
            respond(Fixtures.read("dorm/page1.json"))
        }
        createHttpClient(engine).use { client ->
            val items = HttpPageSource(KtorFetcher(client), Pacer(sleeper = Sleeper {})).fetchPage(board, 2)
            assertEquals(listOf("9029", "9014", "8983"), items.map { it.id })
        }
    }
}
