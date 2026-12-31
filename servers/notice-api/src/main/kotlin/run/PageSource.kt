package run

import board.Board
import board.BoardType
import board.KwCategory
import board.Notice
import board.NoticeParsers
import board.pageUrl
import board.parser.WixSitemapParser
import fetch.FetchResult
import fetch.HttpFetcher
import fetch.Pacer

open class FetchException(val status: Int?, message: String) : Exception(message)

// 받은 페이지를 파서가 읽지 못한 경우. 학교 사이트 구조가 바뀐 것이라 첫 실패에 경고한다.
class ParseException(message: String) : FetchException(status = null, message)

interface PageSource {
    suspend fun fetchPage(board: Board, page: Int, category: KwCategory? = null): List<Notice>
    suspend fun fetchTitle(board: Board, notice: Notice): String?
}

class HttpPageSource(private val http: HttpFetcher, private val pacer: Pacer) : PageSource {
    override suspend fun fetchPage(board: Board, page: Int, category: KwCategory?): List<Notice> {
        if (board.type != BoardType.WIX_SITEMAP) {
            val form = if (board.type == BoardType.HAPPY_DORM) {
                mapOf("cPage" to page.toString(), "rows" to "10", "bbs_locgbn" to "KW", "bbs_id" to "notice", "sType" to "", "sWord" to "")
            } else {
                null
            }
            val body = fetch(board.pageUrl(page, category), board, form)
            return parsing { NoticeParsers.create(board).parse(body) }
        }
        val parser = WixSitemapParser(board)
        val index = fetch(board.url, board)
        return parsing { parser.noticeSitemapUrls(index) }.flatMap { url ->
            val xml = fetch(url, board)
            parsing { parser.parse(xml) }
        }
    }

    override suspend fun fetchTitle(board: Board, notice: Notice): String? {
        if (board.type != BoardType.WIX_SITEMAP) return null
        return try {
            WixSitemapParser(board).parseTitle(fetch(notice.url, board))
        } catch (e: FetchException) {
            null
        }
    }

    private fun <T> parsing(block: () -> T): T = try {
        block()
    } catch (e: RuntimeException) {
        throw ParseException("파싱 실패: ${e.javaClass.simpleName} ${e.message.orEmpty()}".trim())
    }

    private suspend fun fetch(url: String, board: Board, form: Map<String, String>? = null): String {
        pacer.betweenRequests()
        return when (val result = http.request(url, board.charset, form)) {
            is FetchResult.Success -> result.body
            is FetchResult.Failure -> throw FetchException(result.status, result.message)
        }
    }
}
